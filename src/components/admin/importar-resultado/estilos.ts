/** Cores e estilos inline compartilhados pela tela de importação. */

export const CORES = {
  alerta: '#b45309',
  borda: 'var(--theme-elevation-150)',
  fundo: 'var(--theme-elevation-50)',
  fraco: 'var(--theme-elevation-500)',
  texto: 'var(--theme-elevation-800)',
}

export const estilos = {
  botao: {
    alignItems: 'center',
    background: 'var(--theme-elevation-800)',
    border: 0,
    borderRadius: 4,
    color: 'var(--theme-elevation-0)',
    cursor: 'pointer',
    display: 'inline-flex',
    fontSize: 13,
    fontWeight: 600,
    gap: 8,
    height: 38,
    padding: '0 18px',
  } as const,
  botaoSecundario: {
    alignItems: 'center',
    background: 'transparent',
    border: '1px solid var(--theme-elevation-250)',
    borderRadius: 4,
    color: 'var(--theme-elevation-800)',
    cursor: 'pointer',
    display: 'inline-flex',
    fontSize: 13,
    fontWeight: 600,
    gap: 8,
    height: 38,
    padding: '0 14px',
  } as const,
  campo: {
    background: 'var(--theme-elevation-0)',
    border: '1px solid var(--theme-elevation-200)',
    borderRadius: 4,
    color: 'var(--theme-elevation-800)',
    fontSize: 13,
    height: 36,
    padding: '0 10px',
    width: '100%',
  } as const,
  rotulo: { display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 5 } as const,
  cartao: {
    background: 'var(--theme-elevation-0)',
    border: '1px solid var(--theme-elevation-150)',
    borderRadius: 8,
    padding: 20,
  } as const,
}
