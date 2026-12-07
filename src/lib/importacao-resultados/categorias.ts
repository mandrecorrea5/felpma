/**
 * Leitura das categorias da súmula.
 *
 * Cada software escreve do seu jeito: "U13 M 32" (owlcms), "Sub-13 – 32 kg"
 * (planilha da federação), "M35 70" (master com faixa de 5 anos), "YTH M 65".
 * A partir dessa string saem as três informações que o site usa: sexo, idade e
 * peso — inclusive quando a informação só aparece no cabeçalho da seção.
 */

import { CATEGORIAS_IDADE } from '../constants'
import { normalizar, rotuloPeso } from './texto'

/** Códigos de idade que aparecem nas súmulas. */
const IDADE_POR_CODIGO: { padrao: RegExp; valor: string }[] = [
  { padrao: /^(u|sub)13$|^inf(antil)?$/, valor: 'sub13' },
  { padrao: /^(u|sub)15$/, valor: 'sub15' },
  { padrao: /^(u|sub)17$|^yth$|^youth$|^juvenil$/, valor: 'sub17' },
  { padrao: /^(u|sub)20$|^jr$|^junior$/, valor: 'sub20' },
  { padrao: /^(u|sub)23$/, valor: 'sub23' },
  { padrao: /^(sr|senior|adulto|open)$/, valor: 'senior' },
  // "m" sozinho é sexo masculino; master chega como "M35"/"Master" e já foi normalizado.
  { padrao: /^master$/, valor: 'master' },
]

const SEXO_FEMININO = new Set(['f', 'fem', 'fem.', 'feminino', 'w', 'women', 'woman', 'female'])
const SEXO_MASCULINO = new Set(['m', 'masc', 'masc.', 'masculino', 'men', 'man', 'male'])

/** Sexo a partir de "M", "F", "W", "Masculino"…; `null` quando não dá para saber. */
export const lerSexo = (valor: null | string | undefined): null | 'F' | 'M' => {
  if (!valor) return null
  const texto = normalizar(valor).replace(/[.:]/g, '')
  if (SEXO_FEMININO.has(texto)) return 'F'
  if (SEXO_MASCULINO.has(texto)) return 'M'
  return null
}

export type CodigoCategoria = {
  sexo?: 'F' | 'M'
  categoriaIdade?: string
  categoriaPeso?: string
  /** O texto tem cara de código de categoria (mesmo que só parte dele). */
  reconhecido: boolean
}

/**
 * Decompõe o código da súmula.
 *
 * "U13 M 38" → Sub-13, masculino, 38 kg
 * "INF W 40+" → Sub-13, feminino, +40 kg
 * "M35 70" → Master, 70 kg
 * "SR M >110" → Sênior, masculino, +110 kg
 */
export const lerCodigoCategoria = (valor: null | string | undefined): CodigoCategoria => {
  if (!valor) return { reconhecido: false }

  // "M30 95" / "W40 77": a letra grudada na faixa diz o sexo, e a faixa em si é
  // master. Sem guardar a letra, o atleta master fica sem sexo.
  let sexoDaFaixa: 'F' | 'M' | undefined

  const codigo = normalizar(valor)
    .replace(/[·•|]/g, ' ')
    .replace(/[–—]/g, ' ')
    // "Sub-13", "Sub 13" e "sub13" viram a mesma coisa.
    .replace(/\b(sub|u)\s*[-.]?\s*(\d{2})\b/g, '$1$2')
    // "Master 30+" — a faixa em si não existe no site. Só corta quando vem com
    // o "+": sem ele, o número é a categoria de peso ("M35 70" → master, 70 kg).
    // Precisa vir antes da troca de "M35"/"W40": depois dela, "W40 86+" já é
    // "master 86+" e a categoria de peso seria cortada junto.
    .replace(/\bmaster\s*[-.]?\s*(\d{2})\s*\+/g, 'master')
    // Faixa de master ("M35") é idade, não sexo nem peso. Só vale sem espaço:
    // "U13 M 32" é sexo masculino + 32 kg, não master.
    .replace(/\b([mw])(\d{2})\+?\b/g, (_todo, letra: string) => {
      if (!sexoDaFaixa) sexoDaFaixa = letra.toLowerCase() === 'w' ? 'F' : 'M'
      return 'master'
    })
    // "32 kg" e "32kg" viram "32".
    .replace(/\b(\d{1,3}(?:[.,]\d+)?)\s*kg\b/g, '$1')
    .replace(/\schave\b/g, ' ')
    .trim()

  if (!codigo) return { reconhecido: false }

  const resultado: CodigoCategoria = { reconhecido: false }
  if (sexoDaFaixa) {
    resultado.sexo = sexoDaFaixa
    resultado.reconhecido = true
  }

  for (const token of codigo.split(/[\s,/]+/).filter(Boolean)) {
    const idade = IDADE_POR_CODIGO.find((item) => item.padrao.test(token))
    if (idade && !resultado.categoriaIdade) {
      resultado.categoriaIdade = idade.valor
      resultado.reconhecido = true
      continue
    }

    const sexo = lerSexo(token)
    if (sexo && !resultado.sexo) {
      resultado.sexo = sexo
      resultado.reconhecido = true
      continue
    }

    // Peso: "32", "40+", "+86", ">110", "110,5".
    if (!resultado.categoriaPeso && /^\+?>?\+?\d{1,3}([.,]\d+)?\+?$/.test(token)) {
      resultado.categoriaPeso = rotuloPeso(token) || undefined
      resultado.reconhecido = true
    }
  }

  return resultado
}

/** Faixa de idade do site a partir dos anos completos na competição. */
export const categoriaIdadePorAnos = (anos: null | number | undefined): string | undefined => {
  if (anos == null || !Number.isFinite(anos) || anos <= 0) return undefined
  if (anos <= 13) return 'sub13'
  if (anos <= 15) return 'sub15'
  if (anos <= 17) return 'sub17'
  if (anos <= 20) return 'sub20'
  if (anos <= 23) return 'sub23'
  if (anos < 35) return 'senior'
  return 'master'
}

/** O valor existe em `CATEGORIAS_IDADE`? Evita gravar uma categoria inventada. */
export const ehCategoriaIdade = (valor: null | string | undefined): boolean =>
  Boolean(valor) && CATEGORIAS_IDADE.some((categoria) => categoria.value === valor)

/** Rótulo da categoria ("Sub-13") para mensagens — cai no próprio valor. */
export const rotuloCategoriaIdade = (valor: null | string | undefined): string =>
  CATEGORIAS_IDADE.find((categoria) => categoria.value === valor)?.label ?? valor ?? ''
