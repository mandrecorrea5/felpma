import type { Inscricao } from '@/payload-types'

/**
 * Funções puras sobre "quem está inscrito".
 *
 * Sem `server-only` e sem acesso ao Payload: este módulo é importado também por
 * coleções e pela exportação de CSV, que rodam no CLI do Payload (migrations,
 * seed) — onde o `server-only` do Next lançaria erro.
 */

/** Chave estável de uma pessoa no painel: a conta ou um dependente. */
export const chaveDoInscrito = (dependenteId: null | number | string | undefined): string =>
  dependenteId == null || dependenteId === '' ? 'conta' : `dep-${dependenteId}`

/** Id do dependente de uma inscrição (a relação pode vir expandida ou só o id). */
export const dependenteIdDaInscricao = (
  inscricao: Pick<Inscricao, 'dependente'>,
): null | number => {
  const dependente = inscricao.dependente
  if (dependente == null) return null
  return typeof dependente === 'object' ? dependente.id : dependente
}

/**
 * Nome de quem compete, com o snapshot como fonte da verdade.
 *
 * `inscritoNome` é gravado no envio; inscrições antigas (e as criadas antes deste
 * campo) caem no dependente ou, por fim, na conta.
 */
export const nomeDoInscrito = (
  inscricao: Pick<Inscricao, 'atleta' | 'dependente' | 'inscritoNome'>,
): string => {
  const congelado = typeof inscricao.inscritoNome === 'string' ? inscricao.inscritoNome.trim() : ''
  if (congelado) return congelado

  const dependente = typeof inscricao.dependente === 'object' ? inscricao.dependente : null
  if (dependente?.nome) return dependente.nome

  const atleta = typeof inscricao.atleta === 'object' ? inscricao.atleta : null
  return atleta?.nome ?? 'Atleta'
}
