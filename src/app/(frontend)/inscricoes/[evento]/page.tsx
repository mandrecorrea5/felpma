import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { RichText } from '@/components/RichText'
import { PageHero } from '@/components/ui'
import { atletaAtual } from '@/lib/atleta/sessao'
import { dataLonga, periodo } from '@/lib/format'
import {
  eventoPorSlug,
  formularioPublicado,
  inscricoesDoInscritoNoEvento,
  inscritosNoEvento,
} from '@/lib/inscricoes/consultas'
import { estadoInscricao, type EventoParaInscricao } from '@/lib/inscricoes/estado'
import {
  dependentesDoAtleta,
  type Inscrito,
  inscritoDaConta,
  inscritoDoDependente,
} from '@/lib/inscricoes/inscrito'

export const metadata: Metadata = {
  title: 'Inscrição',
  robots: { index: false },
}
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ evento: string }> }

type Situacao = {
  estado: ReturnType<typeof estadoInscricao>
  inscricoes: Awaited<ReturnType<typeof inscricoesDoInscritoNoEvento>>
  pessoa: Inscrito
}

export default async function InscricaoEventoPage({ params }: Props) {
  const { evento: slug } = await params
  const evento = await eventoPorSlug(slug)
  if (!evento) notFound()

  const formulario = await formularioPublicado(evento.id)
  const atleta = await atletaAtual()
  const inscritos = await inscritosNoEvento(evento)

  const contexto = (quantas: number) => ({
    temFormulario: Boolean(formulario),
    inscritos,
    inscricoesDoAtleta: quantas,
    limitePorAtleta: formulario?.limitePorAtleta ?? 1,
  })

  // Cada pessoa (titular e dependentes) tem a própria situação: o evento pode
  // estar "inscrito" para o pai e ainda aberto para os filhos.
  const dependentes = atleta ? await dependentesDoAtleta(atleta.id) : []
  const pessoas: Inscrito[] = atleta
    ? [
        inscritoDaConta(atleta),
        ...dependentes.map((dependente) => inscritoDoDependente(atleta, dependente)),
      ]
    : []
  const situacoes: Situacao[] = await Promise.all(
    pessoas.map(async (pessoa) => {
      const inscricoes = atleta
        ? await inscricoesDoInscritoNoEvento(evento.id, atleta.id, pessoa.dependenteId)
        : []
      return {
        estado: estadoInscricao(evento as EventoParaInscricao, contexto(inscricoes.length)),
        inscricoes,
        pessoa,
      }
    }),
  )

  const estado = situacoes[0]?.estado ?? estadoInscricao(evento as EventoParaInscricao, contexto(0))
  const podemInscrever = situacoes.filter(
    (situacao) => situacao.estado.podeInscrever && (!situacao.pessoa.ehDependente || situacao.pessoa.menor),
  )
  const inscricoesDaConta = situacoes[0]?.inscricoes ?? []

  const retorno = encodeURIComponent(`/inscricoes/${slug}/formulario`)
  const rotulo =
    estado.estado === 'inscrito' && podemInscrever.length > 0 ? 'Inscrições abertas' : estado.rotulo
  const detalhe =
    estado.estado === 'inscrito' && podemInscrever.length > 0
      ? 'Você já tem inscrição neste evento, mas ainda pode inscrever um dependente menor.'
      : estado.detalhe

  return (
    <>
      <PageHero
        titulo={`Inscrição — ${evento.nome}`}
        intro={periodo(evento.dataInicio, evento.dataFim)}
        crumbs={[
          { href: '/calendario', label: 'Calendário' },
          { href: `/calendario/${evento.slug}`, label: evento.nome },
          { label: 'Inscrição' },
        ]}
      >
        <div className="comp-card__tags">
          <span
            className={`status ${estado.estado === 'aberto' || podemInscrever.length > 0 ? 'status--green' : 'status--gray'}`}
          >
            {rotulo}
          </span>
          {evento.categorias ? <span className="tag tag--cinza">{evento.categorias}</span> : null}
        </div>
      </PageHero>

      <div className="container section" style={{ display: 'grid', gap: 28, maxWidth: 820 }}>
        <div className="card card--pad">
          <p style={{ margin: 0 }}>{detalhe}</p>
          {evento.pesagem ? (
            <p className="muted" style={{ margin: '10px 0 0', fontSize: 14 }}>
              Pesagem oficial: {evento.pesagem}
            </p>
          ) : null}
          {evento.inscricoesAte ? (
            <p className="muted" style={{ margin: '6px 0 0', fontSize: 14 }}>
              Inscrições até {dataLonga(evento.inscricoesAte)}.
            </p>
          ) : null}

          <div style={{ marginTop: 20, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {podemInscrever.map((situacao) => {
              const { pessoa, estado: estadoDaPessoa } = situacao
              return (
                <Link
                  key={pessoa.dependenteId ?? 'conta'}
                  href={`/inscricoes/${slug}/formulario${pessoa.dependenteId != null ? `?para=${pessoa.dependenteId}` : ''}`}
                  className="btn btn--azul"
                  data-ndovu-mask
                >
                  {pessoa.ehDependente
                    ? `Inscrever ${pessoa.nome.split(' ')[0]}`
                    : estadoDaPessoa.estado === 'aberto' && situacao.inscricoes.length > 0
                      ? 'Inscrever em outra categoria'
                      : 'Preencher inscrição'}
                </Link>
              )
            })}

            {!atleta && estado.estado === 'aberto' ? (
              <Link href={`/area/entrar?retorno=${retorno}`} className="btn btn--azul">
                Entrar para se inscrever
              </Link>
            ) : null}

            {estado.estado === 'inscrito' && inscricoesDaConta.length > 0 ? (
              <Link
                href={`/area/inscricoes/${inscricoesDaConta[0].protocolo}`}
                className="btn btn--azul"
              >
                {inscricoesDaConta.length > 1 ? 'Ver minhas inscrições' : 'Ver minha inscrição'}
              </Link>
            ) : null}

            {estado.estado === 'sem-formulario' && evento.linkInscricao ? (
              <a
                href={evento.linkInscricao}
                className="btn btn--azul"
                target="_blank"
                rel="noopener"
              >
                Abrir inscrição externa
              </a>
            ) : null}

            <Link href={`/calendario/${evento.slug}`} className="btn btn--contorno">
              Detalhes do evento
            </Link>
          </div>

          {atleta && dependentes.length === 0 && podemInscrever.length > 0 ? (
            <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
              Vai inscrever um filho ou outro menor?{' '}
              <Link
                href={`/area/dependentes?retorno=${encodeURIComponent(`/inscricoes/${slug}/formulario`)}`}
              >
                Cadastre o dependente
              </Link>{' '}
              e depois volte para inscrevê-lo.
            </p>
          ) : null}
        </div>

        {formulario?.descricao ? (
          <section aria-labelledby="instrucoes">
            <h2 id="instrucoes" className="eyebrow">
              Antes de começar
            </h2>
            <RichText data={formulario.descricao} />
          </section>
        ) : null}

        <p className="muted" style={{ fontSize: 14 }}>
          Ao se inscrever, você informa dados pessoais. Leia o{' '}
          <Link href="/institucional/politica-de-privacidade">aviso de privacidade</Link> — os
          consentimentos são pedidos um a um, no formulário.
        </p>
      </div>
    </>
  )
}
