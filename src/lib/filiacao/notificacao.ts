import 'server-only'
import type { Payload } from 'payload'
import type { Atleta, Filiacao, Pessoa } from '@/payload-types'
import { emailFederacao } from '../email'
import {
  emailFederacaoFiliacao,
  emailFederacaoFiliacaoComprovante,
} from '../email-templates'
import { dataHora } from '../format'
import {
  rotuloCategoriaFiliacao,
  rotuloPagamentoFiliacao,
  rotuloTipoFiliacao,
} from './constantes'

const baseUrl = (): string =>
  (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')

const adminUrl = (id: number | string): string =>
  `${baseUrl()}/admin/collections/filiacoes/${encodeURIComponent(String(id))}`

const brl = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const valorTexto = (filiacao: Pick<Filiacao, 'valor'>): string => {
  const valor = Number(filiacao.valor ?? 0)
  return valor > 0 ? brl(valor) : 'Sem custo'
}

/** Cópia operacional de uma nova solicitação. Best-effort: não derruba o pedido. */
export async function enviarFiliacaoParaFederacao(args: {
  clubeNome?: null | string
  emailConta?: null | string
  filiacao: Filiacao
  payload: Payload
  pessoa: Pessoa
  responsavel?: Atleta | null
  telefoneConta?: null | string
}): Promise<boolean> {
  const { filiacao, payload, pessoa, responsavel } = args
  const tipo = rotuloTipoFiliacao(filiacao.tipo)
  const categoria = rotuloCategoriaFiliacao(filiacao.categoria)
  const quantidadeParcelas = Number(filiacao.quantidadeParcelas ?? 1)
  const parcelamento = quantidadeParcelas > 1 ? `${quantidadeParcelas}x` : undefined
  const html = emailFederacaoFiliacao({
    adminUrl: adminUrl(filiacao.id),
    ...(categoria ? { categoria } : {}),
    ...(args.clubeNome ? { clube: args.clubeNome } : {}),
    ...(args.emailConta ? { emailAtleta: args.emailConta } : {}),
    id: filiacao.id,
    ...(parcelamento ? { parcelamento } : {}),
    pagamento: rotuloPagamentoFiliacao(filiacao.pagamento),
    pessoa: pessoa.nome,
    ...(responsavel ? { responsavel: responsavel.nome } : {}),
    ...(filiacao.solicitadaEm ? { solicitadaEm: dataHora(filiacao.solicitadaEm) } : {}),
    ...(args.telefoneConta ? { telefone: args.telefoneConta } : {}),
    temporada: filiacao.temporada,
    tipo,
    valor: valorTexto(filiacao),
  })

  try {
    await payload.sendEmail({
      to: emailFederacao(),
      subject: `Nova filiação — ${pessoa.nome} — ${tipo} ${filiacao.temporada}`,
      html,
      ...(args.emailConta ? { replyTo: args.emailConta } : {}),
    })
    return true
  } catch (erro) {
    payload.logger.error({ err: erro, msg: 'Falha ao notificar a federação sobre nova filiação' })
    return false
  }
}

/** Cópia operacional do comprovante, com o arquivo em anexo. Best-effort. */
export async function enviarComprovanteFiliacaoParaFederacao(args: {
  arquivo: { buffer: Buffer; mimetype: string; nome: string }
  emailConta?: null | string
  filiacao: Filiacao
  parcela?: { numero: number; total: number; valor: number }
  payload: Payload
  pessoa: Pessoa
  responsavel?: Atleta | null
}): Promise<boolean> {
  const { arquivo, filiacao, payload, pessoa, responsavel, parcela } = args
  const tipo = rotuloTipoFiliacao(filiacao.tipo)
  const parcelaTexto = parcela
    ? `Parcela ${parcela.numero} de ${parcela.total} — ${brl(parcela.valor)}`
    : undefined
  const html = emailFederacaoFiliacaoComprovante({
    adminUrl: adminUrl(filiacao.id),
    arquivo: arquivo.nome,
    ...(args.emailConta ? { emailAtleta: args.emailConta } : {}),
    id: filiacao.id,
    ...(parcelaTexto ? { parcela: parcelaTexto } : {}),
    pessoa: pessoa.nome,
    ...(responsavel ? { responsavel: responsavel.nome } : {}),
    temporada: filiacao.temporada,
    tipo,
    valor: valorTexto(filiacao),
  })

  const base = {
    to: emailFederacao(),
    subject: `Comprovante de filiação — ${pessoa.nome} — ${tipo} ${filiacao.temporada}${
      parcela ? ` — parcela ${parcela.numero}/${parcela.total}` : ''
    }`,
    html,
    ...(args.emailConta ? { replyTo: args.emailConta } : {}),
  }

  try {
    await payload.sendEmail({
      ...base,
      attachments: [
        {
          filename: arquivo.nome,
          content: arquivo.buffer.toString('base64'),
        },
      ],
    })
    return true
  } catch (erro) {
    payload.logger.error({ err: erro, msg: 'Falha ao anexar comprovante no e-mail da federação' })
    try {
      await payload.sendEmail(base)
      return false
    } catch (semAnexo) {
      payload.logger.error({
        err: semAnexo,
        msg: 'Falha ao notificar a federação sobre comprovante de filiação',
      })
      return false
    }
  }
}
