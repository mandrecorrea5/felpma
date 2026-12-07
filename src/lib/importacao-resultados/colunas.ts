/**
 * Reconhecimento das colunas da súmula.
 *
 * O cabeçalho chega como uma lista de rótulos — "Sobrenome", "Cat.", "Peso
 * Corporal", "1", "2", "3", "Máx", "Classifi cação". Aqui cada rótulo vira um
 * campo do resultado. Os rótulos repetidos ("1", "2", "3", "Máx" aparecem duas
 * vezes, um bloco para o arranco e outro para o arremesso) são resolvidos pelo
 * grupo que o cabeçalho declara acima deles — "Arranco", "Arremesso", "Total".
 */

import { chave } from './texto'
import type { CampoColuna, ColunaGrade, GrupoColuna } from './tipos'

/** Rótulos que aparecem sozinhos e não têm ambiguidade. */
const EXATOS: Record<string, CampoColuna> = {
  sorteio: 'sorteio',
  sorteionumero: 'sorteio',
  lot: 'sorteio',
  lote: 'sorteio',
  nr: 'sorteio',
  no: 'sorteio',
  numero: 'sorteio',
  ordem: 'sorteio',
  sobrenome: 'sobrenome',
  lastname: 'sobrenome',
  apellido: 'sobrenome',
  surname: 'sobrenome',
  nome: 'nome',
  nomeatleta: 'nome',
  atleta: 'nome',
  nomedoatleta: 'nome',
  firstname: 'nome',
  sexo: 'sexo',
  genero: 'sexo',
  gender: 'sexo',
  mf: 'sexo',
  categoria: 'categoria',
  cat: 'categoria',
  categoriapeso: 'peso',
  categoriaidade: 'categoriaIdade',
  catidade: 'categoriaIdade',
  catpeso: 'peso',
  categoriadepeso: 'peso',
  categoriadeidade: 'categoriaIdade',
  classe: 'categoria',
  faixa: 'categoria',
  pesocorporal: 'pesoCorporal',
  pesocorp: 'pesoCorporal',
  pc: 'pesoCorporal',
  bodyweight: 'pesoCorporal',
  bw: 'pesoCorporal',
  peso: 'pesoCorporal',
  equipe: 'clube',
  time: 'clube',
  team: 'clube',
  clube: 'clube',
  clubeouct: 'clube',
  ct: 'clube',
  centro: 'clube',
  nascimento: 'nascimento',
  datadenascimento: 'nascimento',
  datanasc: 'nascimento',
  nasc: 'nascimento',
  birthdate: 'nascimento',
  birthyear: 'nascimento',
  anonascimento: 'nascimento',
  born: 'nascimento',
  birth: 'nascimento',
  dob: 'nascimento',
  nascido: 'nascimento',
  arranco: 'arranco',
  snatch: 'arranco',
  arremesso: 'arremesso',
  cleanandjerk: 'arremesso',
  cleanjerk: 'arremesso',
  cj: 'arremesso',
  total: 'total',
  totalgeral: 'total',
  somatorio: 'total',
  classificacao: 'colocacao',
  classifi: 'colocacao',
  class: 'colocacao',
  colocacao: 'colocacao',
  posicao: 'colocacao',
  pos: 'colocacao',
  place: 'colocacao',
  rank: 'colocacao',
  medalha: 'ignorar',
}

/** Rótulos de tentativa dentro de um movimento ("1", "Máx"). */
const TENTATIVAS: Record<string, number> = {
  '1': 1,
  '2': 2,
  '3': 3,
  max: 4,
  maximo: 4,
  melhor: 4,
  melhorresultado: 4,
  best: 4,
  tentativa1: 1,
  tentativa2: 2,
  tentativa3: 3,
}

/** Campo de uma coluna a partir do texto do cabeçalho. */
export const reconhecerCampo = (titulo: string): CampoColuna => {
  const k = chave(titulo)
  if (!k) return 'ignorar'
  const exato = EXATOS[k]
  if (exato) return exato

  // Cabeçalhos com complemento: "Peso corporal (kg)", "Nome do atleta".
  if (k.includes('sobrenome') || k.includes('lastname')) return 'sobrenome'
  // "Birth Date or Birth Year" (cabeçalho do owlcms).
  if (k.includes('nascimento') || k.includes('nasc') || k.includes('birth')) return 'nascimento'
  if (k.includes('pesocorporal') || k.includes('bodyweight')) return 'pesoCorporal'
  if (k.includes('categoriaidade') || (k.includes('categoria') && k.includes('idade'))) {
    return 'categoriaIdade'
  }
  if (k.includes('categoria') && k.includes('peso')) return 'peso'
  if (k.includes('categoria')) return 'categoria'
  if (k.startsWith('clube') || k.startsWith('equipe') || k.startsWith('ct')) return 'clube'
  if (k.includes('classifica') || k.includes('coloca')) return 'colocacao'
  if (k === 'total' || k.startsWith('total')) return 'total'
  if (k.startsWith('arranco') || k.startsWith('snatch')) return 'arranco'
  if (k.startsWith('arremesso') || k.startsWith('clean')) return 'arremesso'
  if (k === 'atleta' || k.startsWith('nome')) return 'nome'
  if (k === 'peso' || k.startsWith('peso')) return 'pesoCorporal'

  return 'ignorar'
}

/** Grupo de colunas a partir do rótulo grande acima das tentativas. */
export const lerGrupo = (texto: string): GrupoColuna | null => {
  const k = chave(texto)
  if (!k) return null
  if (k.startsWith('arranco') || k.includes('snatch')) return 'arranco'
  if (k.startsWith('arremesso') || k.includes('clean')) return 'arremesso'
  if (k.startsWith('total') || k === 'somatorio') return 'total'
  return null
}

/** Ordem em que os grupos aparecem numa súmula de levantamento. */
const ORDEM_PADRAO: GrupoColuna[] = ['arranco', 'arremesso', 'total']

export type RotuloColuna = { titulo: string }

/**
 * Monta as colunas finais.
 *
 * - tentativa numerada (1/2/3) → campo `tentativa`, com o grupo e a ordem;
 * - "Máx"/"Melhor" → campo `arranco` ou `arremesso`, conforme o bloco;
 * - "Classificação" do bloco Total é a colocação; nos outros blocos é a
 *   classificação do movimento, que o site não publica;
 * - "Total" é o total geral.
 *
 * Os blocos são lidos na ordem em que aparecem: um novo "1" (ou um novo "Máx")
 * depois de fechar um bloco abre o bloco seguinte. Sem a linha de grupos — o
 * caso do CSV simples — vale a mesma ordem, começando pelo arranco.
 */
export const montarColunas = (
  rotulos: RotuloColuna[],
  grupos: string[] = [],
): { colunas: ColunaGrade[]; avisos: string[] } => {
  const declarados = grupos
    .map((grupo) => lerGrupo(grupo))
    .filter((grupo): grupo is GrupoColuna => grupo !== null)

  const comTentativas = rotulos.some((rotulo) => TENTATIVAS[chave(rotulo.titulo)])
  const ordem = declarados.length > 0 ? declarados : comTentativas ? ORDEM_PADRAO : []

  const colunas: ColunaGrade[] = []
  let indiceGrupo = 0
  let fechouBloco = false

  for (let indice = 0; indice < rotulos.length; indice += 1) {
    const titulo = rotulos[indice].titulo
    const campo = reconhecerCampo(titulo)
    const tentativa = TENTATIVAS[chave(titulo)]
    const coluna: ColunaGrade = { indice, titulo, campo }

    const candidato = Boolean(tentativa) || campo === 'colocacao' || campo === 'total'
    if (!candidato || ordem.length === 0) {
      colunas.push(coluna)
      continue
    }

    // Avança de bloco quando o anterior já fechou (Máx/Classificação) e o
    // próximo rótulo começa outro movimento, ou quando chega a vez do total.
    if (indiceGrupo < ordem.length - 1) {
      const atual = ordem[indiceGrupo]
      const proximo = ordem[indiceGrupo + 1]
      const abreBloco = (tentativa === 1 || tentativa === 4) && fechouBloco
      const chegouNoTotal = campo === 'total' && atual !== 'total' && proximo === 'total'
      if (abreBloco || chegouNoTotal) {
        indiceGrupo += 1
        fechouBloco = false
      }
    }

    const grupo = ordem[indiceGrupo]
    coluna.grupo = grupo

    if (tentativa) {
      coluna.tentativa = tentativa
      if (tentativa === 4) {
        coluna.campo = grupo === 'arranco' ? 'arranco' : grupo === 'arremesso' ? 'arremesso' : 'ignorar'
        fechouBloco = true
      } else {
        coluna.campo = 'tentativa'
      }
    } else if (campo === 'colocacao') {
      coluna.campo = grupo === 'total' ? 'colocacao' : 'ignorar'
      fechouBloco = true
    } else if (campo === 'total') {
      coluna.campo = 'total'
    }

    colunas.push(coluna)
  }

  return { colunas, avisos: avisosDeColunas(colunas) }
}

/**
 * Monta as colunas quando o cabeçalho tem dois níveis e o grupo já vem
 * declarado coluna a coluna (célula mesclada da linha de cima).
 *
 * É o formato do owlcms: "Snatch" mesclado sobre 1/2/3/Máx/Classificação,
 * "Clean&Jerk" sobre as seguintes e "Total" sobre Total/Classificação. Aqui o
 * grupo de cada coluna é explícito, então não há adivinhação de bloco.
 */
export const montarColunasPorGrupo = (
  rotulos: RotuloColuna[],
  grupos: (GrupoColuna | null)[],
): { colunas: ColunaGrade[]; avisos: string[] } => {
  const colunas: ColunaGrade[] = []
  let corrente: GrupoColuna | null = null

  for (let indice = 0; indice < rotulos.length; indice += 1) {
    const titulo = rotulos[indice].titulo
    const campo = reconhecerCampo(titulo)
    const tentativa = TENTATIVAS[chave(titulo)]
    const declarado = grupos[indice] ?? null
    if (declarado) corrente = declarado

    // Sem grupo declarado, o rótulo "Total" abre o bloco do total. É o caso do
    // bloco "Category" do owlcms, que mescla Total/Score/Rank sem dizer "Total".
    if (campo === 'total' && corrente !== 'total') corrente = 'total'

    const coluna: ColunaGrade = { indice, titulo, campo }
    if (corrente) coluna.grupo = corrente

    if (tentativa) {
      coluna.tentativa = tentativa
      coluna.campo =
        tentativa === 4
          ? corrente === 'arranco'
            ? 'arranco'
            : corrente === 'arremesso'
              ? 'arremesso'
              : 'ignorar'
          : 'tentativa'
    } else if (campo === 'colocacao') {
      // Classificação do movimento não é publicada; só a do total vale.
      coluna.campo = corrente === 'total' ? 'colocacao' : 'ignorar'
    } else if (campo === 'total') {
      coluna.campo = 'total'
    }

    colunas.push(coluna)
  }

  return { colunas, avisos: avisosDeColunas(colunas) }
}

/** O texto é rótulo de tentativa ("1", "Máx", "Melhor")? */
export const ehTentativa = (texto: string): boolean => TENTATIVAS[chave(texto)] != null

/** Campos que, sozinhos numa linha, identificam o cabeçalho de uma seção. */
export const CAMPOS_DE_CATEGORIA = new Set<CampoColuna>(['categoria', 'categoriaIdade', 'peso'])

const avisosDeColunas = (colunas: ColunaGrade[]): string[] => {
  const avisos: string[] = []
  const achados = new Set(colunas.map((coluna) => coluna.campo))
  const temNome = achados.has('nome') || achados.has('sobrenome')

  if (!temNome) avisos.push('Não encontrei a coluna do nome do atleta no cabeçalho.')
  if (!achados.has('clube')) {
    avisos.push('Não encontrei a coluna do clube/CT — as linhas vão ficar sem clube.')
  }

  return avisos
}

/**
 * Texto do cabeçalho em que dá para confiar.
 *
 * Precisa ter o nome do atleta e mais três campos conhecidos. Só os grupos
 * ("Arranco | Arremesso | Total") não bastam: essa linha fica acima do
 * cabeçalho de verdade, sem nome de atleta.
 */
export const ehLinhaDeCabecalho = (textos: string[]): boolean => {
  const campos = textos.map((texto) => reconhecerCampo(texto))
  const temNome = campos.some((campo) => campo === 'nome' || campo === 'sobrenome')
  const distintos = new Set(campos.filter((campo) => campo !== 'ignorar'))
  return temNome && distintos.size >= 4
}

/** A linha parece um código de categoria de seção ("U13 M 32", "W40 77")? */
export const pareceSecao = (textos: string[]): boolean => {
  const uteis = textos.map((texto) => texto.trim()).filter(Boolean)
  if (uteis.length === 0 || uteis.length > 3) return false

  const codigo = uteis.join(' ')

  // Número solto é marca ou colocação, não categoria.
  if (/^\d{1,4}([.,]\d+)?$/.test(codigo)) return false
  // Placar de time e afins ("220 pontos") também não.
  if (/\b(pontos?|points?|rank|classifica)/i.test(codigo)) return false

  return (
    // idade: U13, Sub-13, SR, Master, Infantil, Juvenil, Youth
    /(u|sub)\s*\d{2}|\bsr\b|\bmaster\b|infantil|\binf\b|\bjuvenil\b|\bjunior\b|\bjr\b|\byth\b|youth/i.test(
      codigo,
    ) ||
    // faixa de master escrita junto da letra do sexo: "M30 95", "W40 77"
    /(^|\s)[mw]\s*\d{2}(\s|$)/i.test(codigo)
  )
}
