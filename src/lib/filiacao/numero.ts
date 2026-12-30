import { CODIGO_TIPO_FILIACAO, type TipoFiliacao } from './constantes'

/**
 * Número público e imutável da filiação.
 *
 * Usa o `id` interno como sequência: é único por construção e não tem corrida
 * entre duas aprovações simultâneas. O formato é legível e reinicia por
 * temporada/tipo porque o id entra no final. Se a federação quiser um
 * sequencial "1, 2, 3" por tipo, troca-se só esta função.
 */
export const formatarNumeroRegistro = (args: {
  id: number | string
  temporada: number
  tipo: TipoFiliacao
}): string => {
  const codigo = CODIGO_TIPO_FILIACAO[args.tipo] ?? 'FIL'
  const sequencial = String(args.id).padStart(4, '0')
  return `FELPMA-${args.temporada}-${codigo}-${sequencial}`
}
