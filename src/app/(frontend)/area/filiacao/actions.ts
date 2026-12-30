'use server'

import { redirect } from 'next/navigation'
import type { RequiredDataFromCollectionSlug } from 'payload'
import type { Dependente, Filiacao, ParcelaFiliacao, Pessoa } from '@/payload-types'
import { atletaAtual } from '@/lib/atleta/sessao'
import type { EstadoFormulario } from '@/lib/atleta/tipos'
import { categoriaFiliacaoPorIdade, menorDeIdade } from '@/lib/filiacao/categoria'
import { MAX_PARCELAS, permiteParcelamento } from '@/lib/filiacao/constantes'
import {
  consentimentoDaFiliacao,
  TEXTO_CONSENTIMENTO_FILIACAO,
  TEXTO_CONSENTIMENTO_MENOR,
} from '@/lib/filiacao/consentimento'
import {
  filiacaoDaConta,
  getConfigFiliacao,
  valorDaFiliacao,
} from '@/lib/filiacao/consultas'
import {
  enviarComprovanteFiliacaoParaFederacao,
  enviarFiliacaoParaFederacao,
} from '@/lib/filiacao/notificacao'
import {
  garantirPessoaDaConta,
  garantirPessoaDoDependente,
  idDoRelacionamento,
} from '@/lib/filiacao/pessoas'
import { getPayloadClient } from '@/lib/payload'
import { limitar } from '@/lib/rate-limit'

const texto = (form: FormData, chave: string): string =>
  String(form.get(chave) ?? '').trim()

const ehRedirect = (erro: unknown): boolean =>
  Boolean(erro && typeof erro === 'object' && 'digest' in erro)

const mensagemDeErro = (erro: unknown, padrao: string): string =>
  erro instanceof Error && erro.message ? erro.message : padrao

/**
 * Cria a solicitação de filiação de uma pessoa física.
 *
 * A conta é obrigatória (inclusive para treinador e árbitro). Para menor, a
 * conta é a do responsável e o dono da filiação é o dependente. O valor é
 * copiado da tabela no momento do pedido; o QR Pix nasce no hook da coleção.
 */
export async function solicitarFiliacaoAction(
  _prev: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const atleta = await atletaAtual()
  if (!atleta) return { ok: false, erro: 'Sessão expirada. Entre novamente.' }

  if (!limitar(`filiacao:${atleta.id}`, 10, 60 * 60 * 1000)) {
    return {
      ok: false,
      erro: 'Muitas solicitações em pouco tempo. Aguarde alguns minutos.',
    }
  }

  const config = await getConfigFiliacao()
  if (!config.filiacaoAberta) {
    return {
      ok: false,
      erro: 'As solicitações de filiação ainda não estão abertas. Acompanhe o site.',
    }
  }

  const tipoBruto = texto(form, 'tipo')
  if (
    tipoBruto !== 'atleta' &&
    tipoBruto !== 'atleta-social' &&
    tipoBruto !== 'tecnico' &&
    tipoBruto !== 'arbitro'
  ) {
    return { ok: false, erro: 'Tipo de filiação inválido.' }
  }
  const tipo: 'arbitro' | 'atleta' | 'atleta-social' | 'tecnico' = tipoBruto

  const dependenteBruto = texto(form, 'dependente')
  const dependenteId = dependenteBruto ? Number(dependenteBruto) : null
  if (
    dependenteBruto &&
    (!Number.isInteger(dependenteId) || (dependenteId ?? 0) <= 0)
  ) {
    return { ok: false, erro: 'Dependente inválido.' }
  }
  if (dependenteId && tipo !== 'atleta' && tipo !== 'atleta-social') {
    return {
      ok: false,
      erro: 'Dependentes só podem ser filiados como Atleta ou Atleta Social.',
    }
  }

  if (form.get('aceite') !== 'on') {
    return {
      ok: false,
      erro: 'É necessário aceitar o aviso de privacidade e a autorização para filiar.',
    }
  }

  const payload = await getPayloadClient()
  const temporada = Number(config.temporadaAtual ?? new Date().getFullYear())

  let pessoa: Pessoa
  let dependente: Dependente | null = null
  let responsavelId: null | number = null

  if (dependenteId) {
    let dep: Dependente
    try {
      dep = await payload.findByID({
        collection: 'dependentes',
        id: dependenteId,
        depth: 0,
        showHiddenFields: true,
        overrideAccess: true,
      })
    } catch {
      return { ok: false, erro: 'Dependente não encontrado.' }
    }

    if (idDoRelacionamento(dep.responsavel) !== atleta.id) {
      return { ok: false, erro: 'Dependente não encontrado nesta conta.' }
    }
    if (!menorDeIdade(dep.dataNascimento)) {
      return {
        ok: false,
        erro: 'A filiação de dependente é exclusiva para menores de 18 anos. Para um adulto, ele precisa criar a própria conta.',
      }
    }
    if (!dep.cpfHash) {
      return {
        ok: false,
        erro: 'Informe o CPF do menor em Dependentes antes de solicitar a filiação.',
      }
    }

    dependente = dep
    responsavelId = atleta.id
    try {
      pessoa = await garantirPessoaDoDependente({ dependenteId: dep.id, payload })
    } catch (erro) {
      return {
        ok: false,
        erro: mensagemDeErro(erro, 'Não foi possível preparar o cadastro do menor.'),
      }
    }
  } else {
    try {
      pessoa = await garantirPessoaDaConta({ atletaId: atleta.id, payload })
    } catch (erro) {
      return {
        ok: false,
        erro: mensagemDeErro(erro, 'Não foi possível preparar o seu cadastro.'),
      }
    }

    if (menorDeIdade(pessoa.dataNascimento)) {
      return {
        ok: false,
        erro: 'Menores de 18 anos devem ser cadastrados e filiados por um responsável legal, em Dependentes.',
      }
    }
  }

  const categoria =
    tipo === 'atleta' ? categoriaFiliacaoPorIdade(pessoa.dataNascimento, temporada) : null
  if (tipo === 'atleta' && !categoria) {
    return {
      ok: false,
      erro: 'Não foi possível definir a categoria de idade. Confira a data de nascimento.',
    }
  }

  let valor = 0
  if (tipo === 'arbitro') {
    valor = 0
  } else {
    const tabela = await valorDaFiliacao({ categoria, temporada, tipo })
    if (!tabela) {
      return {
        ok: false,
        erro: `Os valores da filiação de ${temporada} ainda não foram cadastrados. Fale com a federação.`,
      }
    }
    valor = Number(tabela.valor ?? 0)
  }

  const pagamento: 'isento' | 'pendente' = tipo === 'arbitro' || valor <= 0 ? 'isento' : 'pendente'

  const parcelasBruto = texto(form, 'parcelas')
  const quantidadeParcelas = parcelasBruto ? Number(parcelasBruto) : 1
  if (
    !Number.isInteger(quantidadeParcelas) ||
    quantidadeParcelas < 1 ||
    quantidadeParcelas > MAX_PARCELAS
  ) {
    return { ok: false, erro: `Escolha de 1 a ${MAX_PARCELAS} parcelas.` }
  }
  if (quantidadeParcelas > 1 && !permiteParcelamento(tipo)) {
    return {
      ok: false,
      erro: 'Somente Atleta (regular) e Treinador podem parcelar a anuidade em até 3x.',
    }
  }

  const clubeBruto = texto(form, 'clubeVinculado')
  let clubeVinculadoId: null | number = null
  let clubeNome: null | string = null
  if (clubeBruto) {
    const id = Number(clubeBruto)
    if (!Number.isInteger(id) || id <= 0) return { ok: false, erro: 'Clube inválido.' }
    let clube
    try {
      clube = await payload.findByID({
        collection: 'clubes',
        id,
        depth: 0,
        overrideAccess: true,
      })
    } catch {
      return { ok: false, erro: 'Clube não encontrado.' }
    }
    if (!clube || clube.status !== 'ativo') {
      return { ok: false, erro: 'Este clube não está disponível para filiação.' }
    }
    clubeVinculadoId = id
    clubeNome = clube.nome
  }

  const existente = await payload.find({
    collection: 'filiacoes',
    where: {
      and: [
        { pessoa: { equals: pessoa.id } },
        { tipo: { equals: tipo } },
        { temporada: { equals: temporada } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existente.docs[0]) {
    const anterior = existente.docs[0]
    if (anterior.status === 'rejeitada' || anterior.status === 'cancelada') {
      return {
        ok: false,
        erro: 'Já existe uma filiação encerrada para esta temporada. Fale com a federação para reabrir ou corrija os dados.',
      }
    }
    return {
      ok: false,
      erro: 'Já existe uma filiação deste tipo para esta temporada. Acompanhe o andamento na área.',
    }
  }

  const consentimento = await consentimentoDaFiliacao({
    aceito: true,
    finalidade: dependente ? 'filiacao-menor' : 'filiacao',
    texto: dependente ? TEXTO_CONSENTIMENTO_MENOR : TEXTO_CONSENTIMENTO_FILIACAO,
  })

  const dados: RequiredDataFromCollectionSlug<'filiacoes'> = {
    tipo,
    temporada,
    ...(categoria ? { categoria } : {}),
    pessoa: pessoa.id,
    ...(clubeVinculadoId ? { clubeVinculado: clubeVinculadoId } : {}),
    ...(responsavelId ? { responsavel: responsavelId } : {}),
    status: 'solicitada',
    pagamento,
    quantidadeParcelas,
    valor,
    validaDe: `${temporada}-01-01T00:00:00-03:00`,
    validaAte: `${temporada}-12-31T23:59:59-03:00`,
    consentimentos: [consentimento],
  }

  let criada: Filiacao
  try {
    criada = await payload.create({
      collection: 'filiacoes',
      overrideAccess: true,
      data: dados,
    })
  } catch (erro) {
    if (ehRedirect(erro)) throw erro
    console.error('Falha ao criar filiação', erro)
    return {
      ok: false,
      erro: mensagemDeErro(erro, 'Não foi possível criar a filiação agora. Tente novamente.'),
    }
  }

  await enviarFiliacaoParaFederacao({
    ...(clubeNome ? { clubeNome } : {}),
    emailConta: atleta.email,
    filiacao: criada,
    payload,
    pessoa,
    ...(responsavelId ? { responsavel: atleta } : {}),
    ...(atleta.telefone ? { telefoneConta: atleta.telefone } : {}),
  }).catch((erro) => {
    console.error('Falha ao notificar a federação sobre a filiação', erro)
  })

  redirect(`/area/filiacao/${criada.id}`)
}

/**
 * Envia o comprovante de pagamento de uma filiação pendente.
 *
 * O arquivo fica em `arquivos-filiacao` (privado). A atualização da filiação
 * marca o comprovante e coloca a solicitação "em análise" quando ela ainda
 * estava "solicitada". A secretaria confere e marca o pagamento como pago.
 */
export async function enviarComprovanteFiliacaoAction(
  _prev: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const atleta = await atletaAtual()
  if (!atleta) return { ok: false, erro: 'Sessão expirada. Entre novamente.' }

  if (!limitar(`filiacao-comprovante:${atleta.id}`, 15, 60 * 60 * 1000)) {
    return {
      ok: false,
      erro: 'Muitos envios em pouco tempo. Aguarde alguns minutos.',
    }
  }

  const filiacaoId = Number(texto(form, 'filiacaoId'))
  if (!Number.isInteger(filiacaoId) || filiacaoId <= 0) {
    return { ok: false, erro: 'Filiação não encontrada.' }
  }

  const filiacao = await filiacaoDaConta(atleta, filiacaoId)
  if (!filiacao) return { ok: false, erro: 'Filiação não encontrada.' }

  if (filiacao.pagamento !== 'pendente') {
    return {
      ok: false,
      erro: 'Esta filiação não está pendente de pagamento.',
    }
  }

  const payload = await getPayloadClient()

  // A parcela vem no formulário. O fallback (primeira pendente) mantém o
  // caminho antigo de 1x funcionando enquanto houver registro legado.
  const parcelaIdBruto = texto(form, 'parcelaId')
  let parcela: ParcelaFiliacao | null = null

  if (parcelaIdBruto) {
    const parcelaId = Number(parcelaIdBruto)
    if (!Number.isInteger(parcelaId) || parcelaId <= 0) {
      return { ok: false, erro: 'Parcela não encontrada.' }
    }
    try {
      parcela = await payload.findByID({
        collection: 'parcelas-filiacao',
        id: parcelaId,
        depth: 0,
        overrideAccess: true,
      })
    } catch {
      return { ok: false, erro: 'Parcela não encontrada.' }
    }
    if (idDoRelacionamento(parcela.filiacao) !== filiacao.id) {
      return { ok: false, erro: 'Parcela não encontrada.' }
    }
    if (parcela.status !== 'pendente') {
      return { ok: false, erro: 'Esta parcela já está paga.' }
    }
  } else {
    const { docs } = await payload.find({
      collection: 'parcelas-filiacao',
      where: {
        and: [
          { filiacao: { equals: filiacao.id } },
          { status: { equals: 'pendente' } },
        ],
      },
      sort: 'numero',
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    parcela = docs[0] ?? null
    if (!parcela) {
      return { ok: false, erro: 'Não há parcela pendente para esta filiação.' }
    }
  }

  const arquivo = form.get('arquivo')
  if (!arquivo || typeof arquivo === 'string') {
    return { ok: false, erro: 'Escolha o arquivo do comprovante.' }
  }

  const file = arquivo as File
  if (!file.size) return { ok: false, erro: 'O arquivo está vazio.' }
  if (file.size > 10 * 1024 * 1024) {
    return { ok: false, erro: 'O comprovante precisa ter no máximo 10 MB.' }
  }

  const permitidos: Record<string, string> = {
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/png': 'png',
  }
  const extensao = permitidos[file.type]
  if (!extensao) {
    return {
      ok: false,
      erro: 'Envie o comprovante em PDF, JPG ou PNG.',
    }
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  const nomeArquivo = `comprovante-filiacao-${filiacao.id}-p${parcela.numero}-${Date.now()}.${extensao}`
  const titulo = `Parcela ${parcela.numero} — ${(
    file.name || `comprovante-filiacao-${filiacao.id}.${extensao}`
  )}`.slice(0, 200)

  try {
    const criado = await payload.create({
      collection: 'arquivos-filiacao',
      overrideAccess: true,
      data: {
        titulo,
        tipoDocumento: 'comprovante-pagamento',
        filiacao: filiacao.id,
        parcela: parcela.numero,
        ...(idDoRelacionamento(filiacao.pessoa)
          ? { pessoa: idDoRelacionamento(filiacao.pessoa) as number }
          : {}),
        ...(idDoRelacionamento(filiacao.clube)
          ? { clube: idDoRelacionamento(filiacao.clube) as number }
          : {}),
      },
      file: {
        data: buffer,
        mimetype: file.type,
        name: nomeArquivo,
        size: file.size,
      },
    })

    const agora = new Date().toISOString()
    await payload.update({
      collection: 'parcelas-filiacao',
      id: parcela.id,
      overrideAccess: true,
      data: {
        comprovante: criado.id,
        comprovanteEnviadoEm: agora,
      },
    })

    await payload.update({
      collection: 'filiacoes',
      id: filiacao.id,
      overrideAccess: true,
      data: {
        comprovante: criado.id,
        comprovanteEnviadoEm: agora,
        ...(filiacao.status === 'solicitada' ? { status: 'em-analise' } : {}),
      },
    })

    const pessoaFiliada = typeof filiacao.pessoa === 'object' ? filiacao.pessoa : null
    const responsavel = typeof filiacao.responsavel === 'object' ? filiacao.responsavel : null
    if (pessoaFiliada) {
      await enviarComprovanteFiliacaoParaFederacao({
        arquivo: { buffer, mimetype: file.type, nome: titulo },
        emailConta: atleta.email,
        filiacao,
        parcela: {
          numero: parcela.numero,
          total: Number(filiacao.quantidadeParcelas ?? 1),
          valor: Number(parcela.valor ?? 0),
        },
        payload,
        pessoa: pessoaFiliada,
        ...(responsavel ? { responsavel } : {}),
      }).catch((erro) => {
        console.error('Falha ao notificar a federação sobre o comprovante', erro)
      })
    }

    return {
      ok: true,
      sucesso: `Comprovante enviado (parcela ${parcela.numero} de ${
        filiacao.quantidadeParcelas ?? 1
      }). A secretaria vai conferir o pagamento e liberar a filiação.`,
    }
  } catch (erro) {
    if (ehRedirect(erro)) throw erro
    console.error('Falha ao enviar comprovante de filiação', erro)
    return {
      ok: false,
      erro: 'Não foi possível enviar o comprovante agora. Tente novamente.',
    }
  }
}
