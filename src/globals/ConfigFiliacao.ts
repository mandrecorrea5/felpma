import type { GlobalAfterChangeHook, GlobalConfig } from 'payload'
import { gerenciaFiliacao } from '../access'
import { regenerarPixPendentes } from '../lib/filiacao/pix-config'
import { revalidateGlobal } from '../hooks/revalidate'

/**
 * Interruptores e dados de pagamento da filiação.
 *
 * `publicarValores` controla a tabela no site público; `filiacaoAberta`
 * controla se a área aceita novas solicitações. Os dois nascem desligados para
 * a federação preparar o módulo e abrir quando quiser.
 */
const aoMudarPix: GlobalAfterChangeHook = async ({ doc, previousDoc, req }) => {
  const mudouPix =
    doc.pixChave !== previousDoc?.pixChave ||
    doc.pixNomeRecebedor !== previousDoc?.pixNomeRecebedor ||
    doc.pixCidade !== previousDoc?.pixCidade

  if (!mudouPix) return doc

  try {
    await regenerarPixPendentes(req.payload, req)
  } catch (erro) {
    req.payload.logger.error({ err: erro, msg: 'Falha ao regenerar Pix das filiações pendentes' })
  }
  return doc
}

export const ConfigFiliacao: GlobalConfig = {
  slug: 'config-filiacao',
  typescript: { interface: 'ConfigFiliacao' },
  label: 'Configurações de filiação',
  admin: { group: 'Filiação' },
  access: { read: gerenciaFiliacao, update: gerenciaFiliacao },
  hooks: { afterChange: [aoMudarPix, revalidateGlobal] },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'temporadaAtual',
          label: 'Temporada atual',
          type: 'number',
          required: true,
          defaultValue: 2027,
          admin: { width: '33%', description: 'Ano civil usado nas novas solicitações.' },
        },
        {
          name: 'filiacaoAberta',
          label: 'Abrir solicitações de filiação',
          type: 'checkbox',
          defaultValue: false,
          admin: { width: '33%', description: 'Enquanto desligado, a área não aceita novas solicitações.' },
        },
        {
          name: 'publicarValores',
          label: 'Publicar tabela de valores no site',
          type: 'checkbox',
          defaultValue: false,
          admin: { width: '34%', description: 'Mostra a tabela em /filiacao. A área sempre mostra o valor da própria filiação.' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'pixChave',
          label: 'Chave Pix',
          type: 'text',
          admin: { width: '50%', description: 'Chave da federação que recebe as anuidades.' },
        },
        {
          name: 'pixTitular',
          label: 'Titular da chave',
          type: 'text',
          admin: { width: '50%', description: 'Nome exibido para quem vai pagar.' },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'pixNomeRecebedor',
          label: 'Nome no QR (até 25 caracteres)',
          type: 'text',
          defaultValue: 'FELPMA',
          admin: { width: '50%', description: 'Nome do recebedor gravado no BR Code.' },
        },
        {
          name: 'pixCidade',
          label: 'Cidade no QR',
          type: 'text',
          defaultValue: 'SAO LUIS',
          admin: { width: '50%' },
        },
      ],
    },
    {
      name: 'textoPagamento',
      label: 'Instruções de pagamento',
      type: 'textarea',
      defaultValue:
        'Pague o valor da filiação pelo Pix abaixo e envie o comprovante. A secretaria confere o pagamento e libera a filiação.',
      admin: { description: 'Aparece na área, junto ao QR Pix.' },
    },
    {
      name: 'textoComprovante',
      label: 'Instruções do comprovante',
      type: 'textarea',
      defaultValue:
        'Envie o comprovante em PDF, JPG ou PNG. Se pagou para outra pessoa, informe o nome no campo de observação.',
      admin: { description: 'Aparece no formulário de envio do comprovante.' },
    },
  ],
}
