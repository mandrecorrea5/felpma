'use client'

import { useFormFields } from '@payloadcms/ui'
import { rotuloSituacaoParcela, situacaoDaParcela } from '@/lib/filiacao/estado'

/** Situação calculada da parcela (paga, pendente ou vencida), no painel. */
export function ParcelaSituacao() {
  const status = useFormFields(([fields]) => fields.status?.value) as string | undefined
  const vencimento = useFormFields(([fields]) => fields.vencimento?.value) as
    | string
    | undefined

  const situacao = situacaoDaParcela({ status, vencimento })
  const cor =
    situacao === 'paga'
      ? '#1f7a3a'
      : situacao === 'vencida'
        ? '#b3261e'
        : '#1d4ed8'

  return (
    <div style={{ fontSize: 14 }}>
      <strong style={{ color: cor }}>{rotuloSituacaoParcela(situacao)}</strong>
    </div>
  )
}
