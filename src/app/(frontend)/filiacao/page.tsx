import type { Metadata } from 'next'
import { FiliacaoPerfis, type PerfilFiliacao } from '@/components/FiliacaoPerfis'
import { TabelaValoresFiliacao } from '@/components/filiacao/TabelaValoresFiliacao'
import { PageHero } from '@/components/ui'
import { slugify } from '@/fields/slug'
import { getConfigFiliacao, valoresDaTemporada } from '@/lib/filiacao/consultas'
import type { ValorFiliacao } from '@/payload-types'
import { isDocumento } from '@/lib/format'
import { getPayloadClient } from '@/lib/payload'

export const metadata: Metadata = {
  title: 'Filiação e renovação',
  description:
    'Filiação de atletas (regular e social), treinadores, árbitros e clubes: documentos necessários, valores e como funciona.',
}

type Props = { searchParams: Promise<{ perfil?: string }> }

type TipoPerfil = 'atleta' | 'atleta-social' | 'arbitro' | 'clube' | 'tecnico'

const brl = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const inferirTipo = (nome: string): TipoPerfil | null => {
  const n = slugify(nome)
  if (n.includes('social')) return 'atleta-social'
  if (n.includes('atlet')) return 'atleta'
  if (n.includes('tecn') || n.includes('treinador')) return 'tecnico'
  if (n.includes('arbitr')) return 'arbitro'
  if (n.includes('clube') || n === 'ct' || n.includes('entidade')) return 'clube'
  return null
}

/** Preço resumido do perfil. Só é exibido quando a tabela está publicada. */
const precoDoTipo = (
  tipo: null | TipoPerfil,
  valores: ValorFiliacao[],
  publicar: boolean,
): null | string => {
  if (!publicar || !tipo) return null
  if (tipo === 'arbitro') return 'Sem custo'

  const doTipo = valores.filter((v) => v.tipo === tipo)
  if (doTipo.length === 0) return null

  if (tipo === 'atleta') {
    const menores = doTipo
      .map((v) => Number(v.valor))
      .filter((v) => Number.isFinite(v))
    if (menores.length === 0) return null
    const minimo = Math.min(...menores)
    const variado = new Set(menores).size > 1
    return variado ? `A partir de ${brl(minimo)}` : brl(minimo)
  }

  const valor = Number(doTipo[0]?.valor ?? 0)
  if (tipo === 'atleta-social' && valor <= 0) return 'Sem custo'
  return brl(valor)
}

export default async function FiliacaoPage({ searchParams }: Props) {
  const { perfil } = await searchParams
  const payload = await getPayloadClient()
  const f = await payload.findGlobal({ slug: 'filiacao', depth: 1 })
  const config = await getConfigFiliacao()
  const publicarValores = Boolean(config.publicarValores)
  const temporada = Number(config.temporadaAtual ?? new Date().getFullYear())
  const valores = publicarValores ? await valoresDaTemporada(temporada) : []

  const perfis: PerfilFiliacao[] = (f.perfis ?? []).map((p) => {
    const tipo = (p.tipo as null | TipoPerfil | undefined) ?? inferirTipo(p.nome)
    return {
      nome: p.nome,
      tipo,
      descricao: p.descricao,
      preco: precoDoTipo(tipo, valores, publicarValores),
      documentos: (p.documentos ?? []).map((d) => d.item),
      formulario:
        isDocumento(p.formulario) && p.formulario.url
          ? { url: p.formulario.url, titulo: p.formulario.titulo }
          : null,
    }
  })

  // ?perfil= aceita índice (links da home), tipo ("clube") ou nome.
  let inicial = 0
  if (perfil) {
    const n = Number(perfil)
    if (Number.isInteger(n)) {
      inicial = n
    } else {
      const alvo = slugify(perfil)
      const idx = perfis.findIndex(
        (p) => p.tipo === alvo || slugify(p.nome).startsWith(alvo),
      )
      inicial = Math.max(0, idx)
    }
  }

  const passos = f.passos ?? []

  return (
    <>
      <PageHero
        titulo="Filiação e renovação"
        intro={f.introducao}
        crumbs={[{ label: 'Filiação' }]}
      />

      {publicarValores && valores.length > 0 ? (
        <TabelaValoresFiliacao temporada={temporada} valores={valores} />
      ) : null}

      {perfis.length ? (
        <FiliacaoWrapper
          filiacaoAberta={Boolean(config.filiacaoAberta)}
          perfis={perfis}
          inicial={inicial}
          passos={passos}
          linkRenovacao={f.linkRenovacao}
        />
      ) : (
        <div className="container section">
          <p className="muted">As informações de filiação serão publicadas em breve.</p>
        </div>
      )}

      {f.faq?.length ? (
        <section
          className="container"
          style={{ paddingTop: 8, paddingBottom: 72 }}
          aria-labelledby="faq"
        >
          <h2 id="faq" style={{ fontWeight: 900, fontSize: 28, marginBottom: 16 }}>
            Dúvidas frequentes
          </h2>
          <div className="faq">
            {f.faq.map((q) => (
              <details key={q.id ?? q.pergunta}>
                <summary>{q.pergunta}</summary>
                <p>{q.resposta}</p>
              </details>
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}

/** Perfis (client) + coluna "Como funciona" lado a lado, como no design. */
function FiliacaoWrapper({
  filiacaoAberta,
  perfis,
  inicial,
  passos,
  linkRenovacao,
}: {
  filiacaoAberta: boolean
  perfis: PerfilFiliacao[]
  inicial: number
  passos: { titulo: string; texto?: string | null; id?: string | null }[]
  linkRenovacao?: string | null
}) {
  return (
    <div className="container filiacao-grid">
      <FiliacaoPerfis
        filiacaoAberta={filiacaoAberta}
        perfis={perfis}
        inicial={inicial}
      />
      {passos.length ? (
        <aside className="passos" aria-labelledby="como">
          <h2 id="como">Como funciona</h2>
          <ol>
            {passos.map((p) => (
              <li key={p.id ?? p.titulo}>
                <div>
                  <strong>{p.titulo}</strong>
                  {p.texto ? <span>{p.texto}</span> : null}
                </div>
              </li>
            ))}
          </ol>
          <a href={linkRenovacao || '/area/filiacao'} className="btn btn--fantasma">
            {linkRenovacao ? 'Já sou filiado — renovar' : 'Já sou filiado — acessar a área'}
          </a>
        </aside>
      ) : null}
    </div>
  )
}
