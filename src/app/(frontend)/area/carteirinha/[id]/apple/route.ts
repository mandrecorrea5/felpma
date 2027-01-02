import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { dadosDaCarteirinha } from '@/lib/filiacao/carteirinha'
import { filiacaoDaConta } from '@/lib/filiacao/consultas'
import { appleWalletDisponivel, gerarApplePass } from '@/lib/filiacao/wallet/apple'
import { limitar } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

/**
 * Download do passe Apple Wallet (.pkpass). Se a federação não tiver cadastrado
 * o Pass Type ID e os certificados, o botão nem aparece e a rota devolve 404.
 */
export async function GET(_req: NextRequest, { params }: Props) {
  const { id } = await params
  const filiacaoId = Number(id)
  if (!Number.isInteger(filiacaoId) || filiacaoId <= 0) {
    return new Response('Carteirinha não encontrada.', { status: 404 })
  }
  if (!appleWalletDisponivel()) {
    return new Response('Apple Wallet ainda não está habilitado.', { status: 404 })
  }

  const atleta = await atletaAtual()
  if (!atleta) {
    return new Response('Entre na área do atleta para baixar a carteirinha.', { status: 401 })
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
    const pass = await gerarApplePass(dados)
    return new Response(new Uint8Array(pass), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.apple.pkpass',
        'Content-Disposition': `attachment; filename="carteirinha-${dados.numeroRegistro}.pkpass"`,
        'Content-Length': String(pass.byteLength),
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (erro) {
    console.error('Falha ao gerar a carteirinha para o Apple Wallet', erro)
    return new Response('Não foi possível gerar a carteirinha para o Apple Wallet.', {
      status: 500,
    })
  }
}
