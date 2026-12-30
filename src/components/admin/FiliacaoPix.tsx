'use client'

import { useFormFields } from '@payloadcms/ui'
import { useState } from 'react'
import { QrPix } from '@/components/filiacao/QrPix'

/** Campo do painel que mostra o QR e o Copia e Cola da filiação. */
export function FiliacaoPix() {
  const codigo = useFormFields(([fields]) => fields.pixCopiaECola?.value) as string | undefined
  const [copiado, setCopiado] = useState(false)

  if (!codigo) {
    return (
      <div style={{ color: '#666', fontSize: 13 }}>
        O QR Pix aparece aqui quando a parcela está pendente e a chave Pix está
        configurada em Filiação › Configurações de filiação.
      </div>
    )
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo)
      setCopiado(true)
      window.setTimeout(() => setCopiado(false), 2500)
    } catch {
      // O texto abaixo pode ser selecionado manualmente.
    }
  }

  return (
    <div style={{ display: 'grid', gap: 12, maxWidth: 520 }}>
      <QrPix codigo={codigo} tamanho={260} />
      <button type="button" onClick={copiar} style={{ justifySelf: 'start' }}>
        {copiado ? 'Pix copiado!' : 'Copiar Pix'}
      </button>
      <textarea
        readOnly
        value={codigo}
        rows={3}
        style={{ fontFamily: 'monospace', fontSize: 12, width: '100%' }}
        aria-label="Pix Copia e Cola"
      />
    </div>
  )
}
