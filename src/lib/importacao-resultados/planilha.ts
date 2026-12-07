/**
 * Leitura de súmulas em planilha (XLSX/CSV) e em texto colado.
 *
 * A súmula em PDF nasce de uma planilha. Quando a federação tem o arquivo
 * original, ler a planilha é mais fiel do que ler o PDF — e o owlcms já exporta
 * a classificação em XLSX. Tudo termina na mesma grade de linhas e colunas que
 * o leitor de PDF produz.
 *
 * O export do owlcms tem um cabeçalho de dois níveis: a primeira linha traz os
 * grupos ("Snatch", "Clean&Jerk", "Total") em células mescladas e a segunda
 * traz os rótulos de verdade ("1", "2", "3", "Max", "Rank"). Ler só a primeira
 * linha transforma arranco e arremesso em cinco colunas repetidas e concatena
 * as marcas ("10 11 12" vira 101112). Por isso a leitura olha o par de linhas.
 */

import ExcelJS from 'exceljs'
import {
  CAMPOS_DE_CATEGORIA,
  ehLinhaDeCabecalho,
  ehTentativa,
  lerGrupo,
  montarColunas,
  montarColunasPorGrupo,
  pareceSecao,
} from './colunas'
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

const mesmasCelulas = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((celula, indice) => celula.trim() === b[indice]?.trim())

/** Assinatura das colunas: duas abas só somam se a tabela for a mesma. */
const assinaturaDeColunas = (colunas: ColunaGrade[]): string => {
  const partes = colunas.map(
    (coluna) => `${coluna.campo}|${coluna.grupo ?? ''}|${coluna.tentativa ?? ''}`,
  )
  // Coluna vazia no fim da planilha não muda a tabela.
  while (partes.length > 0 && partes[partes.length - 1].startsWith('ignorar|')) partes.pop()
  return partes.join(';')
}

type GradeDaMatriz = {
  avisos: string[]
  colunas: ColunaGrade[]
  linhas: LinhaGrade[]
  titulo?: string
}

/**
 * Extrai a grade de uma matriz de células.
 *
 * `completa` é a matriz em que a célula mesclada repete o valor do canto
 * superior esquerdo — é o que permite ler o cabeçalho de dois níveis, em que os
 * rótulos do nome e da categoria estão mesclados na vertical. `propria` traz só
 * o valor da própria célula; nas linhas de atleta ela evita que a mesclagem
 * vertical (empate de colocação, por exemplo) duplique o nome.
 */
const gradeDaMatriz = (
  completa: string[][],
  propria: string[][] = completa,
): GradeDaMatriz | null => {
  const linhasCabecalho = completa.map((linha) => linha.map((celula) => celula.trim()))
  const linhasDados = propria.map((linha) => linha.map((celula) => celula.trim()))

  let indiceCabecalho = -1
  for (let indice = 0; indice < linhasCabecalho.length; indice += 1) {
    if (ehLinhaDeCabecalho(linhasCabecalho[indice] ?? [])) {
      indiceCabecalho = indice
      break
    }
  }

  if (indiceCabecalho < 0) return null

  const linhaDeCima = linhasCabecalho[indiceCabecalho]
  const linhaDeBaixo = linhasCabecalho[indiceCabecalho + 1] ?? []

  // Cabeçalho de dois níveis: em cima ficam os grupos (mesclados na horizontal)
  // e embaixo os rótulos das tentativas. A linha de baixo é a que vale.
  const duasLinhas =
    ehLinhaDeCabecalho(linhaDeBaixo) &&
    (linhaDeCima.some((celula) => lerGrupo(celula) !== null) ||
      linhaDeBaixo.some((celula) => ehTentativa(celula)))

  const indiceRotulos = duasLinhas ? indiceCabecalho + 1 : indiceCabecalho
  const rotulos = (linhasCabecalho[indiceRotulos] ?? []).map((titulo) => ({ titulo }))

  let colunas: ColunaGrade[]
  let avisos: string[]

  if (duasLinhas) {
    const grupos = linhaDeCima.map((celula) => lerGrupo(celula))
    ;({ colunas, avisos } = montarColunasPorGrupo(rotulos, grupos))
  } else {
    // Linha de grupos (Arranco/Arremesso/Total) fica logo acima do cabeçalho.
    const grupos: string[] = []
    for (const celula of linhasCabecalho[indiceCabecalho - 1] ?? []) {
      const grupo = lerGrupo(celula)
      if (grupo && !grupos.includes(celula)) grupos.push(celula)
    }
    ;({ colunas, avisos } = montarColunas(rotulos, grupos))
  }

  const linhasGrade: LinhaGrade[] = []
  const totalColunas = Math.max(...linhasCabecalho.map((linha) => linha.length), rotulos.length, 0)
  const indicesDeCategoria = new Set(
    colunas
      .filter((coluna) => CAMPOS_DE_CATEGORIA.has(coluna.campo))
      .map((coluna) => coluna.indice),
  )

  let secao: SecaoGrade | undefined

  for (let indice = indiceRotulos + 1; indice < linhasCabecalho.length; indice += 1) {
    const valores = Array.from(
      { length: totalColunas },
      (_, coluna) => linhasDados[indice]?.[coluna] ?? '',
    )
    const preenchidas = valores.filter(Boolean)
    if (preenchidas.length === 0) continue

    // Cabeçalho repetido (planilha longa que repete o título a cada página).
    if (ehLinhaDeCabecalho(linhasCabecalho[indice] ?? [])) continue
    if (duasLinhas && mesmasCelulas(linhasCabecalho[indice] ?? [], linhaDeCima)) continue

    const celulasPreenchidas = valores
      .map((valor, coluna) => ({ coluna, valor }))
      .filter((celula) => celula.valor)

    const temNome = colunas.some(
      (coluna) =>
        (coluna.campo === 'nome' || coluna.campo === 'sobrenome' || coluna.campo === 'atleta') &&
        valores[coluna.indice],
    )

    // Linha só com o código da categoria ("U15 M 60", "W40 77"): vale para as
    // linhas de baixo. Sem reconhecer o código, a seção é zerada — melhor
    // ficar sem categoria do que herdar a do bloco anterior.
    const soCategoria =
      celulasPreenchidas.length > 0 &&
      celulasPreenchidas.every((celula) => indicesDeCategoria.has(celula.coluna))

    if (
      !temNome &&
      (soCategoria ||
        (celulasPreenchidas.length <= 2 &&
          pareceSecao(celulasPreenchidas.map((celula) => celula.valor))))
    ) {
      const codigo = celulasPreenchidas.map((celula) => celula.valor).join(' ')
      const lido = lerCodigoCategoria(codigo)

      secao = lido.reconhecido
        ? {
            codigo,
            ...(lido.sexo ? { sexo: lido.sexo } : {}),
            ...(lido.categoriaIdade ? { categoriaIdade: lido.categoriaIdade } : {}),
            ...(lido.categoriaPeso ? { categoriaPeso: lido.categoriaPeso } : {}),
          }
        : undefined
      continue
    }

    if (!temNome) continue

    linhasGrade.push({
      valores: colunas.map((coluna) => valores[coluna.indice] ?? ''),
      numero: linhasGrade.length + 1,
      ...(secao ? { secao } : {}),
    })
  }

  const titulo = (() => {
    for (let indice = 0; indice < indiceCabecalho; indice += 1) {
      const celulas = (linhasCabecalho[indice] ?? []).filter(Boolean)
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

type Metadados = { cidade?: string; nome?: string }

/**
 * Nome da competição e cidade da aba de capa.
 *
 * O owlcms abre o arquivo com uma aba "Competição"/"Competition" trazendo
 * "Name :", "City :" e "Date :". Aproveitar o nome evita publicar o resultado
 * com o nome do arquivo ("Total_2026-12-07_00h10;12") como título.
 */
const lerMetadados = (livro: ExcelJS.Workbook): Metadados => {
  const metadados: Metadados = {}
  const rotulos: { campo: 'cidade' | 'nome'; padrao: RegExp }[] = [
    { campo: 'nome', padrao: /^(name|nome|competi[cç][aã]o|evento|torneio)\b/i },
    { campo: 'cidade', padrao: /^(city|cidade|local)\b/i },
  ]

  for (const aba of livro.worksheets) {
    for (let linha = 1; linha <= Math.min(aba.rowCount, 12); linha += 1) {
      for (let coluna = 1; coluna <= Math.min(aba.columnCount, 20); coluna += 1) {
        const rotulo = textoDaCelula(aba.getCell(linha, coluna).value)
          .replace(/\s*:\s*$/, '')
          .trim()
        const alvo = rotulos.find((item) => !metadados[item.campo] && item.padrao.test(rotulo))
        if (!alvo) continue

        const valor = textoDaCelula(aba.getCell(linha, coluna + 1).value).trim()
        if (valor) metadados[alvo.campo] = valor
      }
    }
  }

  return metadados
}

/**
 * Lê uma planilha XLSX.
 *
 * Percorre as abas: a primeira que tiver cabeçalho define as colunas; as
 * seguintes entram junto se o cabeçalho for o mesmo (é o caso do owlcms, que
 * exporta uma aba por sexo/sessão). As abas de resumo (melhor atleta, placar de
 * times) ficam de fora — e o aviso diz isso, para ninguém achar que faltou
 * atleta.
 */
export const extrairGradeXlsx = async (dados: Buffer, origem: string): Promise<Grade> => {
  const livro = new ExcelJS.Workbook()
  await livro.xlsx.load(dados as unknown as ExcelJS.Buffer)

  const metadados = lerMetadados(livro)
  const avisos: string[] = []
  let colunas: ColunaGrade[] | null = null
  let linhas: LinhaGrade[] = []
  let titulo: string | undefined = metadados.nome
  let abasUsadas = 0
  const abasIgnoradas: string[] = []

  for (const aba of livro.worksheets) {
    if (aba.rowCount < 2) continue

    const completa: string[][] = []
    const propria: string[][] = []

    for (let linha = 1; linha <= aba.rowCount; linha += 1) {
      const comMescla: string[] = []
      const semMescla: string[] = []

      for (let coluna = 1; coluna <= aba.columnCount; coluna += 1) {
        const celula = aba.getCell(linha, coluna)
        const valor = textoDaCelula(celula.value)
        semMescla.push(valor)
        // Célula mesclada não tem valor: o valor está no canto superior esquerdo.
        comMescla.push(valor || (celula.isMerged ? textoDaCelula(celula.master?.value) : ''))
      }

      completa.push(comMescla)
      propria.push(semMescla)
    }

    const extraida = gradeDaMatriz(completa, propria)
    if (!extraida) continue

    if (!colunas) {
      colunas = extraida.colunas
      linhas = extraida.linhas
      titulo = titulo ?? extraida.titulo
      avisos.push(...extraida.avisos)
      abasUsadas += 1
      continue
    }

    if (assinaturaDeColunas(extraida.colunas) !== assinaturaDeColunas(colunas)) {
      abasIgnoradas.push(aba.name)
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

  if (abasIgnoradas.length === 1) {
    avisos.push(
      `A aba "${abasIgnoradas[0]}" tem um cabeçalho diferente e ficou de fora — só as abas com a mesma tabela entram juntas.`,
    )
  } else if (abasIgnoradas.length > 1) {
    const nomes = abasIgnoradas
      .slice(0, 3)
      .map((nome) => `"${nome}"`)
      .join(', ')
    const resto = abasIgnoradas.length > 3 ? ` e mais ${abasIgnoradas.length - 3}` : ''
    avisos.push(
      `As abas ${nomes}${resto} têm um cabeçalho diferente e ficaram de fora — só as abas com a mesma tabela entram juntas.`,
    )
  }

  if (linhas.length === 0) {
    throw new Error(`A planilha "${origem}" tem cabeçalho, mas nenhuma linha de atleta.`)
  }

  return {
    formato: 'planilha',
    origem,
    titulo: titulo ?? nomeBase(origem),
    ...(metadados.cidade ? { cidade: metadados.cidade } : {}),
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
