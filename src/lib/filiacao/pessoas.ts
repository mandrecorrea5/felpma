import type { CollectionAfterChangeHook, Payload, PayloadRequest } from 'payload'
import { APIError } from 'payload'
import type { Atleta, Dependente, Pessoa } from '@/payload-types'
import { decifrar } from '../crypto/campos'

/** Extrai o id de uma relação que pode chegar como número, string ou documento. */
export const idDoRelacionamento = (valor: unknown): null | number => {
  if (valor == null) return null
  if (typeof valor === 'object' && 'id' in (valor as Record<string, unknown>)) {
    return idDoRelacionamento((valor as { id: unknown }).id)
  }
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null
  if (typeof valor === 'string' && valor.trim() !== '') {
    const numero = Number(valor)
    return Number.isFinite(numero) ? numero : null
  }
  return null
}

type Opcoes = { payload: Payload; req?: PayloadRequest }

const comReq = (opcoes: Opcoes): { req?: PayloadRequest } =>
  opcoes.req ? { req: opcoes.req } : {}

const buscarPessoaPorCpf = async (
  opcoes: Opcoes,
  cpfHash: null | string | undefined,
): Promise<Pessoa | null> => {
  if (!cpfHash) return null
  const { docs } = await opcoes.payload.find({
    collection: 'pessoas',
    where: { cpfHash: { equals: cpfHash } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    ...comReq(opcoes),
  })
  return (docs[0] as Pessoa | undefined) ?? null
}

const vinculaConta = async (
  opcoes: Opcoes,
  atletaId: number,
  pessoaId: number,
): Promise<void> => {
  await opcoes.payload.update({
    collection: 'atletas',
    id: atletaId,
    data: { pessoa: pessoaId },
    overrideAccess: true,
    context: { ignorarSyncPessoa: true },
    ...comReq(opcoes),
  })
}

const vinculaDependente = async (
  opcoes: Opcoes,
  dependenteId: number,
  pessoaId: number,
): Promise<void> => {
  await opcoes.payload.update({
    collection: 'dependentes',
    id: dependenteId,
    data: { pessoa: pessoaId },
    overrideAccess: true,
    context: { ignorarSyncPessoa: true },
    ...comReq(opcoes),
  })
}

/**
 * Garante a pessoa canônica de uma conta de atleta.
 *
 * A conta continua sendo o login; a pessoa é o registro esportivo. Contas
 * antigas não têm pessoa: a criação acontece na primeira vez que a filiação
 * precisa dela. Se já existir uma pessoa com o mesmo CPF (ex.: árbitro
 * cadastrado pela secretaria), a conta é vinculada a ela em vez de duplicar.
 */
export async function garantirPessoaDaConta(
  opcoes: Opcoes & { atletaId: number },
): Promise<Pessoa> {
  const { payload } = opcoes
  const conta = (await payload.findByID({
    collection: 'atletas',
    id: opcoes.atletaId,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
    ...comReq(opcoes),
  })) as Atleta & { cpf?: null | string; cpfHash?: null | string }

  const pessoaAtual = idDoRelacionamento(conta.pessoa)
  if (pessoaAtual) {
    const pessoa = (await payload.findByID({
      collection: 'pessoas',
      id: pessoaAtual,
      depth: 0,
      overrideAccess: true,
      ...comReq(opcoes),
    })) as Pessoa
    if (pessoa) return pessoa
  }

  const porCpf = await buscarPessoaPorCpf(opcoes, conta.cpfHash)
  if (porCpf) {
    await vinculaConta(opcoes, conta.id, porCpf.id)
    return porCpf
  }

  if (!conta.cpf) {
    throw new APIError(
      'Não foi possível localizar o CPF desta conta. Atualize seus dados antes de solicitar a filiação.',
      400,
    )
  }
  if (!conta.dataNascimento) {
    throw new APIError(
      'Informe a data de nascimento na conta antes de solicitar a filiação.',
      400,
    )
  }
  if (!conta.sexo) {
    throw new APIError(
      'Informe o sexo na conta antes de solicitar a filiação.',
      400,
    )
  }

  let pessoa: Pessoa
  try {
    pessoa = (await payload.create({
      collection: 'pessoas',
      overrideAccess: true,
      ...comReq(opcoes),
      data: {
        nome: conta.nome,
        cpf: decifrar(conta.cpf),
        dataNascimento: conta.dataNascimento,
        sexo: conta.sexo,
        email: conta.email,
        telefone: conta.telefone,
        cidade: conta.cidade,
        uf: conta.uf,
        cep: conta.cep,
        endereco: conta.endereco,
        bairro: conta.bairro,
        status: 'ativo',
      },
    })) as Pessoa
  } catch (erro) {
    // Duas requisições simultâneas podem tentar criar a mesma pessoa. O índice
    // único de `cpfHash` decide; a perdedora apenas busca e vincula.
    const concorrente = await buscarPessoaPorCpf(opcoes, conta.cpfHash)
    if (concorrente) {
      await vinculaConta(opcoes, conta.id, concorrente.id)
      return concorrente
    }
    throw erro
  }

  await vinculaConta(opcoes, conta.id, pessoa.id)
  return pessoa
}

/**
 * Garante a pessoa canônica de um dependente menor.
 *
 * O menor não tem login; a pessoa dele nasce do cadastro do dependente. O CPF
 * é obrigatório aqui porque é o que identifica a pessoa no registro esportivo.
 * Os contatos vêm da conta do responsável.
 */
export async function garantirPessoaDoDependente(
  opcoes: Opcoes & { dependenteId: number },
): Promise<Pessoa> {
  const { payload } = opcoes
  const dependente = (await payload.findByID({
    collection: 'dependentes',
    id: opcoes.dependenteId,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
    ...comReq(opcoes),
  })) as Dependente & { cpf?: null | string; cpfHash?: null | string; cpfMascara?: null | string }

  const pessoaAtual = idDoRelacionamento(dependente.pessoa)
  if (pessoaAtual) {
    const pessoa = (await payload.findByID({
      collection: 'pessoas',
      id: pessoaAtual,
      depth: 0,
      overrideAccess: true,
      ...comReq(opcoes),
    })) as Pessoa
    if (pessoa) return pessoa
  }

  const porCpf = await buscarPessoaPorCpf(opcoes, dependente.cpfHash)
  if (porCpf) {
    await vinculaDependente(opcoes, dependente.id, porCpf.id)
    return porCpf
  }

  if (!dependente.cpf) {
    throw new APIError(
      'Informe o CPF do menor em Dependentes antes de solicitar a filiação. O CPF é obrigatório para o registro esportivo.',
      400,
    )
  }

  const guardiaoId = idDoRelacionamento(dependente.responsavel)
  const guardiao = guardiaoId
    ? ((await payload.findByID({
        collection: 'atletas',
        id: guardiaoId,
        depth: 0,
        showHiddenFields: true,
        overrideAccess: true,
        ...comReq(opcoes),
      })) as Atleta & { cpf?: null | string; cpfHash?: null | string })
    : null

  // O contato do menor é o do responsável: é ele quem recebe os avisos.
  const pessoaGuardiao = guardiao
    ? await garantirPessoaDaConta({ ...opcoes, atletaId: guardiao.id })
    : null

  let pessoa: Pessoa
  try {
    pessoa = (await payload.create({
      collection: 'pessoas',
      overrideAccess: true,
      ...comReq(opcoes),
      data: {
        nome: dependente.nome,
        cpf: decifrar(dependente.cpf),
        dataNascimento: dependente.dataNascimento,
        sexo: dependente.sexo,
        email: pessoaGuardiao?.email ?? guardiao?.email ?? undefined,
        telefone: pessoaGuardiao?.telefone ?? guardiao?.telefone ?? undefined,
        cidade: pessoaGuardiao?.cidade ?? guardiao?.cidade ?? undefined,
        uf: pessoaGuardiao?.uf ?? guardiao?.uf ?? undefined,
        cep: pessoaGuardiao?.cep ?? guardiao?.cep ?? undefined,
        endereco: pessoaGuardiao?.endereco ?? guardiao?.endereco ?? undefined,
        bairro: pessoaGuardiao?.bairro ?? guardiao?.bairro ?? undefined,
        status: 'ativo',
      },
    })) as Pessoa
  } catch (erro) {
    const concorrente = await buscarPessoaPorCpf(opcoes, dependente.cpfHash)
    if (concorrente) {
      await vinculaDependente(opcoes, dependente.id, concorrente.id)
      return concorrente
    }
    throw erro
  }

  await vinculaDependente(opcoes, dependente.id, pessoa.id)
  return pessoa
}

export const pessoaTemDependente = async (
  payload: Payload,
  pessoaId: number,
): Promise<boolean> => {
  const { totalDocs } = await payload.count({
    collection: 'dependentes',
    where: { pessoa: { equals: pessoaId } },
    overrideAccess: true,
  })
  return totalDocs > 0
}

/**
 * Mantém a pessoa da conta sincronizada quando o atleta corrige os próprios
 * dados. Se a pessoa também é um dependente menor (conta criada pelo próprio
 * menor), não sobrescreve nome/nascimento/sexo com os dados da conta.
 */
export const sincronizarPessoaDaConta: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (req.context?.ignorarSyncPessoa) return doc
  try {
    const atleta = doc as Atleta
    const pessoaId = idDoRelacionamento(atleta.pessoa)
    if (!pessoaId) {
      // Contas antigas sem CPF não ganham pessoa automaticamente: a filiação
      // pede o CPF quando for solicitada. Sem essa checagem, cada save de uma
      // conta sem CPF (ex.: conta de teste) registraria um erro desnecessário.
      const conta = await req.payload.findByID({
        collection: 'atletas',
        id: atleta.id,
        depth: 0,
        showHiddenFields: true,
        overrideAccess: true,
        req,
      })
      if (!conta?.cpfHash) return doc
      await garantirPessoaDaConta({ atletaId: atleta.id, payload: req.payload, req })
      return doc
    }

    const pessoa = (await req.payload.findByID({
      collection: 'pessoas',
      id: pessoaId,
      depth: 0,
      overrideAccess: true,
      req,
    })) as Pessoa
    if (!pessoa) return doc

    const temDependente = await pessoaTemDependente(req.payload, pessoaId)
    const data: Record<string, unknown> = {}

    if (!temDependente) {
      if (atleta.nome) data.nome = atleta.nome
      if (atleta.dataNascimento) data.dataNascimento = atleta.dataNascimento
      if (atleta.sexo) data.sexo = atleta.sexo
    }
    if (atleta.email) data.email = atleta.email
    if (atleta.telefone) data.telefone = atleta.telefone
    if (atleta.cidade) data.cidade = atleta.cidade
    if (atleta.uf) data.uf = atleta.uf
    if (atleta.cep) data.cep = atleta.cep
    if (atleta.endereco) data.endereco = atleta.endereco
    if (atleta.bairro) data.bairro = atleta.bairro

    if (Object.keys(data).length > 0) {
      await req.payload.update({
        collection: 'pessoas',
        id: pessoaId,
        data,
        overrideAccess: true,
        req,
      })
    }
  } catch (erro) {
    req.payload.logger.error({ err: erro, msg: 'Falha ao sincronizar pessoa da conta de atleta' })
  }
  return doc
}

/** Mantém a pessoa do dependente sincronizada com nome, nascimento, sexo e CPF. */
export const sincronizarPessoaDoDependente: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (req.context?.ignorarSyncPessoa) return doc
  try {
    const dependente = doc as Dependente & {
      cpf?: null | string
      cpfHash?: null | string
      cpfMascara?: null | string
    }
    const pessoaId = idDoRelacionamento(dependente.pessoa)
    if (!pessoaId) {
      if (dependente.cpfHash) {
        await garantirPessoaDoDependente({
          dependenteId: dependente.id,
          payload: req.payload,
          req,
        })
      }
      return doc
    }

    const data: Record<string, unknown> = {
      nome: dependente.nome,
      dataNascimento: dependente.dataNascimento,
      sexo: dependente.sexo,
    }
    if (dependente.cpf && dependente.cpfHash) {
      data.cpf = dependente.cpf
      data.cpfHash = dependente.cpfHash
      data.cpfMascara = dependente.cpfMascara ?? null
    }

    await req.payload.update({
      collection: 'pessoas',
      id: pessoaId,
      data,
      overrideAccess: true,
      req,
    })
  } catch (erro) {
    req.payload.logger.error({
      err: erro,
      msg: 'Falha ao sincronizar pessoa do dependente',
    })
  }
  return doc
}
