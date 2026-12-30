import 'server-only'
import type { Where } from 'payload'
import type { Atleta, Competicao, Dependente, FormularioInscricao, Inscricao } from '@/payload-types'
import { getPayloadClient } from '@/lib/payload'
import { estadoInscricao, type ResultadoEstado } from './estado'
import {
  chaveDoInscrito,
  dependenteIdDaInscricao,
  dependentesDoAtleta,
  type Inscrito,
  inscritoDaConta,
  inscritoDoDependente,
} from './inscrito'

export async function eventoPorSlug(slug: string): Promise<Competicao | null> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'competicoes',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 1,
  })
  return docs[0] ?? null
}

export async function eventoPorId(id: number | string): Promise<Competicao | null> {
  const payload = await getPayloadClient()
  return (await payload.findByID({
    collection: 'competicoes',
    id,
    depth: 1,
  })) as Competicao
}

/** O formulário publicado mais recente do evento (o rascunho nunca vai ao ar). */
export async function formularioPublicado(
  eventoId: number | string,
): Promise<FormularioInscricao | null> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'formularios-inscricao',
    where: {
      and: [{ evento: { equals: eventoId } }, { _status: { equals: 'published' } }],
    },
    sort: '-versao',
    limit: 1,
    depth: 1,
  })
  return docs[0] ?? null
}

/**
 * Quantas vagas o evento já ocupou (usado no limite de vagas).
 *
 * Por padrão cada inscrição ocupa uma vaga — quem entra em Sub-17 e Sub-20
 * ocupa duas. A competição pode optar por contar atletas (`contarVagasPor:
 * 'atletas'`), aí cada **pessoa** ocupa uma vaga só, quantas categorias fizer.
 * Na contagem por atleta, o dependente conta como pessoa própria: o filho não
 * divide a vaga do responsável.
 */
export async function inscritosNoEvento(
  evento: number | string | { contarVagasPor?: null | string; id: number | string },
): Promise<number> {
  const payload = await getPayloadClient()
  const eventoId = typeof evento === 'object' ? evento.id : evento
  const modo = typeof evento === 'object' ? (evento.contarVagasPor ?? 'inscricoes') : 'inscricoes'
  const where: Where = {
    and: [
      { evento: { equals: eventoId } },
      { status: { not_in: ['cancelada', 'rejeitada'] } },
    ],
  }

  if (modo !== 'atletas') {
    const { totalDocs } = await payload.count({ collection: 'inscricoes', where })
    return totalDocs
  }

  // Uma vaga por pessoa: busca só as relações e conta as chaves distintas.
  const { docs } = await payload.find({
    collection: 'inscricoes',
    where,
    select: { atleta: true, dependente: true },
    pagination: false,
    limit: 5000,
    depth: 0,
  })
  const pessoas = new Set(
    docs.map((inscricao) => {
      const dependente = dependenteIdDaInscricao(inscricao)
      if (dependente != null) return `dep:${dependente}`
      const atleta = inscricao.atleta
      return `conta:${typeof atleta === 'object' && atleta ? atleta.id : atleta}`
    }),
  )
  return pessoas.size
}

/**
 * Inscrições ativas de uma pessoa no evento.
 *
 * `dependenteId` nulo é o titular da conta; um id é o dependente menor. Cada
 * pessoa tem o próprio limite e as próprias categorias — o pai que já se
 * inscreveu não consome a vaga do filho no formulário.
 */
export async function inscricoesDoInscritoNoEvento(
  eventoId: number | string,
  atletaId: number | string,
  dependenteId: null | number | string = null,
): Promise<Inscricao[]> {
  const payload = await getPayloadClient()
  const pessoa: Where =
    dependenteId == null || dependenteId === ''
      ? { dependente: { exists: false } }
      : { dependente: { equals: dependenteId } }

  const { docs } = await payload.find({
    collection: 'inscricoes',
    where: {
      and: [
        { evento: { equals: eventoId } },
        { atleta: { equals: atletaId } },
        pessoa,
        { status: { not_equals: 'cancelada' } },
      ],
    },
    sort: '-enviadaEm',
    limit: 25,
    depth: 1,
  })
  return docs
}

/** Todas as inscrições da conta, inclusive as dos dependentes. */
export async function inscricoesDoAtleta(atletaId: number | string): Promise<Inscricao[]> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'inscricoes',
    where: { atleta: { equals: atletaId } },
    sort: '-enviadaEm',
    limit: 200,
    depth: 2,
  })
  return docs
}

/** Formulário publicado + o estado calculado para uma pessoa. */
export type FormularioDoPainel = {
  evento: Competicao
  /** Id do formulário publicado (chave da lista; o conteúdo não é carregado aqui). */
  formularioId: number
  estado: ResultadoEstado
  /** Para quem é a inscrição: o titular da conta ou um dependente menor. */
  pessoa: Inscrito
}

export type PainelDoAtleta = {
  /**
   * Formulários que a pessoa pode preencher agora, do prazo mais curto para o
   * mais longo. Evento em que ela já tem inscrição ativa **não entra** aqui: a
   * inscrição existente é o caminho para adicionar outra categoria de idade.
   */
  disponiveis: FormularioDoPainel[]
  /** Formulários cuja janela ainda vai abrir (informativo, sem botão de preencher). */
  emBreve: FormularioDoPainel[]
  /** Inscrições da conta e dos dependentes, da mais recente para a mais antiga. */
  inscricoes: Inscricao[]
  /** O titular e os dependentes cadastrados. */
  pessoas: Inscrito[]
  dependentes: Dependente[]
  /**
   * Estado de inscrição por evento e pessoa (`eventoId:conta|dep-id`).
   *
   * É o que a lista de inscrições usa para oferecer "Adicionar categoria" só
   * para a pessoa certa e dentro do limite dela.
   */
  porPessoaEvento: Map<string, FormularioDoPainel>
}

/** Chave usada em `porPessoaEvento`. */
export const chavePessoaEvento = (
  eventoId: number | string,
  dependenteId: null | number | string | undefined,
): string => `${eventoId}:${chaveDoInscrito(dependenteId)}`

/**
 * Tudo o que a área do atleta precisa para responder "o que falta preencher?" e
 * "o que já preenchi?" — levando em conta cada dependente.
 *
 * A lista de disponíveis nasce dos formulários publicados, não do calendário:
 * evento sem formulário nunca aparece como "para preencher", e a mesma regra de
 * `estadoInscricao` usada na página do formulário e na server action decide o que
 * está realmente aberto. O evento pode aparecer mais de uma vez: uma para o
 * titular e uma para cada menor que ainda não se inscreveu.
 */
export async function painelDoAtleta(atleta: Atleta): Promise<PainelDoAtleta> {
  const payload = await getPayloadClient()

  const [publicados, inscricoes, dependentes] = await Promise.all([
    payload.find({
      collection: 'formularios-inscricao',
      where: { _status: { equals: 'published' } },
      sort: '-versao',
      limit: 200,
      depth: 1,
      // A lista só precisa saber que o formulário existe e a qual evento pertence.
      select: { evento: true, versao: true, limitePorAtleta: true },
    }),
    inscricoesDoAtleta(atleta.id),
    dependentesDoAtleta(atleta.id),
  ])

  const pessoas: Inscrito[] = [
    inscritoDaConta(atleta),
    ...dependentes.map((dependente) => inscritoDoDependente(atleta, dependente)),
  ]

  // Um evento pode ter mais de uma versão publicada: vale sempre a mais recente.
  const formularioPorEvento = new Map<
    string,
    { id: number; evento: Competicao; limitePorAtleta: number; versao: number }
  >()
  for (const formulario of publicados.docs) {
    if (typeof formulario.evento !== 'object' || !formulario.evento) continue
    const chave = String(formulario.evento.id)
    const atual = formularioPorEvento.get(chave)
    const versao = Number(formulario.versao ?? 0)
    if (!atual || versao > atual.versao) {
      formularioPorEvento.set(chave, {
        id: formulario.id,
        evento: formulario.evento as Competicao,
        limitePorAtleta: Number(formulario.limitePorAtleta ?? 1),
        versao,
      })
    }
  }

  // Quantas inscrições ativas cada pessoa tem em cada evento.
  const contagem = new Map<string, number>()
  for (const inscricao of inscricoes) {
    if (inscricao.status === 'cancelada') continue
    const eventoId = typeof inscricao.evento === 'object' ? inscricao.evento?.id : inscricao.evento
    if (eventoId == null) continue
    const chave = chavePessoaEvento(eventoId, dependenteIdDaInscricao(inscricao))
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1)
  }

  // Vagas são do evento, não da pessoa: conta uma vez por evento quando o
  // limite pode mudar a decisão.
  const vagas = new Map<string, number>()
  await Promise.all(
    [...formularioPorEvento.values()].map(async ({ evento }) => {
      if (!evento.limiteVagas || !evento.inscricoesAbertas) return
      vagas.set(String(evento.id), await inscritosNoEvento(evento))
    }),
  )

  const itens: FormularioDoPainel[] = []
  for (const formulario of formularioPorEvento.values()) {
    const evento = formulario.evento
    for (const pessoa of pessoas) {
      const feitas = contagem.get(chavePessoaEvento(evento.id, pessoa.dependenteId)) ?? 0
      const estado = estadoInscricao(evento, {
        temFormulario: true,
        inscritos: vagas.get(String(evento.id)) ?? 0,
        inscricoesDoAtleta: feitas,
        limitePorAtleta: formulario.limitePorAtleta,
      })
      // Um dependente que completou 18 anos continua no histórico, mas a
      // modalidade de terceiros não vale mais para ele.
      const estadoDaPessoa =
        pessoa.ehDependente && !pessoa.menor
          ? {
              estado: 'fechado' as const,
              rotulo: 'Apenas menores de 18',
              detalhe:
                'A inscrição para terceiros é exclusiva para menores de 18 anos. Para inscrever um adulto, ele precisa criar a própria conta.',
              podeInscrever: false,
            }
          : estado
      itens.push({ evento, formularioId: formulario.id, estado: estadoDaPessoa, pessoa })
    }
  }

  // A modalidade de terceiros é só para menores. Um dependente que completou 18
  // anos continua no histórico, mas não recebe convite para nova inscrição.
  const elegivel = (item: FormularioDoPainel): boolean =>
    !item.pessoa.ehDependente || item.pessoa.menor
  const semInscricao = (item: FormularioDoPainel): boolean =>
    (contagem.get(chavePessoaEvento(item.evento.id, item.pessoa.dependenteId)) ?? 0) === 0

  return {
    porPessoaEvento: new Map(
      itens.map((item) => [
        chavePessoaEvento(item.evento.id, item.pessoa.dependenteId),
        item,
      ]),
    ),
    disponiveis: itens
      .filter((item) => elegivel(item) && semInscricao(item) && item.estado.podeInscrever)
      .sort((a, b) =>
        (a.evento.inscricoesAte ?? '').localeCompare(b.evento.inscricoesAte ?? ''),
      ),
    emBreve: itens
      .filter(
        (item) =>
          elegivel(item) && semInscricao(item) && item.estado.estado === 'em-breve',
      )
      .sort((a, b) =>
        (a.evento.inscricoesDe ?? '').localeCompare(b.evento.inscricoesDe ?? ''),
      ),
    dependentes,
    inscricoes,
    pessoas,
  }
}
