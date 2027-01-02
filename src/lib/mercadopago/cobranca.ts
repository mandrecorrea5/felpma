import 'server-only'
import { Preference } from 'mercadopago'
import type { Atleta, Competicao, FormularioInscricao } from '@/payload-types'
import { filiacaoDaConta } from '@/lib/filiacao/consultas'
import { idDoRelacionamento } from '@/lib/filiacao/pessoas'
import { getPayloadClient } from '@/lib/payload'
import { clienteMercadoPago, siteEhPublico, urlDoSite } from './cliente'
import { pagoOnlineNoEvento } from './consultas'
import { referenciaDaAnuidade, referenciaDaInscricao, referenciaDaParcela } from './referencia'
import { inscricaoPodePagarOnline } from './regras'

export class CobrancaIndisponivel extends Error {}

/**
 * Parcelas no cartão ao pagar a anuidade de uma vez. Os juros do parcelamento
 * são do comprador (padrão do Mercado Pago): a federação recebe o valor cheio.
 * Para oferecer sem juros, ative "Parcelamento sem juros" na conta do Mercado
 * Pago — o código só define o máximo.
 */
export const MAX_PARCELAS_CARTAO_ANUIDADE = 3

type ItemCobranca = {
  descricao: string
  id: string
  titulo: string
  valor: number
}

/**
 * Cria a preferência do Checkout Pro e devolve o `init_point`.
 *
 * Valor, título e referência vêm sempre do banco — nada do navegador. A mesma
 * página recebe a volta (`?mp=sucesso|pendente|falha`), e ela confere o
 * pagamento no servidor antes de mostrar qualquer coisa.
 */
async function criarPreferencia(args: {
  atleta: Atleta
  item: ItemCobranca
  /** Máximo de parcelas no cartão (1 = à vista). Omitido: padrão do Mercado Pago. */
  parcelasCartao?: number
  referencia: string
  retorno: string
}): Promise<string> {
  const { atleta, item, parcelasCartao, referencia, retorno } = args
  const base = urlDoSite()
  const publico = siteEhPublico()
  const voltar = (situacao: string) => `${base}${retorno}?mp=${situacao}`

  const resultado = await new Preference(clienteMercadoPago()).create({
    body: {
      items: [
        {
          id: item.id,
          title: item.titulo,
          description: item.descricao,
          category_id: 'services',
          quantity: 1,
          unit_price: Number(item.valor.toFixed(2)),
          currency_id: 'BRL',
        },
      ],
      payer: { name: atleta.nome, email: atleta.email },
      ...(parcelasCartao
        ? { payment_methods: { installments: Math.max(1, Math.trunc(parcelasCartao)) } }
        : {}),
      external_reference: referencia,
      statement_descriptor: 'FELPMA',
      back_urls: {
        success: voltar('sucesso'),
        pending: voltar('pendente'),
        failure: voltar('falha'),
      },
      // auto_return só com site HTTPS público (o Mercado Pago recusa volta local).
      ...(publico ? { auto_return: 'approved' } : {}),
      // Webhook só chega em endereço público; no ambiente local a volta concilia.
      ...(publico ? { notification_url: `${base}/webhooks/mercadopago` } : {}),
    },
  })

  // Sempre init_point: o Mercado Pago não tem mais ambiente sandbox.
  if (!resultado.init_point) throw new Error('Preferência sem init_point.')
  return resultado.init_point
}

/** Cobrança de uma parcela pendente da filiação que a conta acompanha. */
export async function cobrarParcela(args: {
  atleta: Atleta
  filiacaoId: number
  parcelaId: number
}): Promise<string> {
  const { atleta, filiacaoId, parcelaId } = args
  const filiacao = await filiacaoDaConta(atleta, filiacaoId)
  if (!filiacao) throw new CobrancaIndisponivel('Filiação não encontrada.')

  const payload = await getPayloadClient()
  const parcela = await payload
    .findByID({ collection: 'parcelas-filiacao', id: parcelaId, depth: 0, overrideAccess: true })
    .catch(() => null)

  if (!parcela || idDoRelacionamento(parcela.filiacao) !== filiacao.id) {
    throw new CobrancaIndisponivel('Parcela não encontrada.')
  }
  if (parcela.status !== 'pendente') throw new CobrancaIndisponivel('Esta parcela já foi paga.')
  const valor = Number(parcela.valor ?? 0)
  if (!(valor > 0)) throw new CobrancaIndisponivel('Esta parcela não tem valor a pagar.')

  return criarPreferencia({
    atleta,
    item: {
      id: `parcela-${parcela.id}`,
      titulo: `Filiação FELPMA ${filiacao.temporada} — parcela ${parcela.numero}`,
      descricao: parcela.rotulo ?? `Parcela ${parcela.numero} da filiação`,
      valor,
    },
    // A parcela já é o parcelamento (no Pix): aqui o pagamento é à vista.
    parcelasCartao: 1,
    referencia: referenciaDaParcela(parcela.id),
    retorno: `/area/filiacao/${filiacao.id}`,
  })
}

/**
 * Cobrança da anuidade de uma vez: soma as parcelas ainda pendentes e deixa o
 * atleta parcelar no cartão (até {@link MAX_PARCELAS_CARTAO_ANUIDADE}x) dentro
 * do Mercado Pago. Vale para qualquer filiação com valor; se parte já foi paga
 * no Pix, cobra só o saldo.
 */
export async function cobrarAnuidade(args: {
  atleta: Atleta
  filiacaoId: number
}): Promise<string> {
  const { atleta, filiacaoId } = args
  const filiacao = await filiacaoDaConta(atleta, filiacaoId)
  if (!filiacao) throw new CobrancaIndisponivel('Filiação não encontrada.')

  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'parcelas-filiacao',
    where: {
      and: [{ filiacao: { equals: filiacao.id } }, { status: { equals: 'pendente' } }],
    },
    sort: 'numero',
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })
  const pendentes = docs.filter((parcela) => Number(parcela.valor ?? 0) > 0)
  if (pendentes.length === 0) throw new CobrancaIndisponivel('Não há parcelas a pagar.')

  const totalCentavos = pendentes.reduce(
    (soma, parcela) => soma + Math.round(Number(parcela.valor) * 100),
    0,
  )
  const todas = await payload.count({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacao.id } },
    overrideAccess: true,
  })
  const saldo = pendentes.length < todas.totalDocs

  return criarPreferencia({
    atleta,
    item: {
      id: `anuidade-${filiacao.id}`,
      titulo: `Filiação FELPMA ${filiacao.temporada} — ${saldo ? 'saldo da anuidade' : 'anuidade'}`,
      descricao: saldo
        ? `Parcelas pendentes: ${pendentes.map((parcela) => parcela.numero).join(', ')}`
        : (filiacao.rotulo ?? 'Anuidade da filiação'),
      valor: totalCentavos / 100,
    },
    parcelasCartao: MAX_PARCELAS_CARTAO_ANUIDADE,
    referencia: referenciaDaAnuidade(
      filiacao.id,
      pendentes.map((parcela) => parcela.id),
    ),
    retorno: `/area/filiacao/${filiacao.id}`,
  })
}

/** Cobrança da taxa da competição (uma por conta e evento). */
export async function cobrarInscricao(args: {
  atleta: Atleta
  protocolo: string
}): Promise<string> {
  const { atleta, protocolo } = args
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'inscricoes',
    where: { and: [{ protocolo: { equals: protocolo } }, { atleta: { equals: atleta.id } }] },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const inscricao = docs[0]
  if (!inscricao) throw new CobrancaIndisponivel('Inscrição não encontrada.')

  const evento = typeof inscricao.evento === 'object' ? (inscricao.evento as Competicao) : null
  const formulario =
    typeof inscricao.formulario === 'object' ? (inscricao.formulario as FormularioInscricao) : null
  if (!evento) throw new CobrancaIndisponivel('Competição não encontrada.')

  const jaPagoOnline = await pagoOnlineNoEvento(atleta.id, evento.id)
  if (!inscricaoPodePagarOnline({ evento, formulario, inscricao, jaPagoOnline })) {
    throw new CobrancaIndisponivel('Esta inscrição não tem taxa a pagar pelo Mercado Pago.')
  }

  return criarPreferencia({
    atleta,
    item: {
      id: `inscricao-${evento.id}`,
      titulo: `Inscrição — ${evento.nome}`.slice(0, 250),
      descricao: 'Taxa de inscrição (vale para todas as suas inscrições nesta competição)',
      valor: Number(evento.valorInscricao ?? 0),
    },
    referencia: referenciaDaInscricao(atleta.id, evento.id),
    retorno: `/area/inscricoes/${encodeURIComponent(inscricao.protocolo)}`,
  })
}
