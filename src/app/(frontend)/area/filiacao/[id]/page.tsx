import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BotaoCopiar } from '@/components/BotaoCopiar'
import { FormularioAcao } from '@/components/area/FormularioAcao'
import { QrPix } from '@/components/filiacao/QrPix'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import {
  rotuloCategoriaFiliacao,
  rotuloPagamentoFiliacao,
  rotuloStatusFiliacao,
  rotuloTipoFiliacao,
} from '@/lib/filiacao/constantes'
import {
  filiacaoDaConta,
  getConfigFiliacao,
  parcelasDaFiliacao,
} from '@/lib/filiacao/consultas'
import {
  rotuloSituacao,
  rotuloSituacaoParcela,
  situacaoDaFiliacao,
  situacaoDaParcela,
  tomSituacao,
  tomSituacaoParcela,
} from '@/lib/filiacao/estado'
import { dataCurta, dataHora } from '@/lib/format'
import { enviarComprovanteFiliacaoAction } from '../actions'

export const metadata: Metadata = {
  title: 'Minha filiação',
  robots: { index: false },
}
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

const brl = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const mensagemDaSituacao = (
  situacao: string,
  motivo?: null | string,
  pagamentoResolvido?: boolean,
): string => {
  switch (situacao) {
    case 'ativa':
      return 'Sua filiação está completa e ativa. Guarde o número de registro para as competições.'
    case 'vencida':
      return 'Esta filiação venceu. Fale com a federação para renovar a temporada.'
    case 'em-analise':
      return pagamentoResolvido
        ? 'Pagamento completo. A secretaria está finalizando a aprovação da sua filiação.'
        : 'A secretaria está analisando sua solicitação e os comprovantes enviados.'
    case 'solicitada':
      return pagamentoResolvido
        ? 'Solicitação recebida. A secretaria vai analisar seus dados.'
        : 'Solicitação recebida. Falta o pagamento ou o envio do comprovante.'
    case 'suspensa':
      return 'Esta filiação está suspensa. Fale com a federação para regularizar.'
    case 'cancelada':
      return 'Esta filiação foi cancelada. Você pode solicitar uma nova filiação.'
    case 'rejeitada':
      return motivo?.trim()
        ? `Solicitação rejeitada: ${motivo.trim()}`
        : 'Solicitação rejeitada. Fale com a federação para entender o motivo.'
    default:
      return ''
  }
}

export default async function FiliacaoDetalhePage({ params }: Props) {
  const { id } = await params
  const filiacaoId = Number(id)
  if (!Number.isInteger(filiacaoId) || filiacaoId <= 0) notFound()

  const atleta = await exigirAtleta(`/area/filiacao/${id}`)
  const filiacao = await filiacaoDaConta(atleta, filiacaoId)
  if (!filiacao) notFound()

  const config = await getConfigFiliacao()
  const parcelas = await parcelasDaFiliacao(filiacao.id)
  const situacao = situacaoDaFiliacao(filiacao)
  const pessoa = typeof filiacao.pessoa === 'object' ? filiacao.pessoa : null
  const clubeVinculado =
    typeof filiacao.clubeVinculado === 'object' ? filiacao.clubeVinculado : null
  const responsavel =
    typeof filiacao.responsavel === 'object' ? filiacao.responsavel : null
  const valor = Number(filiacao.valor ?? 0)
  const totalParcelas = parcelas.length
  const parcelasPagas = parcelas.filter((parcela) => parcela.status === 'pago').length
  const todasPagas = totalParcelas > 0 && parcelasPagas === totalParcelas
  const isento = filiacao.pagamento === 'isento' || valor <= 0
  const pagamentoResolvido = isento || todasPagas
  const primeiraPendenteId =
    parcelas.find((parcela) => parcela.status === 'pendente')?.id ?? null

  return (
    <>
      <PageHero
        titulo={`Filiação ${filiacao.temporada} · ${rotuloTipoFiliacao(filiacao.tipo)}`}
        intro={
          pessoa
            ? `Registro de ${pessoa.nome}. Acompanhe a solicitação, as parcelas e a aprovação.`
            : 'Acompanhe a solicitação, as parcelas e a aprovação.'
        }
        crumbs={[
          { href: '/area', label: 'Área do atleta' },
          { href: '/area/filiacao', label: 'Filiação' },
          { label: 'Detalhes' },
        ]}
      />

      <div className="container section" style={{ display: 'grid', gap: 28, maxWidth: 860 }}>
        <div className="alerta alerta--ok" role="status">
          <span className={`status ${tomSituacao(situacao)}`}>{rotuloSituacao(situacao)}</span>{' '}
          {mensagemDaSituacao(situacao, filiacao.motivoRejeicao, pagamentoResolvido)}
        </div>

        {!isento && totalParcelas > 0 ? (
          <div
            className={todasPagas ? 'alerta alerta--ok' : 'alerta'}
            role="status"
            style={{ marginTop: -12 }}
          >
            <strong>{todasPagas ? 'Pagamento completo.' : 'Pagamento em andamento.'}</strong>{' '}
            Parcelas pagas: {parcelasPagas} de {totalParcelas}.
            {todasPagas && filiacao.status !== 'ativa'
              ? ' A secretaria precisa concluir a aprovação para a filiação ficar ativa.'
              : ''}
          </div>
        ) : null}

        <section aria-labelledby="dados-filiacao">
          <h2 id="dados-filiacao" className="eyebrow">
            Dados do registro
          </h2>
          <div className="card card--pad" style={{ marginTop: 12 }}>
            <dl className="info-list">
              <div>
                <dt>Pessoa</dt>
                <dd>{pessoa?.nome ?? '—'}</dd>
              </div>
              <div>
                <dt>Tipo</dt>
                <dd>{rotuloTipoFiliacao(filiacao.tipo)}</dd>
              </div>
              {filiacao.tipo === 'atleta' ? (
                <div>
                  <dt>Categoria</dt>
                  <dd>{rotuloCategoriaFiliacao(filiacao.categoria) || '—'}</dd>
                </div>
              ) : null}
              <div>
                <dt>Temporada</dt>
                <dd>{filiacao.temporada}</dd>
              </div>
              {filiacao.numeroRegistro ? (
                <div>
                  <dt>Número de registro</dt>
                  <dd>
                    <strong>{filiacao.numeroRegistro}</strong>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Validade</dt>
                <dd>
                  {dataCurta(filiacao.validaDe)} a {dataCurta(filiacao.validaAte)}
                </dd>
              </div>
              {clubeVinculado ? (
                <div>
                  <dt>Clube/CT</dt>
                  <dd>{clubeVinculado.nome}</dd>
                </div>
              ) : null}
              {responsavel ? (
                <div>
                  <dt>Responsável legal</dt>
                  <dd>{responsavel.nome}</dd>
                </div>
              ) : null}
              <div>
                <dt>Valor</dt>
                <dd>{valor > 0 ? brl(valor) : 'Sem custo'}</dd>
              </div>
              <div>
                <dt>Pagamento</dt>
                <dd>{rotuloPagamentoFiliacao(filiacao.pagamento)}</dd>
              </div>
              {totalParcelas > 0 ? (
                <div>
                  <dt>Parcelas</dt>
                  <dd>
                    {parcelasPagas} de {totalParcelas} pagas
                    {totalParcelas > 1 ? ' (parcelamento)' : ''}
                  </dd>
                </div>
              ) : null}
              {filiacao.pagamentoEm ? (
                <div>
                  <dt>Pagamento confirmado em</dt>
                  <dd>{dataHora(filiacao.pagamentoEm)}</dd>
                </div>
              ) : null}
              {filiacao.aprovadaEm ? (
                <div>
                  <dt>Aprovada em</dt>
                  <dd>{dataHora(filiacao.aprovadaEm)}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>

        <section aria-labelledby="pagamento-filiacao">
          <h2 id="pagamento-filiacao" className="eyebrow">
            {totalParcelas > 1 ? 'Pagamento em parcelas' : 'Pagamento por Pix'}
          </h2>
          <div className="card card--pad" style={{ marginTop: 12, display: 'grid', gap: 16 }}>
            {isento ? (
              <p style={{ margin: 0 }}>
                <strong>Sem custo.</strong> Este registro não tem pagamento.
              </p>
            ) : totalParcelas === 0 ? (
              <p style={{ margin: 0 }}>
                {filiacao.pagamento === 'pago'
                  ? 'Pagamento confirmado.'
                  : 'O pagamento ainda não foi configurado pela secretaria. Fale com a federação.'}
              </p>
            ) : (
              <>
                <p style={{ margin: 0 }}>
                  <strong>{brl(valor)}</strong>
                  {totalParcelas > 1
                    ? ` em ${totalParcelas} parcelas de até ${brl(
                        Math.max(...parcelas.map((parcela) => Number(parcela.valor ?? 0))),
                      )}`
                    : ''}{' '}
                  · {config.textoPagamento}
                </p>

                <div style={{ display: 'grid', gap: 14 }}>
                  {parcelas.map((parcela) => {
                    const situacaoParcela = situacaoDaParcela(parcela)
                    const paga = parcela.status === 'pago'
                    const comprovanteParcela =
                      typeof parcela.comprovante === 'object' ? parcela.comprovante : null
                    const pix = parcela.pixCopiaECola?.trim() ?? ''
                    const aberta = parcela.id === primeiraPendenteId

                    return (
                      <article
                        key={parcela.id}
                        className="card card--pad"
                        style={{ display: 'grid', gap: 12, margin: 0 }}
                      >
                        <div
                          style={{
                            alignItems: 'baseline',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 10,
                            justifyContent: 'space-between',
                          }}
                        >
                          <h3 style={{ fontSize: 17, margin: 0 }}>
                            Parcela {parcela.numero} de {totalParcelas}
                          </h3>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <span
                              className={`status ${tomSituacaoParcela(situacaoParcela)}`}
                            >
                              {rotuloSituacaoParcela(situacaoParcela)}
                            </span>
                            <span className="tag">{brl(Number(parcela.valor ?? 0))}</span>
                            <span className="tag tag--cinza">
                              Vence em {dataCurta(parcela.vencimento)}
                            </span>
                          </div>
                        </div>

                        {paga ? (
                          <p style={{ margin: 0 }}>
                            <strong>Parcela paga.</strong>{' '}
                            {parcela.pagoEm ? `Em ${dataHora(parcela.pagoEm)}.` : ''}{' '}
                            {comprovanteParcela ? (
                              <>
                                Comprovante: {comprovanteParcela.titulo} —{' '}
                                <Link href={`/area/filiacao/arquivo/${comprovanteParcela.id}`}>
                                  abrir
                                </Link>
                                .
                              </>
                            ) : null}
                          </p>
                        ) : (
                          <details open={aberta}>
                            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                              {aberta ? 'Pagar esta parcela' : 'Abrir opções de pagamento'}
                            </summary>
                            <div style={{ display: 'grid', gap: 16, marginTop: 12 }}>
                              {pix ? (
                                <>
                                  <div
                                    style={{
                                      alignItems: 'center',
                                      display: 'flex',
                                      flexWrap: 'wrap',
                                      gap: 24,
                                    }}
                                  >
                                    <QrPix codigo={pix} tamanho={230} />
                                    <div
                                      style={{
                                        display: 'grid',
                                        flex: '1 1 260px',
                                        gap: 10,
                                      }}
                                    >
                                      <p
                                        className="pagamento__rotulo"
                                        style={{ margin: 0 }}
                                      >
                                        Pix Copia e Cola
                                      </p>
                                      <span
                                        style={{
                                          wordBreak: 'break-all',
                                          fontSize: 13,
                                        }}
                                      >
                                        {pix}
                                      </span>
                                      <BotaoCopiar texto={pix} rotulo="Copiar Pix" />
                                      {config.pixTitular?.trim() ? (
                                        <p
                                          className="pagamento__titular"
                                          style={{ margin: 0 }}
                                        >
                                          Titular: {config.pixTitular.trim()}
                                        </p>
                                      ) : null}
                                    </div>
                                  </div>
                                  <p
                                    className="muted"
                                    style={{ margin: 0, fontSize: 14 }}
                                  >
                                    Escaneie o QR ou copie o código no app do banco.
                                    Depois envie o comprovante desta parcela. A
                                    secretaria confere e marca a parcela como paga.
                                  </p>
                                </>
                              ) : (
                                <div
                                  className="alerta alerta--erro"
                                  role="note"
                                  style={{ margin: 0 }}
                                >
                                  O Pix desta parcela ainda não está configurado. Fale com
                                  a federação pelo canal de contato.
                                </div>
                              )}

                              {comprovanteParcela ? (
                                <div
                                  className="alerta alerta--ok"
                                  role="status"
                                  style={{ margin: 0 }}
                                >
                                  <strong>Comprovante enviado.</strong>{' '}
                                  {comprovanteParcela.titulo} —{' '}
                                  {comprovanteParcela.createdAt
                                    ? dataHora(comprovanteParcela.createdAt)
                                    : ''}.{' '}
                                  <Link
                                    href={`/area/filiacao/arquivo/${comprovanteParcela.id}`}
                                  >
                                    Abrir comprovante
                                  </Link>
                                  . A secretaria ainda vai conferir o pagamento.
                                </div>
                              ) : null}

                              <div>
                                <h4 style={{ fontSize: 16, margin: '0 0 10px' }}>
                                  {comprovanteParcela
                                    ? 'Enviar outro comprovante'
                                    : 'Enviar comprovante'}
                                </h4>
                                <FormularioAcao
                                  acao={enviarComprovanteFiliacaoAction}
                                  rotulo="Enviar comprovante"
                                >
                                  <input
                                    type="hidden"
                                    name="filiacaoId"
                                    value={filiacao.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="parcelaId"
                                    value={parcela.id}
                                  />
                                  <div className="field">
                                    <label htmlFor={`arquivo-${parcela.id}`}>
                                      Comprovante (PDF, JPG ou PNG) *
                                    </label>
                                    <input
                                      id={`arquivo-${parcela.id}`}
                                      name="arquivo"
                                      type="file"
                                      className="input"
                                      accept="application/pdf,image/jpeg,image/png"
                                      required
                                    />
                                    <small className="muted">
                                      {config.textoComprovante}
                                    </small>
                                  </div>
                                </FormularioAcao>
                              </div>
                            </div>
                          </details>
                        )}
                      </article>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        </section>

        {filiacao.historico?.length ? (
          <section aria-labelledby="historico-filiacao">
            <h2 id="historico-filiacao" className="eyebrow">
              Histórico
            </h2>
            <div className="card card--pad" style={{ marginTop: 12 }}>
              <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
                {filiacao.historico.map((h) => (
                  <li key={h.id ?? `${h.campo}-${h.em}`}>
                    <strong>
                      {h.campo === 'status'
                        ? rotuloStatusFiliacao(h.para)
                        : rotuloPagamentoFiliacao(h.para)}
                    </strong>
                    {h.motivo ? ` — ${h.motivo}` : ''}
                    {h.em ? ` · ${dataHora(h.em)}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        <div>
          <Link href="/area/filiacao" className="btn btn--contorno">
            Voltar para minhas filiações
          </Link>
        </div>
      </div>
    </>
  )
}
