'use client'

import { useState } from 'react'
import { Icon } from './Icon'
import { eventoGA } from '@/lib/analytics/ga'
import { rastreia } from '@/lib/ndovu/client'

export type PerfilFiliacao = {
  nome: string
  tipo?: 'atleta' | 'atleta-social' | 'arbitro' | 'clube' | 'tecnico' | null
  descricao?: string | null
  /** Só vem preenchido quando a tabela de valores está publicada. */
  preco?: string | null
  documentos: string[]
  formulario?: { url: string; titulo: string } | null
}

const ctaDoPerfil = (
  perfil: PerfilFiliacao,
  filiacaoAberta: boolean,
): { destino: string; href: string; rotulo: string } => {
  if (perfil.tipo === 'clube') {
    return {
      destino: 'contato',
      href: `/contato?assunto=filiacao&perfil=${encodeURIComponent(perfil.nome)}`,
      rotulo: 'Falar com a secretaria',
    }
  }

  if (!filiacaoAberta) {
    return {
      destino: 'area_filiado',
      href: '/area/filiacao',
      rotulo: 'Ver filiação na área do filiado',
    }
  }

  return {
    destino: 'area_filiado',
    href: perfil.tipo ? `/area/filiacao/solicitar?tipo=${perfil.tipo}` : '/area/filiacao',
    rotulo: `Solicitar filiação de ${perfil.nome}`,
  }
}

export function FiliacaoPerfis({
  filiacaoAberta = false,
  inicial = 0,
  perfis,
}: {
  filiacaoAberta?: boolean
  inicial?: number
  perfis: PerfilFiliacao[]
}) {
  const [sel, setSel] = useState(Math.min(Math.max(inicial, 0), perfis.length - 1))
  const atual = perfis[sel]
  if (!atual) return null

  const cta = ctaDoPerfil(atual, filiacaoAberta)

  return (
    <>
      <div className="filiacao-perfis">
        <h2 className="eyebrow" style={{ marginBottom: 18 }}>
          1 · Qual é o seu perfil?
        </h2>
        <div role="group" aria-label="Perfil de filiação" className="perfis">
          {perfis.map((p, i) => (
            <button
              key={p.nome}
              type="button"
              className="perfil"
              aria-pressed={i === sel}
              aria-controls="docs-perfil"
              onClick={() => {
                setSel(i)
                // O funil de filiação começa aqui: qual perfil a pessoa quis ver é
                // o que separa "chegou na página" de "escolheu um caminho".
                rastreia.acao('perfil_filiacao_selecionado', {
                  feature: 'filiacao',
                  metadados: { perfil: p.nome, indice: i, repetido: i === sel },
                })
              }}
            >
              <strong>{p.nome}</strong>
              {p.descricao ? <span>{p.descricao}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div id="docs-perfil" className="docs-box" aria-live="polite">
        <h2 className="eyebrow">2 · Documentos para {atual.nome}</h2>
        {atual.documentos.length ? (
          atual.documentos.map((d) => (
            <div key={d} className="check-item">
              <i aria-hidden="true">
                <Icon name="check" size={16} strokeWidth={2.6} />
              </i>
              <span>{d}</span>
            </div>
          ))
        ) : (
          <p className="muted">A lista de documentos será publicada em breve.</p>
        )}
        {atual.formulario ? (
          <a href={atual.formulario.url} className="link-seta" target="_blank" rel="noopener">
            <Icon name="download" size={16} />
            {atual.formulario.titulo}
          </a>
        ) : null}
        <div className="anuidade">
          <div>
            <small>Valor</small>
            <strong>{atual.preco ?? 'Consulte a federação'}</strong>
          </div>
          <a
            href={cta.href}
            className="btn btn--vermelho"
            data-ndovu-manual
            onClick={() => {
              rastreia.acao('filiacao_iniciada', {
                feature: 'filiacao',
                metadados: {
                  perfil: atual.nome,
                  destino: cta.destino,
                  temFormulario: Boolean(atual.formulario),
                },
              })
              eventoGA('filiacao_iniciada', {
                perfil: atual.nome,
                destino: cta.destino,
              })
            }}
          >
            {cta.rotulo}
          </a>
        </div>
      </div>
    </>
  )
}
