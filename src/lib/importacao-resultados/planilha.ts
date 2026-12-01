/**
 * Leitura de súmulas em planilha (XLSX/CSV) e em texto colado.
 *
 * A súmula em PDF nasce de uma planilha. Quando a federação tem o arquivo
 * original, ler a planilha é mais fiel do que ler o PDF — e o owlcms já exporta
 * a classificação em XLSX. Tudo termina na mesma grade de linhas e colunas que
 * o leitor de PDF produz.
 */

import ExcelJS from 'exceljs'
import { ehLinhaDeCabecalho, lerGrupo, montarColunas, pareceSecao } from './colunas'
import { lerCodigoCategoria } from './categorias'
import type { ColunaGrade, Grade, LinhaGrade, SecaoGrade } from './tipos'

/** Valor de uma célula do ExcelJS como texto. */
const textoDaCelula = (valor: unknown): string => {
  if (valor == null) return ''
  if (typeof valor === 'string') return valor.trim()
  if (typeof valor === 'number' || typeof valor === 'bigint') return String(valor)
  if (typeof valor === 'boolean') return ''
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return ''
    const dia = String(valor.getUTCDate()).padStart(2, '0')
    const mes = String(valor.getUTCMonth() + 1).padStart(2, '0')
    return `${dia}/${mes}/${valor.getUTCFullYear()}`
  }
  if (typeof valor === 'object') {
    const registro = valor as Record<string, unknown>
    if (Array.isArray(registro.richText)) {
      return registro.richText
        .map((pedaco) => (pedaco as { text?: string }).text ?? '')
        .join('')
        .trim()
    }
    if (typeof registro.text === 'string') return registro.text.trim()
    if ('result' in registro) return textoDaCelula(registro.result)
    if (typeof registro.formula === 'string') return ''
  }
  return ''
}

/** Divide uma linha de CSV/TSV respeitando aspas. */
const dividirLinha = (linha: string, separador: string): string[] => {
  const celulas: string[] = []
  let atual = ''
  let dentroDeAspas = false

  for (let indice = 0; indice < linha.length; indice += 1) {
    const caractere = linha[indice]

    if (caractere === '"') {
      if (dentroDeAspas && linha[indice + 1] === '"') {
        atual += '"'
        indice += 1
      } else {
        dentroDeAspas = !dentroDeAspas
      }
      continue
    }

    if (caractere === separador && !dentroDeAspas) {
      celulas.push(atual.trim())
      atual = ''
      continue
    }

    atual += caractere
  }

  celulas.push(atual.trim())
  return celulas
}

/** Adivinha o separador pelo cabeçalho: ponto e vírgula é o padrão no Brasil. */
const separadorProvavel = (texto: string): string => {
  const primeiraLinha = texto.split(/\r?\n/).find((linha) => linha.trim()) ?? ''
  const candidatos = [';', '\t', ',', '|']
  let melhor = ';'
  let maior = 0

  for (const candidato of candidatos) {
    const total = primeiraLinha.split(candidato).length - 1
    if (total > maior) {
      maior = total
      melhor = candidato
    }
  }

  return melhor
}

export const matrizDeCsv = (texto: string): string[][] => {
  const separador = separadorProvavel(texto)
  return texto
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((linha) => linha.trim().length > 0)
    .map((linha) => dividirLinha(linha, separador))
}

export const matrizDeTexto = matrizDeCsv

/** Extrai a grade de uma matriz de células. */
const gradeDaMatriz = (
  matriz: string[][],
): null | { colunas: ColunaGrade[]; linhas: LinhaGrade[]; titulo?: string; avisos: string[] } => {
  const linhas = matriz.map((linha) => linha.map((celula) => celula.trim()))

  let indiceCabecalho = -1
  for (let indice = 0; indice < linhas.length; indice += 1) {
    if (ehLinhaDeCabecalho(linhas[indice] ?? [])) {
      indiceCabecalho = indice
      break
    }
  }

  if (indiceCabecalho < 0) return null

  const cabecalho = linhas[indiceCabecalho]
  const rotulos = cabecalho.map((titulo) => ({ titulo }))

  // Linha de grupos (Arranco/Arremesso/Total) fica logo acima do cabeçalho.
  const grupos: string[] = []
  for (const celula of linhas[indiceCabecalho - 1] ?? []) {
    const grupo = lerGrupo(celula)
    if (grupo && !grupos.includes(celula)) grupos.push(celula)
  }

  const { colunas, avisos } = montarColunas(rotulos, grupos)
  const linhasGrade: LinhaGrade[] = []
  const totalColunas = Math.max(...linhas.map((linha) => linha.length), cabecalho.length)

  let secao: SecaoGrade | undefined

  for (let indice = indiceCabecalho + 1; indice < linhas.length; indice += 1) {
    const valores = Array.from({ length: totalColunas }, (_, coluna) => linhas[indice][coluna] ?? '')
    const preenchidas = valores.filter(Boolean)
    if (preenchidas.length === 0) continue

    // Cabeçalho repetido (planilha longa que repete o título a cada página).
    if (ehLinhaDeCabecalho(preenchidas)) continue

    if (preenchidas.length <= 2 && pareceSecao(preenchidas)) {
      const codigo = preenchidas.join(' ')
      const lido = lerCodigoCategoria(codigo)
      if (lido.categoriaIdade || lido.categoriaPeso) {
        secao = {
          codigo,
          ...(lido.sexo ? { sexo: lido.sexo } : {}),
          ...(lido.categoriaIdade ? { categoriaIdade: lido.categoriaIdade } : {}),
          ...(lido.categoriaPeso ? { categoriaPeso: lido.categoriaPeso } : {}),
        }
        continue
      }
    }

    const temNome = colunas.some(
      (coluna) =>
        (coluna.campo === 'nome' || coluna.campo === 'sobrenome' || coluna.campo === 'atleta') &&
        valores[coluna.indice],
    )
    if (!temNome) continue

    linhasGrade.push({
      valores: colunas.map((coluna) => valores[coluna.indice] ?? ''),
      numero: linhasGrade.length + 1,
      ...(secao ? { secao } : {}),
    })
  }

  const titulo = (() => {
    for (let indice = 0; indice < indiceCabecalho; indice += 1) {
      const celulas = (linhas[indice] ?? []).filter(Boolean)
      // A linha de grupos (Arranco/Arremesso/Total) não é título.
      if (celulas.every((celula) => lerGrupo(celula) !== null)) continue
      const texto = celulas.join(' ')
      if (texto) return texto
    }
    return undefined
  })()

  return {
    colunas,
    linhas: linhasGrade,
    ...(titulo ? { titulo } : {}),
    avisos,
  }
}

/** Nome do arquivo sem extensão, para o título da importação. */
const nomeBase = (origem: string): string => origem.replace(/\.[^.]+$/, '')

/**
 * Lê uma planilha XLSX.
 *
 * Percorre as abas: a primeira que tiver cabeçalho define as colunas; as
 * seguintes entram junto se o cabeçalho for o mesmo (é o caso do owlcms, que
 * exporta uma aba por sessão).
 */
export const extrairGradeXlsx = async (dados: Buffer, origem: string): Promise<Grade> => {
  const livro = new ExcelJS.Workbook()
  await livro.xlsx.load(dados as unknown as ExcelJS.Buffer)

  const avisos: string[] = []
  let colunas: ColunaGrade[] | null = null
  let linhas: LinhaGrade[] = []
  let titulo: string | undefined
  let abasUsadas = 0

  for (const aba of livro.worksheets) {
    if (aba.rowCount < 2) continue

    const matriz: string[][] = []
    for (let linha = 1; linha <= aba.rowCount; linha += 1) {
      const valores: string[] = []
      for (let coluna = 1; coluna <= aba.columnCount; coluna += 1) {
        const celula = aba.getCell(linha, coluna)
        // Célula mesclada não tem valor: o valor está no canto superior esquerdo.
        const valor = celula.value ?? (celula.isMerged ? celula.master?.value : null)
        valores.push(textoDaCelula(valor))
      }
      matriz.push(valores)
    }

    const extraida = gradeDaMatriz(matriz)
    if (!extraida) continue

    if (!colunas) {
      colunas = extraida.colunas
      linhas = extraida.linhas
      titulo = extraida.titulo
      avisos.push(...extraida.avisos)
      abasUsadas += 1
      continue
    }

    const mesmaColuna =
      extraida.colunas.length === colunas.length &&
      extraida.colunas.every((coluna, indice) => coluna.campo === colunas?.[indice]?.campo)

    if (!mesmaColuna) {
      avisos.push(`A aba "${aba.name}" tem colunas diferentes e ficou de fora.`)
      continue
    }

    // A seção de uma aba não vale para a seguinte: cada aba traz a sua.
    for (const linha of extraida.linhas) {
      linhas.push({ ...linha, numero: linhas.length + 1 })
    }
    abasUsadas += 1
  }

  if (!colunas) {
    throw new Error(
      `Não achei a tabela de resultados em "${origem}". A planilha precisa de uma linha de cabeçalho com Atleta, Clube, Arranco, Arremesso e Total.`,
    )
  }

  if (abasUsadas > 1) avisos.push(`Dados lidos de ${abasUsadas} abas da planilha.`)

  if (linhas.length === 0) {
    throw new Error(`A planilha "${origem}" tem cabeçalho, mas nenhuma linha de atleta.`)
  }

  return {
    formato: 'planilha',
    origem,
    ...(titulo ?? nomeBase(origem) ? { titulo: titulo ?? nomeBase(origem) } : {}),
    colunas,
    linhas,
    avisos,
  }
}

/** Lê CSV (ou texto colado) como se fosse uma planilha. */
export const extrairGradeTexto = (texto: string, origem: string): Grade => {
  const matriz = matrizDeTexto(texto)
  const extraida = gradeDaMatriz(matriz)

  if (!extraida) {
    throw new Error(
      'Não achei o cabeçalho da tabela no texto. Cole a tabela com a primeira linha de títulos (Atleta, Clube, Arranco, Arremesso, Total).',
    )
  }

  if (extraida.linhas.length === 0) {
    throw new Error('O texto tem cabeçalho, mas nenhuma linha de atleta embaixo.')
  }

  return {
    formato: 'texto',
    origem,
    ...(extraida.titulo ? { titulo: extraida.titulo } : {}),
    colunas: extraida.colunas,
    linhas: extraida.linhas,
    avisos: extraida.avisos,
  }
}
