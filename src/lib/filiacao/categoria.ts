import type { CategoriaFiliacaoAtleta } from './constantes'

/**
 * Idade de referência da temporada: 31/12 do ano da filiação.
 *
 * É a mesma regra das categorias de idade das competições. Sem data válida,
 * devolve `null` — a filiação não deve adivinhar categoria.
 */
export const idadeNaTemporada = (
  nascimentoISO: null | string | undefined,
  temporada: number,
): null | number => {
  if (!nascimentoISO) return null
  const nascimento = new Date(nascimentoISO)
  if (Number.isNaN(nascimento.getTime())) return null

  const referencia = new Date(`${temporada}-12-31T12:00:00`)
  let idade = referencia.getFullYear() - nascimento.getFullYear()
  const mes = referencia.getMonth() - nascimento.getMonth()
  if (mes < 0 || (mes === 0 && referencia.getDate() < nascimento.getDate())) idade--
  return idade
}

/**
 * Categoria de filiação a partir da idade.
 *
 * O site já trabalha com Sub-23 e Sênior nas competições; na filiação a
 * federação cobra as duas como "Adulto" (21 a 34 anos). Master começa aos 35,
 * igual à classificação esportiva já usada no projeto.
 */
export const categoriaFiliacaoPorIdade = (
  nascimentoISO: null | string | undefined,
  temporada: number,
): CategoriaFiliacaoAtleta | null => {
  const idade = idadeNaTemporada(nascimentoISO, temporada)
  if (idade == null || idade < 0) return null
  if (idade <= 13) return 'sub13'
  if (idade <= 15) return 'sub15'
  if (idade <= 17) return 'sub17'
  if (idade <= 20) return 'sub20'
  if (idade < 35) return 'adulto'
  return 'master'
}

/** A filiação de atleta é de menor? A regra é a idade civil no dia da solicitação. */
export const menorDeIdade = (nascimentoISO: null | string | undefined, referencia = new Date()): boolean => {
  if (!nascimentoISO) return false
  const nascimento = new Date(nascimentoISO)
  if (Number.isNaN(nascimento.getTime())) return false
  let idade = referencia.getFullYear() - nascimento.getFullYear()
  const mes = referencia.getMonth() - nascimento.getMonth()
  if (mes < 0 || (mes === 0 && referencia.getDate() < nascimento.getDate())) idade--
  return idade < 18
}
