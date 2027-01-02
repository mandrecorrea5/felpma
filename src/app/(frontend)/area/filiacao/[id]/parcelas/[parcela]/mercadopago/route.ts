import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { mercadoPagoConfigurado, urlDoSite } from '@/lib/mercadopago/cliente'
import { CobrancaIndisponivel, cobrarParcela } from '@/lib/mercadopago/cobranca'
import { limitar } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string; parcela: string }> }

// Atrás do proxy, request.nextUrl.origin é o endereço interno do container
// (0.0.0.0:3000); o endereço público vem de NEXT_PUBLIC_SERVER_URL.
const voltar = (_request: NextRequest, caminho: string) =>
  Response.redirect(new URL(caminho, urlDoSite()), 303)

/**
 * "Pagar com Mercado Pago" de uma parcela: cria a preferência do Checkout Pro
 * e redireciona para o `init_point`. O valor vem da parcela no banco.
 */
export async function POST(request: NextRequest, { params }: Props) {
  const { id, parcela } = await params
  const filiacaoId = Number(id)
  const parcelaId = Number(parcela)
  const pagina = `/area/filiacao/${id}`
  if (!Number.isInteger(filiacaoId) || !Number.isInteger(parcelaId)) {
    return new Response('Parcela não encontrada.', { status: 404 })
  }

  const atleta = await atletaAtual()
  if (!atleta) return voltar(request, `/area/entrar?retorno=${encodeURIComponent(pagina)}`)

  if (!mercadoPagoConfigurado()) return voltar(request, `${pagina}?mp=indisponivel`)
  if (!limitar(`mp-parcela:${atleta.id}`, 20, 10 * 60 * 1000)) {
    return voltar(request, `${pagina}?mp=limite`)
  }

  try {
    const initPoint = await cobrarParcela({ atleta, filiacaoId, parcelaId })
    return Response.redirect(initPoint, 303)
  } catch (erro) {
    if (!(erro instanceof CobrancaIndisponivel)) {
      console.error('[mercadopago] falha ao criar preferência da parcela', erro)
    }
    return voltar(request, `${pagina}?mp=erro`)
  }
}
