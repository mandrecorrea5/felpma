import type { CollectionBeforeValidateHook, CollectionConfig } from 'payload'
import { APIError } from 'payload'
import { gerenciaFiliacao, isAdmin } from '../access'
import {
  CATEGORIAS_FILIACAO_ATLETA,
  rotuloCategoriaFiliacao,
  rotuloTipoFiliacao,
  TIPOS_FILIACAO,
} from '../lib/filiacao/constantes'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/**
 * Tabela de valores por temporada e categoria.
 *
 * É a fonte única do preço. A filiação copia o valor no momento da solicitação
 * (snapshot), então mudar a tabela depois não reajusta quem já pediu. A
 * federação edita livremente; a página pública só mostra a tabela quando
 * `config-filiacao.publicarValores` estiver ligado.
 */
const preparaValor: CollectionBeforeValidateHook = ({ data }) => {
  if (!data) return data

  if (data.tipo === 'atleta' && !data.categoria) {
    throw new APIError('Escolha a categoria de idade do atleta.', 400)
  }

  const categoria = data.tipo === 'atleta' ? data.categoria : null
  const rotuloCategoria = rotuloCategoriaFiliacao(categoria)

  return {
    ...data,
    categoria,
    rotulo: `${data.temporada} · ${rotuloTipoFiliacao(data.tipo)}${
      rotuloCategoria ? ` · ${rotuloCategoria}` : ''
    }`,
    chave: `${data.temporada}:${data.tipo}:${categoria ?? '-'}`,
  }
}

export const ValoresFiliacao: CollectionConfig = {
  slug: 'valores-filiacao',
  typescript: { interface: 'ValorFiliacao' },
  labels: { singular: 'Valor de filiação', plural: 'Valores de filiação' },
  admin: {
    useAsTitle: 'rotulo',
    group: 'Filiação',
    defaultColumns: ['rotulo', 'tipo', 'categoria', 'valor', 'ativo'],
    description:
      'Valores por temporada e categoria. O valor é copiado para a filiação no momento da solicitação.',
  },
  access: {
    create: gerenciaFiliacao,
    read: gerenciaFiliacao,
    update: gerenciaFiliacao,
    delete: isAdmin,
  },
  defaultSort: ['-temporada', 'tipo', 'categoria'],
  hooks: {
    afterOperation: [auditarAcesso('valores-filiacao')],
    beforeValidate: [preparaValor],
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'temporada',
          label: 'Temporada',
          type: 'number',
          required: true,
          defaultValue: 2027,
          admin: { width: '25%', description: 'Ano civil da filiação.' },
        },
        {
          name: 'tipo',
          label: 'Tipo',
          type: 'select',
          required: true,
          options: [...TIPOS_FILIACAO],
          admin: { width: '35%' },
        },
        {
          name: 'categoria',
          label: 'Categoria de idade',
          type: 'select',
          options: [...CATEGORIAS_FILIACAO_ATLETA],
          admin: {
            width: '40%',
            condition: (data) => data?.tipo === 'atleta',
            description: 'Só para atleta. Sub-23 e Sênior entram em Adulto.',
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
          admin: { width: '40%', step: 0.01 },
        },
        {
          name: 'ativo',
          label: 'Ativo',
          type: 'checkbox',
          defaultValue: true,
          admin: { width: '20%', position: 'sidebar' },
        },
        {
          name: 'rotulo',
          label: 'Rótulo',
          type: 'text',
          admin: { width: '40%', readOnly: true },
        },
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
