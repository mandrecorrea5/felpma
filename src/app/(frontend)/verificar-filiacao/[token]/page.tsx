import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageHero } from '@/components/ui'
import type { Filiacao } from '@/payload-types'
import {
  rotuloCategoriaFiliacao,
  rotuloTipoFiliacao,
} from '@/lib/filiacao/constantes'
import { situacaoDaFiliacao } from '@/lib/filiacao/estado'
import { idDoTokenVerificacao, tokenVerificacaoConfere } from '@/lib/filiacao/verificacao'
import { dataCurta } from '@/lib/format'
import { getPayloadClient } from '@/lib/payload'

export const metadata: Metadata = {
  title: 'Verificação de carteirinha',
  robots: { index: false, follow: false },
}
export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ token: string }> }

/**
 * Página pública de verificação da carteirinha.
 *
 * A URL só vale com a assinatura HMAC gerada no servidor; o QR não permite
 * enumerar filiações. Para uma filiação ativa, mostra apenas os dados que estão
 * no cartão (nome, registro, tipo/categoria, temporada, validade e clube).
 * CPF, nascimento, endereço e e-mail nunca aparecem aqui.
 */
export default async function VerificarCarteirinhaPage({ params }: Props) {
  const { token } = await params
  const filiacaoId = idDoTokenVerificacao(token)
  if (!filiacaoId) notFound()

  const payload = await getPayloadClient()
  let filiacao: Filiacao | null = null
  try {
    filiacao = await payload.findByID({
      collection: 'filiacoes',
      id: filiacaoId,
      depth: 2,
      overrideAccess: true,
    })
  } catch {
    filiacao = null
  }

  if (!filiacao || !tokenVerificacaoConfere(filiacao, token)) notFound()

  const situacao = situacaoDaFiliacao(filiacao)
  const ativa = situacao === 'ativa' && Boolean(filiacao.numeroRegistro)
  const pessoa = typeof filiacao.pessoa === 'object' ? filiacao.pessoa : null
  const clube =
    typeof filiacao.clubeVinculado === 'object' ? filiacao.clubeVinculado : null
  const categoria =
    filiacao.tipo === 'atleta'
      ? rotuloCategoriaFiliacao(filiacao.categoria) || null
      : null

  return (
    <>
      <PageHero
        titulo="Verificação de carteirinha"
        intro="Confira se a carteira apresentada corresponde a uma filiação ativa da FELPMA."
        crumbs={[{ label: 'Verificar carteirinha' }]}
      />

      <div className="container section" style={{ display: 'grid', gap: 24, maxWidth: 720 }}>
        {ativa && pessoa ? (
          <div className="card card--pad" style={{ display: 'grid', gap: 20 }}>
            <div
              style={{
                alignItems: 'center',
                display: 'flex',
                flexWrap: 'wrap',
                gap: 12,
                justifyContent: 'space-between',
              }}
            >
              <div style={{ alignItems: 'center', display: 'flex', gap: 12 }}>
                <span
                  style={{
                    background: '#fff',
                    borderRadius: 10,
                    boxShadow: '0 1px 4px rgba(20,20,26,.12)',
                    display: 'grid',
                    height: 44,
                    placeItems: 'center',
                    width: 38,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/email/logo-felpma.png"
                    alt="FELPMA"
                    width={28}
                    height={33}
                    style={{ objectFit: 'contain' }}
                  />
                </span>
                <div>
                  <strong style={{ display: 'block' }}>FELPMA</strong>
                  <span className="muted" style={{ fontSize: 13 }}>
                    Federação de Levantamento de Pesos do Maranhão
                  </span>
                </div>
              </div>
              <span className="status status--green">Vínculo ativo</span>
            </div>

            <div>
              <p className="eyebrow" style={{ margin: 0 }}>
                Carteira autêntica
              </p>
              <h2 style={{ fontSize: 28, lineHeight: 1.1, margin: '6px 0 0' }}>
                {pessoa.nome}
              </h2>
            </div>

            <dl className="info-list">
              <div>
                <dt>Registro</dt>
                <dd>
                  <strong>{filiacao.numeroRegistro}</strong>
                </dd>
              </div>
              <div>
                <dt>Tipo</dt>
                <dd>{rotuloTipoFiliacao(filiacao.tipo)}</dd>
              </div>
              {categoria ? (
                <div>
                  <dt>Categoria</dt>
                  <dd>{categoria}</dd>
                </div>
              ) : null}
              <div>
                <dt>Temporada</dt>
                <dd>{filiacao.temporada}</dd>
              </div>
              <div>
                <dt>Validade</dt>
                <dd>
                  {dataCurta(filiacao.validaDe)} a {dataCurta(filiacao.validaAte)}
                </dd>
              </div>
              {clube ? (
                <div>
                  <dt>Clube / CT</dt>
                  <dd>{clube.nome}</dd>
                </div>
              ) : null}
            </dl>

            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              Esta página confirma o vínculo ativo com a FELPMA. Por privacidade, não são
              exibidos CPF, data de nascimento, endereço ou e-mail.
            </p>
          </div>
        ) : (
          <div className="alerta alerta--erro" role="note">
            <strong>Não foi possível confirmar uma filiação ativa.</strong>{' '}
            {situacao === 'vencida'
              ? 'A validade deste vínculo terminou. Peça ao titular para renovar a filiação.'
              : 'Este vínculo não está ativo no momento. Fale com a secretaria da FELPMA.'}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/filiacao" className="btn btn--contorno">
            Sobre a filiação
          </Link>
          <Link href="/" className="btn btn--contorno">
            Site da FELPMA
          </Link>
        </div>
      </div>
    </>
  )
}
