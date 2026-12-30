'use client'

import { useFormFields } from '@payloadcms/ui'
import { rotuloSituacao, situacaoDaFiliacao } from '@/lib/filiacao/estado'

/** Situação calculada da filiação (status + vencimento), exibida no painel. */
export function FiliacaoSituacao() {
  const status = useFormFields(([fields]) => fields.status?.value) as string | undefined
  const validaAte = useFormFields(([fields]) => fields.validaAte?.value) as string | undefined

  const situacao = situacaoDaFiliacao({ status, validaAte })
  const cor =
    situacao === 'ativa'
      ? '#1f7a3a'
      : situacao === 'vencida' || situacao === 'suspensa'
        ? '#b3261e'
        : situacao === 'solicitada' || situacao === 'em-analise'
          ? '#1d4ed8'
          : '#555'

  return (
    <div style={{ fontSize: 14 }}>
      <strong style={{ color: cor }}>{rotuloSituacao(situacao)}</strong>
    </div>
  )
}
