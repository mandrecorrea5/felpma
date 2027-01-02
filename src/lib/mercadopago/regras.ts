import type { Competicao, FormularioInscricao, Inscricao } from '@/payload-types'
import {
  comprovanteFoiDispensado,
  eventoCobraInscricao,
  statusTemPendenciaDeComprovante,
} from '@/lib/inscricoes/comprovante-regra'

/**
 * Regras puras de quando o botão "Pagar com Mercado Pago" aparece.
 *
 * Inscrição: só com taxa única. Quando a taxa varia por modalidade (formulário
 * com o campo `situacao`), o `valorInscricao` é apenas referência e cobrar esse
 * valor seria errado — nesses eventos fica o Pix manual + comprovante.
 */
export const taxaVariaPorModalidade = (
  evento: Pick<Competicao, 'valorInscricao'> | null | undefined,
  formulario: Pick<FormularioInscricao, 'campos'> | null | undefined,
): boolean =>
  eventoCobraInscricao(evento) &&
  ((formulario?.campos ?? []) as { nome?: null | string }[]).some(
    (campo) => campo.nome?.trim() === 'situacao',
  )

export const inscricaoPodePagarOnline = (args: {
  evento: Pick<Competicao, 'valorInscricao'> | null | undefined
  formulario: Pick<FormularioInscricao, 'campos'> | null | undefined
  inscricao: Pick<Inscricao, 'comprovanteDispensado' | 'status'>
  jaPagoOnline: boolean
}): boolean =>
  !args.jaPagoOnline &&
  statusTemPendenciaDeComprovante(args.inscricao.status) &&
  !comprovanteFoiDispensado(args.inscricao) &&
  eventoCobraInscricao(args.evento) &&
  !taxaVariaPorModalidade(args.evento, args.formulario)
