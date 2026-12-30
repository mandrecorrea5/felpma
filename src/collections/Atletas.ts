import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'
import { APIError } from 'payload'
import { atletaOuEditor, atletaOuPainel, isAdmin, isAdminField } from '../access'
import { preparaCpf } from '../lib/cpf-campos'
import { SEXOS } from '../lib/constants'
import { emailAtivacaoConta, emailRecuperacaoSenha } from '../lib/email-templates'
import { sincronizarPessoaDaConta } from '../lib/filiacao/pessoas'
import { auditarAcesso } from '../lib/lgpd/auditoria'

/**
 * Conta do atleta — o "filiado" do site.
 *
 * É uma coleção de autenticação SEPARADA de `users` de propósito:
 *  - o painel só aceita sessão de `users` (`admin.user`), então atleta nunca
 *    entra no /admin (ver `payload/dist/auth/getAccessResults.js`);
 *  - a política de senha, bloqueio e verificação é própria;
 *  - o titular (LGPD) não se mistura com o operador do CMS.
 *
 * O CPF nunca é gravado em claro: `cpf` guarda o texto cifrado (AES-256-GCM) e
 * `cpfHash` é o índice cego usado para busca e unicidade.
 */
/**
 * Registra quando o acesso foi liberado — pela ativação por e-mail ou por um
 * administrador. Reabrir o documento de uma conta já ativa não reescreve a data.
 *
 * A liberação manual no painel também marca `_verified`; sem isso o login
 * continuaria barrado pelo `UnverifiedEmail` do Payload.
 */
const registraAprovacao: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  if (data?.status !== 'ativo' || originalDoc?.status === 'ativo') return data

  data.aprovadoEm = new Date().toISOString()
  const ator = req.user
  if (ator?.collection === 'users' && ator.id) {
    data.aprovadoPor = ator.id
    data._verified = true
  }
  return data
}

const comoTempo = (valor: unknown): null | number => {
  if (valor == null || valor === '') return null
  const data = new Date(valor as Date | number | string)
  return Number.isNaN(data.getTime()) ? null : data.getTime()
}

/**
 * O campo tem `access.update` apenas para administrador. Para um editor, o
 * Payload descarta a mudança e restaura a data antiga em silêncio — a pessoa
 * salva, vê "salvo" e o valor não muda. Falhar com mensagem clara é melhor.
 *
 * O próprio atleta não passa por aqui: a correção dele vai pela server action
 * com `overrideAccess`, e a validação de idade fica em `atualizarDadosAction`.
 */
const protegeDataNascimento: CollectionBeforeChangeHook = ({ data, originalDoc, req }) => {
  const ator = req.user
  if (ator?.collection !== 'users' || ator.role === 'admin') return data
  if (!data || data.dataNascimento === undefined) return data

  if (comoTempo(data.dataNascimento) !== comoTempo(originalDoc?.dataNascimento)) {
    throw new APIError(
      'A data de nascimento só pode ser alterada por um administrador no painel. Peça ao atleta para corrigir em Meus dados.',
      403,
    )
  }

  return data
}

export const Atletas: CollectionConfig = {
  slug: 'atletas',
  typescript: { interface: 'Atleta' },
  labels: { singular: 'Conta de atleta', plural: 'Contas de atleta' },
  admin: {
    useAsTitle: 'nome',
    group: 'Inscrições',
    defaultColumns: ['nome', 'email', 'sexo', 'cidade', 'status', 'createdAt'],
    listSearchableFields: ['nome', 'email'],
    description:
      'Contas da área do filiado. Não têm acesso ao painel — só à área do atleta no site.',
  },
  auth: {
    tokenExpiration: 60 * 60 * 8,
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
    useSessions: true,
    cookies: { sameSite: 'Lax' },
    // Cadastro novo só entra depois de clicar no link enviado por e-mail.
    // O token é gerado pelo Payload no create; o link aponta para a página
    // pública `/area/ativar`, que confirma o e-mail e libera o `status`.
    verify: {
      generateEmailHTML: (args) => emailAtivacaoConta(args?.token ?? '', args?.user?.nome),
      generateEmailSubject: () => 'Ative sua conta — FELPMA',
    },
    forgotPassword: {
      expiration: 60 * 60 * 1000,
      minRequestInterval: 60 * 1000,
      generateEmailHTML: (args) => emailRecuperacaoSenha(args?.token ?? '', args?.user?.nome),
      generateEmailSubject: () => 'Redefinir sua senha — FELPMA',
    },
  },
  access: {
    // Redundante com `admin.user`, mas explícito: atleta não entra no painel.
    admin: () => false,
    create: isAdmin,
    read: atletaOuPainel,
    update: atletaOuEditor,
    delete: isAdmin,
  },
  defaultSort: 'nome',
  hooks: {
    afterChange: [sincronizarPessoaDaConta],
    afterOperation: [auditarAcesso('atletas')],
    beforeValidate: [preparaCpf],
    beforeChange: [registraAprovacao, protegeDataNascimento],
  },
  fields: [
    { name: 'nome', label: 'Nome completo', type: 'text', required: true },
    {
      name: 'cpf',
      label: 'CPF',
      type: 'text',
      admin: { hidden: true },
      access: { read: () => false, create: isAdminField, update: isAdminField },
    },
    {
      name: 'cpfHash',
      type: 'text',
      unique: true,
      index: true,
      admin: { hidden: true },
      access: { read: () => false, create: () => false, update: () => false },
    },
    {
      name: 'cpfMascara',
      label: 'CPF',
      type: 'text',
      admin: { readOnly: true, description: 'Guardado cifrado. Revelação auditada na Fase 2.' },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'pessoa',
      label: 'Pessoa (registro de filiação)',
      type: 'relationship',
      relationTo: 'pessoas',
      unique: true,
      index: true,
      access: { update: isAdminField },
      admin: {
        description:
          'Registro canônico de atleta/treinador/árbitro. É criado automaticamente ao salvar a conta e é usado pela filiação.',
      },
    },
    {
      name: 'dataNascimento',
      label: 'Data de nascimento',
      type: 'date',
      required: true,
      admin: {
        date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
        description:
          'O atleta pode corrigir em Meus dados, no site. No painel, só um administrador altera.',
      },
      access: { update: isAdminField },
    },
    {
      name: 'sexo',
      label: 'Sexo',
      type: 'select',
      options: [...SEXOS],
      // O atleta informa no cadastro; depois, só a federação corrige. A
      // inscrição usa o valor para definir a categoria de peso.
      access: { update: isAdminField },
      admin: {
        description:
          'Usado para definir a categoria de peso nas inscrições. O atleta informa no cadastro e, depois, só a federação altera.',
      },
    },
    {
      type: 'row',
      fields: [
        { name: 'telefone', label: 'Telefone (WhatsApp)', type: 'text', admin: { width: '50%' } },
        {
          name: 'uf',
          label: 'UF',
          type: 'text',
          defaultValue: 'MA',
          maxLength: 2,
          admin: { width: '15%' },
        },
        { name: 'cidade', type: 'text', admin: { width: '35%' } },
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
      name: 'status',
      label: 'Situação',
      type: 'select',
      defaultValue: 'pendente',
      options: [
        { label: 'Pendente de ativação', value: 'pendente' },
        { label: 'Ativa', value: 'ativo' },
        { label: 'Bloqueada', value: 'bloqueado' },
      ],
      access: { update: isAdminField },
      admin: {
        position: 'sidebar',
        description:
          'Cadastros feitos pelo site ficam "Pendente" até o atleta clicar no link de ativação que recebe por e-mail. Mude para "Ativa" apenas para liberar manualmente quando o e-mail não chegar.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'aprovadoEm',
          label: 'Ativado em',
          type: 'date',
          admin: {
            width: '50%',
            readOnly: true,
            date: { pickerAppearance: 'dayAndTime' },
          },
        },
        {
          name: 'aprovadoPor',
          label: 'Ativado por',
          type: 'relationship',
          relationTo: 'users',
          admin: { width: '50%', readOnly: true },
        },
      ],
    },
    {
      name: 'aceitePrivacidade',
      label: 'Aceite do aviso de privacidade',
      type: 'group',
      admin: { description: 'Registro do consentimento dado no cadastro. Não é editável.' },
      access: { update: () => false },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'versao', label: 'Versão do aviso', type: 'text', admin: { width: '50%' } },
            {
              name: 'aceitoEm',
              label: 'Aceito em',
              type: 'date',
              admin: { width: '50%', date: { pickerAppearance: 'dayAndTime' } },
            },
          ],
        },
      ],
    },
    {
      name: 'dependentes',
      label: 'Dependentes (menores)',
      type: 'join',
      collection: 'dependentes',
      on: 'responsavel',
      admin: {
        description:
          'Menores cadastrados por esta conta para a inscrição de terceiros. O dependente não tem login: as inscrições dele aparecem na área do atleta desta conta.',
      },
    },
  ],
}
