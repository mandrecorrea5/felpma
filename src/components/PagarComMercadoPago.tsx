/**
 * Botão "Pagar com Mercado Pago" (Checkout Pro).
 *
 * Um formulário POST para a rota que cria a preferência no servidor e
 * redireciona para o checkout do Mercado Pago. Sem JavaScript, sem valor no
 * navegador: a rota lê o valor do banco.
 */
export function BotaoPagarComMercadoPago({
  acao,
  ajuda = 'Pix, cartão ou boleto. A confirmação é automática — não é preciso enviar comprovante.',
  contorno = false,
  pequeno = false,
  rotulo = 'Pagar com Mercado Pago',
}: {
  acao: string
  ajuda?: string
  /** Estilo secundário (quando há outro botão principal na tela). */
  contorno?: boolean
  pequeno?: boolean
  rotulo?: string
}) {
  return (
    <form action={acao} method="POST" style={{ margin: 0 }}>
      <button
        type="submit"
        data-mp-checkout-cta="checkout-pro"
        className={['btn', pequeno ? 'btn--sm' : '', contorno ? 'btn--contorno' : 'btn--azul']
          .filter(Boolean)
          .join(' ')}
      >
        {rotulo}
      </button>
      <small className="muted" style={{ display: 'block', fontSize: 13, marginTop: 6 }}>
        {ajuda}
      </small>
    </form>
  )
}

const AVISOS: Record<string, { classe: string; texto: string; titulo: string }> = {
  aprovado: {
    classe: 'alerta alerta--ok',
    titulo: 'Pagamento aprovado.',
    texto: 'O Mercado Pago confirmou o pagamento e ele já foi registrado aqui.',
  },
  pendente: {
    classe: 'alerta',
    titulo: 'Pagamento em processamento.',
    texto:
      'Boleto ou Pix ainda não compensados ficam assim. Assim que o Mercado Pago confirmar, a situação é atualizada sozinha.',
  },
  recusado: {
    classe: 'alerta alerta--erro',
    titulo: 'O pagamento não foi concluído.',
    texto: 'Nada foi cobrado. Você pode tentar de novo com outro meio de pagamento.',
  },
  erro: {
    classe: 'alerta alerta--erro',
    titulo: 'Não foi possível abrir o pagamento agora.',
    texto: 'Tente novamente em instantes ou use o Pix e envie o comprovante.',
  },
  indisponivel: {
    classe: 'alerta alerta--erro',
    titulo: 'Pagamento online indisponível.',
    texto: 'Use o Pix e envie o comprovante, ou fale com a federação.',
  },
  limite: {
    classe: 'alerta alerta--erro',
    titulo: 'Muitas tentativas em pouco tempo.',
    texto: 'Aguarde alguns minutos antes de tentar pagar novamente.',
  },
}

export type SituacaoRetornoMP = keyof typeof AVISOS

/** Aviso mostrado na volta do checkout (ou de uma falha ao abri-lo). */
export function AvisoMercadoPago({ situacao }: { situacao: null | SituacaoRetornoMP }) {
  const aviso = situacao ? AVISOS[situacao] : null
  if (!aviso) return null
  return (
    <div className={aviso.classe} role="status">
      <strong>{aviso.titulo}</strong> {aviso.texto}
    </div>
  )
}
