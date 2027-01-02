import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Valida o cabeçalho `x-signature` do webhook do Mercado Pago.
 *
 * Manifesto assinado (HMAC-SHA256 com a "assinatura secreta" do painel):
 * `id:{data.id};request-id:{x-request-id};ts:{ts};` — o `data.id` vem da query
 * string e, quando alfanumérico, em minúsculas. Comparação em tempo constante.
 * Módulo puro para poder ser testado sem o servidor.
 */
export const assinaturaValida = (args: {
  dataId: null | string
  requestId: null | string
  segredo: string
  xSignature: null | string
}): boolean => {
  const { dataId, requestId, segredo, xSignature } = args
  if (!segredo || !dataId || !requestId || !xSignature) return false

  const partes = Object.fromEntries(
    xSignature.split(',').map((parte) => {
      const [chave, ...resto] = parte.split('=')
      return [chave?.trim() ?? '', resto.join('=').trim()]
    }),
  )
  const ts = partes.ts
  const v1 = partes.v1
  if (!ts || !v1 || !/^\d+$/.test(ts) || !/^[0-9a-f]+$/i.test(v1)) return false

  // Sem janela de tempo para o `ts`: reenvios legítimos do Mercado Pago podem
  // chegar horas depois, e um replay assinado é inofensivo — a conciliação é
  // idempotente e sempre consulta a API.

  const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId
  const manifesto = `id:${id};request-id:${requestId};ts:${ts};`
  const esperado = createHmac('sha256', segredo).update(manifesto).digest('hex')

  const a = Buffer.from(esperado, 'hex')
  const b = Buffer.from(v1, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
