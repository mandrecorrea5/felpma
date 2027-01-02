import 'server-only'
import { SignJWT, importPKCS8 } from 'jose'
import { dataCurta } from '@/lib/format'
import type { DadosCarteirinha } from '../carteirinha'
import { siteUrl } from '../verificacao'

/**
 * Google Wallet: link assinado "Salvar no Google Wallet".
 *
 * O JWT leva a definição da classe e do objeto (o Google cria os dois no
 * momento em que o atleta salva). Só é habilitado quando a federação tem um
 * Issuer ID do Google Wallet e a chave da conta de serviço autorizada no Google
 * Wallet Business Console. Sem isso o botão fica oculto.
 */

type CredencialGoogle = {
  client_email: string
  private_key: string
}

const env = (nome: string): string => (process.env[nome] ?? '').trim()

const jsonDaConta = (): CredencialGoogle => {
  const bruto = env('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON')
  if (!bruto) throw new Error('Credenciais do Google Wallet não configuradas.')

  let texto = bruto
  if (!bruto.trim().startsWith('{')) {
    try {
      texto = Buffer.from(bruto, 'base64').toString('utf8')
    } catch {
      // deixa o JSON.parse dar o erro abaixo
    }
  }

  let credencial: Partial<CredencialGoogle>
  try {
    credencial = JSON.parse(texto) as Partial<CredencialGoogle>
  } catch {
    throw new Error('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON não contém um JSON válido.')
  }
  if (!credencial.client_email || !credencial.private_key) {
    throw new Error('A credencial Google Wallet precisa de client_email e private_key.')
  }
  return {
    client_email: credencial.client_email,
    private_key: credencial.private_key.replace(/\\n/g, '\n'),
  }
}

export const googleWalletDisponivel = (): boolean =>
  Boolean(env('GOOGLE_WALLET_ISSUER_ID') && env('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON'))

const idioma = (valor: string) => ({ language: 'pt-BR', value: valor })

/** Link para o atleta salvar a carteirinha no Google Wallet. */
export async function gerarLinkGoogleWallet(dados: DadosCarteirinha): Promise<string> {
  const issuerId = env('GOOGLE_WALLET_ISSUER_ID')
  if (!issuerId) throw new Error('GOOGLE_WALLET_ISSUER_ID não configurado.')
  const credencial = jsonDaConta()
  const base = siteUrl()
  const classId = env('GOOGLE_WALLET_CLASS_ID') || `${issuerId}.felpma_carteirinha`
  const objectId = `${issuerId}.felpma_carteirinha_${dados.id}`

  const genericClass = { id: classId }

  const genericObject = {
    id: objectId,
    classId,
    state: 'ACTIVE',
    cardTitle: { defaultValue: idioma('FELPMA') },
    header: { defaultValue: idioma(dados.nome) },
    subheader: {
      defaultValue: idioma(`${dados.tipoRotulo} · ${dados.temporada}`),
    },
    hexBackgroundColor: '#1c0a96',
    logo: {
      sourceUri: { uri: `${base}/carteirinha/logo-wallet.png` },
      contentDescription: { defaultValue: idioma('FELPMA') },
    },
    barcode: {
      type: 'QR_CODE',
      value: dados.urlVerificacao,
      alternateText: dados.numeroRegistro,
    },
    textModulesData: [
      { header: 'Registro', body: dados.numeroRegistro, id: 'registro' },
      ...(dados.categoria
        ? [{ header: 'Categoria', body: dados.categoria, id: 'categoria' }]
        : []),
      ...(dados.clube ? [{ header: 'Clube / CT', body: dados.clube, id: 'clube' }] : []),
      {
        header: 'Validade',
        body: dataCurta(dados.validaAte) || '—',
        id: 'validade',
      },
    ],
    linksModuleData: {
      uris: [
        {
          uri: dados.urlVerificacao,
          description: 'Verificar carteirinha',
          id: 'verificar',
        },
      ],
    },
    ...(dados.validaDe || dados.validaAte
      ? {
          validTimeInterval: {
            ...(dados.validaDe ? { start: { date: dados.validaDe } } : {}),
            ...(dados.validaAte ? { end: { date: dados.validaAte } } : {}),
          },
        }
      : {}),
  }

  const chave = await importPKCS8(credencial.private_key, 'RS256')
  const jwt = await new SignJWT({
    typ: 'savetowallet',
    origins: [new URL(base).host],
    payload: {
      genericClasses: [genericClass],
      genericObjects: [genericObject],
    },
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(credencial.client_email)
    .setAudience('google')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(chave)

  return `https://pay.google.com/gp/v/save/${jwt}`
}
