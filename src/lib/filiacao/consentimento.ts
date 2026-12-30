import 'server-only'
import { origemDaRequisicao, provaConsentimento } from '../inscricoes/consentimento'

/** Versão do texto de consentimento. Mude junto com o texto quando ele for revisto. */
export const VERSAO_CONSENTIMENTO_FILIACAO = '2027-01'

export const TEXTO_CONSENTIMENTO_FILIACAO =
  'Autorizo o tratamento dos meus dados pessoais pela FELPMA para o registro e a manutenção da minha filiação esportiva, incluindo a divulgação do meu nome, categoria e clube em resultados e convocações, nos termos do aviso de privacidade.'

export const TEXTO_CONSENTIMENTO_MENOR =
  'Declaro ser o responsável legal do menor e autorizo o tratamento dos dados dele pela FELPMA para o registro e a manutenção da filiação esportiva, incluindo a divulgação do nome, categoria e clube em resultados e convocações, nos termos do aviso de privacidade.'

export type ConsentimentoFiliacao = {
  aceito: boolean
  aceitoEm: string
  finalidade: string
  identificador: string
  ipHash?: string
  obrigatorio: boolean
  texto?: string
  textoHash: string
  versao: string
}

/** Monta a prova de consentimento no formato do array `filiacoes.consentimentos`. */
export async function consentimentoDaFiliacao(args: {
  aceito: boolean
  finalidade: 'filiacao' | 'filiacao-menor'
  texto: string
  versao?: string
}): Promise<ConsentimentoFiliacao> {
  const origem = await origemDaRequisicao()
  const prova = provaConsentimento({
    aceito: args.aceito,
    consentimento: {
      finalidade: args.finalidade,
      identificador: args.finalidade,
      obrigatorio: true,
      texto: args.texto,
    },
    ipHash: origem.ipHash,
    versaoAviso: args.versao ?? VERSAO_CONSENTIMENTO_FILIACAO,
  })

  return {
    aceito: prova.aceito,
    aceitoEm: prova.aceitoEm,
    finalidade: args.finalidade,
    identificador: prova.identificador,
    ...(prova.ipHash ? { ipHash: prova.ipHash } : {}),
    obrigatorio: prova.obrigatorio,
    texto: prova.texto,
    textoHash: prova.textoHash,
    versao: prova.versao,
  }
}
