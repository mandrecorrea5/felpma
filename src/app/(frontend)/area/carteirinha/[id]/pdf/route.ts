import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { dadosDaCarteirinha } from '@/lib/filiacao/carteirinha'
import { gerarPdfCarteirinha } from '@/lib/filiacao/carteirinha-pdf'
import { filiacaoDaConta } from '@/lib/filiacao/consultas'
import { limitar } from '@/lib/rate-limit'
import { registrarAcesso } from '@/lib/lgpd/auditoria'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

/**
 * Download autenticado do PDF da carteirinha. Só a conta que acompanha a
 * filiação (titular ou dependente seu) e com o vínculo ativo baixa o cartão.
 */
export async function GET(_req: NextRequest, { params }: Props) {
  const { id } = await params
  const filiacaoId = Number(id)
  if (!Number.isInteger(filiacaoId) || filiacaoId <= 0) {
    return new Response('Carteirinha não encontrada.', { status: 404 })
  }

  const atleta = await atletaAtual()
  if (!atleta) {
    return new Response('Entre na área do atleta para baixar a carteirinha.', { status: 401 })
  }

  if (!limitar(`carteirinha:${atleta.id}`, 40, 10 * 60 * 1000)) {
    return new Response('Muitos downloads em pouco tempo. Aguarde alguns minutos.', {
      status: 429,
    })
  }

  const filiacao = await filiacaoDaConta(atleta, filiacaoId)
  if (!filiacao) {
    return new Response('Carteirinha não encontrada.', { status: 404 })
  }

  const dados = dadosDaCarteirinha(filiacao)
  if (!dados) {
    return new Response('A carteirinha só fica disponível para filiação ativa.', { status: 404 })
  }

  try {
    const pdf = await gerarPdfCarteirinha(dados)
    registrarAcesso({
      acao: 'leitura',
      colecao: 'filiacoes',
      detalhe: { origem: 'carteirinha-pdf', temporada: filiacao.temporada },
      documento: filiacao.id,
      usuario: atleta.id,
    })

    return new Response(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="carteirinha-${dados.numeroRegistro}.pdf"; filename*=UTF-8''${encodeURIComponent(
          `Carteirinha FELPMA ${dados.numeroRegistro}.pdf`,
        )}`,
        'Content-Length': String(pdf.byteLength),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (erro) {
    console.error('Falha ao gerar a carteirinha em PDF', erro)
    return new Response('Não foi possível gerar a carteirinha agora. Tente novamente.', {
      status: 500,
    })
  }
}
