import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  CollectionBeforeValidateHook,
  CollectionConfig,
} from 'payload'
import { APIError } from 'payload'
import type { Filiacao, ParcelaFiliacao } from '@/payload-types'
import { gerenciaFiliacao, isAdmin, isAdminField } from '../access'
import { MAX_PARCELAS, STATUS_PARCELA } from '../lib/filiacao/constantes'
import {
  rotuloDaParcela,
  quantidadeParcelasPermitida,
  sincronizarFiliacaoComParcelas,
} from '../lib/filiacao/parcelas'
import { gerarPixCopiaECola, txidDaParcela } from '../lib/filiacao/pix'
import { idDoRelacionamento } from '../lib/filiacao/pessoas'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/**
 * Valida a parcela e monta o rótulo do painel.
 *
 * A quantidade de parcelas e o número são limitados: Atleta (regular) e
 * Treinador vão até 3x; Atleta Social, clube e demais tipos só podem ter uma
 * parcela. A criação automática (hook da filiação) usa overrideAccess.
 */
const preparaParcela: CollectionBeforeValidateHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (!data) return data

  const filiacaoId = idDoRelacionamento(
    data.filiacao !== undefined ? data.filiacao : originalDoc?.filiacao,
  )
  if (!filiacaoId) throw new APIError('Escolha a filiação desta parcela.', 400)

  const filiacao = (await req.payload.findByID({
    collection: 'filiacoes',
    id: filiacaoId,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Filiacao | null
  if (!filiacao) throw new APIError('Filiação não encontrada.', 400)

  if (filiacao.tipo === 'arbitro' || Number(filiacao.valor ?? 0) <= 0) {
    throw new APIError(
      'Esta filiação não tem pagamento em parcelas (isenta ou sem valor).',
      400,
    )
  }

  const numero = Number(data.numero ?? originalDoc?.numero ?? 0)
  const maximo = quantidadeParcelasPermitida(filiacao.tipo, MAX_PARCELAS)
  if (!Number.isInteger(numero) || numero < 1 || numero > maximo) {
    throw new APIError(
      `A parcela precisa ser um número entre 1 e ${maximo} para este tipo de filiação.`,
      400,
    )
  }

  const existentes = await req.payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacaoId } },
    limit: 20,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const outros = existentes.docs.filter((parcela) => parcela.id !== originalDoc?.id)

  if (outros.some((parcela) => parcela.numero === numero)) {
    throw new APIError(`Já existe a parcela ${numero} nesta filiação.`, 400)
  }
  if (operation === 'create' && existentes.docs.length >= maximo) {
    throw new APIError(
      `Esta filiação já tem o máximo de ${maximo} parcela(s).`,
      400,
    )
  }

  return { ...data, rotulo: rotuloDaParcela(filiacao.rotulo, numero) }
}

/** Carimba quem confirmou o pagamento e quando; desfaz ao voltar para pendente. */
const registraPagamentoParcela: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data

  const statusAnterior = originalDoc?.status
  const statusNovo = data.status ?? statusAnterior ?? 'pendente'

  if (statusNovo === 'pago' && statusAnterior !== 'pago') {
    data.pagoEm = data.pagoEm ?? new Date().toISOString()
    if (req.user?.collection === 'users') data.pagoPor = req.user.id
  } else if (statusNovo !== 'pago' && statusAnterior === 'pago') {
    data.pagoEm = null
    data.pagoPor = null
  }

  return data
}

/**
 * Gera (ou limpa) o Pix da parcela conforme o status e a configuração atual.
 *
 * A criação automática já chega com o código (contexto `gerandoParcelas`);
 * parcelas criadas manualmente pelo admin ganham o código aqui. Quando a
 * chave Pix muda no global, `regenerarPixPendentes` atualiza as pendentes.
 */
const geraPixDaParcela: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (req.context?.gerandoParcelas || req.context?.ignorandoPixParcela) return doc

  const parcela = doc as ParcelaFiliacao
  const filiacaoId = idDoRelacionamento(parcela.filiacao)
  if (!filiacaoId) return doc

  let codigo: null | string = null

  if (parcela.status === 'pendente' && Number(parcela.valor ?? 0) > 0) {
    try {
      const filiacao = (await req.payload.findByID({
        collection: 'filiacoes',
        id: filiacaoId,
        depth: 0,
        overrideAccess: true,
        req,
      })) as Filiacao | null
      if (
        filiacao &&
        filiacao.tipo !== 'arbitro' &&
        Number(filiacao.valor ?? 0) > 0
      ) {
        const config = await req.payload.findGlobal({
          slug: 'config-filiacao',
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (config?.pixChave) {
          codigo = gerarPixCopiaECola({
            chave: config.pixChave,
            cidade: config.pixCidade,
            descricao: `Filiacao FELPMA ${filiacao.temporada} - parcela ${parcela.numero}`,
            nome: config.pixNomeRecebedor,
            txid: txidDaParcela({
              id: filiacao.id,
              numero: parcela.numero,
              temporada: filiacao.temporada,
              tipo: filiacao.tipo,
            }),
            valor: parcela.valor,
          })
        }
      }
    } catch (erro) {
      req.payload.logger.error({ err: erro, msg: 'Falha ao gerar Pix da parcela' })
    }
  }

  if ((parcela.pixCopiaECola ?? null) === codigo) return doc

  await req.payload.update({
    collection: 'parcelas-filiacao',
    id: parcela.id,
    data: { pixCopiaECola: codigo },
    overrideAccess: true,
    context: { ignorandoPixParcela: true },
    req,
  })

  return { ...parcela, pixCopiaECola: codigo }
}

/** Mantém o pagamento/quantidade/status da filiação coerentes com as parcelas. */
const sincronizaParcela: CollectionAfterChangeHook = async ({ doc, req }) => {
  if (req.context?.gerandoParcelas) return doc

  const filiacaoId = idDoRelacionamento((doc as ParcelaFiliacao).filiacao)
  if (!filiacaoId) return doc

  try {
    await sincronizarFiliacaoComParcelas({
      filiacaoId,
      payload: req.payload,
      req,
    })
  } catch (erro) {
    req.payload.logger.error({ err: erro, msg: 'Falha ao sincronizar filiação com parcelas' })
  }
  return doc
}

const sincronizaAposExcluir: CollectionAfterDeleteHook = async ({ doc, req }) => {
  const filiacaoId = idDoRelacionamento((doc as ParcelaFiliacao).filiacao)
  if (!filiacaoId) return doc
  try {
    await sincronizarFiliacaoComParcelas({
      filiacaoId,
      payload: req.payload,
      req,
    })
  } catch (erro) {
    req.payload.logger.error({
      err: erro,
      msg: 'Falha ao sincronizar filiação após excluir parcela',
    })
  }
  return doc
}

/**
 * Parcelas da anuidade — a tela de controle da secretaria.
 *
 * A secretaria (e o admin) veem todas, editam vencimento, valor, status,
 * comprovante e observações. A criação e a exclusão de linhas ficam com o
 * admin; a geração automática acontece no fluxo da filiação. Ao marcar a
 * última parcela como paga, o pagamento da filiação vira `pago`, mas a
 * filiação ainda precisa ser Ativada pela secretaria.
 */
export const ParcelasFiliacao: CollectionConfig = {
  slug: 'parcelas-filiacao',
  typescript: { interface: 'ParcelaFiliacao' },
  labels: { singular: 'Parcela de filiação', plural: 'Parcelas de filiação' },
  admin: {
    useAsTitle: 'rotulo',
    group: 'Filiação',
    defaultColumns: ['rotulo', 'valor', 'vencimento', 'status', 'pagoEm'],
    listSearchableFields: ['rotulo'],
    description:
      'Cada linha é uma parcela. A secretaria controla vencimento, valor, status, comprovante e observações. A filiação só pode ficar Ativa quando todas as parcelas estiverem pagas. Vencidas são as pendentes com vencimento passado.',
  },
  access: {
    create: isAdmin,
    read: gerenciaFiliacao,
    update: gerenciaFiliacao,
    delete: isAdmin,
  },
  indexes: [{ fields: ['filiacao', 'numero'], unique: true }],
  defaultSort: ['vencimento'],
  hooks: {
    afterChange: [geraPixDaParcela, sincronizaParcela],
    afterDelete: [sincronizaAposExcluir],
    afterOperation: [auditarAcesso('parcelas-filiacao')],
    beforeChange: [registraPagamentoParcela],
    beforeValidate: [preparaParcela],
  },
  fields: [
    {
      name: 'filiacao',
      label: 'Filiação',
      type: 'relationship',
      relationTo: 'filiacoes',
      required: true,
      index: true,
      access: { update: isAdminField },
      admin: { description: 'Filiação dona desta parcela.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'numero',
          label: 'Parcela (1 a 3)',
          type: 'number',
          required: true,
          min: 1,
          max: MAX_PARCELAS,
          access: { update: isAdminField },
          admin: { width: '20%' },
        },
        {
          name: 'valor',
          label: 'Valor da parcela (R$)',
          type: 'number',
          required: true,
          min: 0,
          admin: { width: '30%', step: 0.01 },
        },
        {
          name: 'vencimento',
          label: 'Vencimento',
          type: 'date',
          required: true,
          admin: {
            width: '30%',
            date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
          },
        },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          required: true,
          defaultValue: 'pendente',
          options: [...STATUS_PARCELA],
          index: true,
          admin: { width: '20%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'pagoEm',
          label: 'Paga em',
          type: 'date',
          admin: { width: '50%', date: { pickerAppearance: 'dayAndTime' } },
        },
        {
          name: 'pagoPor',
          label: 'Confirmada por',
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
          name: 'comprovante',
          label: 'Comprovante',
          type: 'relationship',
          relationTo: 'arquivos-filiacao',
          admin: {
            width: '50%',
            description: 'Comprovante enviado pela área ou anexado pela secretaria.',
          },
        },
        {
          name: 'comprovanteEnviadoEm',
          label: 'Comprovante enviado em',
          type: 'date',
          admin: {
            width: '50%',
            readOnly: true,
            date: { pickerAppearance: 'dayAndTime' },
          },
        },
      ],
    },
    {
      name: 'pixCopiaECola',
      label: 'Pix Copia e Cola',
      type: 'text',
      admin: {
        readOnly: true,
        description:
          'Pix gerado para esta parcela a partir da chave configurada em Filiação › Configurações. O QR aparece abaixo.',
      },
    },
    {
      name: 'observacoes',
      label: 'Observações internas',
      type: 'textarea',
      admin: {
        description: 'Não aparece na área do filiado. Use para anotar acordo, data de conferência etc.',
      },
    },
    {
      name: 'rotulo',
      label: 'Rótulo',
      type: 'text',
      admin: { readOnly: true },
    },
    {
      name: 'situacao',
      label: 'Situação',
      type: 'ui',
      admin: {
        components: {
          Field: '/components/admin/ParcelaSituacao#ParcelaSituacao',
        },
      },
    },
    {
      name: 'pixQr',
      label: 'QR Pix da parcela',
      type: 'ui',
      admin: {
        components: {
          Field: '/components/admin/FiliacaoPix#FiliacaoPix',
        },
      },
    },
  ],
}
