import type { NextRequest } from 'next/server'
import { mercadoPagoConfigurado } from '@/lib/mercadopago/cliente'
import { assinaturaValida } from '@/lib/mercadopago/assinatura'
import { conciliarPagamento } from '@/lib/mercadopago/conciliacao'

export const dynamic = 'force-dynamic'

/**
 * Webhook do Mercado Pago (tópico `payment`).
 *
 * 1. Valida `x-signature` (HMAC-SHA256) antes de qualquer coisa.
 * 2. Concilia consultando a API (o corpo da notificação não é confiável).
 * 3. Responde 200 quando deu certo; 500 em falha temporária para o Mercado
 *    Pago reenviar. A conciliação é idempotente, então reenvio não duplica nada.
 *
 * A conciliação roda antes da resposta (e não num `after`) de propósito: se
 * ela falhasse depois do 200, a notificação se perderia e a parcela ficaria
 * pendente. Ela faz uma consulta à API e poucas gravações — bem abaixo do
 * tempo limite do Mercado Pago.
 */
export async function POST(request: NextRequest) {
  const segredo = process.env.MP_WEBHOOK_SECRET?.trim() ?? ''
  if (!segredo || !mercadoPagoConfigurado()) {
    console.error('[mercadopago] webhook recebido sem MP_WEBHOOK_SECRET/MP_ACCESS_TOKEN')
    return new Response(null, { status: 503 })
  }

  const corpo = (await request.json().catch(() => null)) as {
    action?: string
    data?: { id?: number | string }
    type?: string
  } | null

  const query = request.nextUrl.searchParams
  const dataId = query.get('data.id') ?? (corpo?.data?.id != null ? String(corpo.data.id) : null)
  const tipo = query.get('type') ?? corpo?.type ?? null

  const valida = assinaturaValida({
    dataId,
    requestId: request.headers.get('x-request-id'),
    segredo,
    xSignature: request.headers.get('x-signature'),
  })
  if (!valida) return new Response(null, { status: 401 })

  // Checkout Pro também avisa `merchant_order`; o pagamento chega no `payment`.
  if (tipo !== 'payment' || !dataId) return new Response(null, { status: 200 })

  try {
    const resultado = await conciliarPagamento(dataId)
    console.info(
      `[mercadopago] webhook payment=${dataId} status=${resultado?.status ?? 'ignorado'}`,
    )
    return new Response(null, { status: 200 })
  } catch (erro) {
    console.error(`[mercadopago] falha ao conciliar payment=${dataId}`, erro)
    return new Response(null, { status: 500 })
  }
}
