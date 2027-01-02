/**
 * `external_reference` das cobranças do Mercado Pago.
 *
 * É a âncora da conciliação: o webhook só recebe o id do pagamento, e a
 * referência diz a que parcela ou a que (conta, competição) ele pertence.
 * Módulo puro (sem `server-only`) para poder ser testado isoladamente.
 *
 * - `parcela:{parcelaId}` — uma parcela, à vista (o "parcelamento no Pix").
 * - `filiacao:{filiacaoId}:{parcelaId-parcelaId-…}` — a anuidade (as parcelas
 *   pendentes no momento da cobrança) de uma vez, parcelável no cartão. Os ids
 *   ficam na referência para a conciliação quitar exatamente o que foi cobrado.
 * - `inscricao:{atletaId}:{eventoId}` — a taxa é do atleta na competição, como o
 *   comprovante: uma cobrança vale por todas as inscrições dele naquele evento.
 */
export type Referencia =
  | { parcelaId: number; tipo: 'parcela-filiacao' }
  | { filiacaoId: number; parcelaIds: number[]; tipo: 'anuidade-filiacao' }
  | { atletaId: number; eventoId: number; tipo: 'inscricao' }

const inteiroPositivo = (valor: string | undefined): null | number => {
  if (!valor || !/^\d+$/.test(valor)) return null
  const numero = Number(valor)
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null
}

export const referenciaDaParcela = (parcelaId: number): string => `parcela:${parcelaId}`

export const referenciaDaAnuidade = (filiacaoId: number, parcelaIds: number[]): string =>
  `filiacao:${filiacaoId}:${[...parcelaIds].sort((a, b) => a - b).join('-')}`

export const referenciaDaInscricao = (atletaId: number, eventoId: number): string =>
  `inscricao:${atletaId}:${eventoId}`

export const lerReferencia = (texto: null | string | undefined): null | Referencia => {
  const partes = (texto ?? '').trim().split(':')
  if (partes[0] === 'parcela' && partes.length === 2) {
    const parcelaId = inteiroPositivo(partes[1])
    return parcelaId ? { parcelaId, tipo: 'parcela-filiacao' } : null
  }
  if (partes[0] === 'filiacao' && partes.length === 3) {
    const filiacaoId = inteiroPositivo(partes[1])
    const parcelaIds = (partes[2] ?? '').split('-').map(inteiroPositivo)
    if (!filiacaoId || parcelaIds.length === 0 || parcelaIds.length > 12) return null
    if (parcelaIds.some((id) => id === null)) return null
    const ids = parcelaIds as number[]
    if (new Set(ids).size !== ids.length) return null
    return { filiacaoId, parcelaIds: ids, tipo: 'anuidade-filiacao' }
  }
  if (partes[0] === 'inscricao' && partes.length === 3) {
    const atletaId = inteiroPositivo(partes[1])
    const eventoId = inteiroPositivo(partes[2])
    return atletaId && eventoId ? { atletaId, eventoId, tipo: 'inscricao' } : null
  }
  return null
}

/** Centavos exatos: evita comparar 66.67 com 66.66999999. */
export const centavos = (valor: null | number | undefined): number =>
  Math.round(Number(valor ?? 0) * 100)
