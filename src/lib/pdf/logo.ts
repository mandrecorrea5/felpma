import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import type { ConfiguracoesSite, Media } from '@/payload-types'

/**
 * Marca da federação nos documentos gerados no servidor (PDFKit).
 *
 * O PDFKit só embute PNG/JPEG: a logo do painel pode estar em WebP, então ela é
 * convertida e normalizada antes de entrar no documento. Sem logo cadastrada (ou
 * com arquivo corrompido) devolve `null` — quem chama desenha o marcador textual,
 * porque um documento oficial não pode falhar por causa da marca.
 */

const caminhoDoLogoDoPainel = (config: ConfiguracoesSite | null): null | string => {
  const logo = config?.logo
  if (!logo || typeof logo !== 'object') return null
  const media = logo as Media
  if (!media.filename) return null
  const caminho = path.join(process.cwd(), 'media', media.filename)
  return fs.existsSync(caminho) ? caminho : null
}

/**
 * Cópia da marca servida com o site (a mesma dos e-mails). Serve de reserva
 * quando o painel ainda não tem logo — o documento sai com a identidade certa de
 * qualquer forma.
 */
const caminhoDoLogoPublico = (): null | string => {
  const caminho = path.join(process.cwd(), 'public', 'email', 'logo-felpma.png')
  return fs.existsSync(caminho) ? caminho : null
}

export async function logoEmPng(
  config: ConfiguracoesSite | null,
  largura = 360,
): Promise<Buffer | null> {
  const caminho = caminhoDoLogoDoPainel(config) ?? caminhoDoLogoPublico()
  if (!caminho) return null
  try {
    return await sharp(fs.readFileSync(caminho))
      .resize({ width: largura, withoutEnlargement: true })
      .png()
      .toBuffer()
  } catch {
    return null
  }
}
