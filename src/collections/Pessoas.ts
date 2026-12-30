import type { CollectionBeforeDeleteHook, CollectionConfig } from 'payload'
import { APIError } from 'payload'
import { gerenciaFiliacao, gerenciaFiliacaoField, isAdmin } from '../access'
import { decifrar, ehCifrado } from '../lib/crypto/campos'
import { preparaCpf } from '../lib/cpf-campos'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/**
 * A pessoa é a raiz do histórico esportivo. Excluir uma pessoa com filiação,
 * conta ou dependente deixaria o registro órfão (as FKs viram null). O caminho
 * correto é inativar a pessoa ou tratar os vínculos antes.
 */
const bloqueiaExclusaoComVinculo: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const [filiacoes, contas, dependentes] = await Promise.all([
    req.payload.count({
      collection: 'filiacoes',
      where: { pessoa: { equals: id } },
      overrideAccess: true,
    }),
    req.payload.count({
      collection: 'atletas',
      where: { pessoa: { equals: id } },
      overrideAccess: true,
    }),
    req.payload.count({
      collection: 'dependentes',
      where: { pessoa: { equals: id } },
      overrideAccess: true,
    }),
  ])

  if (filiacoes.totalDocs > 0) {
    throw new APIError(
      'Esta pessoa tem filiações e não pode ser excluída. Inative-a ou trate as filiações primeiro.',
      400,
    )
  }
  if (contas.totalDocs > 0 || dependentes.totalDocs > 0) {
    throw new APIError(
      'Esta pessoa está vinculada a uma conta ou dependente e não pode ser excluída.',
      400,
    )
  }
}

/**
 * Pessoa física — o registro canônico de atletas, treinadores e árbitros.
 *
 * A conta (`atletas`) é o acesso; esta coleção é o registro esportivo. Uma
 * pessoa pode não ter conta (árbitro cadastrado pela secretaria) e pode ser
 * menor (dependente de um responsável). A filiação aponta para cá, não para a
 * conta, para que o histórico sobreviva à conta e para que a secretaria
 * consiga federar quem ainda não tem login.
 *
 * O CPF fica cifrado; `cpfHash` é o índice cego que impede duas pessoas com o
 * mesmo CPF. O vínculo com a conta e com o dependente é opcional e vem dos
 * campos `atletas.pessoa` / `dependentes.pessoa`.
 */
export const Pessoas: CollectionConfig = {
  slug: 'pessoas',
  typescript: { interface: 'Pessoa' },
  labels: { singular: 'Pessoa', plural: 'Pessoas' },
  admin: {
    useAsTitle: 'nome',
    group: 'Filiação',
    defaultColumns: ['nome', 'cpfMascara', 'dataNascimento', 'email', 'status', 'createdAt'],
    listSearchableFields: ['nome', 'email', 'cpfMascara'],
    description:
      'Registro de pessoas físicas (atletas, treinadores e árbitros). A conta do site e o dependente menor apontam para uma pessoa; a filiação também.',
  },
  access: {
    // O site lê e escreve pelos próprios fluxos, sempre com overrideAccess e
    // depois de conferir a sessão. A API REST fica restrita ao painel.
    create: gerenciaFiliacao,
    read: gerenciaFiliacao,
    update: gerenciaFiliacao,
    delete: isAdmin,
  },
  defaultSort: 'nome',
  hooks: {
    afterOperation: [auditarAcesso('pessoas')],
    beforeDelete: [bloqueiaExclusaoComVinculo],
    beforeValidate: [preparaCpf],
  },
  fields: [
    { name: 'nome', label: 'Nome completo', type: 'text', required: true },
    {
      name: 'cpf',
      label: 'CPF',
      type: 'text',
      required: true,
      admin: {
        description:
          'CPF do titular. Fica cifrado no banco; a leitura por admin/secretaria é auditada. Ao salvar, o valor é cifrado novamente.',
      },
      access: {
        read: gerenciaFiliacaoField,
        create: gerenciaFiliacaoField,
        update: gerenciaFiliacaoField,
      },
      hooks: {
        afterRead: [
          ({ value }) =>
            typeof value === 'string' && ehCifrado(value) ? decifrar(value) : value,
        ],
      },
    },
    {
      name: 'cpfHash',
      label: 'CPF (índice)',
      type: 'text',
      unique: true,
      index: true,
      admin: { hidden: true },
      access: { read: () => false, create: () => false, update: () => false },
    },
    {
      name: 'cpfMascara',
      label: 'CPF (máscara)',
      type: 'text',
      admin: {
        readOnly: true,
        description: 'Versão mascarada usada nas listas. O CPF completo fica no campo CPF acima.',
      },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'dataNascimento',
      label: 'Data de nascimento',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' } },
    },
    {
      name: 'sexo',
      label: 'Sexo',
      type: 'select',
      required: true,
      options: [
        { label: 'Feminino', value: 'F' },
        { label: 'Masculino', value: 'M' },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'email', label: 'E-mail', type: 'email', admin: { width: '50%' } },
        { name: 'telefone', label: 'Telefone (WhatsApp)', type: 'text', admin: { width: '50%' } },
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
        { name: 'cidade', label: 'Cidade', type: 'text', admin: { width: '70%' } },
        { name: 'uf', label: 'UF', type: 'text', maxLength: 2, admin: { width: '30%' } },
      ],
    },
    {
      name: 'status',
      label: 'Situação do registro',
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
      admin: { description: 'Não aparece no site nem na área do filiado.' },
    },
    {
      name: 'conta',
      label: 'Conta do site',
      type: 'join',
      collection: 'atletas',
      on: 'pessoa',
      admin: {
        description: 'Conta de acesso vinculada a esta pessoa. Pode ficar vazia (árbitro sem conta).',
      },
    },
    {
      name: 'dependente',
      label: 'Dependente (menor)',
      type: 'join',
      collection: 'dependentes',
      on: 'pessoa',
      admin: {
        description:
          'Cadastro de menor que aponta para esta pessoa. O responsável é a conta do dependente.',
      },
    },
    {
      name: 'filiacoes',
      label: 'Filiações',
      type: 'join',
      collection: 'filiacoes',
      on: 'pessoa',
    },
  ],
}
