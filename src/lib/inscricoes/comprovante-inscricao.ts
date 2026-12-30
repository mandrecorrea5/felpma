import PDFDocument from 'pdfkit'
import type { Atleta, Competicao, ConfiguracoesSite, Inscricao } from '@/payload-types'
import { labelOf, STATUS_INSCRICAO } from '@/lib/constants'
import { dataHora, periodo } from '@/lib/format'
import { logoEmPng } from '@/lib/pdf/logo'
import {
  categoriaIdadeDeRespostas,
  categoriaPesoDaInscricao,
  ehCategoriaIdade,
  ehCategoriaPeso,
} from './categoria-peso'
import { rotuloCategoriaIdade, rotuloCategoriaPeso } from './categorias-rotulo'
import { eventoCobraInscricao } from './comprovante-regra'
import { detalhesDasRespostas } from './respostas-email'
import type { RespostaSnapshot } from './validacao'

/**
 * Comprovante de inscrição em PDF.
 *
 * É o documento da **aplicação**: confirma que a inscrição existe, com
 * protocolo, evento e categorias. Não confundir com o comprovante de pagamento
 * da taxa, que é responsabilidade do atleta — por isso o aviso impresso no fim
 * do documento.
 *
 * O mesmo PDF é anexado ao e-mail de confirmação e pode ser baixado a qualquer
 * momento na área do atleta; por isso é gerado sob demanda, sem guardar arquivo.
 */

export type EventoDoComprovante = Pick<
  Competicao,
  'cidade' | 'dataFim' | 'dataInicio' | 'local' | 'nome' | 'pesagem' | 'uf' | 'valorInscricao'
>

export type InscricaoDoComprovante = Pick<
  Inscricao,
  'categoriaPeso' | 'comprovanteDispensado' | 'enviadaEm' | 'protocolo' | 'status'
>

export type ArgsComprovanteInscricao = {
  atleta: Pick<Atleta, 'email' | 'nome'>
  config: ConfiguracoesSite | null
  evento: EventoDoComprovante
  /** Quem compete, quando não é o titular da conta. */
  inscrito?: null | {
    dataNascimento?: null | string
    dependente: boolean
    nome: string
  }
  inscricao: InscricaoDoComprovante
  /** Snapshot de respostas; dado marcado como sensível sai como "informação protegida". */
  respostas: RespostaSnapshot[]
}

const A4 = { height: 841.89, width: 595.28 }
const MARGEM = 52
const LARGURA = A4.width - MARGEM * 2
const TOPO_CONTEUDO = 112
const RODAPE = A4.height - 54

const AZUL = '#1C0A96'
const AZUL_CLARO = '#F3F1FF'
const BORDA_AZUL = '#E2DEFB'
const TEXTO = '#14141A'
const CINZA = '#5A5A66'
const LINHA = '#E6E6EC'

/** Endereço do site sem protocolo, para o rodapé do documento. */
const enderecoDoSite = (): string => {
  const base = (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')
  try {
    return new URL(base).host
  } catch {
    return 'felpma.com.br'
  }
}

export async function gerarComprovanteInscricao(
  args: ArgsComprovanteInscricao,
): Promise<Buffer> {
  const { atleta, config, evento, inscricao, respostas } = args
  const inscrito = args.inscrito ?? null
  const nomeInscrito = inscrito?.nome?.trim() || atleta.nome

  const logo = await logoEmPng(config)
  const sigla = config?.sigla?.trim() || 'FELPMA'
  const nomeCompleto =
    config?.nomeCompleto?.trim() || 'Federação de Levantamento de Pesos do Maranhão'
  const cnpj = config?.cnpj?.trim()
  const site = enderecoDoSite()

  const quando = periodo(evento.dataInicio, evento.dataFim)
  const local = [evento.local, evento.cidade, evento.uf]
    .filter((parte): parte is string => Boolean(parte))
    .join(' · ')
  const situacao = labelOf(STATUS_INSCRICAO, inscricao.status)
  // Padrão do site nos dois documentos: idade com a faixa entre parênteses e o
  // peso só com os kg — inclusive para inscrições gravadas antes do padrão.
  const categoriaIdade = rotuloCategoriaIdade(categoriaIdadeDeRespostas(respostas))
  const categoriaPeso = rotuloCategoriaPeso(
    categoriaPesoDaInscricao({
      categoriaPeso: inscricao.categoriaPeso,
      respostas,
    }),
  )
  // Categoria de idade e de peso já aparecem no quadro acima: repeti-las na
  // lista de respostas só faria o documento crescer.
  const respostasDaLista = respostas.filter(
    (resposta) =>
      !ehCategoriaIdade({ campo: resposta.campo, rotulo: resposta.rotulo }) &&
      !ehCategoriaPeso({ campo: resposta.campo, rotulo: resposta.rotulo }),
  )
  const detalhes = detalhesDasRespostas(respostasDaLista).filter(
    (detalhe) => detalhe.valor && detalhe.valor !== '—',
  )
  // Sem taxa, o aviso de comprovante de pagamento não se aplica.
  const cobraTaxa = eventoCobraInscricao(evento)

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: TOPO_CONTEUDO, bottom: 54, left: MARGEM, right: MARGEM },
    bufferPages: true,
    info: {
      Author: sigla,
      Creator: sigla,
      Title: `Comprovante de inscrição — ${inscricao.protocolo}`,
      Subject: evento.nome,
    },
  })

  const chunks: Buffer[] = []
  const finalizado = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  /** Cabeçalho de todas as páginas: marca à esquerda, identificação à direita. */
  const desenhaCabecalho = () => {
    doc.save()
    let inicioDoTexto = MARGEM

    if (logo) {
      try {
        doc.image(logo, MARGEM, 28, { fit: [58, 58] })
        inicioDoTexto = MARGEM + 70
      } catch {
        // Uma logo corrompida não pode impedir a emissão do comprovante.
      }
    }

    if (inicioDoTexto === MARGEM) {
      doc.rect(MARGEM, 32, 38, 38).fill(AZUL)
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(sigla.slice(0, 4), MARGEM, 46, { align: 'center', width: 38 })
      inicioDoTexto = MARGEM + 50
    }

    const larguraTexto = A4.width - MARGEM - inicioDoTexto
    doc
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .fillColor(TEXTO)
      .text(nomeCompleto, inicioDoTexto, 38, { align: 'right', width: larguraTexto })
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(CINZA)
      .text(
        [cnpj ? `CNPJ ${cnpj}` : null, site].filter(Boolean).join(' · '),
        inicioDoTexto,
        51,
        { align: 'right', width: larguraTexto },
      )

    doc
      .moveTo(MARGEM, 96)
      .lineTo(A4.width - MARGEM, 96)
      .lineWidth(0.8)
      .strokeColor(AZUL)
      .stroke()

    doc.restore()
    doc.x = MARGEM
    doc.y = TOPO_CONTEUDO
  }

  doc.on('pageAdded', desenhaCabecalho)
  desenhaCabecalho()

  /** Abre página nova quando o bloco não cabe inteiro. */
  const garantirEspaco = (altura: number) => {
    if (doc.y + altura > RODAPE) doc.addPage()
  }

  // ------------------------------------------------------------- título
  doc
    .font('Helvetica-Bold')
    .fontSize(17)
    .fillColor(AZUL)
    .text('COMPROVANTE DE INSCRIÇÃO', MARGEM, doc.y, { characterSpacing: 0.6 })
  doc.moveDown(0.25)
  doc.x = MARGEM
  doc.font('Helvetica-Bold').fontSize(14).fillColor(TEXTO).text(evento.nome, { lineGap: 1 })
  doc.moveDown(0.35)
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor(CINZA)
    .text(
      `Emitido eletronicamente pela ${sigla} para comprovar a inscrição abaixo. Guarde o protocolo para consultas e apresente este documento na pesagem.`,
      { lineGap: 2 },
    )

  // -------------------------------------------------------- protocolo
  const alturaCaixa = 66
  garantirEspaco(alturaCaixa + 20)
  const yCaixa = doc.y + 16

  doc.roundedRect(MARGEM, yCaixa, LARGURA, alturaCaixa, 10).fill(AZUL)

  doc
    .fillColor('#D6D2F6')
    .font('Helvetica-Bold')
    .fontSize(7)
    .text('PROTOCOLO', MARGEM + 18, yCaixa + 15, {
      characterSpacing: 1.2,
      lineBreak: false,
      width: 280,
    })
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(21)
    .text(inscricao.protocolo, MARGEM + 18, yCaixa + 27, { lineBreak: false })

  doc
    .fillColor('#D6D2F6')
    .font('Helvetica-Bold')
    .fontSize(7)
    .text('SITUAÇÃO', MARGEM + LARGURA - 210, yCaixa + 15, {
      align: 'right',
      characterSpacing: 1.2,
      lineBreak: false,
      width: 192,
    })
  doc
    .fillColor('#FFFFFF')
    .font('Helvetica-Bold')
    .fontSize(13)
    .text(situacao, MARGEM + LARGURA - 210, yCaixa + 31, {
      align: 'right',
      lineBreak: false,
      width: 192,
    })

  doc.y = yCaixa + alturaCaixa + 18
  doc.x = MARGEM

  // ------------------------------------------------------ linha a linha
  const valorX = MARGEM + 158
  const valorLargura = LARGURA - 158

  const linha = (rotulo: string, valor: string) => {
    const rotuloEmCaixa = rotulo.toUpperCase()
    doc.font('Helvetica-Bold').fontSize(10)
    const alturaValor = doc.heightOfString(valor, { width: valorLargura, lineGap: 1 })
    doc.font('Helvetica').fontSize(8.5)
    const alturaRotulo = doc.heightOfString(rotuloEmCaixa, { width: 150, characterSpacing: 0.4 })
    const altura = Math.max(23, Math.max(alturaValor, alturaRotulo) + 11)

    garantirEspaco(altura)
    const y = doc.y

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(CINZA)
      .text(rotuloEmCaixa, MARGEM, y + 6, { characterSpacing: 0.4, width: 150 })
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(TEXTO)
      .text(valor, valorX, y + 5, { lineGap: 1, width: valorLargura })

    doc
      .moveTo(MARGEM, y + altura)
      .lineTo(A4.width - MARGEM, y + altura)
      .lineWidth(0.4)
      .strokeColor(LINHA)
      .stroke()

    doc.x = MARGEM
    doc.y = y + altura + 1
  }

  const linhas: [string, string][] = [
    ['Atleta', nomeInscrito],
    ...(inscrito?.dependente
      ? ([['Responsável', atleta.nome]] as [string, string][])
      : []),
    ['E-mail', atleta.email],
    ['Data do evento', quando || 'A definir'],
    ...(local ? ([['Local', local]] as [string, string][]) : []),
    ['Categoria de idade', categoriaIdade || '—'],
    ['Categoria de peso', categoriaPeso || '—'],
    ...(evento.pesagem ? ([['Pesagem', evento.pesagem]] as [string, string][]) : []),
    ['Inscrição enviada em', dataHora(inscricao.enviadaEm) || '—'],
  ]

  for (const [rotulo, valor] of linhas) linha(rotulo, valor)

  // ------------------------------------------------ respostas (sem sensível)
  if (detalhes.length > 0) {
    doc.moveDown(0.8)
    garantirEspaco(32)
    doc.x = MARGEM
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(AZUL)
      .text('DADOS INFORMADOS NA INSCRIÇÃO', { characterSpacing: 1 })
    doc.moveDown(0.4)
    for (const detalhe of detalhes) linha(detalhe.rotulo, detalhe.valor)
  }

  // ----------------------------------------------------------- aviso
  const aviso = inscricao.comprovanteDispensado
    ? 'Este documento comprova a inscrição no evento. O comprovante de pagamento desta inscrição foi dispensado pela federação — não é preciso enviar nada.'
    : cobraTaxa
      ? 'Este documento comprova a inscrição no evento e não substitui o comprovante de pagamento da taxa — o pagamento é de responsabilidade do responsável pela inscrição, que envia o comprovante pela área do atleta (Comprovantes).'
      : 'Este documento comprova a inscrição no evento. Esta competição não tem taxa de inscrição, então não é preciso enviar comprovante de pagamento.'

  const larguraAviso = LARGURA - 32
  doc.font('Helvetica').fontSize(9)
  const alturaTextoAviso = doc.heightOfString(aviso, { width: larguraAviso, lineGap: 2 })
  const alturaAviso = alturaTextoAviso + 24

  doc.moveDown(0.9)
  garantirEspaco(alturaAviso + 24)
  const yAviso = doc.y + 12
  doc
    .roundedRect(MARGEM, yAviso, LARGURA, alturaAviso, 8)
    .fillAndStroke(AZUL_CLARO, BORDA_AZUL)
  doc
    .fillColor(CINZA)
    .font('Helvetica')
    .fontSize(9)
    .text(aviso, MARGEM + 16, yAviso + 12, { lineGap: 2, width: larguraAviso })

  doc.x = MARGEM
  doc.y = yAviso + alturaAviso + 14
  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor(CINZA)
    .text(
      `Documento gerado em ${dataHora(new Date().toISOString())} · ${site}`,
      MARGEM,
      doc.y,
      { align: 'center', width: LARGURA },
    )

  // ----------------------------------------------------------- rodapé
  const paginas = doc.bufferedPageRange()
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i)
    // O rodapé fica abaixo da margem inferior: sem zerar a margem, o PDFKit
    // entende que o texto não cabe e cria uma página em branco a cada rodapé.
    const margemInferior = doc.page.margins.bottom
    doc.page.margins.bottom = 0
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor(CINZA)
      .text(
        `Comprovante de inscrição · ${inscricao.protocolo} · ${sigla} · Página ${i + 1} de ${paginas.count}`,
        MARGEM,
        A4.height - 34,
        { align: 'center', lineBreak: false, width: LARGURA },
      )
    doc.page.margins.bottom = margemInferior
  }

  doc.end()
  return finalizado
}
