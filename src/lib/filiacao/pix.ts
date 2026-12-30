/**
 * Pix Copia e Cola (BR Code / EMV QR) — sem gateway, sem API do banco.
 *
 * O QR é estático: a chave, o valor e uma referência (txid) viajam no próprio
 * código. Quem paga escaneia no app do banco; a federação confere o
 * comprovante enviado pela área. O txid é a referência que aparece no extrato
 * e liga o pagamento à filiação.
 */

import { CODIGO_TIPO_FILIACAO, type TipoFiliacao } from './constantes'

const PREFIXO_PIX = 'br.gov.bcb.pix'

const campo = (id: string, valor: string): string => `${id}${String(valor.length).padStart(2, '0')}${valor}`

/** Remove acentos e caracteres que o BR Code não aceita, mantendo o texto legível. */
const limpar = (valor: null | string | undefined, max: number): string =>
  (valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
    .slice(0, max)

const limparTxid = (valor: null | string | undefined): string =>
  (valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 25)

/** CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF), como o BR Code exige. */
export const crc16 = (texto: string): string => {
  let crc = 0xffff
  for (const byte of Buffer.from(texto, 'utf8')) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export type PixCopiaEColaArgs = {
  chave?: null | string
  cidade?: null | string
  descricao?: null | string
  nome?: null | string
  txid?: null | string
  valor?: null | number
}

/**
 * Monta o BR Code. Devolve `null` quando não há chave configurada: a área
 * mostra a mensagem "Pix ainda não configurado" em vez de um QR inválido.
 */
export const gerarPixCopiaECola = (args: PixCopiaEColaArgs): null | string => {
  const chave = (args.chave ?? '').trim()
  if (!chave) return null

  const nome = limpar(args.nome, 25) || 'FELPMA'
  const cidade = limpar(args.cidade, 15) || 'SAO LUIS'
  const descricao = limpar(args.descricao, 72)
  const txid = limparTxid(args.txid)

  const valor = Number(args.valor ?? 0)
  const temValor = Number.isFinite(valor) && valor > 0

  const conta =
    campo('00', PREFIXO_PIX) +
    campo('01', chave) +
    (descricao ? campo('02', descricao) : '')

  const adicional = txid ? campo('05', txid) : ''

  const payload =
    campo('00', '01') +
    campo('01', '12') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    (temValor ? campo('54', valor.toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cidade) +
    (adicional ? campo('62', adicional) : '') +
    '6304'

  return `${payload}${crc16(payload)}`
}

/** Referência curta e única para o extrato: temporada + tipo + id da filiação. */
export const txidDaFiliacao = (args: {
  id: number | string
  temporada: number
  tipo: string
}): string => {
  const codigo = CODIGO_TIPO_FILIACAO[args.tipo as TipoFiliacao] ?? 'FIL'
  return `FELPMA${args.temporada}${codigo}${String(args.id).padStart(6, '0')}`.slice(0, 25)
}

/**
 * Txid de uma parcela: o txid da filiação + P{n} (ex.: ...ATL000123P2).
 * É o que permite a secretaria identificar no extrato qual parcela foi paga.
 */
export const txidDaParcela = (args: {
  id: number | string
  numero: number
  temporada: number
  tipo: string
}): string => `${txidDaFiliacao(args)}P${args.numero}`.slice(0, 25)
