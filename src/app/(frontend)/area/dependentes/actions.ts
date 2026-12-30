'use server'

import type { Dependente } from '@/payload-types'
import { atletaAtual } from '@/lib/atleta/sessao'
import type { ErroDeCampo, EstadoFormulario } from '@/lib/atleta/tipos'
import { PARENTESCOS } from '@/lib/constants'
import { cpfValido, normalizarCpf } from '@/lib/cpf'
import { hashBusca } from '@/lib/crypto/campos'
import { idDoRelacionamento } from '@/lib/filiacao/pessoas'
import { ehMenorDeIdade, idadeEm } from '@/lib/inscricoes/idade'
import { getPayloadClient } from '@/lib/payload'
import { limitar } from '@/lib/rate-limit'

const texto = (form: FormData, chave: string): string => String(form.get(chave) ?? '').trim()

const dataValida = (valor: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false
  const [ano, mes, dia] = valor.split('-').map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, dia))
  return (
    data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia
  )
}

const dataParaISO = (dia: string): string => `${dia}T00:00:00-03:00`

/** Quantos menores uma conta pode manter. Um teto simples contra abuso. */
const MAX_DEPENDENTES = 10

type DadosDependente = {
  cpf?: string
  dataNascimento: string
  nome: string
  parentesco: Dependente['parentesco']
  sexo: 'F' | 'M'
}

type PayloadLocal = Awaited<ReturnType<typeof getPayloadClient>>

/**
 * Um CPF só pode apontar para uma pessoa. O menor pode ser vinculado à mesma
 * pessoa que já está na conta dele (conta própria do menor), mas não a outra
 * conta/dependente. Sem essa checagem, o índice único de `pessoas` estouraria
 * no meio do salvamento e a mensagem para o responsável seria genérica.
 */
const cpfConflita = async (
  payload: PayloadLocal,
  cpfHash: string,
  args: { dependenteId?: number; pessoaId?: null | number } = {},
): Promise<boolean> => {
  const [dependentes, pessoas, atletas] = await Promise.all([
    payload.find({
      collection: 'dependentes',
      where: { cpfHash: { equals: cpfHash } },
      limit: 2,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'pessoas',
      where: { cpfHash: { equals: cpfHash } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'atletas',
      where: { cpfHash: { equals: cpfHash } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  if (dependentes.docs.some((d) => d.id !== args.dependenteId)) return true

  const pessoa = pessoas.docs[0]
  if (pessoa && pessoa.id !== args.pessoaId) return true

  const conta = atletas.docs[0]
  if (conta) {
    const pessoaDaConta = idDoRelacionamento(conta.pessoa)
    if (!args.pessoaId || pessoaDaConta !== args.pessoaId) return true
  }

  return false
}

/** Valida o formulário e devolve os dados prontos para gravar. */
const lerDependente = (
  form: FormData,
): { dados: DadosDependente } | { erros: EstadoFormulario } => {
  const nome = texto(form, 'nome')
  const nascimento = texto(form, 'nascimento')
  const sexo = texto(form, 'sexo')
  const parentesco = texto(form, 'parentesco')
  const cpfBruto = texto(form, 'cpf')

  const erros: ErroDeCampo[] = []
  let cpf: string | undefined
  if (cpfBruto) {
    const digitos = normalizarCpf(cpfBruto)
    if (!cpfValido(digitos)) {
      erros.push({ campo: 'cpf', mensagem: 'Informe um CPF válido para o menor.' })
    } else {
      cpf = digitos
    }
  }
  if (nome.length < 5 || !nome.includes(' ')) {
    erros.push({ campo: 'nome', mensagem: 'Informe o nome completo do menor.' })
  }
  if (!dataValida(nascimento)) {
    erros.push({ campo: 'nascimento', mensagem: 'Informe a data de nascimento.' })
  } else {
    const iso = dataParaISO(nascimento)
    if (new Date(iso).getTime() > Date.now()) {
      erros.push({ campo: 'nascimento', mensagem: 'A data não pode estar no futuro.' })
    }
  }
  if (sexo !== 'F' && sexo !== 'M') {
    erros.push({ campo: 'sexo', mensagem: 'Informe o sexo.' })
  }
  if (!PARENTESCOS.some((opcao) => opcao.value === parentesco)) {
    erros.push({ campo: 'parentesco', mensagem: 'Escolha o parentesco.' })
  }

  if (erros.length > 0) {
    return {
      erros: {
        ok: false,
        erro: erros[0]?.mensagem ?? 'Confira os campos destacados.',
        erros,
      },
    }
  }

  return {
    dados: {
      ...(cpf ? { cpf } : {}),
      dataNascimento: dataParaISO(nascimento),
      nome: nome.slice(0, 120),
      parentesco: parentesco as Dependente['parentesco'],
      sexo: sexo as 'F' | 'M',
    },
  }
}

export async function adicionarDependenteAction(
  _prev: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const atleta = await atletaAtual()
  if (!atleta) return { ok: false, erro: 'Sessão expirada. Entre novamente.' }

  if (!limitar(`dependente:${atleta.id}`, 20, 60 * 60 * 1000)) {
    return { ok: false, erro: 'Muitas alterações em pouco tempo. Aguarde alguns minutos.' }
  }

  const lido = lerDependente(form)
  if ('erros' in lido) return lido.erros
  if (!ehMenorDeIdade(lido.dados.dataNascimento)) {
    return {
      ok: false,
      erro: 'A inscrição para terceiros é exclusiva para menores de 18 anos. Para inscrever um adulto, ele precisa criar a própria conta.',
    }
  }

  const payload = await getPayloadClient()
  try {
    if (lido.dados.cpf) {
      const conflito = await cpfConflita(payload, hashBusca(lido.dados.cpf))
      if (conflito) {
        return {
          ok: false,
          erro: 'Este CPF já está cadastrado em outra conta ou dependente. Fale com a federação se precisar vincular.',
        }
      }
    }

    const { totalDocs } = await payload.count({
      collection: 'dependentes',
      where: { responsavel: { equals: atleta.id } },
      overrideAccess: true,
    })
    if (totalDocs >= MAX_DEPENDENTES) {
      return {
        ok: false,
        erro: `Esta conta já tem ${MAX_DEPENDENTES} dependentes. Se precisar de mais, fale com a federação.`,
      }
    }

    await payload.create({
      collection: 'dependentes',
      overrideAccess: true,
      data: { ...lido.dados, responsavel: atleta.id },
    })

    return {
      ok: true,
      sucesso:
        'Dependente cadastrado. Agora você pode inscrever este menor nos eventos e, com o CPF, solicitar a filiação dele.',
    }
  } catch (erro) {
    console.error('Falha ao cadastrar dependente', erro)
    return {
      ok: false,
      erro:
        erro instanceof Error && erro.message.includes('menores de 18')
          ? erro.message
          : 'Não foi possível cadastrar o dependente agora. Tente novamente.',
    }
  }
}

export async function editarDependenteAction(
  _prev: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const atleta = await atletaAtual()
  if (!atleta) return { ok: false, erro: 'Sessão expirada. Entre novamente.' }

  const id = texto(form, 'id')
  if (!id) return { ok: false, erro: 'Dependente não encontrado.' }

  if (!limitar(`dependente:${atleta.id}`, 20, 60 * 60 * 1000)) {
    return { ok: false, erro: 'Muitas alterações em pouco tempo. Aguarde alguns minutos.' }
  }

  const lido = lerDependente(form)
  if ('erros' in lido) return lido.erros

  const payload = await getPayloadClient()
  try {
    const dependente = await payload.findByID({
      collection: 'dependentes',
      id,
      depth: 0,
      showHiddenFields: true,
      overrideAccess: true,
    })
    const responsavel =
      typeof dependente?.responsavel === 'object'
        ? dependente.responsavel?.id
        : dependente?.responsavel
    if (!dependente || String(responsavel) !== String(atleta.id)) {
      return { ok: false, erro: 'Dependente não encontrado nesta conta.' }
    }

    // O menor pode ter completado 18 anos: aí a modalidade não vale mais. Mas
    // editar nome/parentesco de um cadastro já adulto continua permitido — o que
    // não pode é usar a inscrição de terceiros para inscrever um adulto.
    const idadeAnterior = idadeEm(dependente.dataNascimento)
    const mudouNascimento =
      new Date(lido.dados.dataNascimento).getTime() !==
      new Date(dependente.dataNascimento).getTime()
    if (mudouNascimento && !ehMenorDeIdade(lido.dados.dataNascimento)) {
      return {
        ok: false,
        erro: 'A inscrição para terceiros é exclusiva para menores de 18 anos. Para inscrever um adulto, ele precisa criar a própria conta.',
      }
    }

    if (lido.dados.cpf) {
      const novoHash = hashBusca(lido.dados.cpf)
      if (novoHash !== dependente.cpfHash) {
        const conflito = await cpfConflita(payload, novoHash, {
          dependenteId: dependente.id,
          pessoaId: idDoRelacionamento(dependente.pessoa),
        })
        if (conflito) {
          return {
            ok: false,
            erro: 'Este CPF já está cadastrado em outra conta ou dependente. Fale com a federação se precisar vincular.',
          }
        }
      }
    }

    await payload.update({
      collection: 'dependentes',
      id,
      overrideAccess: true,
      data: lido.dados,
    })

    return {
      ok: true,
      sucesso:
        mudouNascimento && idadeAnterior < 18
          ? 'Dependente atualizado. Se ele já tem inscrição neste evento, avise a federação para revisar a categoria de idade.'
          : 'Dependente atualizado.',
    }
  } catch (erro) {
    console.error('Falha ao atualizar dependente', erro)
    return { ok: false, erro: 'Não foi possível salvar agora. Tente novamente.' }
  }
}

export async function removerDependenteAction(
  _prev: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const atleta = await atletaAtual()
  if (!atleta) return { ok: false, erro: 'Sessão expirada. Entre novamente.' }

  const id = texto(form, 'id')
  if (!id) return { ok: false, erro: 'Dependente não encontrado.' }

  const payload = await getPayloadClient()
  try {
    const dependente = (await payload.findByID({
      collection: 'dependentes',
      id,
      depth: 0,
      overrideAccess: true,
    })) as Dependente | null
    const responsavel =
      typeof dependente?.responsavel === 'object'
        ? dependente.responsavel?.id
        : dependente?.responsavel
    if (!dependente || String(responsavel) !== String(atleta.id)) {
      return { ok: false, erro: 'Dependente não encontrado nesta conta.' }
    }

    // A inscrição guarda o nome do menor, mas a relação aponta para este
    // cadastro. Excluir com histórico deixaria o registro apontando para o nada:
    // a federação precisa decidir (ou o titular precisa pedir a eliminação).
    const { totalDocs } = await payload.count({
      collection: 'inscricoes',
      where: { dependente: { equals: id } },
      overrideAccess: true,
    })
    if (totalDocs > 0) {
      return {
        ok: false,
        erro: 'Este dependente tem inscrições e não pode ser excluído. Fale com a federação pelo canal de contato.',
      }
    }

    await payload.delete({ collection: 'dependentes', id, overrideAccess: true })
    return { ok: true, sucesso: 'Dependente removido.' }
  } catch (erro) {
    console.error('Falha ao remover dependente', erro)
    return { ok: false, erro: 'Não foi possível remover agora. Tente novamente.' }
  }
}
