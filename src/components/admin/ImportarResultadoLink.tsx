import Link from 'next/link'
import type { Payload } from 'payload'

type Props = {
  id?: number | string
  payload?: Payload
  user?: {
    collection?: null | string
    role?: null | string
  }
}

/** Botão compacto, do tamanho dos controles do documento no painel. */
const botao = {
  alignItems: 'center',
  background: 'var(--theme-elevation-100)',
  border: '1px solid var(--theme-elevation-200)',
  borderRadius: 4,
  color: 'var(--theme-elevation-800)',
  display: 'inline-flex',
  fontSize: 13,
  fontWeight: 600,
  gap: 8,
  height: 32,
  padding: '0 12px',
  textDecoration: 'none',
} as const

/**
 * Atalho para a importação de súmula, em dois lugares:
 *
 * - no topo da lista de resultados, em destaque (o caminho principal);
 * - nos controles da edição, como botão compacto — as linhas entram naquele
 *   resultado.
 *
 * Digitar atleta por atleta num resultado de 100 pessoas não é viável: o
 * caminho normal passa a ser mandar o PDF da súmula (ou a planilha) e conferir
 * o que a aplicação leu.
 */
export function ImportarResultadoLink({ id, user }: Props) {
  if (user?.collection !== 'users' || user.role !== 'admin') return null

  if (id != null && id !== '') {
    return (
      <Link
        href={`/admin/importar-resultado?resultado=${id}`}
        style={botao}
        title="Ler o PDF ou a planilha da competição e trazer as linhas para este resultado"
      >
        <span aria-hidden="true">↑</span>
        Importar linhas
      </Link>
    )
  }

  return (
    <section
      style={{
        alignItems: 'center',
        background: 'var(--theme-elevation-50)',
        border: '1px solid var(--theme-elevation-150)',
        borderRadius: 6,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 14,
        justifyContent: 'space-between',
        marginBottom: 20,
        padding: 16,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Importar súmula</h2>
        <p style={{ color: 'var(--theme-elevation-600)', fontSize: 13, margin: 0 }}>
          Mande o PDF da súmula oficial, a planilha (.xlsx/.csv) ou cole a tabela. A aplicação lê
          nome, clube, categoria e marcas, e você só confere antes de publicar.
        </p>
      </div>

      <Link
        href="/admin/importar-resultado"
        style={{
          ...botao,
          background: 'var(--theme-elevation-800)',
          border: 0,
          color: 'var(--theme-elevation-0)',
          height: 36,
          padding: '0 16px',
          whiteSpace: 'nowrap',
        }}
      >
        <span aria-hidden="true">↑</span>
        Importar súmula
      </Link>
    </section>
  )
}
