import 'server-only'
import type { Atleta, Dependente } from '@/payload-types'
import { getPayloadClient } from '@/lib/payload'
import { ehMenorDeIdade, idadeEm } from './idade'

/**
 * Quem está sendo inscrito.
 *
 * A inscrição sempre pertence à conta (`inscricoes.atleta`), mas o inscrito pode
 * ser o próprio titular ou um dependente menor. Este módulo resolve essa pessoa
 * em um único formato, para o formulário, a área do atleta, o painel, o CSV e o
 * comprovante falarem do **inscrito** — e não da conta que pagou.
 */
export type Inscrito = {
  /** Conta da área do atleta que responde pela inscrição. */
  contaId: number
  /** A conta em si é de menor? Muda de quem são os dados do responsável. */
  contaMenor: boolean
  dependenteId: null | number
  /** Parentesco declarado no cadastro do dependente (usado no bloco do responsável). */
  parentesco: null | string
  nome: string
  dataNascimento: string
  sexo: 'F' | 'M' | null
  email: null | string
  telefone: null | string
  cidade: null | string
  uf: null | string
  idade: number
  menor: boolean
  ehDependente: boolean
}

type ContaParaInscrito = Pick<
  Atleta,
  'cidade' | 'dataNascimento' | 'email' | 'id' | 'nome' | 'sexo' | 'telefone' | 'uf'
>

export const inscritoDaConta = (atleta: ContaParaInscrito): Inscrito => {
  const idade = idadeEm(atleta.dataNascimento)
  return {
    contaId: atleta.id,
    contaMenor: idade < 18,
    dependenteId: null,
    parentesco: null,
    nome: atleta.nome,
    dataNascimento: atleta.dataNascimento,
    sexo: atleta.sexo ?? null,
    email: atleta.email ?? null,
    telefone: atleta.telefone ?? null,
    cidade: atleta.cidade ?? null,
    uf: atleta.uf ?? null,
    idade,
    menor: idade < 18,
    ehDependente: false,
  }
}

export const inscritoDoDependente = (
  atleta: ContaParaInscrito,
  dependente: Pick<Dependente, 'dataNascimento' | 'id' | 'nome' | 'parentesco' | 'sexo'>,
): Inscrito => {
  const idade = idadeEm(dependente.dataNascimento)
  return {
    contaId: atleta.id,
    contaMenor: ehMenorDeIdade(atleta.dataNascimento),
    dependenteId: dependente.id,
    parentesco: dependente.parentesco,
    nome: dependente.nome,
    dataNascimento: dependente.dataNascimento,
    sexo: dependente.sexo,
    // Contato, cidade e UF são do responsável: é com ele que a federação fala.
    email: atleta.email ?? null,
    telefone: atleta.telefone ?? null,
    cidade: atleta.cidade ?? null,
    uf: atleta.uf ?? null,
    idade,
    menor: idade < 18,
    ehDependente: true,
  }
}

/** Dependentes da conta, em ordem alfabética. */
export async function dependentesDoAtleta(atletaId: number | string): Promise<Dependente[]> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'dependentes',
    where: { responsavel: { equals: atletaId } },
    sort: 'nome',
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  return docs
}

export type ResultadoInscrito = { erro: string; ok: false } | { inscrito: Inscrito; ok: true }

/**
 * Resolve o inscrito a partir do `para` do formulário.
 *
 * `para` vazio é o próprio titular; um id é um dependente da conta. A consulta
 * é sempre filtrada pelo responsável: saber o id de um dependente de outra conta
 * não permite inscrevê-lo. A idade é revalidada aqui e em `Inscricoes`, porque a
 * modalidade é exclusiva para menores de 18 anos.
 */
export async function carregarInscrito(
  atleta: Atleta,
  para: FormDataEntryValue | null | number | string | undefined,
): Promise<ResultadoInscrito> {
  const alvo = para == null ? '' : String(para).trim()
  if (!alvo) return { ok: true, inscrito: inscritoDaConta(atleta) }

  const payload = await getPayloadClient()
  let dependente: Dependente | null = null
  try {
    dependente = await payload.findByID({
      collection: 'dependentes',
      id: alvo,
      depth: 0,
      overrideAccess: true,
    })
  } catch {
    dependente = null
  }

  const responsavel =
    typeof dependente?.responsavel === 'object'
      ? dependente.responsavel?.id
      : dependente?.responsavel
  // Mensagem intencionalmente genérica: não revela se o id existe em outra conta.
  if (!dependente || String(responsavel) !== String(atleta.id)) {
    return { ok: false, erro: 'Dependente não encontrado nesta conta.' }
  }

  if (!ehMenorDeIdade(dependente.dataNascimento)) {
    return {
      ok: false,
      erro: 'A inscrição para terceiros é exclusiva para menores de 18 anos. Para inscrever um adulto, ele precisa criar a própria conta e se inscrever.',
    }
  }

  return { ok: true, inscrito: inscritoDoDependente(atleta, dependente) }
}

export { chaveDoInscrito, dependenteIdDaInscricao, nomeDoInscrito } from './inscricao-pessoa'
