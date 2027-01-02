import 'server-only'
import { Payment } from 'mercadopago'
import type { PagamentoMercadoPago } from '@/payload-types'
import { idDoRelacionamento } from '@/lib/filiacao/pessoas'
import { getPayloadClient } from '@/lib/payload'
import { clienteMercadoPago } from './cliente'
import { centavos, lerReferencia, type Referencia } from './referencia'

type StatusPagamento = PagamentoMercadoPago['status']

const STATUS_CONHECIDOS: readonly StatusPagamento[] = [
  'approved',
  'pending',
  'in_process',
  'authorized',
  'in_mediation',
  'rejected',
  'cancelled',
  'refunded',
  'charged_back',
]

const METODOS: Record<string, string> = {
  account_money: 'Saldo Mercado Pago',
  bank_transfer: 'Pix',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  prepaid_card: 'Cartão pré-pago',
  ticket: 'Boleto',
}

export type ResultadoConciliacao = {
  referencia: Referencia
  status: StatusPagamento
  valorConfere: boolean
}

/**
 * Concilia um pagamento do Mercado Pago com o banco.
 *
 * Fonte da verdade é sempre `GET /v1/payments/{id}` com o nosso Access Token —
 * nunca o corpo do webhook nem os parâmetros da URL de volta. Idempotente: o
 * mesmo pagamento pode chegar várias vezes (webhook repetido, volta do
 * checkout), e só a primeira aprovação quita a parcela.
 *
 * Pagamento aprovado com valor ou moeda diferentes do cobrado fica registrado
 * (para a secretaria ver) mas não quita nada.
 */
export async function conciliarPagamento(
  paymentId: number | string,
): Promise<null | ResultadoConciliacao> {
  const id = String(paymentId).trim()
  if (!/^\d+$/.test(id)) return null

  const pagamento = await new Payment(clienteMercadoPago()).get({ id })
  const referencia = lerReferencia(pagamento.external_reference)
  // Pagamento de outra origem (não criado por este site): ignora.
  if (!referencia) return null

  const status = (STATUS_CONHECIDOS as readonly string[]).includes(pagamento.status ?? '')
    ? (pagamento.status as StatusPagamento)
    : 'pending'
  const payload = await getPayloadClient()

  let esperado = 0
  let descricao = ''
  let vinculo: Partial<PagamentoMercadoPago> = {}
  // Anuidade: parcelas que já estavam pagas (por outro meio) quando este
  // pagamento chegou — a secretaria precisa avaliar estorno da diferença.
  let jaPagas: number[] = []

  if (referencia.tipo === 'parcela-filiacao') {
    const parcela = await payload
      .findByID({
        collection: 'parcelas-filiacao',
        id: referencia.parcelaId,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)
    if (!parcela) return null
    esperado = centavos(parcela.valor)
    descricao = parcela.rotulo ?? `Parcela ${parcela.numero}`
    vinculo = { filiacao: idDoRelacionamento(parcela.filiacao), parcela: parcela.id }
  } else if (referencia.tipo === 'anuidade-filiacao') {
    const { docs: parcelas } = await payload.find({
      collection: 'parcelas-filiacao',
      where: { id: { in: referencia.parcelaIds } },
      limit: referencia.parcelaIds.length,
      depth: 0,
      overrideAccess: true,
    })
    // Todas as parcelas cobradas precisam existir e ser desta filiação.
    if (
      parcelas.length !== referencia.parcelaIds.length ||
      parcelas.some((parcela) => idDoRelacionamento(parcela.filiacao) !== referencia.filiacaoId)
    ) {
      return null
    }
    esperado = parcelas.reduce((soma, parcela) => soma + centavos(parcela.valor), 0)
    jaPagas = parcelas.filter((parcela) => parcela.status === 'pago').map((p) => p.numero)
    const numeros = parcelas.map((parcela) => parcela.numero).sort((a, b) => a - b)
    descricao = `Anuidade da filiação ${referencia.filiacaoId} — parcelas ${numeros.join(', ')}`
    vinculo = { filiacao: referencia.filiacaoId }
  } else {
    const evento = await payload
      .findByID({
        collection: 'competicoes',
        id: referencia.eventoId,
        depth: 0,
        overrideAccess: true,
        select: { nome: true, valorInscricao: true },
      })
      .catch(() => null)
    if (!evento) return null
    esperado = centavos(evento.valorInscricao)
    descricao = `Inscrição — ${evento.nome}`
    vinculo = { atleta: referencia.atletaId, evento: referencia.eventoId }
  }

  const valorConfere =
    pagamento.currency_id === 'BRL' &&
    esperado > 0 &&
    centavos(pagamento.transaction_amount) >= esperado

  const metodoBase =
    pagamento.payment_method_id === 'pix'
      ? 'Pix'
      : (METODOS[pagamento.payment_type_id ?? ''] ?? pagamento.payment_type_id ?? null)
  const metodo =
    metodoBase && pagamento.payment_type_id === 'credit_card' && (pagamento.installments ?? 1) > 1
      ? `${metodoBase} (${pagamento.installments}x)`
      : metodoBase

  const dados = {
    descricao: descricao.slice(0, 250),
    paymentId: id,
    externalReference: pagamento.external_reference ?? '',
    tipo: referencia.tipo,
    status,
    // Aprovado com valor ou moeda divergentes fica registrado, mas não quita nada.
    quitou: status === 'approved' && valorConfere,
    statusDetalhe:
      status === 'approved' && !valorConfere
        ? `valor divergente: pago ${pagamento.transaction_amount} ${pagamento.currency_id}`
        : status === 'approved' && jaPagas.length > 0
          ? `parcela(s) ${jaPagas.join(', ')} já estavam pagas por outro meio — avaliar estorno`
          : (pagamento.status_detail ?? null),
    valor: pagamento.transaction_amount ?? null,
    metodo,
    aprovadoEm: pagamento.date_approved ?? null,
    ...vinculo,
  }

  const existente = await payload.find({
    collection: 'pagamentos-mercadopago',
    where: { paymentId: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existente.docs[0]) {
    await payload.update({
      collection: 'pagamentos-mercadopago',
      id: existente.docs[0].id,
      data: dados,
      overrideAccess: true,
    })
  } else {
    try {
      await payload.create({ collection: 'pagamentos-mercadopago', data: dados, overrideAccess: true })
    } catch (erro) {
      // Webhook e volta do checkout ao mesmo tempo: o índice único decide.
      const corrida = await payload.find({
        collection: 'pagamentos-mercadopago',
        where: { paymentId: { equals: id } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (!corrida.docs[0]) throw erro
      await payload.update({
        collection: 'pagamentos-mercadopago',
        id: corrida.docs[0].id,
        data: dados,
        overrideAccess: true,
      })
    }
  }

  if (status === 'approved' && valorConfere && referencia.tipo === 'parcela-filiacao') {
    await quitarParcela(referencia.parcelaId, id, pagamento.date_approved ?? null, metodo)
  }
  if (status === 'approved' && valorConfere && referencia.tipo === 'anuidade-filiacao') {
    for (const parcelaId of referencia.parcelaIds) {
      await quitarParcela(parcelaId, id, pagamento.date_approved ?? null, metodo)
    }
  }
  // Inscrição: a pendência é derivada dos pagamentos aprovados (ver
  // `eventosPagosOnline`), então não há o que atualizar aqui.

  return { referencia, status, valorConfere }
}

async function quitarParcela(
  parcelaId: number,
  paymentId: string,
  aprovadoEm: null | string,
  metodo: null | string,
): Promise<void> {
  const payload = await getPayloadClient()
  const parcela = await payload.findByID({
    collection: 'parcelas-filiacao',
    id: parcelaId,
    depth: 0,
    overrideAccess: true,
  })
  // Já paga (por este ou outro meio): não reescreve data nem observação.
  if (!parcela || parcela.status === 'pago' || !idDoRelacionamento(parcela.filiacao)) return

  const nota = `Pago via Mercado Pago${metodo ? ` (${metodo})` : ''} — pagamento ${paymentId}.`
  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcela.id,
    data: {
      status: 'pago',
      pagoEm: aprovadoEm ?? new Date().toISOString(),
      observacoes: parcela.observacoes?.trim() ? `${parcela.observacoes.trim()}\n${nota}` : nota,
    },
    overrideAccess: true,
  })
}
