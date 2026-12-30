'use client'

import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

/**
 * QR Code de um BR Code Pix.
 *
 * O SVG é gerado no navegador a partir do Copia e Cola; nada é enviado a um
 * serviço externo. O contêiner define o tamanho e o SVG se adapta.
 */
export function QrPix({
  codigo,
  rotulo = 'QR Code Pix',
  tamanho = 240,
}: {
  codigo: string
  rotulo?: string
  tamanho?: number
}) {
  const svg = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(codigo)
    qr.make()
    return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true })
  }, [codigo])

  return (
    <div
      className="qr-pix"
      role="img"
      aria-label={rotulo}
      style={{ background: '#fff', lineHeight: 0, maxWidth: '100%', width: tamanho }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
