import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Filiacao } from '@/payload-types'

/**
 * Token assinado de verificação da carteirinha.
 *
 * O QR não expõe um id sequencial "adivinhável": ele leva o id da filiação e
 * uma assinatura HMAC dos dados imutáveis do vínculo. A página pública só
 * confirma a filiação se a assinatura bater e o status atual estiver ativo.
 *
 * O segredo deve ficar estável entre deploys. Se `FILIACAO_VERIFICACAO_SECRET`
 * não existir, usamos o segredo geral do Payload como fallback.
 */

export type VinculoDoToken = Pick<
  Filiacao,
  'id' | 'numeroRegistro' | 'temporada' | 'tipo'
>

const segredo = (): string => {
  const valor = (
    process.env.FILIACAO_VERIFICACAO_SECRET ||
    process.env.PAYLOAD_SECRET ||
    ''
  ).trim()
  if (!valor) {
    throw new Error(
      'Defina FILIACAO_VERIFICACAO_SECRET (ou PAYLOAD_SECRET) para assinar a verificação da carteirinha.',
    )
  }
  return valor
}

export const siteUrl = (): string =>
  (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')

const assinatura = (vinculo: VinculoDoToken): string => {
  const mensagem = `${vinculo.id}:${vinculo.numeroRegistro ?? ''}:${vinculo.temporada}:${vinculo.tipo}`
  return createHmac('sha256', segredo()).update(mensagem).digest('base64url').slice(0, 32)
}

export const criarTokenVerificacao = (vinculo: VinculoDoToken): string => {
  if (!vinculo.numeroRegistro) {
    throw new Error('A filiação ainda não tem número de registro para gerar a verificação.')
  }
  return `${vinculo.id}.${assinatura(vinculo)}`
}

export const idDoTokenVerificacao = (token: string): null | number => {
  const partes = token.split('.')
  if (partes.length !== 2) return null
  const [id, sig] = partes
  if (!sig || !/^\d+$/.test(id)) return null
  const n = Number(id)
  if (!Number.isSafeInteger(n) || n <= 0) return null
  return n
}

export const tokenVerificacaoConfere = (
  vinculo: VinculoDoToken,
  token: string,
): boolean => {
  if (!vinculo.numeroRegistro) return false
  const partes = token.split('.')
  if (partes.length !== 2) return false
  const [id, recebida] = partes
  if (Number(id) !== vinculo.id || !recebida) return false

  const esperada = assinatura(vinculo)
  const a = Buffer.from(recebida)
  const b = Buffer.from(esperada)
  return a.length === b.length && timingSafeEqual(a, b)
}

export const urlVerificacaoDaFiliacao = (vinculo: VinculoDoToken): string =>
  `${siteUrl()}/verificar-filiacao/${criarTokenVerificacao(vinculo)}`
