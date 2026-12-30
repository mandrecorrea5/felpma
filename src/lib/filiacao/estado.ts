import type { SituacaoFiliacao, StatusFiliacao } from './constantes'
import { SITUACOES_FILIACAO } from './constantes'

/**
 * Situação exibida: o status administrativo + o vencimento calculado.
 *
 * `vencida` não é digitada: é o que aparece quando a filiação está `ativa` e a
 * data de validade já passou. Assim ninguém precisa rodar um cron para marcar
 * todo mundo no dia seguinte ao vencimento.
 */
export const situacaoDaFiliacao = (
  filiacao: { status?: null | string; validaAte?: null | string },
  hoje = new Date(),
): SituacaoFiliacao => {
  const status = (filiacao.status ?? 'solicitada') as StatusFiliacao
  if (status !== 'ativa') return status

  if (filiacao.validaAte) {
    const fim = new Date(filiacao.validaAte)
    if (!Number.isNaN(fim.getTime())) {
      const limite = new Date(fim)
      // Vence no fim do dia de `validaAte`, não no começo.
      limite.setHours(23, 59, 59, 999)
      if (limite.getTime() < hoje.getTime()) return 'vencida'
    }
  }

  return 'ativa'
}

export const rotuloSituacao = (situacao: null | string | undefined): string =>
  SITUACOES_FILIACAO.find((s) => s.value === situacao)?.label ?? situacao ?? ''

export const tomSituacao = (situacao: null | string | undefined): string => {
  switch (situacao) {
    case 'ativa':
      return 'status--green'
    case 'vencida':
      return 'status--red'
    case 'solicitada':
    case 'em-analise':
      return 'status--blue'
    case 'suspensa':
      return 'status--red'
    case 'cancelada':
    case 'rejeitada':
      return 'status--gray'
    default:
      return 'status--gray'
  }
}

export type SituacaoParcela = 'paga' | 'pendente' | 'vencida'

/**
 * Situação de uma parcela: paga, pendente ou vencida (pendente com o
 * vencimento já passado). Vencida não é gravada — é calculada pela data.
 */
export const situacaoDaParcela = (
  parcela: { status?: null | string; vencimento?: null | string },
  hoje = new Date(),
): SituacaoParcela => {
  if (parcela.status === 'pago') return 'paga'
  if (parcela.vencimento) {
    const fim = new Date(parcela.vencimento)
    if (!Number.isNaN(fim.getTime())) {
      fim.setHours(23, 59, 59, 999)
      if (fim.getTime() < hoje.getTime()) return 'vencida'
    }
  }
  return 'pendente'
}

export const rotuloSituacaoParcela = (situacao: null | string | undefined): string => {
  switch (situacao) {
    case 'paga':
      return 'Paga'
    case 'vencida':
      return 'Vencida'
    case 'pendente':
      return 'Pendente'
    default:
      return situacao ?? ''
  }
}

export const tomSituacaoParcela = (situacao: null | string | undefined): string => {
  switch (situacao) {
    case 'paga':
      return 'status--green'
    case 'vencida':
      return 'status--red'
    default:
      return 'status--blue'
  }
}
