/**
 * Normalização de texto e números das súmulas.
 *
 * Súmula vem de tudo quanto é lugar: PDF gerado de planilha, exportação do
 * owlcms, planilha feita à mão. Os mesmos dados aparecem como "25,10", "25.1",
 * "25,10 kg", "(12)", "—" ou "N/T". Aqui ficam as regras de leitura.
 */

/** Sem acento, sem espaço duplo, minúsculo. "Peso Corporal" → "peso corporal". */
export const normalizar = (valor: string): string =>
  valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** Só letras e números: "Classifi cação" → "classificacao". */
export const chave = (valor: string): string => normalizar(valor).replace(/[^a-z0-9]+/g, '')

/** Valores que significam "não tem" na súmula. */
const VALORES_VAZIOS = new Set([
  '',
  '-',
  '--',
  '---',
  '—',
  '–',
  'n/t',
  'nt',
  'n/d',
  'nd',
  'nm',
  'dns',
  'x',
  '?',
])

/** O texto é ausência de marca (traço, N/T, vazio)? */
export const ehVazio = (texto: null | string | undefined): boolean =>
  texto == null || VALORES_VAZIOS.has(normalizar(texto).replace(/\s/g, ''))

/**
 * Converte marca em número.
 *
 * Aceita "25,10", "25.10", "1.234,5", "25,10 kg", "(12)" (tentativa perdida),
 * "≤ 32". Devolve `null` para traço/N/T. Quando o número vem entre parênteses
 * (tentativa perdida no PDF do owlcms), o valor é mantido — quem decide se
 * conta para o máximo é o chamador, com `foiTentativaPerdida()`.
 */
export const paraNumero = (texto: null | string | number | undefined): null | number => {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null
  if (typeof texto !== 'string' || ehVazio(texto)) return null

  const bruto = texto
    .replace(/[()]/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/kg\b/gi, '')
    .replace(/[≤≥<>]/g, '')
    // "1º", "2ª" e "3." são colocação, não número solto.
    .replace(/[ºª°]$/g, '')
    .replace(/\.$/g, '')
    .replace(/\s/g, '')
    .trim()

  // "1.234,5" e "1,234.5" (milhar) — só o separador decimal interessa.
  const comMilhar = bruto.match(/^\d{1,3}([.,]\d{3})+([.,]\d+)?$/)
  const numero = comMilhar
    ? Number(bruto.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'))
    : Number(bruto.replace(',', '.'))

  return Number.isFinite(numero) ? numero : null
}

/** A marca estava entre parênteses (tentativa perdida)? */
export const foiTentativaPerdida = (texto: null | string | undefined): boolean =>
  typeof texto === 'string' && /^\s*\(.*\)\s*$/.test(texto)

/**
 * Rótulo de categoria de peso com a unidade, como o site publica: "32 kg",
 * "+110 kg". `40+`, `>110` e `+86` viram a mesma ideia: acima de N.
 */
export const rotuloPeso = (texto: null | string | undefined): string => {
  if (!texto) return ''
  const bruto = normalizar(texto)
  const achado = bruto.match(/(\d{1,3}(?:[.,]\d+)?)/)
  if (!achado) return ''

  const numero = Number(achado[1].replace(',', '.'))
  if (!Number.isFinite(numero) || numero <= 0) return ''

  const acima = /\+|>|acima/.test(bruto)
  return `${acima ? '+' : ''}${numero} kg`
}

/** Peso (kg) contido num rótulo de categoria: "Sub-13 – 32 kg" → 32. */
export const pesoDoRotulo = (texto: null | string | undefined): null | number => {
  if (!texto) return null
  const achado = normalizar(texto).match(/(\d{1,3}(?:[.,]\d+)?)\s*kg/)
  if (!achado) return null
  const numero = Number(achado[1].replace(',', '.'))
  return Number.isFinite(numero) ? numero : null
}

/** Nome próprio com as iniciais maiúsculas, preservando conectivos ("de", "da"). */
const CONECTIVOS = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])

export const capitalizarNome = (texto: string): string =>
  texto
    .toLocaleLowerCase('pt-BR')
    .split(' ')
    .filter(Boolean)
    .map((palavra, indice) =>
      indice > 0 && CONECTIVOS.has(palavra)
        ? palavra
        : palavra.charAt(0).toLocaleUpperCase('pt-BR') + palavra.slice(1),
    )
    .join(' ')

/** Todas as palavras em caixa alta? "SILVA" sim; "Silva" e "SILVA Júnior" não. */
export const soMaiusculas = (texto: string): boolean => {
  const letras = texto.replace(/[^A-Za-zÀ-ÿ]/g, '')
  return letras.length > 0 && letras === letras.toLocaleUpperCase('pt-BR')
}

/** Tem alguma palavra em caixa alta? */
export const temMaiusculas = (texto: string): boolean =>
  texto
    .split(/\s+/)
    .some((palavra) => palavra.replace(/[^A-Za-zÀ-ÿ]/g, '').length > 1 && soMaiusculas(palavra))

export const dataISO = (valor: null | string | undefined): string | undefined => {
  if (!valor) return undefined
  const bruto = valor.trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(bruto)) return bruto.slice(0, 10)

  const brasileira = bruto.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
  if (brasileira) {
    const [, dia, mes, ano] = brasileira
    const anoCompleto = ano.length === 2 ? `20${ano}` : ano
    return `${anoCompleto.padStart(4, '0')}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`
  }

  const data = new Date(bruto)
  return Number.isNaN(data.getTime()) ? undefined : data.toISOString().slice(0, 10)
}

/** Ano de nascimento a partir de "18/04/2020", "2020-04-18" ou "2020". */
export const anoNascimento = (valor: null | string | undefined): null | number => {
  if (!valor) return null
  const iso = dataISO(valor)
  const ano = iso ? Number(iso.slice(0, 4)) : Number(valor.trim().slice(0, 4))
  if (!Number.isFinite(ano) || ano < 1900 || ano > 2100) return null
  return ano
}
