import type { LinhaImportada } from '@/lib/importacao-resultados/tipos'

export type ResultadoOpcao = { data?: null | string; id: number; titulo: string }

export type CompeticaoOpcao = {
  cidade?: null | string
  dataInicio?: null | string
  id: number
  nome: string
}

/** Linha da conferência: a linha lida mais o controle de inclusão. */
export type LinhaEdicao = LinhaImportada & { chave: string; incluir: boolean }

export type RespostaImportacao = {
  criado: boolean
  id: number | string
  ignoradas?: number
  linhas: number
  url: string
}
