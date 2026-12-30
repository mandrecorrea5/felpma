import 'server-only'
import { cache } from 'react'
import type {
  Atleta,
  Dependente,
  Filiacao,
  ParcelaFiliacao,
  Pessoa,
  ValorFiliacao,
} from '@/payload-types'
import { getPayloadClient } from '../payload'
import { idDoRelacionamento, garantirPessoaDaConta, garantirPessoaDoDependente } from './pessoas'

/** Configuração global da filiação, memoizada por requisição. */
export const getConfigFiliacao = cache(async () => {
  const payload = await getPayloadClient()
  return payload.findGlobal({ slug: 'config-filiacao', depth: 0 })
})

export const dependentesDaConta = async (atletaId: number): Promise<Dependente[]> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'dependentes',
    where: { responsavel: { equals: atletaId } },
    sort: 'nome',
    limit: 100,
    depth: 1,
    overrideAccess: true,
  })
  return docs
}

/**
 * Pessoa da conta e pessoas dos dependentes menores.
 *
 * A área do filiado pode ver as filiações da própria pessoa e as dos menores
 * sob sua responsabilidade. É essa lista que a consulta usa para não vazar a
 * filiação de outra conta.
 */
export const idsDePessoasDaConta = async (atleta: Atleta): Promise<number[]> => {
  const pessoa = await garantirPessoaDaConta({
    atletaId: atleta.id,
    payload: await getPayloadClient(),
  })
  const dependentes = await dependentesDaConta(atleta.id)
  const ids = new Set<number>([pessoa.id])
  for (const dependente of dependentes) {
    const id = idDoRelacionamento(dependente.pessoa)
    if (id) ids.add(id)
  }
  return [...ids]
}

export const filiacoesDaConta = async (atleta: Atleta): Promise<Filiacao[]> => {
  const payload = await getPayloadClient()
  const pessoas = await idsDePessoasDaConta(atleta)
  const { docs } = await payload.find({
    collection: 'filiacoes',
    where: {
      or: [
        { pessoa: { in: pessoas } },
        { responsavel: { equals: atleta.id } },
      ],
    },
    sort: ['-temporada', '-createdAt'],
    limit: 200,
    depth: 2,
    overrideAccess: true,
  })
  return docs
}

/**
 * Confere se a filiação é da conta: da própria pessoa, de um dependente seu ou
 * de um menor cuja conta é a responsável. A filiação de clube não tem área.
 */
export const podeAcessarFiliacao = async (
  atleta: Atleta,
  filiacao: Pick<Filiacao, 'pessoa' | 'responsavel'>,
): Promise<boolean> => {
  const responsavelId = idDoRelacionamento(filiacao.responsavel)
  if (responsavelId === atleta.id) return true

  const pessoaId = idDoRelacionamento(filiacao.pessoa)
  if (!pessoaId) return false

  const pessoas = await idsDePessoasDaConta(atleta)
  return pessoas.includes(pessoaId)
}

export const filiacaoDaConta = async (
  atleta: Atleta,
  id: number,
): Promise<Filiacao | null> => {
  const payload = await getPayloadClient()
  let filiacao: Filiacao
  try {
    filiacao = await payload.findByID({
      collection: 'filiacoes',
      id,
      depth: 3,
      overrideAccess: true,
    })
  } catch {
    return null
  }

  if (!filiacao) return null
  return (await podeAcessarFiliacao(atleta, filiacao)) ? filiacao : null
}

/** Parcelas de uma filiação, ordenadas (com o comprovante populado). */
export const parcelasDaFiliacao = async (
  filiacaoId: number,
): Promise<ParcelaFiliacao[]> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacaoId } },
    sort: 'numero',
    limit: 10,
    depth: 1,
    overrideAccess: true,
  })
  return docs
}

/** Parcelas de várias filiações da conta, agrupadas por id da filiação. */
export const parcelasPorFiliacao = async (
  filiacaoIds: number[],
): Promise<Map<number, ParcelaFiliacao[]>> => {
  const mapa = new Map<number, ParcelaFiliacao[]>()
  if (filiacaoIds.length === 0) return mapa

  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { in: filiacaoIds } },
    sort: 'numero',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })

  for (const parcela of docs) {
    const id = idDoRelacionamento(parcela.filiacao)
    if (!id) continue
    const lista = mapa.get(id) ?? []
    lista.push(parcela)
    mapa.set(id, lista)
  }
  return mapa
}

/** Valor ativo da tabela para a temporada/tipo/categoria. `null` se não houver. */
export const valorDaFiliacao = async (args: {
  categoria?: null | string
  temporada: number
  tipo: string
}): Promise<null | ValorFiliacao> => {
  const payload = await getPayloadClient()
  const chave = `${args.temporada}:${args.tipo}:${args.categoria ?? '-'}`
  const { docs } = await payload.find({
    collection: 'valores-filiacao',
    where: { and: [{ chave: { equals: chave } }, { ativo: { equals: true } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (docs[0] as ValorFiliacao | undefined) ?? null
}

export const valoresDaTemporada = async (temporada: number): Promise<ValorFiliacao[]> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'valores-filiacao',
    where: { and: [{ temporada: { equals: temporada } }, { ativo: { equals: true } }] },
    sort: ['tipo', 'categoria'],
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  return docs
}

export const clubesAtivos = async (): Promise<
  { id: number; nome: string }[]
> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'clubes',
    where: { status: { equals: 'ativo' } },
    sort: 'nome',
    limit: 200,
    depth: 0,
    overrideAccess: true,
  })
  return docs.map((clube) => ({ id: clube.id, nome: clube.nome }))
}

export type PessoaComFiliacoes = {
  /** O dependente já tem CPF? Sem CPF não dá para criar a pessoa/filiação. */
  cpf: boolean
  dependente: boolean
  dependenteId: null | number
  id: number
  nome: string
  pessoaId: null | number
}

/** Pessoas que a conta pode filiar: a própria e os dependentes menores. */
export const pessoasFiliaveisDaConta = async (atleta: Atleta): Promise<PessoaComFiliacoes[]> => {
  const payload = await getPayloadClient()
  const propria = await garantirPessoaDaConta({ atletaId: atleta.id, payload })
  const dependentes = await dependentesDaConta(atleta.id)
  const pessoas: PessoaComFiliacoes[] = [
    {
      cpf: true,
      dependente: false,
      dependenteId: null,
      id: atleta.id,
      nome: propria.nome,
      pessoaId: propria.id,
    },
  ]

  for (const dependente of dependentes) {
    pessoas.push({
      cpf: Boolean(dependente.cpfMascara),
      dependente: true,
      dependenteId: dependente.id,
      id: dependente.id,
      nome: dependente.nome,
      pessoaId: idDoRelacionamento(dependente.pessoa),
    })
  }
  return pessoas
}

/** Pessoa de um dependente, criando o registro canônico se ainda não existir. */
export const pessoaDoDependente = async (dependente: Dependente): Promise<Pessoa> =>
  garantirPessoaDoDependente({
    dependenteId: dependente.id,
    payload: await getPayloadClient(),
  })
