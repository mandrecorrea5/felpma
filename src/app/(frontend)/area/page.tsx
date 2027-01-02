import type { Metadata } from 'next'
import Link from 'next/link'
import { FormularioCard } from '@/components/area/FormularioCard'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { labelOf, STATUS_INSCRICAO } from '@/lib/constants'
import { dataCurta, periodo } from '@/lib/format'
import { categoriaPesoDaInscricao } from '@/lib/inscricoes/categoria-peso'
import { rotuloCategoriaPeso } from '@/lib/inscricoes/categorias-rotulo'
import {
  comprovantesDoAtleta,
  estaPendenteDeComprovante,
  eventoDaInscricao,
} from '@/lib/inscricoes/comprovante'
import { chavePessoaEvento, painelDoAtleta } from '@/lib/inscricoes/consultas'
import { dependenteIdDaInscricao, nomeDoInscrito } from '@/lib/inscricoes/inscrito'
import { filiacoesDaConta, getConfigFiliacao, pessoasFiliaveisDaConta } from '@/lib/filiacao/consultas'
import { rotuloPagamentoFiliacao, rotuloTipoFiliacao } from '@/lib/filiacao/constantes'
import { rotuloSituacao, situacaoDaFiliacao, tomSituacao } from '@/lib/filiacao/estado'
import { idDoRelacionamento } from '@/lib/filiacao/pessoas'
import { eventosPagosOnline } from '@/lib/mercadopago/consultas'
import { sairAction } from './actions'

export const metadata: Metadata = { title: 'Área do atleta' }
export const dynamic = 'force-dynamic'

const TOM: Record<string, string> = {
  recebida: 'status--blue',
  'em-analise': 'status--blue',
  aprovada: 'status--green',
  'lista-espera': 'status--gray',
  rejeitada: 'status--red',
  cancelada: 'status--muted',
}

type Props = { searchParams: Promise<{ retomar?: string }> }

export default async function AreaPage({ searchParams }: Props) {
  const { retomar } = await searchParams
  // Sessão expirada não perde o formulário que a pessoa estava abrindo.
  const atleta = await exigirAtleta(
    retomar ? `/area?retomar=${encodeURIComponent(retomar)}` : '/area',
  )
  const painel = await painelDoAtleta(atleta)
  const [comprovantes, pagosOnline] = await Promise.all([
    comprovantesDoAtleta(atleta.id),
    eventosPagosOnline(atleta.id),
  ])
  const pagoOnline = (inscricao: (typeof painel.inscricoes)[number]) =>
    pagosOnline.has(String(eventoDaInscricao(inscricao) ?? ''))
  const comprovantesDoEvento = (inscricao: (typeof painel.inscricoes)[number]) =>
    comprovantes.get(String(eventoDaInscricao(inscricao) ?? ''))
  const eventoDa = (inscricao: (typeof painel.inscricoes)[number]) =>
    typeof inscricao.evento === 'object' ? inscricao.evento : undefined
  const pendentes = painel.inscricoes.filter((inscricao) =>
    estaPendenteDeComprovante(
      inscricao,
      comprovantesDoEvento(inscricao),
      eventoDa(inscricao),
      pagoOnline(inscricao),
    ),
  )

  // Filiação: o titular e os dependentes compartilham a mesma área. A seção
  // mostra o resumo do titular; o detalhe fica em /area/filiacao.
  const configFiliacao = await getConfigFiliacao()
  const pessoasFiliacao = await pessoasFiliaveisDaConta(atleta)
  const filiacoes = await filiacoesDaConta(atleta)
  const pessoaTitular = pessoasFiliacao[0]
  const minhasFiliacoes = pessoaTitular?.pessoaId
    ? filiacoes.filter(
        (filiacao) => idDoRelacionamento(filiacao.pessoa) === pessoaTitular.pessoaId,
      )
    : []
  const filiacoesDependentes = Math.max(0, filiacoes.length - minhasFiliacoes.length)
  const temFiliacaoAtiva = minhasFiliacoes.some(
    (filiacao) => situacaoDaFiliacao(filiacao) === 'ativa',
  )
  const temCarteirinhaAtiva = filiacoes.some(
    (filiacao) => situacaoDaFiliacao(filiacao) === 'ativa',
  )

  // Quem clicou em "Preencher" antes de entrar volta para cá: o formulário que
  // estava abrindo sobe para o topo da lista, já com o botão de continuar.
  const destaque = retomar
    ? (painel.disponiveis.find((i) => i.evento.slug === retomar) ?? null)
    : null
  const disponiveis = destaque
    ? [destaque, ...painel.disponiveis.filter((i) => i !== destaque)]
    : painel.disponiveis
  const emBreveRetomar = retomar
    ? (painel.emBreve.find((i) => i.evento.slug === retomar) ?? null)
    : null
  const inscricaoRetomar = retomar
    ? (painel.inscricoes.find((i) => typeof i.evento === 'object' && i.evento?.slug === retomar) ??
      null)
    : null
  // Já inscrito, o evento sai da lista de disponíveis — mas se o formulário ainda
  // aceita outra categoria de idade, o caminho é o botão da inscrição existente.
  const eventoRetomar =
    inscricaoRetomar && typeof inscricaoRetomar.evento === 'object'
      ? inscricaoRetomar.evento
      : null
  const podeAdicionarCategoriaRetomar = Boolean(
    eventoRetomar &&
      painel.porPessoaEvento.get(
        chavePessoaEvento(
          eventoRetomar.id,
          inscricaoRetomar ? dependenteIdDaInscricao(inscricaoRetomar) : null,
        ),
      )?.estado.podeInscrever,
  )

  return (
    <>
      <PageHero
        titulo={`Olá, ${atleta.nome.split(' ')[0]}`}
        intro="Formulários para preencher, inscrições enviadas e seus dados — em um só lugar."
        crumbs={[{ label: 'Área do atleta' }]}
      >
        <div className="comp-card__tags">
          <span className="tag">
            {disponiveis.length}{' '}
            {disponiveis.length === 1 ? 'inscrição disponível' : 'inscrições disponíveis'}
          </span>
          <span className="tag">
            {painel.inscricoes.length} preenchida{painel.inscricoes.length === 1 ? '' : 's'}
          </span>
          {painel.dependentes.length > 0 ? (
            <span className="tag tag--cinza">
              {painel.dependentes.length}{' '}
              {painel.dependentes.length === 1 ? 'dependente' : 'dependentes'}
            </span>
          ) : null}
          {temFiliacaoAtiva ? (
            <span className="tag">Filiação ativa</span>
          ) : minhasFiliacoes.length > 0 ? (
            <span className="tag tag--cinza">Filiação em andamento</span>
          ) : null}
          {temCarteirinhaAtiva ? <span className="tag">Carteirinha disponível</span> : null}
          {pendentes.length > 0 ? (
            <span className="tag tag--vermelho">
              {pendentes.length} com comprovante pendente
            </span>
          ) : null}
          <span className="tag tag--cinza" data-ndovu-mask>
            {atleta.email}
          </span>
        </div>
      </PageHero>

      <div className="container section" style={{ display: 'grid', gap: 40 }}>
        {!atleta.sexo ? (
          <div className="alerta alerta--erro" role="status" style={{ margin: 0 }}>
            <strong>Complete seu sexo no cadastro.</strong> Ele define a categoria de peso nas
            inscrições e evita perguntas repetidas. Você pode informar agora em{' '}
            <Link href="/area/meus-dados">Meus dados</Link> ou na primeira inscrição — vamos salvar
            na sua conta.
          </div>
        ) : null}
        {pendentes.length > 0 ? (
          <div className="alerta alerta--erro" role="alert" style={{ margin: 0 }}>
            <strong>Inscrição pendente de comprovante.</strong>{' '}
            {pendentes.length === 1
              ? 'Uma inscrição ainda precisa'
              : `${pendentes.length} inscrições ainda precisam`}{' '}
            do comprovante de pagamento. Envie em{' '}
            <Link href="/area/comprovantes">Comprovantes</Link> para regularizar.
            <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
              {pendentes.map((inscricao) => {
                const evento =
                  typeof inscricao.evento === 'object' ? inscricao.evento : null
                const para = nomeDoInscrito(inscricao)
                return (
                  <li key={inscricao.id}>
                    {evento?.nome ?? 'Evento'} · {inscricao.protocolo}
                    {dependenteIdDaInscricao(inscricao) != null ? ` · ${para}` : ''} —{' '}
                    <Link href={`/area/comprovantes?inscricao=${inscricao.protocolo}`}>
                      enviar comprovante
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}
        {retomar && !destaque ? (
          <div
            className={
              inscricaoRetomar || emBreveRetomar ? 'alerta alerta--ok' : 'alerta alerta--erro'
            }
            role="status"
            style={{ margin: 0 }}
          >
            {inscricaoRetomar ? (
              <>
                Você já preencheu este formulário.{' '}
                <Link href={`/area/inscricoes/${inscricaoRetomar.protocolo}`}>
                  Ver a inscrição {inscricaoRetomar.protocolo}
                </Link>
                .
                {podeAdicionarCategoriaRetomar ? (
                  <>
                    {' '}
                    Para competir em outra categoria de idade, use{' '}
                    <strong>Adicionar categoria</strong> na inscrição.
                  </>
                ) : null}
              </>
            ) : emBreveRetomar ? (
              <>
                As inscrições para <strong>{emBreveRetomar.evento.nome}</strong> ainda não abriram.{' '}
                <Link href={`/calendario/${emBreveRetomar.evento.slug}`}>Ver o evento</Link>.
              </>
            ) : (
              <>
                O formulário que você tentou abrir não está mais disponível. Confira abaixo os que
                estão abertos ou veja o <Link href="/calendario">calendário</Link>.
              </>
            )}
          </div>
        ) : null}

        <section aria-labelledby="minha-filiacao">
          <div
            style={{
              alignItems: 'baseline',
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              justifyContent: 'space-between',
            }}
          >
            <h2 id="minha-filiacao" className="eyebrow" style={{ margin: 0 }}>
              Minha filiação
            </h2>
            {temCarteirinhaAtiva ? (
              <Link href="/area/carteirinha" className="btn btn--sm btn--azul">
                Abrir carteirinha
              </Link>
            ) : null}
          </div>
          <div className="card card--pad" style={{ marginTop: 12 }}>
            {minhasFiliacoes.length > 0 ? (
              <>
                <div style={{ display: 'grid', gap: 12 }}>
                  {minhasFiliacoes.slice(0, 2).map((filiacao) => {
                    const situacao = situacaoDaFiliacao(filiacao)
                    const valor = Number(filiacao.valor ?? 0)
                    return (
                      <div
                        key={filiacao.id}
                        style={{
                          alignItems: 'baseline',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 10,
                          justifyContent: 'space-between',
                        }}
                      >
                        <div>
                          <strong>
                            {rotuloTipoFiliacao(filiacao.tipo)} · {filiacao.temporada}
                          </strong>
                          <div className="muted" style={{ fontSize: 14 }}>
                            {filiacao.numeroRegistro
                              ? `Registro ${filiacao.numeroRegistro} · `
                              : ''}
                            válida até {dataCurta(filiacao.validaAte)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          <span className={`status ${tomSituacao(situacao)}`}>
                            {rotuloSituacao(situacao)}
                          </span>
                          <span className="tag tag--cinza">
                            {valor > 0 ? rotuloPagamentoFiliacao(filiacao.pagamento) : 'Sem custo'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
                {minhasFiliacoes.length > 2 ? (
                  <p className="muted" style={{ fontSize: 14, margin: '10px 0 0' }}>
                    + {minhasFiliacoes.length - 2} outra(s) filiação(ões) no histórico.
                  </p>
                ) : null}
                {filiacoesDependentes > 0 ? (
                  <p className="muted" style={{ fontSize: 14, margin: '10px 0 0' }}>
                    Você também acompanha {filiacoesDependentes} filiação(ões) de dependente(s).
                  </p>
                ) : null}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                  <Link href="/area/filiacao" className="btn btn--sm btn--azul">
                    Ver filiação
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p style={{ margin: 0 }}>
                  Você ainda não tem filiação registrada. A filiação é o registro anual que permite
                  competir em eventos oficiais e ser convocado.
                </p>
                {filiacoesDependentes > 0 ? (
                  <p className="muted" style={{ fontSize: 14, margin: '8px 0 0' }}>
                    Você também acompanha {filiacoesDependentes} filiação(ões) de dependente(s).
                  </p>
                ) : null}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
                  <Link href="/area/filiacao" className="btn btn--sm btn--azul">
                    {configFiliacao.filiacaoAberta ? 'Solicitar filiação' : 'Ver filiação'}
                  </Link>
                </div>
                {!configFiliacao.filiacaoAberta ? (
                  <p className="muted" style={{ fontSize: 14, margin: '10px 0 0' }}>
                    As solicitações de {configFiliacao.temporadaAtual} ainda não estão abertas.
                  </p>
                ) : null}
              </>
            )}
          </div>
        </section>

        <section aria-labelledby="formularios-disponiveis">
          <h2 id="formularios-disponiveis" className="eyebrow">
            Formulários disponíveis
          </h2>

          {disponiveis.length === 0 ? (
            <div className="empty">
              {painel.inscricoes.length > 0 ? (
                <>
                  Você já preencheu os formulários abertos no momento — eles estão em{' '}
                  <strong>Formulários preenchidos</strong>, logo abaixo. Para competir em outra
                  categoria de idade, use <strong>Adicionar categoria</strong> na inscrição.
                  Acompanhe o <Link href="/calendario">calendário de competições</Link> para saber
                  quando as próximas inscrições abrirem.
                </>
              ) : (
                <>
                  Nenhum formulário aberto no momento. Acompanhe o{' '}
                  <Link href="/calendario">calendário de competições</Link> para saber quando as
                  próximas inscrições abrirem.
                </>
              )}
            </div>
          ) : (
            <div className="form-grid">
              {disponiveis.map((item) => (
                <FormularioCard
                  key={`${item.formularioId}-${item.pessoa.dependenteId ?? 'conta'}`}
                  item={item}
                  destaque={item === destaque}
                />
              ))}
            </div>
          )}

          {painel.emBreve.length > 0 ? (
            <div className="card card--pad" style={{ marginTop: 16 }}>
              <h3 className="card__titulo">Abrem em breve</h3>
              <div className="em-breve-lista">
                {painel.emBreve.map((item) => (
                  <div
                    key={`${item.formularioId}-${item.pessoa.dependenteId ?? 'conta'}`}
                    className="em-breve-lista__item"
                  >
                    <strong>{item.evento.nome}</strong>
                    <span className="muted" style={{ fontSize: 14 }}>
                      {item.pessoa.ehDependente ? `Para: ${item.pessoa.nome} · ` : ''}
                      {item.estado.detalhe}
                    </span>
                    {item.evento.slug ? (
                      <Link
                        href={`/calendario/${item.evento.slug}`}
                        className="btn btn--sm btn--contorno"
                      >
                        Ver evento
                      </Link>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="formularios-preenchidos">
          <h2 id="formularios-preenchidos" className="eyebrow">
            Formulários preenchidos
          </h2>

          {painel.inscricoes.length === 0 ? (
            <div className="empty">
              Você ainda não preencheu nenhum formulário. Escolha um dos disponíveis acima para
              começar.
            </div>
          ) : (
            <div className="card card--pad inscricao-lista">
              {painel.inscricoes.map((i) => {
                const evento = typeof i.evento === 'object' ? i.evento : null
                const quando = periodo(evento?.dataInicio, evento?.dataFim)
                const categoriaPeso = rotuloCategoriaPeso(categoriaPesoDaInscricao(i)) || null
                const pendente = estaPendenteDeComprovante(
                  i,
                  comprovantesDoEvento(i),
                  evento ?? undefined,
                  pagoOnline(i),
                )
                const dependenteId = dependenteIdDaInscricao(i)
                const para = nomeDoInscrito(i)
                // O formulário do evento ainda aceita outra inscrição desta pessoa?
                const podeAdicionar = Boolean(
                  evento &&
                    i.status !== 'cancelada' &&
                    painel.porPessoaEvento.get(
                      chavePessoaEvento(evento.id, dependenteId),
                    )?.estado.podeInscrever,
                )
                return (
                  <div key={i.id} className="inscricao-lista__item">
                    <div className="inscricao-lista__txt">
                      <strong>{evento?.nome ?? 'Evento'}</strong>
                      <div className="muted" style={{ fontSize: 14 }}>
                        {quando ? `${quando} · ` : ''}
                        Protocolo {i.protocolo} · enviada em {dataCurta(i.enviadaEm)}
                      </div>
                      {pendente ? (
                        <div
                          style={{
                            color: 'var(--vermelho-escuro)',
                            fontSize: 14,
                            fontWeight: 600,
                            marginTop: 4,
                          }}
                        >
                          Falta enviar o comprovante de pagamento.
                        </div>
                      ) : null}
                    </div>
                    {dependenteId != null ? (
                      <span className="tag tag--cinza" data-ndovu-mask>
                        Para: {para}
                      </span>
                    ) : null}
                    {categoriaPeso ? (
                      <span className="tag tag--cinza">Categoria de peso: {categoriaPeso}</span>
                    ) : null}
                    {pendente ? (
                      <span
                        className="status status--red"
                        title="Falta enviar o comprovante de pagamento"
                      >
                        Pendente
                      </span>
                    ) : null}
                    <span className={`status ${TOM[i.status] ?? 'status--blue'}`}>
                      {labelOf(STATUS_INSCRICAO, i.status)}
                    </span>
                    {i.comprovanteDispensado ? (
                      <span
                        className="tag tag--cinza"
                        title="A federação liberou esta inscrição sem exigir o comprovante de pagamento"
                      >
                        Comprovante dispensado
                      </span>
                    ) : i.status !== 'cancelada' ? (
                      <Link
                        href={`/area/comprovantes?inscricao=${i.protocolo}`}
                        className={
                          pendente ? 'btn btn--sm btn--vermelho' : 'btn btn--sm btn--contorno'
                        }
                      >
                        {pendente ? 'Enviar comprovante' : 'Comprovante'}
                      </Link>
                    ) : null}
                    <Link
                      href={`/area/inscricoes/${i.protocolo}`}
                      className="btn btn--sm btn--contorno"
                    >
                      Ver detalhes
                    </Link>
                    {podeAdicionar && evento ? (
                      <Link
                        href={`/inscricoes/${evento.slug}/formulario${dependenteId != null ? `?para=${dependenteId}` : ''}`}
                        className="btn btn--sm btn--azul"
                      >
                        Adicionar categoria
                      </Link>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="atalhos">
          <h2 id="atalhos" className="eyebrow">
            Conta
          </h2>
          <div className="tiles">
            <Link href="/area/filiacao" className="tile">
              <span className="tile__titulo">Filiação</span>
              <span className="muted">Registro anual e anuidade</span>
            </Link>
            <Link href="/area/carteirinha" className="tile">
              <span className="tile__titulo">Carteirinha</span>
              <span className="muted">Carteira virtual, PDF e verificação</span>
            </Link>
            <Link href="/area/dependentes" className="tile">
              <span className="tile__titulo">Dependentes</span>
              <span className="muted">Menores sob sua responsabilidade</span>
            </Link>
            <Link href="/area/comprovantes" className="tile">
              <span className="tile__titulo">Comprovantes</span>
              <span className="muted">Enviar pagamento</span>
            </Link>
            <Link href="/area/meus-dados" className="tile">
              <span className="tile__titulo">Meus dados</span>
              <span className="muted">Contato e senha</span>
            </Link>
            <Link href="/area/consentimentos" className="tile">
              <span className="tile__titulo">Consentimentos</span>
              <span className="muted">Ver e revogar</span>
            </Link>
            <Link href="/area/privacidade" className="tile">
              <span className="tile__titulo">Privacidade</span>
              <span className="muted">Exportar ou excluir</span>
            </Link>
            <form action={sairAction}>
              <button type="submit" className="btn btn--contorno">
                Sair da conta
              </button>
            </form>
          </div>
        </section>
      </div>
    </>
  )
}
