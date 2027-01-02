import type {
  CollectionAfterChangeHook,
  CollectionAfterReadHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
  Validate,
} from 'payload'
import { APIError } from 'payload'
import { authenticated, donoDaInscricao, isAdmin, isAdminUser } from '../access'
import { cifrar, ehCifrado } from '../lib/crypto/campos'
import { normalizarCpf } from '../lib/cpf'
import { CAMPO_COMPROVANTE, STATUS_INSCRICAO } from '../lib/constants'
import { categoriaPesoDeRespostas } from '../lib/inscricoes/categoria-peso'
import {
  comprovanteFoiDispensado,
  ehComprovantePagamento,
  eventoCobraInscricao,
  statusTemPendenciaDeComprovante,
} from '../lib/inscricoes/comprovante-regra'
import { gerarCsvInscricoes, respostaCsv } from '../lib/inscricoes/exportacao'
import { ehMenorDeIdade, idadeEm } from '../lib/inscricoes/idade'
import { gerarProtocolo } from '../lib/inscricoes/protocolo'
import { auditarAcesso, registrarAcesso } from '../lib/lgpd/auditoria'

/** Soma meses a uma data sem escorregar de mês (31/01 + 1 mês = 28/02). */
const somarMeses = (data: Date, meses: number): Date => {
  const resultado = new Date(data)
  const dia = resultado.getDate()
  resultado.setMonth(resultado.getMonth() + meses)
  if (resultado.getDate() < dia) resultado.setDate(0)
  return resultado
}

/** A dispensa do comprovante exige um motivo — é o registro do porquê liberou. */
const exigeMotivoDispensa: Validate = (valor, { data }) =>
  (data as { comprovanteDispensado?: boolean } | undefined)?.comprovanteDispensado && !valor
    ? 'Escolha o motivo da dispensa.'
    : true

const preparaInscricao: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  // Categoria de peso: a resposta do formulário é a fonte da verdade. Guardar
  // em campo próprio permite filtrar/ordenar no painel e exportar no CSV sem
  // abrir o JSON de respostas. Se o valor já veio preenchido (correção feita
  // pela federação), ele é preservado.
  if (!data?.categoriaPeso) {
    const categoriaPeso = categoriaPesoDeRespostas(data?.respostas)
    if (categoriaPeso) data.categoriaPeso = categoriaPeso
  }

  // Inscrição de terceiro: a conta (`atleta`) continua sendo a dona do registro,
  // mas quem compete é o menor (`dependente`). Congelamos o nome e a idade no
  // momento do envio — renomear ou corrigir o dependente depois não reescreve o
  // que a federação recebeu — e conferimos se o menor realmente pertence à
  // conta. A idade é revalidada aqui porque o dependente pode ter completado 18
  // anos entre o cadastro e a inscrição.
  const dependenteId =
    typeof data?.dependente === 'object' ? data.dependente?.id : data?.dependente
  const dependenteAnterior =
    typeof originalDoc?.dependente === 'object'
      ? originalDoc.dependente?.id
      : originalDoc?.dependente
  const dependenteMudou =
    operation === 'create' || String(dependenteId ?? '') !== String(dependenteAnterior ?? '')

  if (dependenteId != null && dependenteMudou) {
    let dependente: {
      dataNascimento?: null | string
      nome?: null | string
      responsavel?: null | number | { id: number }
    } | null = null

    try {
      dependente = await req.payload.findByID({
        collection: 'dependentes',
        id: dependenteId,
        depth: 0,
        overrideAccess: true,
      })
    } catch {
      throw new APIError('Dependente não encontrado.', 400)
    }

    if (!dependente?.nome || !dependente.dataNascimento) {
      throw new APIError('Dependente não encontrado.', 400)
    }

    const responsavelId =
      typeof dependente.responsavel === 'object'
        ? dependente.responsavel?.id
        : dependente.responsavel
    const contaId =
      (typeof data.atleta === 'object' ? data.atleta?.id : data.atleta) ??
      (typeof originalDoc?.atleta === 'object'
        ? originalDoc.atleta?.id
        : originalDoc?.atleta)
    if (contaId != null && String(responsavelId) !== String(contaId)) {
      throw new APIError('Este dependente não pertence à conta da inscrição.', 400)
    }

    if (!ehMenorDeIdade(dependente.dataNascimento)) {
      throw new APIError(
        'A inscrição para terceiros é exclusiva para menores de 18 anos. Para inscrever um adulto, ele precisa criar a própria conta.',
        400,
      )
    }

    // Quem muda o menor inscrito está mudando o titular do registro: o nome e a
    // idade acompanham (o snapshot só é congelado depois deste primeiro save).
    data.inscritoNome = dependente.nome
    data.menorDeIdade = true
    data.idadeNaInscricao = idadeEm(dependente.dataNascimento)
  }

  // Inscrição criada direto no painel: guarda o nome de quem compete mesmo sem
  // passar pela server action. O site sempre manda `inscritoNome`.
  if (!data.inscritoNome && operation === 'create' && data.atleta != null) {
    const conta =
      typeof data.atleta === 'object'
        ? data.atleta
        : await req.payload
            .findByID({
              collection: 'atletas',
              id: data.atleta,
              depth: 0,
              select: { nome: true },
              overrideAccess: true,
            })
            .catch(() => null)
    if (conta?.nome) data.inscritoNome = conta.nome
  }

  // Dispensa do comprovante (homologação sem pagamento): a decisão é do painel
  // e fica registrada com autor e data. Desmarcar limpa os três campos — não
  // sobra um motivo órfão dizendo que a inscrição foi liberada.
  //
  // `herdandoDispensa` vem do hook de propagação: os valores chegam copiados de
  // outra inscrição do mesmo atleta/evento e o autor/data originais não podem
  // ser trocados por quem só está adicionando uma categoria.
  if (!req.context?.herdandoDispensa && data?.comprovanteDispensado !== undefined) {
    const dispensado = data.comprovanteDispensado === true
    const jaDispensado = originalDoc?.comprovanteDispensado === true

    if (dispensado && !jaDispensado) {
      data.dispensaEm = new Date().toISOString()
      data.dispensaPor = req.user?.collection === 'users' ? req.user.id : null

      // Homologar sem comprovante também homologa a inscrição: a federação não
      // fica com uma inscrição liberada presa em "Recebida". Um status escolhido
      // na mesma edição (diferente do atual) é respeitado. Irmãs atualizadas pela
      // propagação recebem só a dispensa — a situação de cada categoria continua
      // sendo uma decisão à parte.
      const statusAtual = originalDoc?.status
      const statusInalterado = data.status === undefined || data.status === statusAtual
      if (
        !req.context?.propagandoDispensa &&
        statusInalterado &&
        (statusAtual === 'recebida' || statusAtual === 'em-analise')
      ) {
        data.status = 'aprovada'
      }
    }

    // Já dispensada: autor e data são do primeiro salvamento e não mudam em
    // edições posteriores da inscrição.
    if (dispensado && jaDispensado) {
      data.dispensaEm = originalDoc?.dispensaEm ?? data.dispensaEm ?? null
      data.dispensaPor = originalDoc?.dispensaPor ?? data.dispensaPor ?? null
    }

    if (!dispensado) {
      data.dispensaEm = null
      data.dispensaPor = null
      data.motivoDispensa = null
    }
  }

  if (operation !== 'create') {
    // O CPF do responsável também nunca é gravado em claro.
    const cpfResponsavel = data?.responsavel?.cpf
    if (typeof cpfResponsavel === 'string' && cpfResponsavel && !ehCifrado(cpfResponsavel)) {
      data.responsavel.cpf = cifrar(normalizarCpf(cpfResponsavel))
    }
    return data
  }

  if (!data.protocolo) data.protocolo = gerarProtocolo()

  if (!data.enviadaEm) data.enviadaEm = new Date().toISOString()

  const cpfResponsavel = data?.responsavel?.cpf
  if (typeof cpfResponsavel === 'string' && cpfResponsavel && !ehCifrado(cpfResponsavel)) {
    data.responsavel.cpf = cifrar(normalizarCpf(cpfResponsavel))
  }

  // Prazo de retenção vem do formulário no momento do envio — não muda depois.
  if (!data.retencaoAte && data.formulario) {
    try {
      const formulario = await req.payload.findByID({
        collection: 'formularios-inscricao',
        id: data.formulario,
        depth: 0,
      })
      const meses = Number(formulario?.lgpd?.prazoRetencaoMeses ?? 12)
      const base = new Date(String(data.enviadaEm))
      data.retencaoAte = somarMeses(base, meses).toISOString()
    } catch {
      throw new APIError('Não foi possível calcular o prazo de retenção da inscrição.', 400)
    }
  }

  return data
}

/**
 * Inscrições anteriores ao campo próprio (ou gravadas por integração) exibem a
 * categoria derivada do snapshot, sem precisar reabrir e salvar cada registro.
 */
const completaCategoriaPeso: CollectionAfterReadHook = ({ doc }) => {
  if (!doc?.categoriaPeso) {
    const categoriaPeso = categoriaPesoDeRespostas(doc?.respostas)
    if (categoriaPeso) doc.categoriaPeso = categoriaPeso
  }
  return doc
}

/**
 * Leva a dispensa do comprovante para as outras inscrições do atleta no evento.
 *
 * O comprovante de pagamento é do **atleta na competição**, não da categoria: se
 * a federação liberou a inscrição de alguém da equipe (ou uma cortesia) em
 * Sub-20, a mesma liberação vale para a inscrição dele em Adulto. Sem isso, a
 * área do atleta continuaria cobrando comprovante na outra categoria.
 *
 * O update dos irmãos roda com `context.propagandoDispensa` para este hook não
 * se chamar de novo em loop. Falha em um irmão não derruba o salvamento
 * principal — fica no log do painel.
 */
const propagaDispensa: CollectionAfterChangeHook = async ({ doc, operation, previousDoc, req }) => {
  if (req.context?.propagandoDispensa) return doc

  const atletaId = typeof doc.atleta === 'object' ? doc.atleta?.id : doc.atleta
  const eventoId = typeof doc.evento === 'object' ? doc.evento?.id : doc.evento
  if (atletaId == null || eventoId == null) return doc

  // Inscrição nova num evento em que a federação já dispensou o comprovante
  // (outra categoria de idade) herda a liberação: a dispensa é do atleta na
  // competição, e sem isso a nova categoria voltaria a cobrar comprovante.
  if (operation === 'create' && !comprovanteFoiDispensado(doc)) {
    const { docs } = await req.payload.find({
      collection: 'inscricoes',
      where: {
        and: [
          { atleta: { equals: atletaId } },
          { evento: { equals: eventoId } },
          { id: { not_equals: doc.id } },
          { comprovanteDispensado: { equals: true } },
          { status: { not_equals: 'cancelada' } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    const referencia = docs[0]
    if (referencia) {
      try {
        await req.payload.update({
          req,
          collection: 'inscricoes',
          id: doc.id,
          data: {
            comprovanteDispensado: true,
            motivoDispensa: referencia.motivoDispensa,
            dispensaEm: referencia.dispensaEm,
            dispensaPor: referencia.dispensaPor,
          },
          // `herdandoDispensa` preserva o autor/data originais no beforeChange.
          context: { propagandoDispensa: true, herdandoDispensa: true },
          overrideAccess: true,
        })

        // O chamador (server action) recebe o doc já com a dispensa.
        doc.comprovanteDispensado = true
        doc.motivoDispensa = referencia.motivoDispensa
        doc.dispensaEm = referencia.dispensaEm
        doc.dispensaPor = referencia.dispensaPor
      } catch (erro) {
        req.payload.logger.error({
          err: erro,
          msg: `Falha ao herdar a dispensa de comprovante na inscrição ${doc.id}`,
        })
      }
    }

    return doc
  }

  const dispensado = comprovanteFoiDispensado(doc)
  if (dispensado === comprovanteFoiDispensado(previousDoc ?? {})) return doc

  const { docs: irmaos } = await req.payload.find({
    collection: 'inscricoes',
    where: {
      and: [
        { atleta: { equals: atletaId } },
        { evento: { equals: eventoId } },
        { id: { not_equals: doc.id } },
        { status: { not_equals: 'cancelada' } },
      ],
    },
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })

  for (const irmao of irmaos) {
    if (comprovanteFoiDispensado(irmao) === dispensado) continue

    try {
      await req.payload.update({
        // Mesma transação do save principal: sem `req`, o banco trava a linha.
        req,
        collection: 'inscricoes',
        id: irmao.id,
        data: dispensado
          ? {
              comprovanteDispensado: true,
              motivoDispensa: doc.motivoDispensa,
              dispensaEm: doc.dispensaEm,
              dispensaPor: doc.dispensaPor,
            }
          : { comprovanteDispensado: false, motivoDispensa: null },
        context: { propagandoDispensa: true },
        overrideAccess: true,
      })
    } catch (erro) {
      req.payload.logger.error({
        err: erro,
        msg: `Falha ao propagar a dispensa de comprovante para a inscrição ${irmao.id}`,
      })
    }
  }

  return doc
}

/**
 * Campo virtual do painel: marca a inscrição como pendente de comprovante.
 *
 * Só roda para usuários do painel. A área do atleta calcula a pendência na
 * própria página (com uma consulta por atleta), então uma consulta extra por
 * inscrição ali seria desperdício. As exportações em massa desligam o cálculo
 * pelo `context` para não fazer N consultas.
 */
const calculaComprovantePendente: CollectionAfterReadHook = async ({ doc, req }) => {
  if (!doc?.id) return doc
  if (req.user?.collection !== 'users') return doc
  if (req.context?.semComprovantePendente) return doc

  if (!statusTemPendenciaDeComprovante(String(doc.status ?? ''))) {
    doc.situacaoComprovante = '—'
    return doc
  }

  // Dispensa do painel (equipe da federação, cortesia, pagamento conferido
  // fora do sistema): não há comprovante a cobrar, mesmo com a inscrição ativa.
  if (comprovanteFoiDispensado(doc)) {
    doc.situacaoComprovante = 'Dispensado'
    return doc
  }

  const eventoId = typeof doc.evento === 'object' ? doc.evento?.id : doc.evento
  const atletaId = typeof doc.atleta === 'object' ? doc.atleta?.id : doc.atleta

  // Evento sem taxa (valor vazio ou zero) não cobra comprovante de ninguém.
  const eventoRelacionado = typeof doc.evento === 'object' ? doc.evento : null
  const evento =
    eventoRelacionado ??
    (eventoId != null
      ? await req.payload
          .findByID({
            collection: 'competicoes',
            id: eventoId,
            depth: 0,
            select: { valorInscricao: true },
            overrideAccess: true,
          })
          .catch(() => null)
      : null)

  if (!eventoCobraInscricao(evento)) {
    doc.situacaoComprovante = '—'
    return doc
  }

  // Taxa paga pelo Mercado Pago (Pix, cartão ou boleto) e conciliada pelo
  // webhook: quita todas as inscrições da conta no evento, sem arquivo.
  if (eventoId != null && atletaId != null) {
    const { totalDocs } = await req.payload.count({
      collection: 'pagamentos-mercadopago',
      where: {
        and: [
          { tipo: { equals: 'inscricao' } },
          { atleta: { equals: atletaId } },
          { evento: { equals: eventoId } },
          { quitou: { equals: true } },
        ],
      },
      overrideAccess: true,
    })
    if (totalDocs > 0) {
      doc.situacaoComprovante = 'Pago (Mercado Pago)'
      return doc
    }
  }

  // O comprovante é do atleta na competição: qualquer arquivo dele naquele
  // evento quita todas as inscrições. A consulta pela inscrição cobre os
  // arquivos gravados antes do campo `evento` existir.
  const [porEvento, porInscricao] = await Promise.all([
    eventoId != null && atletaId != null
      ? req.payload.find({
          collection: 'arquivos-inscricao',
          where: {
            and: [{ atleta: { equals: atletaId } }, { evento: { equals: eventoId } }],
          },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
      : { docs: [] },
    req.payload.find({
      collection: 'arquivos-inscricao',
      where: { inscricao: { equals: doc.id } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const docs = [...porEvento.docs, ...porInscricao.docs]
  doc.situacaoComprovante = docs.some(ehComprovantePagamento) ? 'Enviado' : 'Pendente'
  return doc
}

/**
 * Inscrição recebida.
 *
 * Nunca é criada por REST: só pela server action, que valida janela do evento,
 * respostas e consentimentos. Guarda a versão do formulário e o snapshot das
 * perguntas para o histórico não mudar quando o formulário for editado.
 */
export const Inscricoes: CollectionConfig = {
  slug: 'inscricoes',
  typescript: { interface: 'Inscricao' },
  labels: { singular: 'Inscrição', plural: 'Inscrições' },
  admin: {
    useAsTitle: 'protocolo',
    group: 'Inscrições',
    defaultColumns: [
      'protocolo',
      'inscritoNome',
      'dependente',
      'atleta',
      'categoriaPeso',
      'evento',
      'status',
      'situacaoComprovante',
      'enviadaEm',
    ],
    listSearchableFields: ['protocolo', 'inscritoNome', 'categoriaPeso'],
    description:
      'Dados pessoais: leia só o necessário e registre o motivo do acesso. Use o bloco "Exportar inscrições" no topo para baixar o CSV de um evento. Inscrições para terceiros aparecem com o menor no campo "Menor inscrito" e a conta que responde por ele em "Conta responsável". Para homologar sem comprovante (equipe da federação, cortesia ou pagamento conferido fora), marque "Homologar sem comprovante de pagamento" na barra lateral.',
    components: {
      beforeListTable: ['/components/admin/ExportarInscricoesEvento#ExportarInscricoesEvento'],
    },
  },
  access: {
    create: () => false,
    read: donoDaInscricao,
    update: authenticated,
    delete: isAdmin,
  },
  endpoints: [
    {
      path: '/exportar',
      method: 'get',
      handler: async (req) => {
        // Exportar em massa é uma operação de administrador: o arquivo tem CPF,
        // telefone e todas as respostas, inclusive as marcadas como sensíveis.
        if (!isAdminUser(req.user)) {
          return Response.json(
            { erro: 'Apenas administradores podem exportar os inscritos.' },
            { status: 403 },
          )
        }

        const eventoId = req.searchParams.get('evento')
        if (!eventoId) {
          return Response.json({ erro: 'Informe o evento a exportar.' }, { status: 400 })
        }

        try {
          const evento = await req.payload.findByID({
            collection: 'competicoes',
            id: eventoId,
            depth: 0,
            overrideAccess: true,
          })

          const [{ docs: formularios }, { docs: inscricoes }] = await Promise.all([
            req.payload.find({
              collection: 'formularios-inscricao',
              where: { evento: { equals: evento.id } },
              sort: 'createdAt',
              depth: 0,
              pagination: false,
              overrideAccess: true,
            }),
            req.payload.find({
              collection: 'inscricoes',
              where: { evento: { equals: evento.id } },
              sort: 'enviadaEm',
              depth: 2,
              pagination: false,
              overrideAccess: true,
              // Exportação em massa não precisa do campo virtual por linha.
              context: { semComprovantePendente: true },
            }),
          ])

          const exportacao = gerarCsvInscricoes(formularios, inscricoes, {
            incluirFormulario: formularios.length > 1,
            nomeBase: `${evento.id}-${evento.nome}`,
          })
          req.payload.logger.info(
            `[exportacao] evento ${evento.id}: ${exportacao.linhas} inscrições exportadas por ${req.user?.email ?? req.user?.id}`,
          )
          registrarAcesso({
            acao: 'leitura',
            colecao: 'inscricoes',
            documento: evento.id,
            detalhe: {
              evento: evento.id,
              formato: 'csv',
              formularios: formularios.length,
              registros: exportacao.linhas,
            },
            ...(req.user?.id != null ? { usuario: req.user.id } : {}),
          })

          return respostaCsv(exportacao)
        } catch (erro) {
          req.payload.logger.error({ err: erro, msg: 'Falha ao exportar inscrições do evento' })
          return Response.json({ erro: 'Não foi possível gerar a exportação.' }, { status: 500 })
        }
      },
    },
  ],
  hooks: {
    afterRead: [completaCategoriaPeso, calculaComprovantePendente],
    afterChange: [propagaDispensa],
    afterOperation: [auditarAcesso('inscricoes')],
    beforeChange: [preparaInscricao],
  },
  defaultSort: '-enviadaEm',
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'protocolo',
          label: 'Protocolo',
          type: 'text',
          required: true,
          unique: true,
          index: true,
          admin: { width: '40%', readOnly: true },
        },
        {
          name: 'status',
          label: 'Situação',
          type: 'select',
          required: true,
          defaultValue: 'recebida',
          options: [...STATUS_INSCRICAO],
          admin: { width: '30%' },
        },
        {
          name: 'enviadaEm',
          label: 'Enviada em',
          type: 'date',
          required: true,
          admin: { width: '30%', readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'atleta',
          label: 'Conta responsável',
          type: 'relationship',
          relationTo: 'atletas',
          required: true,
          index: true,
          admin: {
            width: '34%',
            description:
              'Conta da área do atleta que enviou a inscrição. É ela que vê, paga e acompanha o registro, inclusive quando a inscrição é para um dependente.',
          },
        },
        {
          name: 'dependente',
          label: 'Menor inscrito (terceiro)',
          type: 'relationship',
          relationTo: 'dependentes',
          index: true,
          admin: {
            width: '33%',
            description:
              'Preenchido quando a inscrição é para um dependente menor de 18 anos. Em branco, o inscrito é o próprio titular da conta.',
          },
        },
        {
          name: 'evento',
          label: 'Evento',
          type: 'relationship',
          relationTo: 'competicoes',
          required: true,
          index: true,
          admin: { width: '33%' },
        },
      ],
    },
    {
      name: 'inscritoNome',
      label: 'Inscrito',
      type: 'text',
      admin: {
        readOnly: true,
        description:
          'Nome de quem compete, congelado no envio. Em inscrições para terceiros, é o nome do dependente; nas demais, o nome da conta.',
      },
    },
    {
      name: 'categoriaPeso',
      label: 'Categoria de peso',
      type: 'text',
      index: true,
      admin: {
        placeholder: 'Ex.: 73 kg',
        description:
          'Preenchida automaticamente com a resposta "Categoria de peso" do formulário. Confira antes de confirmar a inscrição — é a categoria que organiza a competição.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'formulario',
          label: 'Formulário',
          type: 'relationship',
          relationTo: 'formularios-inscricao',
          required: true,
          admin: { width: '50%' },
        },
        {
          name: 'formularioVersao',
          label: 'Versão do formulário',
          type: 'number',
          required: true,
          admin: { width: '25%', readOnly: true },
        },
        {
          name: 'idadeNaInscricao',
          label: 'Idade na inscrição',
          type: 'number',
          admin: { width: '25%', readOnly: true },
        },
      ],
    },
    {
      name: 'respostas',
      label: 'Respostas',
      type: 'json',
      required: true,
      admin: {
        description:
          'Snapshot das perguntas e respostas no momento do envio (não muda se o formulário mudar).',
      },
    },
    {
      name: 'arquivosEnviados',
      label: 'Arquivos enviados',
      type: 'join',
      collection: 'arquivos-inscricao',
      on: 'inscricao',
      admin: {
        description:
          'Atestados, comprovantes e documentos anexados pelo atleta. Privados: o download exige sessão do painel.',
      },
    },
    {
      name: 'comprovantesPagamento',
      label: 'Comprovantes de pagamento',
      type: 'join',
      collection: 'arquivos-inscricao',
      on: 'inscricao',
      where: { campo: { equals: CAMPO_COMPROVANTE } },
      admin: {
        defaultColumns: ['titulo', 'createdAt'],
        description:
          'Comprovantes enviados depois da inscrição pela área do atleta. A federação recebe uma cópia por e-mail a cada envio. Se este bloco estiver vazio, a inscrição aparece como pendente de comprovante na área do atleta.',
      },
    },
    {
      name: 'consentimentos',
      label: 'Prova de consentimento',
      type: 'array',
      admin: { description: 'Texto, versão, hash, data/hora e origem de cada aceite.' },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'identificador', type: 'text', admin: { width: '40%' } },
            { name: 'versao', type: 'text', admin: { width: '15%' } },
            { name: 'finalidade', type: 'text', admin: { width: '25%' } },
            { name: 'obrigatorio', type: 'checkbox', admin: { width: '20%' } },
          ],
        },
        { name: 'textoHash', label: 'Hash do texto exibido', type: 'text' },
        {
          name: 'texto',
          label: 'Texto exibido',
          type: 'textarea',
          admin: { description: 'Cópia do consentimento como estava no dia do envio.' },
        },
        {
          type: 'row',
          fields: [
            { name: 'aceito', type: 'checkbox', admin: { width: '25%' } },
            {
              name: 'aceitoEm',
              type: 'date',
              admin: { width: '35%', date: { pickerAppearance: 'dayAndTime' } },
            },
            {
              name: 'ipHash',
              label: 'Origem (IP pseudonimizado)',
              type: 'text',
              admin: { width: '40%' },
            },
          ],
        },
        {
          name: 'revogadoEm',
          label: 'Revogado em',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayAndTime' } },
        },
      ],
    },
    {
      name: 'responsavel',
      label: 'Responsável (menor de idade)',
      type: 'group',
      admin: {
        condition: (data) => Boolean(data?.menorDeIdade),
        description: 'Dados cifrados. Só aparecem quando a inscrição é de menor de 18 anos.',
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'nome', type: 'text', admin: { width: '50%' } },
            { name: 'parentesco', type: 'text', admin: { width: '25%' } },
            { name: 'telefone', type: 'text', admin: { width: '25%' } },
          ],
        },
        { name: 'cpf', label: 'CPF do responsável', type: 'text' },
      ],
    },
    {
      name: 'menorDeIdade',
      label: 'Menor de idade',
      type: 'checkbox',
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'situacaoComprovante',
      label: 'Comprovante',
      type: 'text',
      virtual: true,
      admin: {
        position: 'sidebar',
        readOnly: true,
        description:
          'Calculado automaticamente: "Pendente" quando a inscrição está ativa e não tem comprovante de pagamento; "Enviado" quando já tem; "Pago (Mercado Pago)" quando a taxa foi paga e confirmada pelo Mercado Pago; "Dispensado" quando o painel liberou a inscrição sem comprovante; "—" quando a inscrição está encerrada ou o evento não cobra taxa. Não é uma coluna do banco.',
      },
    },
    {
      name: 'comprovanteDispensado',
      label: 'Homologar sem comprovante de pagamento',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        position: 'sidebar',
        description:
          'Libera a inscrição sem exigir o comprovante: equipe da federação, cortesia/convite ou pagamento conferido fora do sistema. Ao marcar, a situação vira "Aprovada" se ainda estiver "Recebida" ou "Em análise". A dispensa vale para todas as inscrições da conta neste evento, inclusive as dos dependentes.',
      },
    },
    {
      name: 'motivoDispensa',
      label: 'Motivo da dispensa',
      type: 'select',
      options: [
        { label: 'Equipe da federação', value: 'equipe-federacao' },
        { label: 'Isenção da taxa (cortesia/convite)', value: 'isencao-taxa' },
        { label: 'Pagamento conferido fora do sistema', value: 'pago-fora' },
        { label: 'Outro (explicar nas observações internas)', value: 'outro' },
      ],
      validate: exigeMotivoDispensa,
      admin: {
        position: 'sidebar',
        condition: (data) => Boolean(data?.comprovanteDispensado),
      },
    },
    {
      name: 'dispensaEm',
      label: 'Dispensa registrada em',
      type: 'date',
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.comprovanteDispensado),
        date: { pickerAppearance: 'dayAndTime' },
      },
    },
    {
      name: 'dispensaPor',
      label: 'Dispensa registrada por',
      type: 'relationship',
      relationTo: 'users',
      admin: {
        position: 'sidebar',
        readOnly: true,
        condition: (data) => Boolean(data?.comprovanteDispensado),
      },
    },
    {
      name: 'retencaoAte',
      label: 'Eliminar/anonimizar em',
      type: 'date',
      admin: {
        position: 'sidebar',
        readOnly: true,
        date: { pickerAppearance: 'dayOnly' },
        description:
          'Calculado a partir do prazo do formulário. O expurgo automático entra na Fase 2.',
      },
    },
    {
      name: 'motivoRejeicao',
      label: 'Motivo da rejeição',
      type: 'textarea',
      admin: { condition: (data) => data?.status === 'rejeitada' },
    },
    {
      name: 'observacoesInternas',
      label: 'Observações internas',
      type: 'textarea',
      admin: { description: 'Nunca aparece para o atleta.' },
    },
  ],
}
