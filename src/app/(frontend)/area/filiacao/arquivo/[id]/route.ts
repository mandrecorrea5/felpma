import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { NextRequest } from 'next/server'
import { atletaAtual } from '@/lib/atleta/sessao'
import { podeAcessarFiliacao } from '@/lib/filiacao/consultas'
import { registrarAcesso } from '@/lib/lgpd/auditoria'
import { getPayloadClient } from '@/lib/payload'
import { limitar } from '@/lib/rate-limit'
import type { ArquivoFiliacao, Filiacao } from '@/payload-types'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

const nomeParaCabecalho = (nome: string): string =>
  nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\\r\n]/g, '')

/**
 * Download privado de um arquivo de filiação.
 *
 * O arquivo só é entregue se a filiação a que ele pertence for da conta (ou de
 * um dependente dela). Saber o id do arquivo não basta. O painel continua
 * usando a própria coleção, com sessão de operador.
 */
export async function GET(_req: NextRequest, { params }: Props) {
  const { id } = await params

  const atleta = await atletaAtual()
  if (!atleta) {
    return new Response('Entre na área do atleta para baixar o arquivo.', { status: 401 })
  }

  if (!limitar(`filiacao-arquivo:${atleta.id}`, 60, 10 * 60 * 1000)) {
    return new Response('Muitos downloads em pouco tempo. Aguarde alguns minutos.', {
      status: 429,
    })
  }

  const payload = await getPayloadClient()
  let arquivo: ArquivoFiliacao
  try {
    arquivo = await payload.findByID({
      collection: 'arquivos-filiacao',
      id,
      depth: 3,
      overrideAccess: true,
    })
  } catch {
    return new Response('Arquivo não encontrado.', { status: 404 })
  }
  if (!arquivo?.filename) return new Response('Arquivo não encontrado.', { status: 404 })

  const filiacaoRelacionada = arquivo.filiacao
  let filiacao: Filiacao | null = null
  if (filiacaoRelacionada && typeof filiacaoRelacionada === 'object') {
    filiacao = filiacaoRelacionada
  } else if (filiacaoRelacionada) {
    try {
      filiacao = await payload.findByID({
        collection: 'filiacoes',
        id: filiacaoRelacionada,
        depth: 0,
        overrideAccess: true,
      })
    } catch {
      filiacao = null
    }
  }

  if (!filiacao || !(await podeAcessarFiliacao(atleta, filiacao))) {
    return new Response('Arquivo não encontrado.', { status: 404 })
  }

  registrarAcesso({
    acao: 'leitura',
    colecao: 'arquivos-filiacao',
    detalhe: { filiacao: filiacao.id, origem: 'area' },
    documento: arquivo.id,
    usuario: atleta.id,
  })

  const pasta = path.join(process.cwd(), 'arquivos-filiacao')
  const caminho = path.join(pasta, path.basename(arquivo.filename))

  let conteudo: Buffer
  try {
    conteudo = await readFile(caminho)
  } catch {
    return new Response('Arquivo não encontrado no servidor.', { status: 404 })
  }

  const nome = arquivo.titulo || arquivo.filename
  const ascii = nomeParaCabecalho(nome) || arquivo.filename

  return new Response(new Uint8Array(conteudo), {
    status: 200,
    headers: {
      'Content-Type': arquivo.mimeType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`,
      'Content-Length': String(conteudo.byteLength),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
