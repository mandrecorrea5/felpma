import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { gerarComprovanteInscricao } from '@/lib/inscricoes/comprovante-inscricao'
import { dependenteIdDaInscricao, nomeDoInscrito } from '@/lib/inscricoes/inscrito'
import type { RespostaSnapshot } from '@/lib/inscricoes/validacao'
import { getConfiguracoes, getPayloadClient } from '@/lib/payload'
import { limitar } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ protocolo: string }> }

/**
 * Comprovante de inscrição em PDF, gerado sob demanda.
 *
 * O documento é da **aplicação** e pertence ao titular: exige sessão de atleta e
 * a consulta é filtrada pelo protocolo + dono — saber o protocolo não basta para
 * baixar o comprovante de outra pessoa. O mesmo PDF vai em anexo no e-mail de
 * confirmação.
 *
 * `?baixar=1` força o download; sem o parâmetro ele abre no navegador (visualizar).
 */
export async function GET(req: NextRequest, { params }: Props) {
  const { protocolo } = await params

  const atleta = await atletaAtual()
  if (!atleta) {
    return new Response('Entre na área do atleta para abrir o comprovante.', { status: 401 })
  }

  // O PDF é gerado a cada pedido (nada fica guardado em disco): um teto simples
  // evita que um laço aberto consuma CPU sem parar.
  if (!limitar(`comprovante-inscricao:${atleta.id}`, 40, 10 * 60 * 1000)) {
    return new Response('Muitos downloads em pouco tempo. Aguarde alguns minutos.', {
      status: 429,
    })
  }

  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'inscricoes',
    where: {
      and: [{ protocolo: { equals: protocolo } }, { atleta: { equals: atleta.id } }],
    },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })

  const inscricao = docs[0]
  if (!inscricao) return new Response('Inscrição não encontrada.', { status: 404 })

  const evento = typeof inscricao.evento === 'object' ? inscricao.evento : null
  if (!evento) return new Response('Evento não encontrado.', { status: 404 })

  const respostas = Array.isArray(inscricao.respostas)
    ? (inscricao.respostas.filter(
        (item): item is RespostaSnapshot =>
          Boolean(item && typeof item === 'object' && 'campo' in item),
      ) as RespostaSnapshot[])
    : []

  const config = await getConfiguracoes()
  const dependente =
    typeof inscricao.dependente === 'object' ? inscricao.dependente : null
  const pdf = await gerarComprovanteInscricao({
    atleta,
    config,
    evento,
    ...(dependenteIdDaInscricao(inscricao) != null
      ? {
          inscrito: {
            ...(dependente?.dataNascimento
              ? { dataNascimento: dependente.dataNascimento }
              : {}),
            dependente: true,
            nome: nomeDoInscrito(inscricao),
          },
        }
      : {}),
    inscricao,
    respostas,
  })

  const nome = `comprovante-inscricao-${inscricao.protocolo}.pdf`
  const baixar = req.nextUrl.searchParams.get('baixar') === '1'

  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${baixar ? 'attachment' : 'inline'}; filename="${nome}"`,
      'Content-Length': String(pdf.byteLength),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
