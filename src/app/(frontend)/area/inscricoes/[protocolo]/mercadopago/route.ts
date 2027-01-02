import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { mercadoPagoConfigurado, urlDoSite } from '@/lib/mercadopago/cliente'
import { CobrancaIndisponivel, cobrarInscricao } from '@/lib/mercadopago/cobranca'
import { limitar } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ protocolo: string }> }

// Atrás do proxy, request.nextUrl.origin é o endereço interno do container
// (0.0.0.0:3000); o endereço público vem de NEXT_PUBLIC_SERVER_URL.
const voltar = (_request: NextRequest, caminho: string) =>
  Response.redirect(new URL(caminho, urlDoSite()), 303)

/**
 * "Pagar com Mercado Pago" da taxa da competição: cria a preferência do
 * Checkout Pro (uma taxa por conta e evento) e redireciona para o `init_point`.
 */
export async function POST(request: NextRequest, { params }: Props) {
  const { protocolo } = await params
  const pagina = `/area/inscricoes/${encodeURIComponent(protocolo)}`

  const atleta = await atletaAtual()
  if (!atleta) return voltar(request, `/area/entrar?retorno=${encodeURIComponent(pagina)}`)

  if (!mercadoPagoConfigurado()) return voltar(request, `${pagina}?mp=indisponivel`)
  if (!limitar(`mp-inscricao:${atleta.id}`, 20, 10 * 60 * 1000)) {
    return voltar(request, `${pagina}?mp=limite`)
  }

  try {
    const initPoint = await cobrarInscricao({ atleta, protocolo })
    return Response.redirect(initPoint, 303)
  } catch (erro) {
    if (!(erro instanceof CobrancaIndisponivel)) {
      console.error('[mercadopago] falha ao criar preferência da inscrição', erro)
    }
    return voltar(request, `${pagina}?mp=erro`)
  }
}
