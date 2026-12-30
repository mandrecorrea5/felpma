import type { Payload, PayloadRequest } from 'payload'
import type { ConfigFiliacao, Filiacao } from '@/payload-types'
import { MAX_PARCELAS, permiteParcelamento } from './constantes'
import { gerarPixCopiaECola, txidDaParcela } from './pix'

/**
 * Divide um valor em N parcelas de centavos exatos.
 *
 * O resto (um centavo por parcela) vai para as primeiras parcelas. Ex.: 200,00
 * em 3x vira 66,67 + 66,67 + 66,66. A soma sempre bate com o total.
 */
export const dividirEmParcelas = (total: number, quantidade: number): number[] => {
  const n = Math.min(MAX_PARCELAS, Math.max(1, Math.trunc(quantidade)))
  const totalCentavos = Math.round(Number(total) * 100)
  const base = Math.floor(totalCentavos / n)
  const resto = totalCentavos - base * n
  return Array.from(
    { length: n },
    (_, indice) => (base + (indice < resto ? 1 : 0)) / 100,
  )
}

const formatadorData = new Intl.DateTimeFormat('en-CA', {
  day: '2-digit',
  month: '2-digit',
  timeZone: 'America/Fortaleza',
  year: 'numeric',
})

const partesDaDataLocal = (valor: Date | string): { ano: number; dia: number; mes: number } => {
  const data = valor instanceof Date ? valor : new Date(valor)
  const base = Number.isNaN(data.getTime()) ? new Date() : data
  const partes = formatadorData.formatToParts(base)
  const ler = (tipo: 'day' | 'month' | 'year'): number =>
    Number(partes.find((parte) => parte.type === tipo)?.value ?? 0)
  return { ano: ler('year'), dia: ler('day'), mes: ler('month') }
}

const formatarData = (ano: number, mes: number, dia: number): string =>
  `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}T12:00:00-03:00`

/**
 * Vencimentos mensais a partir da data da solicitação (a 1ª vence no dia do
 * pedido; a 2ª no mesmo dia do mês seguinte, com ajuste para meses curtos).
 */
export const datasDeVencimento = (
  inicio: Date | null | string | undefined,
  quantidade: number,
): string[] => {
  const n = Math.min(MAX_PARCELAS, Math.max(1, Math.trunc(quantidade)))
  const { ano, dia, mes } = partesDaDataLocal(inicio ?? new Date())

  return Array.from({ length: n }, (_, indice) => {
    const alvo = new Date(Date.UTC(ano, mes - 1 + indice, 1))
    const anoAlvo = alvo.getUTCFullYear()
    const mesAlvo = alvo.getUTCMonth() + 1
    const ultimoDia = new Date(Date.UTC(anoAlvo, mesAlvo, 0)).getUTCDate()
    return formatarData(anoAlvo, mesAlvo, Math.min(dia, ultimoDia))
  })
}

/**
 * Quantidade efetiva de parcelas: 1 a 3 apenas para Atleta (regular) e
 * Treinador. Atleta Social, clube, árbitro e qualquer outro tipo ficam em 1x
 * (ou sem pagamento, no caso de isento/valor zero).
 */
export const quantidadeParcelasPermitida = (
  tipo: null | string | undefined,
  quantidade: null | number | undefined,
): number => {
  const n = Number.isFinite(Number(quantidade)) ? Math.trunc(Number(quantidade)) : 1
  if (!permiteParcelamento(tipo)) return 1
  return Math.min(MAX_PARCELAS, Math.max(1, n))
}

export const rotuloDaParcela = (
  rotuloFiliacao: null | string | undefined,
  numero: number,
): string => `Parcela ${numero} · ${rotuloFiliacao ?? 'Filiação'}`

/**
 * Gera as parcelas de uma filiação paga que ainda não tem nenhuma.
 *
 * A secretaria/admin pode depois ajustar vencimento, valor, status e
 * observações pela coleção Parcelas de filiação. A geração é idempotente.
 */
export async function gerarParcelasDaFiliacao(args: {
  filiacao: Filiacao
  payload: Payload
  req?: PayloadRequest
}): Promise<number> {
  const { filiacao, payload, req } = args

  if (filiacao.tipo === 'arbitro' || Number(filiacao.valor ?? 0) <= 0) return 0

  const { totalDocs } = await payload.count({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacao.id } },
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  if (totalDocs > 0) return 0

  const quantidade = quantidadeParcelasPermitida(
    filiacao.tipo,
    filiacao.quantidadeParcelas ?? 1,
  )
  const valores = dividirEmParcelas(Number(filiacao.valor), quantidade)
  const vencimentos = datasDeVencimento(
    filiacao.solicitadaEm ?? new Date().toISOString(),
    quantidade,
  )

  let config: ConfigFiliacao | null = null
  try {
    config = await payload.findGlobal({
      slug: 'config-filiacao',
      depth: 0,
      overrideAccess: true,
      ...(req ? { req } : {}),
    })
  } catch {
    config = null
  }

  let criadas = 0
  for (let indice = 0; indice < quantidade; indice++) {
    const numero = indice + 1
    const valor = valores[indice] ?? 0
    const pix = config?.pixChave
      ? gerarPixCopiaECola({
          chave: config.pixChave,
          cidade: config.pixCidade,
          descricao: `Filiacao FELPMA ${filiacao.temporada} - parcela ${numero}/${quantidade}`,
          nome: config.pixNomeRecebedor,
          txid: txidDaParcela({
            id: filiacao.id,
            numero,
            temporada: filiacao.temporada,
            tipo: filiacao.tipo,
          }),
          valor,
        })
      : null

    await payload.create({
      collection: 'parcelas-filiacao',
      overrideAccess: true,
      context: { gerandoParcelas: true },
      ...(req ? { req } : {}),
      data: {
        filiacao: filiacao.id,
        numero,
        valor,
        vencimento: vencimentos[indice] ?? vencimentos[0],
        status: 'pendente',
        pixCopiaECola: pix,
        rotulo: rotuloDaParcela(filiacao.rotulo, numero),
      },
    })
    criadas++
  }

  await sincronizarFiliacaoComParcelas({ filiacaoId: filiacao.id, payload, req })
  return criadas
}

/**
 * Recalcula o pagamento da filiação a partir das parcelas.
 *
 * - pagamento vira `pago` somente quando todas as parcelas estão `pago`;
 * - se uma filiação `ativa` tiver a última parcela desmarcada (correção da
 *   secretaria), ela volta para `em-analise` — nunca fica ativa com parcela em
 *   aberto;
 * - `quantidadeParcelas` acompanha a quantidade real de parcelas.
 */
export async function sincronizarFiliacaoComParcelas(args: {
  filiacaoId: number
  payload: Payload
  req?: PayloadRequest
}): Promise<void> {
  const { filiacaoId, payload, req } = args
  const filiacao = (await payload.findByID({
    collection: 'filiacoes',
    id: filiacaoId,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })) as Filiacao | null

  if (!filiacao) return
  if (filiacao.tipo === 'arbitro' || Number(filiacao.valor ?? 0) <= 0) return

  const { docs: parcelas } = await payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacaoId } },
    limit: 20,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })

  const quantidade = Math.max(1, parcelas.length)
  const todasPagas =
    parcelas.length > 0 && parcelas.every((parcela) => parcela.status === 'pago')
  const pagamento = todasPagas ? 'pago' : 'pendente'

  const patch: Record<string, unknown> = {}
  if (Number(filiacao.quantidadeParcelas ?? 1) !== quantidade) {
    patch.quantidadeParcelas = quantidade
  }

  // O valor total acompanha a soma das parcelas (a secretaria pode ajustar um
  // valor em Parcelas de filiação; o total da filiação é atualizado junto).
  const totalParcelas =
    Math.round(
      parcelas.reduce((soma, parcela) => soma + Number(parcela.valor ?? 0), 0) * 100,
    ) / 100
  if (
    parcelas.length > 0 &&
    Math.round(Number(filiacao.valor ?? 0) * 100) !== Math.round(totalParcelas * 100)
  ) {
    patch.valor = totalParcelas
  }

  if (filiacao.pagamento !== pagamento) patch.pagamento = pagamento
  if (filiacao.status === 'ativa' && !todasPagas) patch.status = 'em-analise'

  if (Object.keys(patch).length === 0) return

  await payload.update({
    collection: 'filiacoes',
    id: filiacaoId,
    data: patch,
    overrideAccess: true,
    context: { sincronizandoParcelas: true },
    ...(req ? { req } : {}),
  })
}
