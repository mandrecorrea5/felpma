/**
 * Tipos da importação de súmulas.
 *
 * A ideia é sempre a mesma: transformar o arquivo (PDF da súmula, planilha ou
 * texto colado) numa **grade** de linhas e colunas e, depois, numa lista de
 * linhas do campo `linhas` da coleção Resultados. Quem chama só precisa de
 * `analisarArquivo()`.
 */

/** Campo do resultado em que a coluna da origem se transforma. */
export const CAMPOS_COLUNA = [
  'ignorar',
  'sorteio',
  'nome',
  'sobrenome',
  'atleta',
  'sexo',
  'categoria',
  'categoriaIdade',
  'peso',
  'pesoCorporal',
  'clube',
  'nascimento',
  'arranco',
  'arremesso',
  'total',
  'colocacao',
  'tentativa',
] as const

export type CampoColuna = (typeof CAMPOS_COLUNA)[number]

/** Rótulos usados no painel para explicar o que foi reconhecido em cada coluna. */
export const ROTULO_CAMPO: Record<CampoColuna, string> = {
  ignorar: 'Ignorar',
  sorteio: 'Sorteio',
  nome: 'Nome',
  sobrenome: 'Sobrenome',
  atleta: 'Atleta (nome completo)',
  sexo: 'Sexo',
  categoria: 'Categoria (idade e peso)',
  categoriaIdade: 'Categoria de idade',
  peso: 'Categoria de peso',
  pesoCorporal: 'Peso corporal',
  clube: 'Clube / CT',
  nascimento: 'Nascimento',
  arranco: 'Arranco',
  arremesso: 'Arremesso',
  total: 'Total',
  colocacao: 'Colocação',
  tentativa: 'Tentativa',
}

/** Grupo de colunas que o cabeçalho da súmula separa (Arranco, Arremesso, Total). */
export type GrupoColuna = 'arranco' | 'arremesso' | 'total' | 'outro'

export type ColunaGrade = {
  /** Posição da coluna na grade (0-based). */
  indice: number
  /** Texto do cabeçalho como veio na origem ("Máx", "Peso Corporal", "1"). */
  titulo: string
  /** Grupo a que a coluna pertence, quando a origem informa. */
  grupo?: GrupoColuna
  /** Campo reconhecido automaticamente. */
  campo: CampoColuna
  /** Número da tentativa dentro do grupo (1, 2, 3) ou 4 para o "Máx". */
  tentativa?: number
  /** Coordenada X no PDF — só para diagnóstico. */
  x?: number
}

/** Categoria lida de uma linha de seção ("U13 M 32") que vale para as linhas abaixo. */
export type SecaoGrade = {
  codigo: string
  sexo?: 'M' | 'F'
  categoriaIdade?: string
  categoriaPeso?: string
}

export type LinhaGrade = {
  /** Valores alinhados com `Grade.colunas`. */
  valores: string[]
  secao?: SecaoGrade
  pagina?: number
  /** Número da linha na origem (1-based), para o usuário localizar no arquivo. */
  numero: number
}

export type Grade = {
  formato: 'pdf' | 'planilha' | 'texto'
  origem: string
  /** Título encontrado no topo do arquivo ("6ª Copa Kairós – Resultado Masculino"). */
  titulo?: string
  /** Cidade encontrada na capa da planilha ("São Luís"). */
  cidade?: string
  paginas?: number
  colunas: ColunaGrade[]
  linhas: LinhaGrade[]
  avisos: string[]
}

export type OrigemLinha = {
  linha: number
  pagina?: number
  secao?: string
}

/** Linha final, no formato do campo `linhas` da coleção Resultados. */
export type LinhaImportada = {
  atleta: string
  clube: string
  sexo: '' | 'F' | 'M'
  categoriaIdade: string
  categoriaPeso: string
  pesoCorporal?: number
  arranco: number
  arremesso: number
  total: number
  colocacao?: number
  /** Avisos que pedem conferência humana antes de gravar. */
  avisos: string[]
  origem: OrigemLinha
}

export type AnaliseImportacao = {
  grade: Grade
  linhas: LinhaImportada[]
  avisos: string[]
  resumo: {
    total: number
    comAviso: number
    semSexo: number
    semCategoriaIdade: number
    semCategoriaPeso: number
    semClube: number
    semTotal: number
  }
}

/** Opções que o painel manda junto com o arquivo. */
export type OpcoesAnalise = {
  /** Sexo para linhas que não trazem essa informação (súmula só de um sexo). */
  sexoPadrao?: '' | 'F' | 'M'
  /** Categoria de idade para linhas que não trazem essa informação. */
  categoriaIdadePadrao?: string
  /** Data da competição (ISO) usada para inferir a categoria pela idade. */
  dataReferencia?: string
}

export type ResultadoImportacao = {
  id: number | string
  criado: boolean
  linhas: number
  url: string
}
