import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { dadosDaCarteirinha } from '@/lib/filiacao/carteirinha'
import { filiacaoDaConta } from '@/lib/filiacao/consultas'
import { gerarLinkGoogleWallet, googleWalletDisponivel } from '@/lib/filiacao/wallet/google'
import { limitar } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

/**
 * Redireciona para o "Salvar no Google Wallet". O JWT é gerado sob demanda,
 * com a sessão do atleta; sem credenciais Google o botão nem aparece.
 */
export async function GET(_req: NextRequest, { params }: Props) {
  const { id } = await params
  const filiacaoId = Number(id)
  if (!Number.isInteger(filiacaoId) || filiacaoId <= 0) {
    return new Response('Carteirinha não encontrada.', { status: 404 })
  }
  if (!googleWalletDisponivel()) {
    return new Response('Google Wallet ainda não está habilitado.', { status: 404 })
  }

  const atleta = await atletaAtual()
  if (!atleta) {
    return new Response('Entre na área do atleta para salvar a carteirinha.', { status: 401 })
  }
  if (!limitar(`carteirinha-wallet:${atleta.id}`, 30, 10 * 60 * 1000)) {
    return new Response('Muitos acessos em pouco tempo. Aguarde alguns minutos.', { status: 429 })
  }

  const filiacao = await filiacaoDaConta(atleta, filiacaoId)
  if (!filiacao) return new Response('Carteirinha não encontrada.', { status: 404 })

  const dados = dadosDaCarteirinha(filiacao)
  if (!dados) {
    return new Response('A carteirinha só fica disponível para filiação ativa.', { status: 404 })
  }

  try {
    const link = await gerarLinkGoogleWallet(dados)
    return NextResponse.redirect(link, 302)
  } catch (erro) {
    console.error('Falha ao gerar o link do Google Wallet', erro)
    return new Response('Não foi possível abrir o Google Wallet agora.', { status: 500 })
  }
}
