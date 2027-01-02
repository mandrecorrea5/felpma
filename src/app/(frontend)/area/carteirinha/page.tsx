import type { Metadata } from 'next'
import Link from 'next/link'
import { Carteirinha } from '@/components/filiacao/Carteirinha'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { dadosDaCarteirinha } from '@/lib/filiacao/carteirinha'
import { appleWalletDisponivel } from '@/lib/filiacao/wallet/apple'
import { googleWalletDisponivel } from '@/lib/filiacao/wallet/google'
import { filiacoesDaConta } from '@/lib/filiacao/consultas'
import { dataCurta } from '@/lib/format'

export const metadata: Metadata = {
  title: 'Minha carteirinha',
  robots: { index: false },
}
export const dynamic = 'force-dynamic'

export default async function CarteirinhaPage() {
  const atleta = await exigirAtleta('/area/carteirinha')
  const filiacoes = await filiacoesDaConta(atleta)
  const cartoes = filiacoes
    .map((filiacao) => ({ dados: dadosDaCarteirinha(filiacao), filiacao }))
    .filter((item) => item.dados !== null)
  const appleDisponivel = appleWalletDisponivel()
  const googleDisponivel = googleWalletDisponivel()

  return (
    <>
      <PageHero
        titulo="Minha carteirinha"
        intro="Sua carteira virtual de filiado. Mostre o QR para comprovar o vínculo ativo com a FELPMA e baixe o PDF para levar com você."
        crumbs={[
          { href: '/area', label: 'Área do atleta' },
          { label: 'Carteirinha' },
        ]}
      />

      <div className="container section" style={{ display: 'grid', gap: 32, maxWidth: 820 }}>
        {cartoes.length === 0 ? (
          <div className="alerta alerta--ok" role="note">
            <strong>Sua carteirinha ainda não está disponível.</strong> Ela é liberada quando a
            secretaria aprova a filiação e o vínculo fica Ativo. Acompanhe o andamento em{' '}
            <Link href="/area/filiacao">Minha filiação</Link>.
          </div>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              A carteirinha é pessoal e intransferível. O QR abre a verificação pública, que
              confirma nome, registro, tipo e situação da filiação — sem exibir CPF, nascimento
              ou endereço.
            </p>

            {cartoes.map(({ dados, filiacao }) => {
              if (!dados) return null
              return (
                <section
                  key={dados.id}
                  aria-labelledby={`carteirinha-${dados.id}`}
                  style={{ display: 'grid', gap: 18 }}
                >
                  <h2
                    id={`carteirinha-${dados.id}`}
                    className="eyebrow"
                    style={{ margin: 0 }}
                  >
                    {dados.dependente ? 'Dependente' : 'Titular'} · {dados.tipoRotulo}
                  </h2>

                  <Carteirinha dados={dados} />

                  <div className="card card--pad" style={{ display: 'grid', gap: 16 }}>
                    <dl className="info-list" style={{ margin: 0 }}>
                      <div>
                        <dt>Nome</dt>
                        <dd>{dados.nome}</dd>
                      </div>
                      <div>
                        <dt>Registro</dt>
                        <dd>{dados.numeroRegistro}</dd>
                      </div>
                      <div>
                        <dt>Validade</dt>
                        <dd>
                          {dataCurta(dados.validaDe)} a {dataCurta(dados.validaAte)}
                        </dd>
                      </div>
                      {dados.categoria ? (
                        <div>
                          <dt>Categoria</dt>
                          <dd>{dados.categoria}</dd>
                        </div>
                      ) : null}
                      {dados.clube ? (
                        <div>
                          <dt>Clube / CT</dt>
                          <dd>{dados.clube}</dd>
                        </div>
                      ) : null}
                      {dados.cpfMascara ? (
                        <div>
                          <dt>CPF</dt>
                          <dd>{dados.cpfMascara}</dd>
                        </div>
                      ) : null}
                      {dados.dataNascimento ? (
                        <div>
                          <dt>Data de nascimento</dt>
                          <dd>{dataCurta(dados.dataNascimento)}</dd>
                        </div>
                      ) : null}
                      {filiacao.temporada ? (
                        <div>
                          <dt>Temporada</dt>
                          <dd>{filiacao.temporada}</dd>
                        </div>
                      ) : null}
                      <div>
                        <dt>Situação</dt>
                        <dd>
                          <span className="status status--green">Ativa</span>
                        </dd>
                      </div>
                      {dados.aprovadaEm ? (
                        <div>
                          <dt>Aprovada em</dt>
                          <dd>{dataCurta(dados.aprovadaEm)}</dd>
                        </div>
                      ) : null}
                    </dl>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                      <Link
                        href={`/area/carteirinha/${dados.id}/pdf`}
                        className="btn btn--sm btn--azul"
                      >
                        Baixar PDF
                      </Link>
                      {appleDisponivel ? (
                        <a
                          href={`/area/carteirinha/${dados.id}/apple`}
                          className="btn btn--sm btn--contorno"
                        >
                          Adicionar à Apple Wallet
                        </a>
                      ) : null}
                      {googleDisponivel ? (
                        <a
                          href={`/area/carteirinha/${dados.id}/google`}
                          className="btn btn--sm btn--contorno"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Salvar no Google Wallet
                        </a>
                      ) : null}
                      <Link
                        href={dados.urlVerificacao}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--sm btn--contorno"
                      >
                        Abrir verificação
                      </Link>
                      <Link
                        href={`/area/filiacao/${dados.id}`}
                        className="btn btn--sm btn--contorno"
                      >
                        Ver filiação
                      </Link>
                    </div>
                  </div>
                </section>
              )
            })}
          </>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/area/filiacao" className="btn btn--contorno">
            Minha filiação
          </Link>
          <Link href="/area" className="btn btn--contorno">
            Voltar para a área
          </Link>
        </div>
      </div>
    </>
  )
}
