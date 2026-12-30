import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionBeforeValidateHook,
  CollectionConfig,
  Where,
} from 'payload'
import { APIError } from 'payload'
import type { Filiacao } from '@/payload-types'
import { gerenciaFiliacao, isAdmin } from '../access'
import {
  CATEGORIAS_FILIACAO_ATLETA,
  permiteParcelamento,
  PAGAMENTO_FILIACAO,
  rotuloCategoriaFiliacao,
  rotuloTipoFiliacao,
  STATUS_FILIACAO,
  TIPOS_FILIACAO,
  type TipoFiliacao,
} from '../lib/filiacao/constantes'
import { menorDeIdade } from '../lib/filiacao/categoria'
import { formatarNumeroRegistro } from '../lib/filiacao/numero'
import {
  gerarParcelasDaFiliacao,
  quantidadeParcelasPermitida,
} from '../lib/filiacao/parcelas'
import { idDoRelacionamento } from '../lib/filiacao/pessoas'
import { auditarAcesso } from '../lib/lgpd/auditoria'

const usuarioDaRequisicao = (req: { user?: unknown }): string => {
  const user = req.user as { collection?: string; email?: string; id?: number | string } | null
  if (user?.collection !== 'users') return 'sistema'
  return user.email ?? String(user.id ?? 'painel')
}

/**
 * Regras de negócio da filiação.
 *
 * O site sempre manda a solicitação completa; o painel pode criar/editar
 * diretamente. As validações ficam aqui para que as duas portas tenham as
 * mesmas garantias: exatamente um dono (pessoa OU clube), categoria de atleta,
 * uma filiação por dono/tipo/temporada, número imutável, árbitro sem pagamento.
 */
const preparaFiliacao: CollectionBeforeValidateHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data

  const tipo = (data.tipo ?? originalDoc?.tipo) as null | TipoFiliacao
  const temporada = Number(data.temporada ?? originalDoc?.temporada ?? 0)
  if (!tipo) throw new APIError('Escolha o tipo da filiação.', 400)
  if (!temporada || temporada < 2000 || temporada > 2100) {
    throw new APIError('Informe uma temporada válida (ano).', 400)
  }

  const pessoaId = idDoRelacionamento(
    data.pessoa !== undefined ? data.pessoa : originalDoc?.pessoa,
  )
  const clubeId = idDoRelacionamento(data.clube !== undefined ? data.clube : originalDoc?.clube)

  if (tipo === 'clube') {
    if (!clubeId) throw new APIError('Escolha o clube desta filiação.', 400)
    if (pessoaId) {
      throw new APIError('Filiação de clube não pode estar ligada a uma pessoa.', 400)
    }
  } else {
    if (!pessoaId) throw new APIError('Escolha a pessoa desta filiação.', 400)
    if (clubeId) {
      throw new APIError('Filiação de pessoa não pode estar ligada a um clube como dono.', 400)
    }
  }

  const categoria = tipo === 'atleta' ? (data.categoria ?? originalDoc?.categoria ?? null) : null
  if (tipo === 'atleta' && !categoria) {
    throw new APIError('Escolha a categoria de idade do atleta.', 400)
  }

  // Rótulo do painel: temporada, tipo e nome de quem é filiado.
  let nomeDono = ''
  try {
    if (pessoaId) {
      const pessoa = await req.payload.findByID({
        collection: 'pessoas',
        id: pessoaId,
        depth: 0,
        select: { nome: true },
        overrideAccess: true,
        req,
      })
      nomeDono = pessoa?.nome ?? ''
    } else if (clubeId) {
      const clube = await req.payload.findByID({
        collection: 'clubes',
        id: clubeId,
        depth: 0,
        select: { nome: true },
        overrideAccess: true,
        req,
      })
      nomeDono = clube?.nome ?? ''
    }
  } catch {
    // O vínculo inválido será barrado na validação do campo de relação.
  }
  const rotulo = `${temporada} · ${rotuloTipoFiliacao(tipo)}${nomeDono ? ` · ${nomeDono}` : ''}`

  const chave = pessoaId
    ? `p${pessoaId}:${tipo}:${temporada}`
    : `c${clubeId}:${tipo}:${temporada}`

  const where: Where = originalDoc?.id
    ? {
        and: [
          { chave: { equals: chave } },
          { id: { not_equals: originalDoc.id } },
        ],
      }
    : { chave: { equals: chave } }

  const { totalDocs } = await req.payload.count({
    collection: 'filiacoes',
    where,
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0) {
    throw new APIError(
      'Já existe uma filiação deste dono para este tipo nesta temporada. Use a filiação existente ou escolha outra temporada.',
      400,
    )
  }

  // Atleta regular e Atleta Social são a mesma pessoa na mesma temporada:
  // não se pode ter as duas modalidades ao mesmo tempo (uma é upgrade da
  // outra). Rejeitada/cancelada não bloqueia uma nova tentativa.
  if (pessoaId && (tipo === 'atleta' || tipo === 'atleta-social')) {
    const outroTipo: TipoFiliacao = tipo === 'atleta' ? 'atleta-social' : 'atleta'
    const filtrosOutro: Where[] = [
      { pessoa: { equals: pessoaId } },
      { temporada: { equals: temporada } },
      { tipo: { equals: outroTipo } },
      { status: { not_in: ['rejeitada', 'cancelada'] } },
    ]
    if (originalDoc?.id) filtrosOutro.push({ id: { not_equals: originalDoc.id } })

    const { totalDocs: outroDocs } = await req.payload.count({
      collection: 'filiacoes',
      where: { and: filtrosOutro },
      overrideAccess: true,
      req,
    })
    if (outroDocs > 0) {
      throw new APIError(
        'Já existe uma filiação de atleta (regular ou social) deste atleta nesta temporada. Use a existente ou fale com a secretaria para trocar a modalidade.',
        400,
      )
    }
  }

  // Número público: imutável. Também não se muda tipo/temporada depois de
  // emitido, para o número continuar dizendo a verdade.
  if (originalDoc?.numeroRegistro) {
    if (data.tipo && data.tipo !== originalDoc.tipo) {
      throw new APIError('O tipo da filiação não pode mudar depois que o número de registro foi emitido.', 400)
    }
    if (data.temporada && data.temporada !== originalDoc.temporada) {
      throw new APIError('A temporada não pode mudar depois que o número de registro foi emitido.', 400)
    }
    if (data.numeroRegistro && data.numeroRegistro !== originalDoc.numeroRegistro) {
      throw new APIError('O número de registro é imutável.', 400)
    }
    data.numeroRegistro = originalDoc.numeroRegistro
  } else if (data.numeroRegistro && !req.context?.ignorandoPosGravacao) {
    // Quem cria não escolhe o número: ele é gerado na aprovação. A exceção é a
    // gravação interna do próprio hook, que já chega com o número calculado.
    data.numeroRegistro = null
  }

  const status = data.status ?? originalDoc?.status ?? 'solicitada'

  if (status === 'rejeitada' && !(data.motivoRejeicao ?? originalDoc?.motivoRejeicao)) {
    throw new APIError('Informe o motivo da rejeição.', 400)
  }

  // Árbitro não paga. A regra é aplicada aqui para o painel não criar um
  // registro de árbitro com cobrança por engano.
  if (tipo === 'arbitro') data.valor = 0

  // Valor automático pela tabela quando o painel não informou (o site manda o
  // valor copiado; o painel pode confiar na tabela).
  if (tipo !== 'arbitro' && (data.valor === undefined || data.valor === null)) {
    const chaveValor = `${temporada}:${tipo}:${categoria ?? '-'}`
    const tabela = await req.payload.find({
      collection: 'valores-filiacao',
      where: { and: [{ chave: { equals: chaveValor } }, { ativo: { equals: true } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (tabela.docs[0]) {
      data.valor = tabela.docs[0].valor
    } else {
      throw new APIError(
        `Não há valor cadastrado para ${rotuloTipoFiliacao(tipo)}${
          categoria ? ` · ${rotuloCategoriaFiliacao(categoria)}` : ''
        } na temporada ${temporada}. Cadastre em Filiação › Valores de filiação.`,
        400,
      )
    }
  }

  const valorTotal = Number(data.valor ?? originalDoc?.valor ?? 0)

  // Quantidade de parcelas: 1–3 somente para Atleta (regular) e Treinador.
  const quantidadeSolicitada = Number(
    data.quantidadeParcelas ?? originalDoc?.quantidadeParcelas ?? 1,
  )
  if (quantidadeSolicitada > 1 && !permiteParcelamento(tipo)) {
    throw new APIError(
      'Somente Atleta (regular) e Treinador podem parcelar a anuidade em até 3x.',
      400,
    )
  }

  const quantidadeEfetiva = quantidadeParcelasPermitida(tipo, quantidadeSolicitada)

  if (
    operation === 'update' &&
    originalDoc &&
    quantidadeEfetiva !== Number(originalDoc.quantidadeParcelas ?? 1) &&
    !req.context?.sincronizandoParcelas
  ) {
    const { totalDocs: parcelasExistentes } = await req.payload.count({
      collection: 'parcelas-filiacao',
      where: { filiacao: { equals: originalDoc.id } },
      overrideAccess: true,
      req,
    })
    if (parcelasExistentes > 0) {
      throw new APIError(
        'O número de parcelas foi definido na solicitação. Para alterar, ajuste ou exclua parcelas em Filiação › Parcelas de filiação.',
        400,
      )
    }
  }
  data.quantidadeParcelas = quantidadeEfetiva

  let pagamento: 'isento' | 'pago' | 'pendente'
  if (tipo === 'arbitro' || valorTotal <= 0) {
    pagamento = 'isento'
  } else if (operation === 'create') {
    pagamento = 'pendente'
  } else {
    const { docs: parcelas } = await req.payload.find({
      collection: 'parcelas-filiacao',
      where: { filiacao: { equals: originalDoc?.id } },
      limit: 20,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const todasPagas =
      parcelas.length > 0 && parcelas.every((parcela) => parcela.status === 'pago')
    pagamento = todasPagas ? 'pago' : 'pendente'
  }

  if (status === 'ativa' && pagamento !== 'pago' && pagamento !== 'isento') {
    throw new APIError(
      'A filiação só pode ficar Ativa quando todas as parcelas estiverem pagas. Marque as parcelas em Filiação › Parcelas de filiação.',
      400,
    )
  }

  if (!data.validaDe && !originalDoc?.validaDe) {
    data.validaDe = `${temporada}-01-01T00:00:00-03:00`
  }
  if (!data.validaAte && !originalDoc?.validaAte) {
    data.validaAte = `${temporada}-12-31T23:59:59-03:00`
  }
  if (operation === 'create' && !data.solicitadaEm) {
    data.solicitadaEm = new Date().toISOString()
  }

  // Técnico e árbitro são adultos. Atleta menor entra pelo fluxo do responsável
  // (o vínculo com o dependente é conferido na server action).
  if (pessoaId && (tipo === 'tecnico' || tipo === 'arbitro')) {
    const pessoa = await req.payload.findByID({
      collection: 'pessoas',
      id: pessoaId,
      depth: 0,
      select: { dataNascimento: true },
      overrideAccess: true,
      req,
    })
    if (pessoa?.dataNascimento && menorDeIdade(pessoa.dataNascimento)) {
      throw new APIError(
        'Treinadores e árbitros precisam ser maiores de 18 anos. Para um menor, use a filiação de atleta pelo responsável.',
        400,
      )
    }
  }

  if (
    pagamento !== 'pendente' ||
    tipo === 'arbitro' ||
    Number(data.valor ?? originalDoc?.valor ?? 0) <= 0
  ) {
    data.pixCopiaECola = null
  }

  return {
    ...data,
    categoria,
    chave,
    pagamento,
    rotulo,
    status,
  }
}

/**
 * Carimba aprovação, pagamento, número e histórico.
 *
 * O número de uma filiação criada já ativa é gerado no `afterChange`, quando o
 * id já existe. Aqui ele é gerado nas edições (o id já é conhecido).
 */
const registraMudancas: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data

  const statusAnterior = originalDoc?.status
  const statusNovo = data.status ?? statusAnterior
  const pagamentoAnterior = originalDoc?.pagamento
  const pagamentoNovo = data.pagamento ?? pagamentoAnterior

  if (statusNovo === 'ativa' && statusAnterior !== 'ativa') {
    data.aprovadaEm = new Date().toISOString()
    if (req.user?.collection === 'users') data.aprovadaPor = req.user.id
  }

  if (pagamentoNovo === 'pago') {
    if (pagamentoAnterior !== 'pago') {
      data.pagamentoEm = new Date().toISOString()
      if (req.user?.collection === 'users') data.pagamentoPor = req.user.id
    }
  } else if (pagamentoAnterior === 'pago') {
    data.pagamentoEm = null
    data.pagamentoPor = null
  }

  if (
    operation === 'update' &&
    statusNovo === 'ativa' &&
    !originalDoc?.numeroRegistro &&
    !data.numeroRegistro &&
    originalDoc
  ) {
    data.numeroRegistro = formatarNumeroRegistro({
      id: originalDoc.id,
      temporada: Number(data.temporada ?? originalDoc.temporada),
      tipo: (data.tipo ?? originalDoc.tipo) as TipoFiliacao,
    })
  }

  const historico = Array.isArray(data.historico)
    ? [...data.historico]
    : Array.isArray(originalDoc?.historico)
      ? [...originalDoc.historico]
      : []

  const agora = new Date().toISOString()
  const por = usuarioDaRequisicao(req)

  if (operation === 'create') {
    historico.push({
      campo: 'status',
      de: null,
      em: agora,
      motivo: 'Solicitação criada',
      para: statusNovo,
      por,
    })
  } else {
    if (statusNovo !== statusAnterior) {
      historico.push({
        campo: 'status',
        de: statusAnterior ?? null,
        em: agora,
        para: statusNovo,
        por,
      })
    }
    if (pagamentoNovo !== pagamentoAnterior) {
      historico.push({
        campo: 'pagamento',
        de: pagamentoAnterior ?? null,
        em: agora,
        para: pagamentoNovo,
        por,
      })
    }
  }
  data.historico = historico

  return data
}

/**
 * Gera o número de registro quando a filiação nasce ativa.
 *
 * O Pix agora é por parcela (coleção Parcelas de filiação): a geração e a
 * regeneração ficam nos hooks da parcela e no global de configuração.
 */
const posGravacao: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (req.context?.ignorandoPosGravacao) return doc

  const filiacao = doc as Filiacao
  if (filiacao.status !== 'ativa' || filiacao.numeroRegistro) return doc

  const numeroRegistro = formatarNumeroRegistro({
    id: filiacao.id,
    temporada: filiacao.temporada,
    tipo: filiacao.tipo,
  })

  await req.payload.update({
    collection: 'filiacoes',
    id: filiacao.id,
    data: { numeroRegistro },
    overrideAccess: true,
    context: { ignorandoPosGravacao: true },
    req,
  })

  return { ...filiacao, numeroRegistro }
}

/**
 * Gera as parcelas da anuidade logo depois que a filiação é criada.
 *
 * O hook é idempotente (a função confere se já existem parcelas) e usa o
 * `quantidadeParcelas` validado em `preparaFiliacao`. Atleta Social, clube e
 * demais tipos não elegíveis ficam em 1x; árbitro/isento não geram parcela.
 */
const geraParcelas: CollectionAfterChangeHook = async ({ doc, operation, req }) => {
  if (operation !== 'create' || req.context?.ignorandoPosGravacao) return doc
  try {
    await gerarParcelasDaFiliacao({
      filiacao: doc as Filiacao,
      payload: req.payload,
      req,
    })
  } catch (erro) {
    req.payload.logger.error({ err: erro, msg: 'Falha ao gerar parcelas da filiação' })
  }
  return doc
}

const bloqueiaExclusaoComParcelas: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0) {
    throw new APIError(
      'Esta filiação tem parcelas no histórico. Exclua as parcelas em Filiação › Parcelas de filiação antes de excluir a filiação.',
      400,
    )
  }
}

export const Filiacoes: CollectionConfig = {
  slug: 'filiacoes',
  typescript: { interface: 'Filiacao' },
  labels: { singular: 'Filiação', plural: 'Filiações' },
  admin: {
    useAsTitle: 'rotulo',
    group: 'Filiação',
    defaultColumns: [
      'rotulo',
      'tipo',
      'temporada',
      'status',
      'pagamento',
      'valor',
      'quantidadeParcelas',
      'numeroRegistro',
    ],
    listSearchableFields: ['rotulo', 'numeroRegistro'],
    description:
      'Registro anual de atleta (regular ou social), treinador, árbitro ou clube. A filiação só fica Ativa quando todas as parcelas estiverem pagas; o número é gerado na aprovação.',
  },
  access: {
    // A área do filiado usa overrideAccess depois de conferir a sessão. A API
    // REST fica no painel.
    create: gerenciaFiliacao,
    read: gerenciaFiliacao,
    update: gerenciaFiliacao,
    delete: isAdmin,
  },
  defaultSort: ['-temporada', '-createdAt'],
  hooks: {
    afterChange: [posGravacao, geraParcelas],
    afterOperation: [auditarAcesso('filiacoes')],
    beforeChange: [registraMudancas],
    beforeDelete: [bloqueiaExclusaoComParcelas],
    beforeValidate: [preparaFiliacao],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'tipo',
          label: 'Tipo',
          type: 'select',
          required: true,
          options: [...TIPOS_FILIACAO],
          index: true,
          admin: { width: '25%' },
        },
        {
          name: 'temporada',
          label: 'Temporada',
          type: 'number',
          required: true,
          defaultValue: 2027,
          index: true,
          admin: { width: '25%' },
        },
        {
          name: 'categoria',
          label: 'Categoria de idade',
          type: 'select',
          options: [...CATEGORIAS_FILIACAO_ATLETA],
          admin: {
            width: '30%',
            condition: (data) => data?.tipo === 'atleta',
          },
        },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          required: true,
          defaultValue: 'solicitada',
          options: [...STATUS_FILIACAO],
          index: true,
          admin: {
            width: '20%',
            description:
              'Só pode ir para Ativa quando todas as parcelas estiverem pagas (ou a filiação for isenta).',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'pessoa',
          label: 'Pessoa',
          type: 'relationship',
          relationTo: 'pessoas',
          index: true,
          admin: {
            width: '50%',
            condition: (data) => data?.tipo !== 'clube',
            description: 'Atleta (regular ou social), treinador ou árbitro. Para menor, a pessoa vem do dependente.',
          },
        },
        {
          name: 'clube',
          label: 'Clube',
          type: 'relationship',
          relationTo: 'clubes',
          index: true,
          admin: {
            width: '50%',
            condition: (data) => data?.tipo === 'clube',
            description: 'Dono da filiação quando o tipo é clube.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'clubeVinculado',
          label: 'Clube/CT vinculado',
          type: 'relationship',
          relationTo: 'clubes',
          index: true,
          admin: {
            width: '50%',
            condition: (data) => data?.tipo === 'atleta' || data?.tipo === 'atleta-social' || data?.tipo === 'tecnico',
            description: 'Clube pelo qual o atleta ou treinador está filiado. Opcional.',
          },
        },
        {
          name: 'responsavel',
          label: 'Conta do responsável (menor)',
          type: 'relationship',
          relationTo: 'atletas',
          index: true,
          admin: {
            width: '50%',
            condition: (data) => data?.tipo === 'atleta' || data?.tipo === 'atleta-social',
            description: 'Preenchido quando a filiação é de um dependente menor.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'valor',
          label: 'Valor (R$)',
          type: 'number',
          required: true,
          min: 0,
          admin: {
            width: '30%',
            step: 0.01,
            readOnly: true,
            description:
              'Valor total. Na criação vem da tabela; depois acompanha a soma das parcelas (edite os valores em Filiação › Parcelas de filiação).',
          },
        },
        {
          name: 'pagamento',
          label: 'Pagamento',
          type: 'select',
          required: true,
          defaultValue: 'pendente',
          options: [...PAGAMENTO_FILIACAO],
          index: true,
          admin: {
            width: '30%',
            readOnly: true,
            description:
              'Calculado pelas parcelas. Para confirmar pagamentos, use Filiação › Parcelas de filiação.',
          },
        },
        {
          name: 'quantidadeParcelas',
          label: 'Quantidade de parcelas',
          type: 'number',
          required: true,
          defaultValue: 1,
          min: 1,
          max: 3,
          admin: {
            width: '20%',
            description:
              '1 a 3. Só Atleta (regular) e Treinador podem parcelar. Depois de geradas, o número é controlado em Filiação › Parcelas de filiação.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'validaDe',
          label: 'Válida de',
          type: 'date',
          required: true,
          admin: { width: '50%', date: { pickerAppearance: 'dayOnly' } },
        },
        {
          name: 'validaAte',
          label: 'Válida até',
          type: 'date',
          required: true,
          admin: { width: '50%', date: { pickerAppearance: 'dayOnly' } },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'numeroRegistro',
          label: 'Número de registro',
          type: 'text',
          unique: true,
          index: true,
          admin: {
            width: '50%',
            readOnly: true,
            description: 'Gerado na aprovação. Não muda depois de emitido.',
          },
          access: { update: () => true },
        },
        {
          name: 'rotulo',
          label: 'Rótulo',
          type: 'text',
          admin: { width: '50%', readOnly: true },
        },
      ],
    },
    {
      name: 'pixCopiaECola',
      label: 'Pix Copia e Cola',
      type: 'text',
      admin: {
        readOnly: true,
        hidden: true,
        description:
          'Campo legado (1x). O Pix agora é gerado por parcela em Filiação › Parcelas de filiação.',
      },
    },
    {
      name: 'comprovante',
      label: 'Comprovante de pagamento',
      type: 'relationship',
      relationTo: 'arquivos-filiacao',
      admin: {
        readOnly: true,
        description: 'Último comprovante recebido (compatibilidade). O controle por parcela fica em Filiação › Parcelas de filiação.',
      },
    },
    {
      name: 'comprovanteEnviadoEm',
      label: 'Comprovante enviado em',
      type: 'date',
      admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      name: 'parcelas',
      label: 'Parcelas',
      type: 'join',
      collection: 'parcelas-filiacao',
      on: 'filiacao',
      admin: {
        description:
          'Cada parcela é controlada em Filiação › Parcelas de filiação. A filiação só pode ficar Ativa quando todas estiverem pagas.',
      },
    },
    {
      name: 'motivoRejeicao',
      label: 'Motivo da rejeição',
      type: 'textarea',
      admin: {
        condition: (data) => data?.status === 'rejeitada',
        description: 'Aparece para o filiado na área.',
      },
    },
    {
      name: 'observacoes',
      label: 'Observações internas',
      type: 'textarea',
      admin: { description: 'Não aparece na área do filiado.' },
    },
    {
      name: 'solicitadaEm',
      label: 'Solicitada em',
      type: 'date',
      admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'aprovadaEm',
          label: 'Aprovada em',
          type: 'date',
          admin: { width: '50%', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
        },
        {
          name: 'aprovadaPor',
          label: 'Aprovada por',
          type: 'relationship',
          relationTo: 'users',
          admin: { width: '50%', readOnly: true },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'pagamentoEm',
          label: 'Pagamento confirmado em',
          type: 'date',
          admin: { width: '50%', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
        },
        {
          name: 'pagamentoPor',
          label: 'Pagamento confirmado por',
          type: 'relationship',
          relationTo: 'users',
          admin: { width: '50%', readOnly: true },
        },
      ],
    },
    {
      name: 'situacao',
      label: 'Situação',
      type: 'ui',
      admin: {
        components: {
          Field: '/components/admin/FiliacaoSituacao#FiliacaoSituacao',
        },
      },
    },
    {
      name: 'consentimentos',
      label: 'Consentimentos',
      type: 'array',
      admin: {
        description: 'Prova de consentimento (texto, versão, hash, data e IP pseudonimizado).',
        readOnly: true,
      },
      fields: [
        { name: 'finalidade', label: 'Finalidade', type: 'text' },
        { name: 'identificador', label: 'Identificador', type: 'text' },
        { name: 'aceito', label: 'Aceito', type: 'checkbox' },
        { name: 'versao', label: 'Versão', type: 'text' },
        { name: 'textoHash', label: 'Hash do texto', type: 'text' },
        { name: 'texto', label: 'Texto', type: 'textarea' },
        {
          name: 'aceitoEm',
          label: 'Aceito em',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime' } },
        },
        { name: 'ipHash', label: 'IP (pseudonimizado)', type: 'text' },
        { name: 'obrigatorio', label: 'Obrigatório', type: 'checkbox' },
      ],
    },
    {
      name: 'historico',
      label: 'Histórico',
      type: 'array',
      admin: { readOnly: true },
      fields: [
        { name: 'campo', label: 'Campo', type: 'text' },
        { name: 'de', label: 'De', type: 'text' },
        { name: 'para', label: 'Para', type: 'text' },
        { name: 'em', label: 'Em', type: 'date', admin: { date: { pickerAppearance: 'dayAndTime' } } },
        { name: 'por', label: 'Por', type: 'text' },
        { name: 'motivo', label: 'Motivo', type: 'text' },
      ],
    },
    {
      name: 'chave',
      label: 'Chave',
      type: 'text',
      unique: true,
      index: true,
      admin: { hidden: true },
      access: { read: () => false, create: () => false, update: () => false },
    },
  ],
}
