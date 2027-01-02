import type { CollectionConfig } from 'payload'
import { doPainel } from '../access'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/**
 * Pagamentos recebidos pelo Mercado Pago (Checkout Pro).
 *
 * Cada linha é um pagamento (`paymentId` único) conciliado pelo servidor — pelo
 * webhook ou pela volta do checkout, sempre consultando a API do Mercado Pago.
 * Ninguém cria ou edita por REST: só `src/lib/mercadopago/conciliacao.ts`, com
 * `overrideAccess`. O painel lê para conferência.
 *
 * - `parcela-filiacao`: pagamento aprovado marca a parcela como paga.
 * - `anuidade-filiacao`: as parcelas pendentes cobradas de uma vez (parcelável
 *   no cartão pelo próprio Mercado Pago); aprovado marca todas como pagas.
 * - `inscricao`: pagamento aprovado do atleta na competição quita a pendência de
 *   comprovante de todas as inscrições dele naquele evento.
 */
export const PagamentosMercadoPago: CollectionConfig = {
  slug: 'pagamentos-mercadopago',
  typescript: { interface: 'PagamentoMercadoPago' },
  labels: { singular: 'Pagamento Mercado Pago', plural: 'Pagamentos Mercado Pago' },
  admin: {
    useAsTitle: 'descricao',
    group: 'Pagamentos',
    defaultColumns: ['descricao', 'status', 'quitou', 'metodo', 'valor', 'aprovadoEm'],
    description:
      'Pagamentos feitos pelo botão "Pagar com Mercado Pago". Preenchido automaticamente pelo webhook; a parcela ou a inscrição é quitada sozinha quando o status fica Aprovado.',
  },
  access: {
    read: ({ req: { user } }) => doPainel(user),
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  hooks: { afterOperation: [auditarAcesso('pagamentos-mercadopago')] },
  defaultSort: '-createdAt',
  fields: [
    { name: 'descricao', label: 'Descrição', type: 'text', required: true },
    {
      type: 'row',
      fields: [
        {
          name: 'paymentId',
          label: 'ID do pagamento (Mercado Pago)',
          type: 'text',
          required: true,
          unique: true,
          index: true,
          admin: { width: '50%' },
        },
        {
          name: 'externalReference',
          label: 'Referência',
          type: 'text',
          required: true,
          index: true,
          admin: { width: '50%' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'tipo',
          label: 'Tipo',
          type: 'select',
          required: true,
          options: [
            { label: 'Parcela de filiação', value: 'parcela-filiacao' },
            { label: 'Anuidade de filiação (cartão em até 3x)', value: 'anuidade-filiacao' },
            { label: 'Inscrição em competição', value: 'inscricao' },
          ],
          admin: { width: '33%' },
        },
        {
          name: 'status',
          label: 'Status',
          type: 'select',
          required: true,
          index: true,
          options: [
            { label: 'Aprovado', value: 'approved' },
            { label: 'Pendente', value: 'pending' },
            { label: 'Em processamento', value: 'in_process' },
            { label: 'Autorizado', value: 'authorized' },
            { label: 'Em mediação', value: 'in_mediation' },
            { label: 'Recusado', value: 'rejected' },
            { label: 'Cancelado', value: 'cancelled' },
            { label: 'Estornado', value: 'refunded' },
            { label: 'Contestado', value: 'charged_back' },
          ],
          admin: { width: '33%' },
        },
        { name: 'statusDetalhe', label: 'Detalhe', type: 'text', admin: { width: '34%' } },
      ],
    },
    {
      name: 'quitou',
      label: 'Quitou a cobrança',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        description:
          'Marcado quando o pagamento foi aprovado com o valor e a moeda cobrados. Aprovado com valor divergente fica desmarcado e não quita a parcela nem a inscrição — confira manualmente.',
      },
    },
    {
      type: 'row',
      fields: [
        { name: 'valor', label: 'Valor (R$)', type: 'number', admin: { width: '33%' } },
        { name: 'metodo', label: 'Método', type: 'text', admin: { width: '33%' } },
        {
          name: 'aprovadoEm',
          label: 'Aprovado em',
          type: 'date',
          admin: { width: '34%', date: { pickerAppearance: 'dayAndTime' } },
        },
      ],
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
          admin: { width: '25%' },
        },
        {
          name: 'parcela',
          label: 'Parcela',
          type: 'relationship',
          relationTo: 'parcelas-filiacao',
          index: true,
          admin: { width: '25%', description: 'Na anuidade, as parcelas ficam na referência.' },
        },
        {
          name: 'atleta',
          label: 'Conta (atleta)',
          type: 'relationship',
          relationTo: 'atletas',
          index: true,
          admin: { width: '25%' },
        },
        {
          name: 'evento',
          label: 'Competição',
          type: 'relationship',
          relationTo: 'competicoes',
          index: true,
          admin: { width: '25%' },
        },
      ],
    },
  ],
}
