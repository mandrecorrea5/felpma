/**
 * Importação da súmula: da planilha/PDF para as linhas do resultado.
 *
 * O painel faz duas chamadas: primeiro manda o arquivo aqui (`analisarArquivo`)
 * e recebe as linhas já montadas com os avisos; depois de conferir, manda de
 * volta as linhas revisadas para a coleção Resultados.
 */

import { CATEGORIAS_IDADE } from '../constants'
import { converterGrade, type ResultadoConversao } from './converter'
import { extrairGradePdf } from './pdf'
import { extrairGradeTexto, extrairGradeXlsx } from './planilha'
import type { AnaliseImportacao, Grade, OpcoesAnalise } from './tipos'

export type { AnaliseImportacao, Grade, LinhaImportada, OpcoesAnalise } from './tipos'
export { validarLinhas } from './gravar'
export { converterGrade } from './converter'

/** 15 MB é folgado para uma súmula de 100 atletas (PDF ou XLSX ficam em KB). */
export const TAMANHO_MAXIMO = 15 * 1024 * 1024

export type EntradaArquivo = {
  nome: string
  /** Conteúdo em base64 (PDF/XLSX). */
  base64?: string
  /** Tabela colada ou CSV em texto. */
  texto?: string
}

const extensao = (nome: string): string => {
  const achado = nome.toLowerCase().match(/\.([a-z0-9]+)$/)
  return achado ? achado[1] : ''
}

/** Sexo deduzido do título ("Resultado Masculino") ou das seções da súmula. */
export const inferirSexo = (grade: Grade): '' | 'F' | 'M' => {
  const titulo = `${grade.titulo ?? ''} ${grade.origem}`
  if (/feminino|female|women|\bfem\b/i.test(titulo)) return 'F'
  if (/masculino|male|\bmen\b/i.test(titulo)) return 'M'

  const sexos = new Set(
    grade.linhas.map((linha) => linha.secao?.sexo).filter((sexo): sexo is 'F' | 'M' => Boolean(sexo)),
  )
  if (sexos.size === 1) return [...sexos][0]
  return ''
}

/**
 * Lê o arquivo e devolve as linhas prontas para conferência.
 *
 * Não grava nada: quem grava é o endpoint de importação, depois da revisão.
 */
export const analisarArquivo = async (
  entrada: EntradaArquivo,
  opcoes: OpcoesAnalise = {},
): Promise<AnaliseImportacao> => {
  const nome = (entrada.nome || 'súmula').trim()
  const tipo = extensao(nome)

  let grade: Grade

  if (entrada.texto) {
    grade = extrairGradeTexto(entrada.texto, nome)
  } else if (entrada.base64) {
    const bytes = Buffer.from(entrada.base64, 'base64')
    if (bytes.byteLength === 0) throw new Error('O arquivo chegou vazio.')
    if (bytes.byteLength > TAMANHO_MAXIMO) {
      throw new Error('O arquivo passa de 15 MB. Mande só a súmula, sem imagens.')
    }

    const ehPdf = bytes.subarray(0, 4).toString('latin1') === '%PDF'
    const ehZip = bytes[0] === 0x50 && bytes[1] === 0x4b

    if (tipo === 'pdf' || ehPdf) {
      grade = await extrairGradePdf(new Uint8Array(bytes), nome)
    } else if (tipo === 'xlsx' || tipo === 'xlsm' || ehZip) {
      grade = await extrairGradeXlsx(bytes, nome)
    } else if (tipo === 'csv' || tipo === 'tsv' || tipo === 'txt') {
      grade = extrairGradeTexto(bytes.toString('utf8'), nome)
    } else if (tipo === 'xls') {
      throw new Error(
        'A planilha está no formato antigo (.xls). Abra no Excel e salve como .xlsx, ou exporte a aba em CSV.',
      )
    } else {
      throw new Error(
        `Não sei ler "${nome}". Mande o PDF da súmula, a planilha .xlsx/.csv ou cole a tabela no campo de texto.`,
      )
    }
  } else {
    throw new Error('Mande o arquivo da súmula ou cole a tabela.')
  }

  const sexoPadrao = opcoes.sexoPadrao ?? inferirSexo(grade)
  const { linhas, avisos, resumo }: ResultadoConversao = converterGrade(grade, {
    ...opcoes,
    ...(sexoPadrao ? { sexoPadrao } : {}),
  })

  return {
    grade,
    linhas,
    // O que o leitor achou do arquivo (aba ignorada, coluna do clube ausente)
    // precisa aparecer junto com os avisos das linhas.
    avisos: [...new Set([...grade.avisos, ...avisos])],
    resumo,
  }
}

/** Categorias válidas para o painel montar os seletores de correção. */
export const CATEGORIAS_PARA_CORRECAO = CATEGORIAS_IDADE
