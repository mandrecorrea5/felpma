import type { Access, FieldAccess } from 'payload'

/**
 * Quem é "do painel" e quem é "do site" é decidido pela COLEÇÃO do usuário.
 *
 * O Payload usa uma única função de acesso por operação e uma única tabela de
 * sessão (`payload-token`) — ele não sabe que `atletas` e `users` são universos
 * diferentes. Sem esta checagem, qualquer usuário autenticado (inclusive um
 * atleta) passaria em todo `access` que só pergunta "tem usuário?".
 */
type Usuario = {
  collection?: null | string
  id?: number | string
  role?: null | string
}

const comoUsuario = (user: unknown): Usuario | null => (user as Usuario | null) ?? null

export const doPainel = (user?: unknown): boolean => comoUsuario(user)?.collection === 'users'

export const doAtleta = (user?: unknown): boolean => comoUsuario(user)?.collection === 'atletas'

const painelAdmin = (user?: unknown): boolean => {
  const u = comoUsuario(user)
  return u?.collection === 'users' && u.role === 'admin'
}

/** Editor de conteúdo: gerencia notícias, competições, documentos e páginas. */
export const isAdminOrEditor = (user?: unknown): boolean => {
  const u = comoUsuario(user)
  return u?.collection === 'users' && (u.role === 'admin' || u.role === 'editor')
}

/** Secretaria: cuida do grupo Filiação, sem poder editar o conteúdo do site. */
export const isSecretariaUser = (user?: unknown): boolean => {
  const u = comoUsuario(user)
  return u?.collection === 'users' && u.role === 'secretaria'
}

/**
 * Quem pode operar a filiação: administrador ou secretaria.
 *
 * O editor de conteúdo fica de fora — a filiação tem dado pessoal (CPF,
 * comprovante, atestado) e histórico que não pertence à edição do site.
 */
export const podeGerenciarFiliacao = (user?: unknown): boolean => {
  const u = comoUsuario(user)
  return u?.collection === 'users' && (u.role === 'admin' || u.role === 'secretaria')
}

export const anyone: Access = () => true

/**
 * Quem edita o site (admin ou editor de conteúdo). Atleta e secretaria não
 * passam por aqui: a secretaria usa `gerenciaFiliacao` nos coleções próprias.
 */
export const authenticated: Access = ({ req: { user } }) => isAdminOrEditor(user)

/** Acesso às coleções do grupo Filiação (admin ou secretaria). */
export const gerenciaFiliacao: Access = ({ req: { user } }) =>
  podeGerenciarFiliacao(user)

export const gerenciaFiliacaoField: FieldAccess = ({ req: { user } }) =>
  podeGerenciarFiliacao(user)

export const isAdminUser = (user?: unknown): boolean => painelAdmin(user)

export const isAdmin: Access = ({ req: { user } }) => painelAdmin(user)

export const isAdminField: FieldAccess = ({ req: { user } }) => painelAdmin(user)

/** Visitantes veem só o que está publicado; usuários do painel veem rascunhos também. */
export const publishedOrAuthenticated: Access = ({ req: { user } }) => {
  if (doPainel(user)) return true
  return { _status: { equals: 'published' } }
}

/** O próprio atleta ou o painel. Usado nas coleções de dados pessoais. */
export const atletaOuPainel: Access = ({ req: { user } }) => {
  if (doPainel(user)) return true
  const atleta = comoUsuario(user)
  if (atleta?.collection === 'atletas') return { id: { equals: atleta.id } }
  return false
}

/**
 * Atualização da conta: o próprio atleta ou admin/editor. A secretaria lê a
 * conta para a filiação, mas não altera o cadastro do titular.
 */
export const atletaOuEditor: Access = ({ req: { user } }) => {
  if (isAdminOrEditor(user)) return true
  const atleta = comoUsuario(user)
  if (atleta?.collection === 'atletas') return { id: { equals: atleta.id } }
  return false
}

/** Inscrição: o atleta vê só as dele; o painel vê todas. */
export const donoDaInscricao: Access = ({ req: { user } }) => {
  if (doPainel(user)) return true
  const atleta = comoUsuario(user)
  if (atleta?.collection === 'atletas') return { atleta: { equals: atleta.id } }
  return false
}
