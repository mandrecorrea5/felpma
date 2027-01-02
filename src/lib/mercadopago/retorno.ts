import 'server-only'
import type { SituacaoRetornoMP } from '@/components/PagarComMercadoPago'
import { mercadoPagoConfigurado } from './cliente'
import { conciliarPagamento } from './conciliacao'
import type { Referencia } from './referencia'

type Params = { mp?: string; payment_id?: string; collection_id?: string }

/**
 * Trata a volta do Checkout Pro na página de origem.
 *
 * Os parâmetros da URL (`status`, `collection_status`) não são confiáveis: o
 * `payment_id` é conferido na API e conciliado — é isso que dá baixa mesmo em
 * localhost, onde o webhook não chega. O aviso só é mostrado quando o
 * pagamento pertence à cobrança desta página (`pertence`).
 */
export async function tratarRetornoMercadoPago(
  params: Params,
  pertence: (referencia: Referencia) => boolean,
): Promise<null | SituacaoRetornoMP> {
  const mp = params.mp
  if (!mp) return null
  if (mp === 'erro' || mp === 'indisponivel' || mp === 'limite') return mp

  const paymentId = params.payment_id ?? params.collection_id
  if (!paymentId || paymentId === 'null' || !mercadoPagoConfigurado()) {
    // Voltou sem pagamento (desistiu no checkout).
    return mp === 'falha' ? 'recusado' : null
  }

  try {
    const resultado = await conciliarPagamento(paymentId)
    if (!resultado || !pertence(resultado.referencia)) return null
    if (resultado.status === 'approved') return resultado.valorConfere ? 'aprovado' : 'pendente'
    if (['pending', 'in_process', 'authorized', 'in_mediation'].includes(resultado.status)) {
      return 'pendente'
    }
    return 'recusado'
  } catch (erro) {
    console.error('[mercadopago] falha ao conferir a volta do checkout', erro)
    return mp === 'sucesso' ? 'pendente' : null
  }
}
