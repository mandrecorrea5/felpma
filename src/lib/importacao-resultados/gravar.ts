/**
 * Validação das linhas antes de gravar.
 *
 * O painel manda de volta o que foi lido — e o que o operador corrigiu. A
 * validação aqui é a última barreira: só entra no banco o que atende ao que a
 * coleção Resultados exige (nome, sexo, categoria de idade e categoria de peso).
 */

import { CATEGORIAS_IDADE } from '../constants'

export type LinhaParaGravar = {
  atleta: string
  clube?: string
  sexo: 'F' | 'M'
  categoriaIdade: string
  categoriaPeso: string
  pesoCorporal?: number
  arranco: number
  arremesso: number
  total: number
  colocacao?: number
}

const CATEGORIAS = new Set<string>(CATEGORIAS_IDADE.map((categoria) => categoria.value))

const texto = (valor: unknown, limite: number): string =>
  typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim().slice(0, limite) : ''

const numero = (valor: unknown): null | number => {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor === 'string' && valor.trim()) {
    const convertido = Number(valor.replace(',', '.'))
    return Number.isFinite(convertido) ? convertido : null
  }
  return null
}

/** Valida e normaliza as linhas vindas do painel. */
export const validarLinhas = (entrada: unknown): { linhas: LinhaParaGravar[]; erros: string[] } => {
  const erros: string[] = []
  const linhas: LinhaParaGravar[] = []

  if (!Array.isArray(entrada) || entrada.length === 0) {
    return { linhas, erros: ['Nenhuma linha para importar.'] }
  }

  if (entrada.length > 1000) {
    return { linhas, erros: ['Mais de 1000 linhas de uma vez. Importe por competição.'] }
  }

  entrada.forEach((bruta, indice) => {
    if (typeof bruta !== 'object' || bruta == null) {
      erros.push(`Linha ${indice + 1}: formato inválido.`)
      return
    }

    const registro = bruta as Record<string, unknown>
    const atleta = texto(registro.atleta, 160)
    const sexo = registro.sexo === 'M' || registro.sexo === 'F' ? registro.sexo : null
    const categoriaIdade = texto(registro.categoriaIdade, 20)
    const categoriaPeso = texto(registro.categoriaPeso, 40)
    const clube = texto(registro.clube, 120)

    const problemas: string[] = []
    if (!atleta) problemas.push('sem nome')
    if (!sexo) problemas.push('sem sexo')
    if (!categoriaIdade) problemas.push('sem categoria de idade')
    else if (!CATEGORIAS.has(categoriaIdade)) problemas.push(`categoria de idade "${categoriaIdade}" inválida`)
    if (!categoriaPeso) problemas.push('sem categoria de peso')

    if (problemas.length > 0) {
      erros.push(`Linha ${indice + 1}${atleta ? ` (${atleta})` : ''}: ${problemas.join(', ')}.`)
      return
    }

    const arranco = Math.max(0, numero(registro.arranco) ?? 0)
    const arremesso = Math.max(0, numero(registro.arremesso) ?? 0)
    const totalInformado = numero(registro.total)
    const total = totalInformado != null && totalInformado > 0 ? totalInformado : arranco + arremesso

    const pesoCorporal = numero(registro.pesoCorporal)
    const colocacaoInformada = numero(registro.colocacao)
    const colocacao =
      colocacaoInformada != null && colocacaoInformada > 0 ? Math.round(colocacaoInformada) : undefined

    linhas.push({
      atleta,
      sexo: sexo as 'F' | 'M',
      categoriaIdade,
      categoriaPeso,
      arranco,
      arremesso,
      total,
      ...(clube ? { clube } : {}),
      ...(pesoCorporal != null && pesoCorporal > 0 ? { pesoCorporal } : {}),
      ...(colocacao ? { colocacao } : {}),
    })
  })

  return { linhas, erros }
}

/** Recalcula a colocação pelo total dentro de cada categoria. */
export const recalcularColocacao = (linhas: LinhaParaGravar[]): LinhaParaGravar[] => {
  const grupos = new Map<string, LinhaParaGravar[]>()

  for (const linha of linhas) {
    const chave = `${linha.sexo}|${linha.categoriaIdade}|${linha.categoriaPeso}`
    grupos.set(chave, [...(grupos.get(chave) ?? []), linha])
  }

  for (const grupo of grupos.values()) {
    grupo.sort((a, b) => b.total - a.total)
    grupo.forEach((linha, indice) => {
      linha.colocacao = indice + 1
    })
  }

  return linhas
}

/** Chave para não duplicar atleta na mesma categoria ao acrescentar linhas. */
export const chaveDaLinha = (linha: { atleta: string; sexo: string; categoriaIdade: string; categoriaPeso: string }): string =>
  [linha.atleta.toLocaleLowerCase('pt-BR'), linha.sexo, linha.categoriaIdade, linha.categoriaPeso].join('|')
