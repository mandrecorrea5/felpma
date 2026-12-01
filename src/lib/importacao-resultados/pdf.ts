/**
 * Leitura das súmulas em PDF.
 *
 * A súmula oficial é a planilha da competição exportada em PDF: uma tabela com
 * uma linha por atleta e blocos de tentativa por movimento. O PDF não conhece
 * tabela — conhece texto posicionado. Então o trabalho aqui é reconstruir a
 * tabela a partir das coordenadas:
 *
 * 1. agrupar o texto em linhas pela altura (Y);
 * 2. achar a linha de cabeçalho e montar as colunas pelas posições (X);
 * 3. jogar cada palavra de cada linha na coluna em que ela cai.
 *
 * É a mesma ideia do "layout" do pdftotext, só que sem depender de binário no
 * servidor: o pdf.js já entrega cada pedaço de texto com a posição.
 */

import { montarColunas, ehLinhaDeCabecalho, pareceSecao } from './colunas'
import { lerCodigoCategoria } from './categorias'
import type { Grade, LinhaGrade, SecaoGrade } from './tipos'

type Item = {
  texto: string
  x: number
  x2: number
  y: number
}

type Linha = { y: number; itens: Item[] }
type Celula = { texto: string; x: number; x2: number; centro: number }

/** Distância vertical em que dois textos ainda são a mesma linha. */
const TOLERANCIA_LINHA = 3
/** Vão horizontal que separa duas células. */
const VAO_CELULA = 6
/** Altura da faixa do cabeçalho (rótulos quebrados em duas linhas). */
const FAIXA_CABECALHO = 9

/**
 * O pdf.js se recusa a rodar se achar propriedade enumerável em
 * `Array.prototype` — e alguma dependência do painel (o drizzle-kit, usado pelo
 * Payload para sincronizar o schema em desenvolvimento) adiciona
 * `Array.prototype.random`. Aqui as propriedades extras ficam não enumeráveis
 * só durante a leitura do PDF e voltam ao normal no fim.
 */
const silenciarPrototipoPoluido = (): (() => void) => {
  const alterados: { descritor?: PropertyDescriptor; nome: string }[] = []
  const prototipo = Array.prototype as unknown as Record<string, unknown>

  for (const nome in []) {
    const descritor = Object.getOwnPropertyDescriptor(Array.prototype, nome)
    if (descritor && !descritor.enumerable) continue

    if (descritor) {
      Object.defineProperty(Array.prototype, nome, { ...descritor, enumerable: false })
      alterados.push({ descritor, nome })
    } else {
      Object.defineProperty(Array.prototype, nome, {
        configurable: true,
        enumerable: false,
        value: prototipo[nome],
        writable: true,
      })
      alterados.push({ nome })
    }
  }

  return () => {
    for (const { descritor, nome } of alterados) {
      if (descritor) Object.defineProperty(Array.prototype, nome, descritor)
      else delete prototipo[nome]
    }
  }
}

/**
 * Entrega o worker do pdf.js para a thread atual.
 *
 * No Node não existe Web Worker: o pdf.js aceita rodar na mesma thread quando
 * encontra `globalThis.pdfjsWorker`. Sem isso ele tentaria importar
 * `./pdf.worker.mjs` em tempo de execução, por um caminho que o bundle do
 * Next não copia para o standalone.
 */
const registrarWorker = async (): Promise<void> => {
  const global = globalThis as typeof globalThis & { pdfjsWorker?: unknown }
  if (global.pdfjsWorker) return

  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.mjs')
  global.pdfjsWorker = worker
}

const comPrototipoLimpo = async <T,>(executar: () => Promise<T>): Promise<T> => {
  const restaurar = silenciarPrototipoPoluido()
  try {
    return await executar()
  } finally {
    restaurar()
  }
}

const textoLimpo = (valor: string): string =>
  valor
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Junta os pedaços de texto em linhas, de cima para baixo. */
const agruparLinhas = (itens: Item[]): Linha[] => {
  const ordenados = [...itens].sort((a, b) => b.y - a.y || a.x - b.x)
  const linhas: Linha[] = []

  for (const item of ordenados) {
    const ultima = linhas[linhas.length - 1]
    if (ultima && Math.abs(ultima.y - item.y) <= TOLERANCIA_LINHA) {
      ultima.itens.push(item)
      // A linha fica com a altura média dos pedaços, para não desalinhar na
      // hora de comparar com as linhas vizinhas.
      ultima.y = (ultima.y * (ultima.itens.length - 1) + item.y) / ultima.itens.length
    } else {
      linhas.push({ y: item.y, itens: [item] })
    }
  }

  for (const linha of linhas) linha.itens.sort((a, b) => a.x - b.x)
  return linhas
}

/** Junta pedaços vizinhos na mesma linha em células. */
const montarCelulas = (linha: Linha): Celula[] => {
  const celulas: { texto: string; x: number; x2: number }[] = []

  for (const item of linha.itens) {
    const atual = celulas[celulas.length - 1]
    if (atual && item.x - atual.x2 <= VAO_CELULA) {
      atual.texto = textoLimpo(`${atual.texto} ${item.texto}`)
      atual.x2 = Math.max(atual.x2, item.x2)
    } else {
      celulas.push({ texto: item.texto, x: item.x, x2: item.x2 })
    }
  }

  return celulas
    .map((celula) => ({ ...celula, centro: (celula.x + celula.x2) / 2 }))
    .sort((a, b) => a.x - b.x)
}

/**
 * Empilha os pedaços de texto do cabeçalho.
 *
 * Só junta pedaços de **linhas diferentes**: a faixa do cabeçalho tem duas ou
 * três alturas porque o PDF quebra rótulos ("Classifi" numa linha, "cação" na
 * outra). Pedaços da mesma linha são colunas diferentes mesmo quando se tocam
 * na horizontal — é o caso de "Peso Corporal" e "Equipe".
 */
const empilharItens = (linhas: Linha[]): { texto: string; x: number; x2: number; centro: number }[] => {
  const rotulos: { texto: string; x: number; x2: number; centro: number; alturas: number[] }[] = []

  for (const linha of linhas) {
    for (const item of linha.itens) {
      const existente = rotulos.find((rotulo) => {
        if (rotulo.alturas.includes(linha.y)) return false
        const sobreposicao = Math.min(rotulo.x2, item.x2) - Math.max(rotulo.x, item.x)
        const menor = Math.min(rotulo.x2 - rotulo.x, item.x2 - item.x)
        return menor > 0 && sobreposicao / menor > 0.5
      })

      if (existente) {
        existente.texto = textoLimpo(`${existente.texto} ${item.texto}`)
        existente.x = Math.min(existente.x, item.x)
        existente.x2 = Math.max(existente.x2, item.x2)
        existente.centro = (existente.x + existente.x2) / 2
        existente.alturas.push(linha.y)
      } else {
        rotulos.push({ texto: item.texto, x: item.x, x2: item.x2, centro: (item.x + item.x2) / 2, alturas: [linha.y] })
      }
    }
  }

  return rotulos
    .map(({ texto, x, x2, centro }) => ({ texto, x, x2, centro }))
    .sort((a, b) => a.x - b.x)
}

/** Coluna a que a célula pertence: a faixa entre as metades dos rótulos vizinhos. */
const colunaDaCelula = (
  celula: { centro: number },
  colunas: { centro: number; indice: number }[],
): number | null => {
  if (colunas.length === 0) return null

  let indice = colunas[colunas.length - 1].indice
  for (let posicao = 0; posicao < colunas.length - 1; posicao += 1) {
    const limite = (colunas[posicao].centro + colunas[posicao + 1].centro) / 2
    if (celula.centro < limite) {
      indice = colunas[posicao].indice
      break
    }
  }

  return indice
}

/**
 * A linha de título é a primeira acima da tabela que não é cabeçalho de grupo
 * ("Arranco | Arremesso | Total") nem código de categoria.
 */
const ehTitulo = (texto: string): boolean => {
  const limpo = texto.trim()
  if (!limpo) return false
  if (/^\d{1,4}$/.test(limpo)) return false
  if (/^(arranco|snatch|arremesso|clean|total|classifica)/i.test(limpo)) return false
  return true
}

export type ResultadoPdf = Pick<Grade, 'colunas' | 'linhas' | 'titulo' | 'paginas' | 'avisos'>

/**
 * Extrai a grade de uma súmula em PDF.
 *
 * @param dados bytes do arquivo
 * @param origem nome do arquivo, só para as mensagens
 */
export const extrairGradePdf = async (dados: Uint8Array, origem: string): Promise<Grade> => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')

  // `verbosity: 0` corta os avisos do pdf.js sobre fontes embutidas; o que
  // interessa é o texto, não a renderização.
  await registrarWorker()

  const documento = await comPrototipoLimpo(() =>
    pdfjs.getDocument({
      data: new Uint8Array(dados),
      isEvalSupported: false,
      verbosity: 0,
    }).promise,
  )

  const avisos: string[] = []
  const linhasPorPagina: Linha[][] = []
  let totalItens = 0

  for (let pagina = 1; pagina <= documento.numPages; pagina += 1) {
    const proxy = await documento.getPage(pagina)
    const conteudo = await proxy.getTextContent()
    const itens: Item[] = []

    for (const bruto of conteudo.items) {
      if (!('str' in bruto) || typeof bruto.str !== 'string') continue
      const texto = textoLimpo(bruto.str)
      if (!texto) continue
      const [, , , , x, y] = bruto.transform
      const largura = typeof bruto.width === 'number' ? bruto.width : 0
      itens.push({ texto, x, x2: x + largura, y })
    }

    totalItens += itens.length
    linhasPorPagina.push(agruparLinhas(itens))
  }

  await documento.destroy()

  if (totalItens === 0) {
    throw new Error(
      `O PDF "${origem}" não tem texto (parece digitalizado). Baixe a planilha que gerou a súmula ou cole a tabela no campo de texto.`,
    )
  }

  // ---- Cabeçalho -----------------------------------------------------------
  let indiceCabecalho = -1
  let paginaCabecalho = 0

  buscas: for (let pagina = 0; pagina < linhasPorPagina.length; pagina += 1) {
    for (let indice = 0; indice < Math.min(linhasPorPagina[pagina].length, 40); indice += 1) {
      const textos = montarCelulas(linhasPorPagina[pagina][indice]).map((celula) => celula.texto)
      if (ehLinhaDeCabecalho(textos)) {
        indiceCabecalho = indice
        paginaCabecalho = pagina
        break buscas
      }
    }
  }

  if (indiceCabecalho < 0) {
    throw new Error(
      `Não achei o cabeçalho da tabela em "${origem}". A súmula precisa ter a linha de títulos (Atleta, Clube, Arranco, Arremesso, Total). Se ela estiver como imagem, use a planilha original.`,
    )
  }

  const linhasCabecalho = linhasPorPagina[paginaCabecalho]
  const yCabecalho = linhasCabecalho[indiceCabecalho].y
  const faixa = linhasCabecalho.filter(
    (linha) => Math.abs(linha.y - yCabecalho) <= FAIXA_CABECALHO,
  )

  // Linha de grupos fica imediatamente acima da faixa do cabeçalho.
  const acima = linhasCabecalho.filter((linha) => linha.y > yCabecalho + FAIXA_CABECALHO)
  const linhaGrupos = [...acima].reverse().find((linha) => {
    const celulas = montarCelulas(linha)
    if (celulas.length < 2 || celulas.length > 5) return false
    return celulas.some((celula) => /^(arranco|snatch|arremesso|clean|total)/i.test(celula.texto))
  })

  const nomesDosGrupos = linhaGrupos
    ? montarCelulas(linhaGrupos)
        .map((celula) => celula.texto)
        .filter((texto) => /^(arranco|snatch|arremesso|clean|total)/i.test(texto))
    : []

  const rotulos = empilharItens(faixa)
  const { colunas, avisos: avisosCabecalho } = montarColunas(
    rotulos.map((rotulo) => ({ titulo: rotulo.texto })),
    nomesDosGrupos,
  )
  avisos.push(...avisosCabecalho)

  const posicoes = rotulos.map((rotulo, indice) => ({ centro: rotulo.centro, indice }))

  if (colunas.every((coluna) => coluna.campo === 'ignorar')) {
    throw new Error(
      `Reconheci a tabela em "${origem}", mas nenhuma coluna casou com os campos da súmula (atleta, clube, arranco, arremesso, total).`,
    )
  }

  // ---- Título --------------------------------------------------------------
  const titulo = (() => {
    for (let pagina = 0; pagina < linhasPorPagina.length; pagina += 1) {
      const linhas = linhasPorPagina[pagina]
      const limite = pagina === paginaCabecalho ? indiceCabecalho : linhas.length
      for (let indice = 0; indice < limite; indice += 1) {
        const celulas = montarCelulas(linhas[indice])
        if (celulas.length === 0) continue
        if (pareceSecao(celulas.map((celula) => celula.texto))) continue
        const texto = celulas.map((celula) => celula.texto).join(' · ')
        if (ehTitulo(texto)) return texto
      }
    }
    return undefined
  })()

  // ---- Linhas --------------------------------------------------------------
  const linhas: LinhaGrade[] = []
  const colunasOrdenadas = [...colunas].sort((a, b) => a.indice - b.indice)

  let secao: SecaoGrade | undefined
  let ultimaLinha: LinhaGrade | undefined

  for (let pagina = 0; pagina < linhasPorPagina.length; pagina += 1) {
    const linhasPagina = linhasPorPagina[pagina]
    const inicio = pagina === paginaCabecalho ? indiceCabecalho + 1 : 0

    for (let indice = inicio; indice < linhasPagina.length; indice += 1) {
      const linhaDaPagina = linhasPagina[indice]
      // Palavra a palavra: as colunas da súmula não têm bordas, então o que
      // separa uma célula da outra é a coluna em que a palavra cai. Juntar
      // palavras por vão horizontal falha quando dois campos se tocam.
      const celulas = linhaDaPagina.itens.map((item) => ({
        texto: item.texto,
        centro: (item.x + item.x2) / 2,
        x: item.x,
      }))
      if (celulas.length === 0) continue

      const textos = celulas.map((celula) => celula.texto)

      // Cabeçalho repetido em outra página.
      if (ehLinhaDeCabecalho(textos)) continue
      // Número de página / rodapé.
      if (celulas.length <= 2 && celulas.every((celula) => /^\d{1,4}$/.test(celula.texto) && celula.x > 380)) {
        continue
      }
      // Faixa do próprio cabeçalho (restos de rótulos quebrados).
      if (pagina === paginaCabecalho && Math.abs(linhaDaPagina.y - yCabecalho) <= FAIXA_CABECALHO) {
        continue
      }

      if (pareceSecao(textos) && celulas.length <= 3) {
        const codigo = textos.join(' ')
        const lido = lerCodigoCategoria(codigo)
        if (lido.categoriaIdade || lido.categoriaPeso) {
          secao = {
            codigo,
            ...(lido.sexo ? { sexo: lido.sexo } : {}),
            ...(lido.categoriaIdade ? { categoriaIdade: lido.categoriaIdade } : {}),
            ...(lido.categoriaPeso ? { categoriaPeso: lido.categoriaPeso } : {}),
          }
          ultimaLinha = undefined
          continue
        }
      }

      const valores = new Map<number, string>()
      for (const celula of celulas) {
        const indiceColuna = colunaDaCelula(celula, posicoes)
        if (indiceColuna == null) continue
        const anterior = valores.get(indiceColuna)
        valores.set(indiceColuna, anterior ? `${anterior} ${celula.texto}` : celula.texto)
      }

      // Linha de continuação de um nome quebrado em duas alturas.
      if (valores.size <= 2 && ultimaLinha) {
        const colunaNome = colunasOrdenadas.find(
          (coluna) => coluna.campo === 'nome' || coluna.campo === 'atleta',
        )
        const primeira = [...valores.entries()][0]
        if (colunaNome && primeira && primeira[0] === colunaNome.indice && !/\d/.test(primeira[1])) {
          const atual = ultimaLinha.valores[colunaNome.indice] ?? ''
          ultimaLinha.valores[colunaNome.indice] = `${atual} ${primeira[1]}`.trim()
          continue
        }
      }

      // Linha sem nome e sem número não é atleta (título solto, legenda).
      const temNome = colunas.some(
        (coluna) =>
          (coluna.campo === 'nome' || coluna.campo === 'sobrenome' || coluna.campo === 'atleta') &&
          valores.has(coluna.indice),
      )
      if (!temNome) continue

      const linha: LinhaGrade = {
        valores: colunas.map((coluna) => (valores.get(coluna.indice) ?? '').trim()),
        numero: linhas.length + 1,
        pagina: pagina + 1,
        ...(secao ? { secao } : {}),
      }

      linhas.push(linha)
      ultimaLinha = linha
    }
  }

  if (linhas.length === 0) {
    throw new Error(
      `Li o cabeçalho de "${origem}", mas não encontrei nenhuma linha de atleta embaixo dele.`,
    )
  }

  return {
    formato: 'pdf',
    origem,
    ...(titulo ? { titulo } : {}),
    paginas: linhasPorPagina.length,
    colunas,
    linhas,
    avisos,
  }
}
