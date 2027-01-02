import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { mercadoPagoConfigurado, urlDoSite } from '@/lib/mercadopago/cliente'
import { CobrancaIndisponivel, cobrarAnuidade } from '@/lib/mercadopago/cobranca'
import { limitar } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

// Atrás do proxy, request.nextUrl.origin é o endereço interno do container
// (0.0.0.0:3000); o endereço público vem de NEXT_PUBLIC_SERVER_URL.
const voltar = (_request: NextRequest, caminho: string) =>
  Response.redirect(new URL(caminho, urlDoSite()), 303)

/**
 * "Pagar a anuidade no cartão": cobra de uma vez as parcelas pendentes, com
 * parcelamento no cartão dentro do Mercado Pago. O valor vem do banco.
 */
export async function POST(request: NextRequest, { params }: Props) {
  const { id } = await params
  const filiacaoId = Number(id)
  const pagina = `/area/filiacao/${id}`
  if (!Number.isInteger(filiacaoId) || filiacaoId <= 0) {
    return new Response('Filiação não encontrada.', { status: 404 })
  }

  const atleta = await atletaAtual()
  if (!atleta) return voltar(request, `/area/entrar?retorno=${encodeURIComponent(pagina)}`)

  if (!mercadoPagoConfigurado()) return voltar(request, `${pagina}?mp=indisponivel`)
  if (!limitar(`mp-anuidade:${atleta.id}`, 20, 10 * 60 * 1000)) {
    return voltar(request, `${pagina}?mp=limite`)
  }

  try {
    const initPoint = await cobrarAnuidade({ atleta, filiacaoId })
    return Response.redirect(initPoint, 303)
  } catch (erro) {
    if (!(erro instanceof CobrancaIndisponivel)) {
      console.error('[mercadopago] falha ao criar preferência da anuidade', erro)
    }
    return voltar(request, `${pagina}?mp=erro`)
  }
}
