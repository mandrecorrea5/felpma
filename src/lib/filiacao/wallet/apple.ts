import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PKPass } from 'passkit-generator'
import sharp from 'sharp'
import { dataCurta } from '@/lib/format'
import type { DadosCarteirinha } from '../carteirinha'

/**
 * Apple Wallet (.pkpass) da carteirinha.
 *
 * Só é habilitado quando a federação tiver um Pass Type ID da Apple Developer
 * Program, o Team ID e os certificados (signer + WWDR). Sem essas credenciais
 * não é tecnicamente possível gerar um passe que o iPhone aceite — o botão não
 * aparece e a carteira em PDF/QR continua funcionando.
 *
 * As variáveis aceitam PEM direto ou PEM em base64 (para caber em `.env`).
 */

type CertificadosApple = {
  passTypeIdentifier: string
  passphrase?: string
  signerCert: string
  signerKey: string
  teamIdentifier: string
  wwdr: string
}

const env = (nome: string): string => (process.env[nome] ?? '').trim()

const pem = (valor: string): string => {
  const limpo = valor.replace(/\\n/g, '\n').trim()
  if (limpo.includes('-----BEGIN')) return limpo
  try {
    const decodificado = Buffer.from(limpo, 'base64').toString('utf8').trim()
    if (decodificado.includes('-----BEGIN')) return decodificado
  } catch {
    // cai no texto original; a validação do certificado apontará o problema
  }
  return limpo
}

export const appleWalletDisponivel = (): boolean =>
  Boolean(
    env('APPLE_WALLET_PASS_TYPE_ID') &&
      env('APPLE_WALLET_TEAM_ID') &&
      env('APPLE_WALLET_SIGNER_CERT_PEM') &&
      env('APPLE_WALLET_SIGNER_KEY_PEM') &&
      env('APPLE_WALLET_WWDR_PEM'),
  )

const certificados = (): CertificadosApple => {
  const passTypeIdentifier = env('APPLE_WALLET_PASS_TYPE_ID')
  const teamIdentifier = env('APPLE_WALLET_TEAM_ID')
  const signerCert = env('APPLE_WALLET_SIGNER_CERT_PEM')
  const signerKey = env('APPLE_WALLET_SIGNER_KEY_PEM')
  const wwdr = env('APPLE_WALLET_WWDR_PEM')

  if (!passTypeIdentifier || !teamIdentifier || !signerCert || !signerKey || !wwdr) {
    throw new Error('Credenciais do Apple Wallet não configuradas.')
  }

  return {
    passTypeIdentifier,
    teamIdentifier,
    signerCert: pem(signerCert),
    signerKey: pem(signerKey),
    wwdr: pem(wwdr),
    ...(env('APPLE_WALLET_SIGNER_KEY_PASSPHRASE')
      ? { passphrase: env('APPLE_WALLET_SIGNER_KEY_PASSPHRASE') }
      : {}),
  }
}

const imagemDoLogo = async (largura: number, altura: number): Promise<Buffer> => {
  const caminho = path.join(process.cwd(), 'public', 'email', 'logo-felpma.png')
  const logo = await readFile(caminho)
  return sharp(logo)
    .resize(largura, altura, { background: '#ffffff', fit: 'contain' })
    .png()
    .toBuffer()
}

export async function gerarApplePass(dados: DadosCarteirinha): Promise<Buffer> {
  const certs = certificados()
  const [icon, icon2x, logo, logo2x] = await Promise.all([
    imagemDoLogo(29, 29),
    imagemDoLogo(58, 58),
    imagemDoLogo(160, 50),
    imagemDoLogo(320, 100),
  ])

  const props = {
    serialNumber: dados.numeroRegistro,
    passTypeIdentifier: certs.passTypeIdentifier,
    teamIdentifier: certs.teamIdentifier,
    organizationName: 'FELPMA',
    description: `Carteirinha de filiado FELPMA ${dados.temporada}`,
    backgroundColor: 'rgb(20, 10, 120)',
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor: 'rgb(201, 197, 232)',
    sharingProhibited: true,
    userInfo: {
      filiacaoId: dados.id,
      numeroRegistro: dados.numeroRegistro,
      verificacao: dados.urlVerificacao,
    },
  }

  const pass = new PKPass(
    {
      'icon.png': icon,
      'icon@2x.png': icon2x,
      'logo.png': logo,
      'logo@2x.png': logo2x,
    },
    {
      wwdr: certs.wwdr,
      signerCert: certs.signerCert,
      signerKey: certs.signerKey,
      ...(certs.passphrase ? { signerKeyPassphrase: certs.passphrase } : {}),
    },
    props,
  )

  pass.type = 'storeCard'
  if (dados.validaAte) pass.setExpirationDate(new Date(dados.validaAte))

  pass.primaryFields.push({
    key: 'filiado',
    label: 'Filiado',
    value: dados.nome,
  })
  pass.secondaryFields.push(
    { key: 'registro', label: 'Registro', value: dados.numeroRegistro },
    { key: 'tipo', label: 'Tipo', value: dados.tipoRotulo },
  )
  pass.auxiliaryFields.push(
    {
      key: 'validade',
      label: 'Validade',
      value: dataCurta(dados.validaAte) || '—',
    },
    ...(dados.categoria
      ? [{ key: 'categoria', label: 'Categoria', value: dados.categoria }]
      : []),
  )
  pass.backFields.push(
    { key: 'verificar', label: 'Verificar autenticidade', value: dados.urlVerificacao },
    ...(dados.clube ? [{ key: 'clube', label: 'Clube / CT', value: dados.clube }] : []),
    ...(dados.cpfMascara ? [{ key: 'cpf', label: 'CPF', value: dados.cpfMascara }] : []),
    {
      key: 'emissor',
      label: 'Documento',
      value: 'Carteirinha digital emitida pela FELPMA. Confira o QR para ver o vínculo ativo.',
    },
  )

  pass.setBarcodes({
    format: 'PKBarcodeFormatQR',
    message: dados.urlVerificacao,
    messageEncoding: 'iso-8859-1',
    altText: dados.numeroRegistro,
  })

  return pass.getAsBuffer()
}
