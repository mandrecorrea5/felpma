import type { CollectionBeforeDeleteHook, CollectionBeforeValidateHook, CollectionConfig } from 'payload'
import { APIError } from 'payload'
import { gerenciaFiliacao, isAdmin } from '../access'
import { cnpjValido, mascararCnpj, normalizarCnpj } from '../lib/cnpj'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/** Normaliza o CNPJ para dígitos e recusa um número que não existe. */
const preparaCnpj: CollectionBeforeValidateHook = ({ data }) => {
  const bruto = data?.cnpj
  if (typeof bruto !== 'string' || bruto.length === 0) return data

  const digitos = normalizarCnpj(bruto)
  if (!cnpjValido(digitos)) {
    throw new APIError('CNPJ inválido. Confira os números e tente de novo.', 400)
  }

  return { ...data, cnpj: digitos, cnpjFormatado: mascararCnpj(digitos) }
}

/**
 * O clube pode ser inativado, mas não excluído com filiações: o histórico anual
 * precisa continuar apontando para a entidade que foi filiada.
 */
const bloqueiaExclusaoComFiliacao: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'filiacoes',
    where: { clube: { equals: id } },
    overrideAccess: true,
  })
  if (totalDocs > 0) {
    throw new APIError(
      'Este clube tem filiações e não pode ser excluído. Inative-o ou trate as filiações primeiro.',
      400,
    )
  }
}

/**
 * Clube — a entidade legal filiada.
 *
 * Diferente de `centros` (diretório público de CTs): o clube é o registro
 * federativo, com CNPJ e responsável legal. O clube não tem conta no site; a
 * secretaria cadastra o clube e a filiação no painel e gera o Pix por lá.
 */
export const Clubes: CollectionConfig = {
  slug: 'clubes',
  typescript: { interface: 'Clube' },
  labels: { singular: 'Clube', plural: 'Clubes' },
  admin: {
    useAsTitle: 'nome',
    group: 'Filiação',
    defaultColumns: ['nome', 'cnpjFormatado', 'cidade', 'uf', 'responsavel', 'status'],
    listSearchableFields: ['nome', 'razaoSocial', 'cnpj'],
    description:
      'Clubes filiados ou em processo de filiação. O cadastro e a filiação de clube são feitos pela secretaria, não pelo site.',
  },
  access: {
    create: gerenciaFiliacao,
    read: gerenciaFiliacao,
    update: gerenciaFiliacao,
    delete: isAdmin,
  },
  defaultSort: 'nome',
  hooks: {
    afterOperation: [auditarAcesso('clubes')],
    beforeDelete: [bloqueiaExclusaoComFiliacao],
    beforeValidate: [preparaCnpj],
  },
  fields: [
    { name: 'nome', label: 'Nome fantasia', type: 'text', required: true },
    { name: 'razaoSocial', label: 'Razão social', type: 'text' },
    {
      type: 'row',
      fields: [
        {
          name: 'cnpj',
          label: 'CNPJ',
          type: 'text',
          required: true,
          unique: true,
          index: true,
          admin: { width: '50%', placeholder: '00.000.000/0000-00' },
        },
        {
          name: 'cnpjFormatado',
          label: 'CNPJ (formatado)',
          type: 'text',
          admin: { width: '50%', readOnly: true },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'cep', label: 'CEP', type: 'text', admin: { width: '25%' } },
        { name: 'endereco', label: 'Endereço', type: 'text', admin: { width: '45%' } },
        { name: 'bairro', label: 'Bairro', type: 'text', admin: { width: '30%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'cidade', label: 'Cidade', type: 'text', required: true, admin: { width: '70%' } },
        { name: 'uf', label: 'UF', type: 'text', required: true, maxLength: 2, admin: { width: '30%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'email', label: 'E-mail institucional', type: 'email', admin: { width: '50%' } },
        { name: 'telefone', label: 'Telefone', type: 'text', admin: { width: '25%' } },
        { name: 'whatsapp', label: 'WhatsApp', type: 'text', admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'responsavel',
          label: 'Responsável legal',
          type: 'relationship',
          relationTo: 'pessoas',
          required: true,
          admin: { width: '65%' },
        },
        {
          name: 'cargoResponsavel',
          label: 'Cargo',
          type: 'text',
          admin: { width: '35%', placeholder: 'Presidente, diretor…' },
        },
      ],
    },
    { name: 'logo', label: 'Logo', type: 'upload', relationTo: 'media' },
    {
      name: 'status',
      label: 'Situação do cadastro',
      type: 'select',
      defaultValue: 'ativo',
      options: [
        { label: 'Ativo', value: 'ativo' },
        { label: 'Inativo', value: 'inativo' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'observacoes',
      label: 'Observações internas',
      type: 'textarea',
    },
    {
      name: 'centros',
      label: 'CTs vinculados',
      type: 'join',
      collection: 'centros',
      on: 'clube',
    },
    {
      name: 'filiacoes',
      label: 'Filiações do clube',
      type: 'join',
      collection: 'filiacoes',
      on: 'clube',
    },
  ],
}
