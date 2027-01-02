import PDFDocument from 'pdfkit'
import qrcode from 'qrcode-generator'
import { logoEmPng } from '@/lib/pdf/logo'
import type { DadosCarteirinha } from './carteirinha'
import { dataCurta } from '@/lib/format'

/**
 * PDF da carteirinha virtual em tamanho ID-1 (85,6 × 54 mm, o mesmo de um
 * cartão bancário). O QR aponta para a verificação assinada na página pública.
 */
const LARGURA = 242.65
const ALTURA = 153.07
const MARGEM = 14

const COR_FUNDO = '#0E0E12'
const COR_AZUL = '#1C0A96'
const COR_VERMELHO = '#D7000F'
const COR_BRANCO = '#FFFFFF'
const COR_SUAVE = '#C9C5E8'
const COR_VERDE = '#4ADE80'

const desenharQr = (doc: PDFKit.PDFDocument, codigo: string, x: number, y: number, tamanho: number) => {
  const qr = qrcode(0, 'M')
  qr.addData(codigo)
  qr.make()
  const modulos = qr.getModuleCount()
  const margem = 3
  const area = tamanho - margem * 2
  const celula = area / modulos

  doc.save()
  doc.roundedRect(x, y, tamanho, tamanho, 4).fill(COR_BRANCO)
  doc.fillColor('#000000')
  for (let linha = 0; linha < modulos; linha++) {
    for (let coluna = 0; coluna < modulos; coluna++) {
      if (qr.isDark(linha, coluna)) {
        doc.rect(x + margem + coluna * celula, y + margem + linha * celula, celula, celula).fill()
      }
    }
  }
  doc.restore()
}

const textoDoRegistro = (dados: DadosCarteirinha): string => dados.numeroRegistro

const metadados = (dados: DadosCarteirinha): string[] => [
  dados.tipoRotulo,
  ...(dados.categoria ? [dados.categoria] : []),
  ...(dados.clube ? [dados.clube] : []),
]

export async function gerarPdfCarteirinha(dados: DadosCarteirinha): Promise<Buffer> {
  const logo = await logoEmPng(null, 260).catch(() => null)

  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    size: [LARGURA, ALTURA],
  })
  const chunks: Buffer[] = []
  const finalizado = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  doc.addPage({ margin: 0, size: [LARGURA, ALTURA] })
  doc.info.Author = 'FELPMA — Federação de Levantamento de Pesos do Maranhão'
  doc.info.Creator = 'FELPMA'
  doc.info.Subject = `Carteirinha de filiação ${dados.numeroRegistro}`
  doc.info.Title = `Carteirinha FELPMA — ${dados.nome}`

  // Fundo e faixas de identidade.
  doc.save()
  doc.rect(0, 0, LARGURA, ALTURA).fill(COR_FUNDO)
  doc.fillOpacity(0.92).polygon(
    [LARGURA * 0.5, 0],
    [LARGURA, 0],
    [LARGURA, ALTURA],
    [LARGURA * 0.16, ALTURA],
  ).fill(COR_AZUL)
  doc.fillOpacity(0.2).circle(LARGURA * 1.01, ALTURA * 0.05, LARGURA * 0.4).fill(COR_VERMELHO)
  doc.fillOpacity(0.08).rect(LARGURA * 0.78, 0, 16, ALTURA * 1.5).fill(COR_BRANCO)
  doc.restore()

  // Marca.
  doc.save()
  doc.roundedRect(MARGEM, 13, 30, 35, 5).fill(COR_BRANCO)
  if (logo) {
    doc.image(logo, MARGEM + 4, 17, { fit: [22, 26], align: 'center', valign: 'center' })
  }
  doc.restore()

  doc.fillColor(COR_BRANCO)
  doc.font('Helvetica-Bold').fontSize(11.5).text('FELPMA', MARGEM + 36, 15)
  doc.font('Helvetica').fontSize(3.9).fillColor(COR_SUAVE).text(
    'Federação de Levantamento de Pesos do Maranhão',
    MARGEM + 36,
    29,
    { width: 93, lineGap: 0.4 },
  )

  doc.font('Helvetica-Bold').fontSize(4.3).fillColor(COR_SUAVE).text(
    'CARTEIRA DE FILIADO',
    LARGURA - MARGEM - 92,
    15,
    { align: 'right', width: 92 },
  )
  doc.font('Helvetica-Bold').fontSize(17).fillColor(COR_BRANCO).text(
    String(dados.temporada),
    LARGURA - MARGEM - 92,
    21,
    { align: 'right', width: 92 },
  )
  doc.font('Helvetica').fontSize(3.8).fillColor(COR_VERDE).text(
    'FILIAÇÃO ATIVA',
    LARGURA - MARGEM - 92,
    42,
    { align: 'right', width: 92 },
  )

  // Avatar com iniciais.
  const avatarX = MARGEM
  const avatarY = 55
  const avatarTam = 27
  doc.save()
  doc.fillOpacity(0.12).circle(
    avatarX + avatarTam / 2,
    avatarY + avatarTam / 2,
    avatarTam / 2,
  ).fill(COR_BRANCO)
  doc.restore()
  doc.save().lineWidth(0.6).strokeOpacity(0.3)
  doc.circle(avatarX + avatarTam / 2, avatarY + avatarTam / 2, avatarTam / 2 - 0.4).stroke(COR_BRANCO)
  doc.restore()
  doc.font('Helvetica-Bold').fontSize(9).fillColor(COR_BRANCO).text(
    dados.iniciais,
    avatarX,
    avatarY + 8.5,
    { align: 'center', width: avatarTam },
  )

  // Identidade.
  doc.font('Helvetica').fontSize(4).fillColor(COR_SUAVE).text(
    dados.dependente ? 'ATLETA DEPENDENTE' : 'FILIADO FELPMA',
    MARGEM + 35,
    51,
    { characterSpacing: 0.4 },
  )
  doc.font('Helvetica-Bold').fontSize(11.5).fillColor(COR_BRANCO).text(
    dados.nome,
    MARGEM + 35,
    57,
    { width: 119, height: 36, ellipsis: true, lineGap: -1.0 },
  )
  doc.font('Helvetica').fontSize(4).fillColor(COR_SUAVE).text(
    'Tipo',
    MARGEM + 35,
    91,
    { characterSpacing: 0.3 },
  )
  doc.font('Helvetica-Bold').fontSize(6.8).fillColor(COR_BRANCO).text(
    metadados(dados).join(' · '),
    MARGEM + 35,
    96,
    { width: 118, height: 13, ellipsis: true },
  )

  // QR e legenda.
  const qrTam = 56
  const qrX = LARGURA - MARGEM - qrTam
  const qrY = 50
  desenharQr(doc, dados.urlVerificacao, qrX, qrY, qrTam)
  doc.font('Helvetica').fontSize(3.3).fillColor(COR_SUAVE).text(
    'VERIFIQUE A AUTENTICIDADE',
    qrX - 14,
    qrY + qrTam + 3,
    { align: 'center', width: qrTam + 28 },
  )
  try {
    const host = new URL(dados.urlVerificacao).host
    doc.fontSize(3).fillColor(COR_SUAVE).text(host, qrX - 14, qrY + qrTam + 7.4, {
      align: 'center',
      width: qrTam + 28,
    })
  } catch {
    // Sem URL absoluta: o QR já leva o endereço.
  }

  // Rodapé.
  doc.save().strokeColor(COR_BRANCO).strokeOpacity(0.16).lineWidth(0.4)
  doc.moveTo(MARGEM, 119).lineTo(LARGURA - MARGEM, 119).stroke()
  doc.restore()

  doc.font('Helvetica').fontSize(3.2).fillColor(COR_SUAVE).text(
    'REGISTRO',
    MARGEM,
    123,
    { characterSpacing: 0.25 },
  )
  doc.font('Courier-Bold').fontSize(6.2).fillColor(COR_BRANCO).text(
    textoDoRegistro(dados),
    MARGEM,
    128,
  )

  const colunaValidade = MARGEM + 97
  doc.font('Helvetica').fontSize(3.2).fillColor(COR_SUAVE).text(
    'VALIDADE',
    colunaValidade,
    123,
    { characterSpacing: 0.25 },
  )
  doc.font('Helvetica-Bold').fontSize(6.2).fillColor(COR_BRANCO).text(
    dataCurta(dados.validaAte) || '—',
    colunaValidade,
    128,
  )

  const colunaClube = MARGEM + 149
  doc.font('Helvetica').fontSize(3.2).fillColor(COR_SUAVE).text(
    dados.clube ? 'CLUBE / CT' : 'TEMPORADA',
    colunaClube,
    123,
    { characterSpacing: 0.2 },
  )
  doc.font('Helvetica-Bold').fontSize(5.6).fillColor(COR_BRANCO).text(
    dados.clube ?? String(dados.temporada),
    colunaClube,
    128,
    { width: LARGURA - MARGEM - colunaClube, height: 12, ellipsis: true },
  )

  doc.end()
  return finalizado
}
