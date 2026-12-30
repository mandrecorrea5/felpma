/** Constantes do módulo de filiação. Puras: podem ser importadas pela config do Payload. */

export const TIPOS_FILIACAO = [
  { label: 'Atleta', value: 'atleta' },
  { label: 'Atleta Social', value: 'atleta-social' },
  { label: 'Treinador', value: 'tecnico' },
  { label: 'Árbitro', value: 'arbitro' },
  { label: 'Clube', value: 'clube' },
] as const

export type TipoFiliacao = (typeof TIPOS_FILIACAO)[number]['value']

/**
 * Categorias de idade usadas na tabela de valores.
 *
 * É a mesma referência das competições (idade em 31/12 da temporada), mas
 * agrupada como a federação cobra: Sub-23 e Sênior entram em "Adulto".
 */
export const CATEGORIAS_FILIACAO_ATLETA = [
  { label: 'Sub-13', value: 'sub13' },
  { label: 'Sub-15', value: 'sub15' },
  { label: 'Sub-17', value: 'sub17' },
  { label: 'Sub-20', value: 'sub20' },
  { label: 'Adulto', value: 'adulto' },
  { label: 'Master', value: 'master' },
] as const

export type CategoriaFiliacaoAtleta = (typeof CATEGORIAS_FILIACAO_ATLETA)[number]['value']

export const STATUS_FILIACAO = [
  { label: 'Solicitada', value: 'solicitada' },
  { label: 'Em análise', value: 'em-analise' },
  { label: 'Ativa', value: 'ativa' },
  { label: 'Suspensa', value: 'suspensa' },
  { label: 'Cancelada', value: 'cancelada' },
  { label: 'Rejeitada', value: 'rejeitada' },
] as const

export type StatusFiliacao = (typeof STATUS_FILIACAO)[number]['value']

export const PAGAMENTO_FILIACAO = [
  { label: 'Pendente', value: 'pendente' },
  { label: 'Pago', value: 'pago' },
  { label: 'Isento', value: 'isento' },
] as const

export type PagamentoFiliacao = (typeof PAGAMENTO_FILIACAO)[number]['value']

export const STATUS_PARCELA = [
  { label: 'Pendente', value: 'pendente' },
  { label: 'Paga', value: 'pago' },
] as const

export type StatusParcela = (typeof STATUS_PARCELA)[number]['value']

export const rotuloStatusParcela = (status: null | string | undefined): string =>
  STATUS_PARCELA.find((s) => s.value === status)?.label ?? status ?? ''

export const TIPOS_DOCUMENTO_FILIACAO = [
  { label: 'Comprovante de pagamento', value: 'comprovante-pagamento' },
  { label: 'Documento de identidade', value: 'identidade' },
  { label: 'CPF', value: 'cpf' },
  { label: 'Foto', value: 'foto' },
  { label: 'Atestado médico', value: 'atestado-medico' },
  { label: 'Autorização do responsável', value: 'autorizacao-responsavel' },
  { label: 'Registro no CREF', value: 'cref' },
  { label: 'Certificado de arbitragem', value: 'certificado-arbitragem' },
  { label: 'Estatuto social', value: 'estatuto' },
  { label: 'Ata de eleição', value: 'ata-eleicao' },
  { label: 'Comprovante de endereço', value: 'comprovante-endereco' },
] as const

export const CODIGO_TIPO_FILIACAO: Record<TipoFiliacao, string> = {
  atleta: 'ATL',
  'atleta-social': 'SOC',
  tecnico: 'TEC',
  arbitro: 'ARB',
  clube: 'CLB',
}

/** Máximo de parcelas permitido no parcelamento da anuidade. */
export const MAX_PARCELAS = 3

/**
 * Só atleta (regular) e treinador podem dividir a anuidade. Atleta Social tem
 * tarifa reduzida/gratuita e não parcela; árbitro é isento e clube é operado
 * diretamente pela secretaria.
 */
export const permiteParcelamento = (tipo: null | string | undefined): boolean =>
  tipo === 'atleta' || tipo === 'tecnico'

/** Situação exibida na área: o status administrativo + o vencimento calculado. */
export type SituacaoFiliacao =
  | 'ativa'
  | 'vencida'
  | 'solicitada'
  | 'em-analise'
  | 'suspensa'
  | 'cancelada'
  | 'rejeitada'

export const SITUACOES_FILIACAO: { label: string; value: SituacaoFiliacao }[] = [
  { label: 'Ativa', value: 'ativa' },
  { label: 'Vencida', value: 'vencida' },
  { label: 'Solicitada', value: 'solicitada' },
  { label: 'Em análise', value: 'em-analise' },
  { label: 'Suspensa', value: 'suspensa' },
  { label: 'Cancelada', value: 'cancelada' },
  { label: 'Rejeitada', value: 'rejeitada' },
]

/** Rótulo curto do tipo, usado em e-mails e títulos. */
export const rotuloTipoFiliacao = (tipo: null | string | undefined): string =>
  TIPOS_FILIACAO.find((t) => t.value === tipo)?.label ?? tipo ?? ''

export const rotuloCategoriaFiliacao = (categoria: null | string | undefined): string =>
  CATEGORIAS_FILIACAO_ATLETA.find((c) => c.value === categoria)?.label ?? categoria ?? ''

export const rotuloStatusFiliacao = (status: null | string | undefined): string =>
  STATUS_FILIACAO.find((s) => s.value === status)?.label ?? status ?? ''

export const rotuloPagamentoFiliacao = (pagamento: null | string | undefined): string =>
  PAGAMENTO_FILIACAO.find((p) => p.value === pagamento)?.label ?? pagamento ?? ''
