import 'server-only'
import type { Filiacao } from '@/payload-types'
import {
  rotuloCategoriaFiliacao,
  rotuloTipoFiliacao,
  type TipoFiliacao,
} from './constantes'
import { situacaoDaFiliacao } from './estado'
import { urlVerificacaoDaFiliacao } from './verificacao'

/** Dados seguros (sem CPF completo) que alimentam a carteirinha. */
export type DadosCarteirinha = {
  aprovadaEm: null | string
  categoria: null | string
  clube: null | string
  cpfMascara: null | string
  dataNascimento: null | string
  dependente: boolean
  id: number
  iniciais: string
  nome: string
  numeroRegistro: string
  temporada: number
  tipo: TipoFiliacao
  tipoRotulo: string
  urlVerificacao: string
  validaAte: null | string
  validaDe: null | string
}

export const iniciaisDoNome = (nome: string): string => {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase()
}

/**
 * Monta os dados da carteirinha somente para filiação ativa e com número.
 * Para menor vinculado à conta do responsável, o nome é o do dependente.
 */
export const dadosDaCarteirinha = (filiacao: Filiacao): DadosCarteirinha | null => {
  if (!filiacao.numeroRegistro) return null
  if (situacaoDaFiliacao(filiacao) !== 'ativa') return null
  if (!filiacao.pessoa || typeof filiacao.pessoa !== 'object') return null

  const pessoa = filiacao.pessoa
  const clube =
    filiacao.clubeVinculado && typeof filiacao.clubeVinculado === 'object'
      ? filiacao.clubeVinculado.nome
      : null

  return {
    aprovadaEm: filiacao.aprovadaEm ?? null,
    categoria:
      filiacao.tipo === 'atleta' && filiacao.categoria
        ? rotuloCategoriaFiliacao(filiacao.categoria)
        : null,
    clube,
    cpfMascara: pessoa.cpfMascara ?? null,
    dataNascimento: pessoa.dataNascimento ?? null,
    dependente: Boolean(filiacao.responsavel),
    id: filiacao.id,
    iniciais: iniciaisDoNome(pessoa.nome),
    nome: pessoa.nome,
    numeroRegistro: filiacao.numeroRegistro,
    temporada: filiacao.temporada,
    tipo: filiacao.tipo,
    tipoRotulo: rotuloTipoFiliacao(filiacao.tipo),
    urlVerificacao: urlVerificacaoDaFiliacao(filiacao),
    validaAte: filiacao.validaAte ?? null,
    validaDe: filiacao.validaDe ?? null,
  }
}
