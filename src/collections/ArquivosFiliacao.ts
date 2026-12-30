import type { CollectionConfig } from 'payload'
import { gerenciaFiliacao, isAdmin } from '../access'
import { TIPOS_DOCUMENTO_FILIACAO } from '../lib/filiacao/constantes'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/**
 * Documentos privados da filiação.
 *
 * O comprovante de pagamento é o primeiro uso, mas a coleção já nasce com os
 * tipos de documento previstos (atestado, CREF, certificado de arbitragem,
 * estatuto do clube). Nada aqui é público: o painel lê; a área baixa pelo
 * próprio id, conferindo se a filiação é da conta.
 */
export const ArquivosFiliacao: CollectionConfig = {
  slug: 'arquivos-filiacao',
  typescript: { interface: 'ArquivoFiliacao' },
  labels: { singular: 'Arquivo de filiação', plural: 'Arquivos de filiação' },
  admin: {
    useAsTitle: 'titulo',
    group: 'Filiação',
    defaultColumns: ['titulo', 'tipoDocumento', 'pessoa', 'clube', 'filiacao', 'createdAt'],
    description:
      'Documentos privados da filiação. Ficam fora do site público; o download pela área é auditável.',
  },
  access: {
    // Admin/secretaria podem anexar documentos pela filiação; o upload do site
    // continua entrando pela server action (overrideAccess), depois de conferir
    // a sessão e a posse.
    read: gerenciaFiliacao,
    create: gerenciaFiliacao,
    update: gerenciaFiliacao,
    delete: isAdmin,
  },
  hooks: { afterOperation: [auditarAcesso('arquivos-filiacao')] },
  upload: {
    staticDir: 'arquivos-filiacao',
    mimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  defaultSort: '-createdAt',
  fields: [
    {
      name: 'titulo',
      label: 'Nome do arquivo',
      type: 'text',
      required: true,
      admin: { description: 'Nome original enviado pelo filiado, para ele reconhecer o documento.' },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'tipoDocumento',
          label: 'Tipo de documento',
          type: 'select',
          required: true,
          options: [...TIPOS_DOCUMENTO_FILIACAO],
          admin: { width: '50%' },
        },
        {
          name: 'validoAte',
          label: 'Válido até',
          type: 'date',
          admin: {
            width: '50%',
            date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
          },
        },
      ],
    },
    {
      name: 'parcela',
      label: 'Parcela',
      type: 'number',
      min: 1,
      max: 3,
      admin: {
        description:
          'Número da parcela (1 a 3) quando o arquivo é o comprovante de uma parcela.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'filiacao',
          label: 'Filiação',
          type: 'relationship',
          relationTo: 'filiacoes',
          index: true,
          admin: { width: '50%' },
        },
        {
          name: 'pessoa',
          label: 'Pessoa',
          type: 'relationship',
          relationTo: 'pessoas',
          index: true,
          admin: { width: '50%' },
        },
      ],
    },
    {
      name: 'clube',
      label: 'Clube',
      type: 'relationship',
      relationTo: 'clubes',
      index: true,
      admin: { description: 'Preenchido quando o documento é do clube.' },
    },
  ],
}
