import type { ArquivoInscricao } from '@/payload-types'
import { CAMPO_COMPROVANTE, STATUS_COM_PENDENCIA } from '@/lib/constants'

/**
 * Regra de comprovante de pagamento compartilhada entre o site e o painel.
 *
 * Este módulo é puro de propósito: a coleção `inscricoes` (configuração do
 * Payload) e as páginas da área do atleta precisam da mesma definição sem criar
 * ciclo com `getPayloadClient`.
 */

/** A situação da inscrição ainda admite cobrança de comprovante? */
export const statusTemPendenciaDeComprovante = (status: string): boolean =>
  (STATUS_COM_PENDENCIA as readonly string[]).includes(status)

/**
 * O arquivo é um comprovante de pagamento?
 *
 * O envio feito pela área do atleta usa o campo técnico fixo. O upload feito
 * dentro do formulário da inscrição pode ter sido criado pelo painel com outro
 * nome técnico; nesse caso vale o rótulo ("Comprovante de pagamento", "Comprovante
 * da taxa"). Exigir "comprovante" + ("pagamento" ou "taxa") evita casar com
 * "comprovante de experiência" ou "comprovante de residência", que não são
 * pagamento.
 */
export const ehComprovantePagamento = (
  arquivo: Pick<ArquivoInscricao, 'campo' | 'rotulo'>,
): boolean => {
  if (arquivo.campo === CAMPO_COMPROVANTE) return true
  const texto = `${arquivo.campo ?? ''} ${arquivo.rotulo ?? ''}`.toLowerCase()
  return texto.includes('comprovante') && (texto.includes('pagamento') || texto.includes('taxa'))
}

/**
 * A competição cobra inscrição?
 *
 * Sem valor (ou valor zero) não há taxa para comprovar: nada de pendência, nada
 * de upload e o painel mostra "—" na coluna do comprovante. Só valor maior que
 * zero entra na cobrança. Fica neste módulo puro porque a config do Payload
 * (CLI de migrations/types) também usa a regra.
 */
export const eventoCobraInscricao = (evento: {
  valorInscricao?: null | number
} | null | undefined): boolean => Number(evento?.valorInscricao ?? 0) > 0

/**
 * A federação dispensou o comprovante de pagamento?
 *
 * É a homologação sem pagamento: equipe da federação, cortesia/convite ou
 * pagamento conferido fora do sistema. A decisão é do painel e vale para todas
 * as inscrições do atleta na competição — o comprovante já é por competição, não
 * por categoria. Dispensa não é o mesmo que comprovante enviado: o painel
 * distingue os dois estados ("Dispensado" × "Enviado") para a federação saber o
 * que foi conferido de fato.
 */
export const comprovanteFoiDispensado = (inscricao: {
  comprovanteDispensado?: boolean | null
}): boolean => inscricao.comprovanteDispensado === true
