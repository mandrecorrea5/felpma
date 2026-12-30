import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
} from 'payload'
import { APIError } from 'payload'
import { authenticated, doPainel, isAdmin, isAdminField } from '../access'
import { preparaCpf } from '../lib/cpf-campos'
import { PARENTESCOS, SEXOS } from '../lib/constants'
import { idDoRelacionamento, sincronizarPessoaDoDependente } from '../lib/filiacao/pessoas'
import { auditarAcesso } from '../lib/lgpd/auditoria'
import { ehMenorDeIdade, idadeEm } from '../lib/inscricoes/idade'

/**
 * Menor cadastrado por um responsável para a inscrição de terceiros.
 *
 * É uma coleção **sem autenticação**: o menor não tem login nem senha. Quem
 * entra na área do atleta é o responsável, que cadastra um ou mais dependentes e
 * escolhe para quem é cada inscrição. A inscrição continua apontando para a
 * conta do responsável (`inscricoes.atleta`), o que mantém o acesso, o pagamento
 * e o histórico no mesmo lugar — o `dependente` diz apenas **quem** está sendo
 * inscrito.
 *
 * A modalidade é exclusiva para menores de 18 anos. A idade é revalidada na
 * server action de inscrição; aqui o bloqueio é o primeiro aviso, para o painel
 * não criar um terceiro adulto por engano. Não bloqueamos que um responsável crie
 * uma conta com os dados do filho: isso é permitido, e nesse caso ele usa a
 * própria conta normalmente.
 */
const exigeMenorDeIdade: CollectionBeforeChangeHook = ({ data, operation, originalDoc }) => {
  const nascimento = data?.dataNascimento
  if (!nascimento) return data

  const anterior = originalDoc?.dataNascimento
  const mudou =
    operation === 'create' ||
    !anterior ||
    new Date(nascimento).getTime() !== new Date(anterior).getTime()

  // Editar nome, sexo ou parentesco de um dependente que já completou 18 anos
  // não reabre a modalidade: só a data de nascimento é conferida.
  if (!mudou) return data

  const idade = idadeEm(String(nascimento))
  if (idade < 0) {
    throw new APIError('A data de nascimento não pode estar no futuro.', 400)
  }
  if (!ehMenorDeIdade(String(nascimento))) {
    throw new APIError(
      'A inscrição para terceiros é exclusiva para menores de 18 anos. Para inscrever um adulto, ele precisa criar a própria conta e se inscrever.',
      400,
    )
  }

  return data
}

/** A relação é usada pela inscrição: excluir o menor deixaria o histórico órfão. */
const bloqueiaExclusaoComHistorico: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'inscricoes',
    where: { dependente: { equals: id } },
    overrideAccess: true,
  })
  if (totalDocs > 0) {
    throw new APIError(
      'Este dependente tem inscrições e não pode ser excluído. A federação precisa tratar o histórico primeiro.',
      400,
    )
  }

  const dependente = await req.payload.findByID({
    collection: 'dependentes',
    id,
    depth: 0,
    overrideAccess: true,
  })
  const pessoaId = idDoRelacionamento(dependente?.pessoa)
  if (pessoaId) {
    const filiado = await req.payload.count({
      collection: 'filiacoes',
      where: { pessoa: { equals: pessoaId } },
      overrideAccess: true,
    })
    if (filiado.totalDocs > 0) {
      throw new APIError(
        'Este dependente tem filiação e não pode ser excluído. Fale com a federação para encerrar a filiação antes.',
        400,
      )
    }
  }
}

export const Dependentes: CollectionConfig = {
  slug: 'dependentes',
  typescript: { interface: 'Dependente' },
  labels: { singular: 'Dependente (menor)', plural: 'Dependentes (menores)' },
  admin: {
    useAsTitle: 'nome',
    group: 'Inscrições',
    defaultColumns: ['nome', 'cpfMascara', 'dataNascimento', 'sexo', 'parentesco', 'responsavel', 'createdAt'],
    listSearchableFields: ['nome'],
    description:
      'Menores cadastrados por um responsável para a inscrição de terceiros. Não têm login: quem entra na área do atleta é o responsável. A modalidade é exclusiva para menores de 18 anos.',
  },
  access: {
    // O site cadastra e edita pelos próprios fluxos (server action com
    // `overrideAccess`, sempre filtrando pelo responsável). A API REST fica com
    // o painel — um atleta não lista os dependentes de outra conta.
    create: authenticated,
    read: ({ req: { user } }) => doPainel(user),
    update: authenticated,
    delete: isAdmin,
  },
  defaultSort: 'nome',
  hooks: {
    afterChange: [sincronizarPessoaDoDependente],
    afterOperation: [auditarAcesso('dependentes')],
    beforeChange: [exigeMenorDeIdade],
    beforeDelete: [bloqueiaExclusaoComHistorico],
    beforeValidate: [preparaCpf],
  },
  fields: [
    {
      name: 'nome',
      label: 'Nome completo do menor',
      type: 'text',
      required: true,
      maxLength: 120,
    },
    {
      name: 'cpf',
      label: 'CPF',
      type: 'text',
      admin: { hidden: true },
      access: { read: () => false, create: isAdminField, update: isAdminField },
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
      label: 'CPF',
      type: 'text',
      admin: {
        readOnly: true,
        description: 'Obrigatório para a filiação. Guardado cifrado.',
      },
      access: { create: () => false, update: () => false },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'dataNascimento',
          label: 'Data de nascimento',
          type: 'date',
          required: true,
          admin: {
            width: '40%',
            date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
          },
        },
        {
          name: 'sexo',
          label: 'Sexo',
          type: 'select',
          required: true,
          options: [...SEXOS],
          admin: { width: '30%' },
        },
        {
          name: 'parentesco',
          label: 'Parentesco com o responsável',
          type: 'select',
          required: true,
          options: [...PARENTESCOS],
          admin: { width: '30%' },
        },
      ],
    },
    {
      name: 'responsavel',
      label: 'Conta do responsável',
      type: 'relationship',
      relationTo: 'atletas',
      required: true,
      index: true,
      access: {
        // Trocar o dependente de conta é decisão da federação, não de um
        // editor do painel nem de outra conta.
        update: isAdminField,
      },
      admin: {
        description:
          'Conta da área do atleta que cadastrou o menor. É ela que vê, paga e acompanha as inscrições do dependente.',
      },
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
          'Registro canônico do menor para a filiação. É criado automaticamente quando há CPF; o CPF é obrigatório para filiar.',
      },
    },
  ],
}
