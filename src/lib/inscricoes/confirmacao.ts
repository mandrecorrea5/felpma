import type { Payload } from 'payload'
import type { Atleta, Competicao, Inscricao } from '@/payload-types'
import { labelOf, STATUS_INSCRICAO } from '@/lib/constants'
import { emailConfirmacaoInscricao } from '@/lib/email-templates'
import { dataHora, periodo } from '@/lib/format'
import { getConfiguracoes } from '@/lib/payload'
import { gerarComprovanteInscricao } from './comprovante-inscricao'
import { eventoCobraInscricao } from './comprovante-regra'
import { detalhesDasRespostas } from './respostas-email'
import type { RespostaSnapshot } from './validacao'

/**
 * Envia a confirmação da inscrição para o atleta, com o comprovante em anexo.
 *
 * É best-effort: a inscrição já está gravada e não pode falhar por causa do
 * e-mail (limite diário do Resend, DNS do domínio, indisponibilidade). O erro
 * fica no log do servidor e o atleta continua vendo tudo pela área dele — o
 * mesmo comprovante pode ser baixado lá a qualquer momento.
 */
export async function enviarConfirmacaoInscricao(args: {
  atleta: Pick<Atleta, 'email' | 'nome'>
  /** Quem compete, quando não é o titular da conta. */
  inscrito?: null | {
    dataNascimento?: null | string
    dependente: boolean
    nome: string
  }
  evento: Pick<
    Competicao,
    'cidade' | 'dataFim' | 'dataInicio' | 'local' | 'nome' | 'pesagem' | 'uf' | 'valorInscricao'
  >
  inscricao: Pick<
    Inscricao,
    'categoriaPeso' | 'comprovanteDispensado' | 'enviadaEm' | 'protocolo' | 'status'
  >
  payload: Payload
  respostas: RespostaSnapshot[]
}): Promise<boolean> {
  const { atleta, evento, inscricao, payload, respostas } = args
  const inscrito = args.inscrito ?? null
  const local = [evento.local, evento.cidade, evento.uf]
    .filter((parte): parte is string => Boolean(parte))
    .join(' · ')

  // O PDF é gerado antes do envio: se falhar, o e-mail sai sem anexo (e sem
  // anunciá-lo) em vez de não sair.
  let anexo: { content: string; contentType: string; filename: string } | null = null
  try {
    const config = await getConfiguracoes()
    const pdf = await gerarComprovanteInscricao({
      atleta,
      config,
      evento,
      inscricao,
      ...(inscrito ? { inscrito } : {}),
      respostas,
    })
    anexo = {
      // O Resend espera o conteúdo em base64.
      content: pdf.toString('base64'),
      contentType: 'application/pdf',
      filename: `comprovante-inscricao-${inscricao.protocolo}.pdf`,
    }
  } catch (e) {
    console.error('Falha ao gerar o comprovante de inscrição para o e-mail', e)
  }

  const html = (comAnexo: boolean): string =>
    emailConfirmacaoInscricao({
      anexoComprovante: comAnexo,
      cobraTaxa: eventoCobraInscricao(evento),
      detalhes: detalhesDasRespostas(respostas),
      enviadaEm: dataHora(inscricao.enviadaEm),
      evento: evento.nome,
      ...(inscrito?.dependente ? { inscrito: inscrito.nome } : {}),
      local: local || undefined,
      nome: atleta.nome,
      protocolo: inscricao.protocolo,
      quando: periodo(evento.dataInicio, evento.dataFim) || undefined,
      situacao: labelOf(STATUS_INSCRICAO, inscricao.status),
    })

  const subject = inscrito?.dependente
    ? `Inscrição de ${inscrito.nome} confirmada — ${evento.nome}`
    : `Inscrição confirmada — ${evento.nome}`

  try {
    await payload.sendEmail({
      to: atleta.email,
      subject,
      html: html(Boolean(anexo)),
      ...(anexo ? { attachments: [anexo] } : {}),
    })
    return true
  } catch (e) {
    console.error('Falha ao enviar o e-mail de confirmação da inscrição', e)
    if (!anexo) return false

    // O anexo não pode custar a confirmação inteira: tenta de novo sem ele e
    // sem anunciá-lo (o comprovante continua na área do atleta).
    try {
      await payload.sendEmail({ to: atleta.email, subject, html: html(false) })
    } catch (erroSemAnexo) {
      console.error('Falha ao enviar a confirmação sem o comprovante anexo', erroSemAnexo)
    }
    return false
  }
}
