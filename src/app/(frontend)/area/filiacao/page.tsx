import type { Metadata } from 'next'
import Link from 'next/link'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { menorDeIdade } from '@/lib/filiacao/categoria'
import {
  filiacoesDaConta,
  getConfigFiliacao,
  parcelasPorFiliacao,
  pessoasFiliaveisDaConta,
  type PessoaComFiliacoes,
} from '@/lib/filiacao/consultas'
import {
  rotuloCategoriaFiliacao,
  rotuloPagamentoFiliacao,
  rotuloTipoFiliacao,
} from '@/lib/filiacao/constantes'
import {
  rotuloSituacao,
  situacaoDaFiliacao,
  tomSituacao,
} from '@/lib/filiacao/estado'
import { idDoRelacionamento } from '@/lib/filiacao/pessoas'
import { dataCurta } from '@/lib/format'
import type { Filiacao, ParcelaFiliacao } from '@/payload-types'

export const metadata: Metadata = {
  title: 'Filiação',
  robots: { index: false },
}
export const dynamic = 'force-dynamic'

const brl = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export default async function FiliacaoPage() {
  const atleta = await exigirAtleta('/area/filiacao')
  const config = await getConfigFiliacao()
  const temporada = Number(config.temporadaAtual ?? new Date().getFullYear())
  const pessoas = await pessoasFiliaveisDaConta(atleta)
  const filiacoes = await filiacoesDaConta(atleta)
  const parcelasDaConta = await parcelasPorFiliacao(filiacoes.map((filiacao) => filiacao.id))
  const contaMenor = menorDeIdade(atleta.dataNascimento)

  const porPessoa = new Map<number, Filiacao[]>()
  for (const filiacao of filiacoes) {
    const pessoaId = idDoRelacionamento(filiacao.pessoa)
    if (!pessoaId) continue
    const lista = porPessoa.get(pessoaId) ?? []
    lista.push(filiacao)
    porPessoa.set(pessoaId, lista)
  }

  return (
    <>
      <PageHero
        titulo={`Filiação ${temporada}`}
        intro="Acompanhe a filiação do titular e dos dependentes, pague o Pix e envie o comprovante."
        crumbs={[
          { href: '/area', label: 'Área do atleta' },
          { label: 'Filiação' },
        ]}
      >
        <div className="comp-card__tags">
          {config.filiacaoAberta ? (
            <span className="tag">Solicitações abertas</span>
          ) : (
            <span className="tag tag--cinza">Solicitações fechadas</span>
          )}
          {config.publicarValores ? (
            <span className="tag tag--cinza">Valores publicados</span>
          ) : null}
        </div>
      </PageHero>

      <div className="container section" style={{ display: 'grid', gap: 32, maxWidth: 860 }}>
        {!config.filiacaoAberta ? (
          <div className="alerta alerta--ok" role="note">
            <strong>As solicitações de filiação de {temporada} ainda não estão abertas.</strong>{' '}
            Você pode acompanhar as filiações já existentes. Quando a federação abrir, os botões de
            solicitação aparecem aqui.
          </div>
        ) : null}

        {pessoas.map((pessoa) => {
          const minhas = pessoa.pessoaId ? (porPessoa.get(pessoa.pessoaId) ?? []) : []
          const tipos = new Set(
            minhas
              .filter((filiacao) => Number(filiacao.temporada) === temporada)
              .map((filiacao) => filiacao.tipo),
          )

          return (
            <section
              key={`${pessoa.dependente ? 'dependente' : 'conta'}-${pessoa.id}`}
              aria-labelledby={`pessoa-${pessoa.id}`}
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
                <div>
                  <h2 id={`pessoa-${pessoa.id}`} style={{ fontSize: 20, margin: 0 }}>
                    {pessoa.nome}
                  </h2>
                  <p className="muted" style={{ fontSize: 14, margin: '4px 0 0' }}>
                    {pessoa.dependente ? 'Dependente menor' : 'Titular da conta'}
                  </p>
                </div>
                {pessoa.dependente ? (
                  <Link href="/area/dependentes" className="btn btn--sm btn--contorno">
                    Editar dependente
                  </Link>
                ) : null}
              </div>

              {minhas.length === 0 ? (
                <div className="card card--pad" style={{ marginTop: 12 }}>
                  <p style={{ margin: 0 }}>
                    Nenhuma filiação registrada para {pessoa.nome}.
                  </p>
                  <div style={{ marginTop: 14 }}>
                    <Acoes
                      aberta={Boolean(config.filiacaoAberta)}
                      contaMenor={contaMenor}
                      pessoa={pessoa}
                      tipos={tipos}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                    {minhas.map((filiacao) => (
                      <CardFiliacao
                        key={filiacao.id}
                        filiacao={filiacao}
                        parcelas={parcelasDaConta.get(filiacao.id) ?? []}
                      />
                    ))}
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <Acoes
                      aberta={Boolean(config.filiacaoAberta)}
                      contaMenor={contaMenor}
                      pessoa={pessoa}
                      tipos={tipos}
                    />
                  </div>
                </>
              )}
            </section>
          )
        })}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/area/dependentes" className="btn btn--contorno">
            Gerenciar dependentes
          </Link>
          <Link href="/area" className="btn btn--contorno">
            Voltar para a área
          </Link>
        </div>
      </div>
    </>
  )
}

function CardFiliacao({
  filiacao,
  parcelas,
}: {
  filiacao: Filiacao
  parcelas: ParcelaFiliacao[]
}) {
  const situacao = situacaoDaFiliacao(filiacao)
  const valor = Number(filiacao.valor ?? 0)
  const pagamentoPendente = filiacao.pagamento === 'pendente' && valor > 0
  const totalParcelas = parcelas.length
  const parcelasPagas = parcelas.filter((parcela) => parcela.status === 'pago').length
  const proximaParcela = parcelas.find((parcela) => parcela.status !== 'pago')
  const temComprovante =
    parcelas.some((parcela) => Boolean(parcela.comprovante)) || Boolean(filiacao.comprovante)

  return (
    <article className="card card--pad">
      <div
        style={{
          alignItems: 'baseline',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          justifyContent: 'space-between',
        }}
      >
        <div>
          <h3 style={{ fontSize: 17, margin: 0 }}>
            {rotuloTipoFiliacao(filiacao.tipo)} · {filiacao.temporada}
          </h3>
          <p className="muted" style={{ fontSize: 14, margin: '4px 0 0' }}>
            {filiacao.tipo === 'atleta' && filiacao.categoria
              ? `${rotuloCategoriaFiliacao(filiacao.categoria)} · `
              : ''}
            {filiacao.numeroRegistro ? `Registro ${filiacao.numeroRegistro} · ` : ''}
            válida até {dataCurta(filiacao.validaAte)}
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <span className={`status ${tomSituacao(situacao)}`}>{rotuloSituacao(situacao)}</span>
          <span className="tag tag--cinza">{rotuloPagamentoFiliacao(filiacao.pagamento)}</span>
          {totalParcelas > 0 ? (
            <span className="tag tag--cinza">
              Parcelas: {parcelasPagas}/{totalParcelas}
            </span>
          ) : null}
          <span className={valor > 0 ? 'tag' : 'tag tag--cinza'}>
            {valor > 0 ? brl(valor) : 'Sem custo'}
          </span>
        </div>
      </div>

      {proximaParcela && pagamentoPendente ? (
        <p className="muted" style={{ fontSize: 14, margin: '10px 0 0' }}>
          Próxima parcela: {proximaParcela.numero} de {totalParcelas} ·{' '}
          {brl(Number(proximaParcela.valor ?? 0))} · vence em {dataCurta(proximaParcela.vencimento)}
        </p>
      ) : null}

      {filiacao.status === 'rejeitada' && filiacao.motivoRejeicao ? (
        <p style={{ color: 'var(--vermelho-escuro)', fontSize: 14, margin: '10px 0 0' }}>
          {filiacao.motivoRejeicao}
        </p>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
        <Link href={`/area/filiacao/${filiacao.id}`} className="btn btn--sm btn--contorno">
          Ver detalhes
        </Link>
        {pagamentoPendente ? (
          <Link href={`/area/filiacao/${filiacao.id}`} className="btn btn--sm btn--azul">
            {temComprovante ? 'Acompanhar pagamento' : 'Pagar com Pix'}
          </Link>
        ) : null}
      </div>
    </article>
  )
}

function Acoes({
  aberta,
  contaMenor,
  pessoa,
  tipos,
}: {
  aberta: boolean
  contaMenor: boolean
  pessoa: PessoaComFiliacoes
  tipos: Set<string>
}) {
  if (!aberta) return null

  const temAtleta = tipos.has('atleta') || tipos.has('atleta-social')

  if (pessoa.dependente) {
    if (!pessoa.cpf) {
      return (
        <p className="muted" style={{ fontSize: 14, margin: 0 }}>
          Informe o CPF do menor em{' '}
          <Link href="/area/dependentes">Dependentes</Link> para poder solicitar a filiação.
        </p>
      )
    }

    const botoes: { href: string; label: string }[] = []
    if (!temAtleta) {
      botoes.push({
        href: `/area/filiacao/solicitar?tipo=atleta&dependente=${pessoa.dependenteId}`,
        label: 'Filiar este menor',
      })
      botoes.push({
        href: `/area/filiacao/solicitar?tipo=atleta-social&dependente=${pessoa.dependenteId}`,
        label: 'Filiar este menor como atleta social',
      })
    }
    if (botoes.length === 0) return null

    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {botoes.map((botao) => (
          <Link key={botao.href} href={botao.href} className="btn btn--sm btn--azul">
            {botao.label}
          </Link>
        ))}
      </div>
    )
  }

  if (contaMenor) {
    return (
      <p className="muted" style={{ fontSize: 14, margin: 0 }}>
        Menores de 18 anos são filiados por um responsável legal. Peça ao responsável para
        cadastrar você em Dependentes.
      </p>
    )
  }

  const botoes: { href: string; label: string }[] = []
  if (!temAtleta) {
    botoes.push({ href: '/area/filiacao/solicitar?tipo=atleta', label: 'Filiar como atleta' })
    botoes.push({
      href: '/area/filiacao/solicitar?tipo=atleta-social',
      label: 'Filiar como atleta social',
    })
  }
  if (!tipos.has('tecnico')) {
    botoes.push({ href: '/area/filiacao/solicitar?tipo=tecnico', label: 'Filiar como treinador' })
  }
  if (!tipos.has('arbitro')) {
    botoes.push({ href: '/area/filiacao/solicitar?tipo=arbitro', label: 'Registrar como árbitro' })
  }

  if (botoes.length === 0) return null

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
      {botoes.map((botao) => (
        <Link key={botao.href} href={botao.href} className="btn btn--sm btn--azul">
          {botao.label}
        </Link>
      ))}
    </div>
  )
}
