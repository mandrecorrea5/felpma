/**
 * E2E da carteirinha virtual do filiado.
 *
 *   pnpm e2e:carteirinha
 *
 * Cria uma conta e uma filiação ativa de teste, entra na área, confere o cartão,
 * o QR de verificação pública, o PDF autenticado e as recusas de acesso.
 */
import { chromium, request } from 'playwright'
import { getPayload } from 'payload'
import config from '../src/payload.config'

const payload = await getPayload({ config })
const base = (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3100').replace(/\/+$/, '')

const resultados: Array<{ detalhe?: string; ok: boolean; teste: string }> = []
const verificar = (teste: string, ok: boolean, detalhe?: string) => {
  resultados.push({ ok, teste, detalhe })
  console.log(`${ok ? '✓' : '✗'} ${teste}${detalhe ? ` — ${detalhe}` : ''}`)
}

const cpfValidoFake = (base9: string): string => {
  const digitos = base9.split('').map(Number)
  const calc = (ate: number) => {
    let soma = 0
    for (let i = 0; i < ate; i++) soma += digitos[i] * (ate + 1 - i)
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }
  digitos.push(calc(9))
  digitos.push(calc(10))
  return digitos.join('')
}

const sufixo = Date.now().toString(36)
const email = `teste.e2e.carteirinha.${sufixo}@felpma.test`
const senha = 'TesteSeguro2027'
const cpf = cpfValidoFake(String((Date.now() + 404) % 1_000_000_000).padStart(9, '0'))
const nome = 'Atleta Carteirinha Exemplo'

const criados: {
  atleta?: number
  filiacao?: number
  pessoa?: number
} = {}

const limpar = async () => {
  if (criados.filiacao) {
    const { docs: parcelas } = await payload
      .find({
        collection: 'parcelas-filiacao',
        where: { filiacao: { equals: criados.filiacao } },
        limit: 20,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => ({ docs: [] }))
    for (const parcela of parcelas) {
      await payload
        .delete({ collection: 'parcelas-filiacao', id: parcela.id, overrideAccess: true })
        .catch(() => {})
    }
    await payload
      .delete({ collection: 'filiacoes', id: criados.filiacao, overrideAccess: true })
      .catch(() => {})
  }
  if (criados.atleta) {
    await payload
      .delete({ collection: 'atletas', id: criados.atleta, overrideAccess: true })
      .catch(() => {})
  }
  if (criados.pessoa) {
    await payload
      .delete({ collection: 'pessoas', id: criados.pessoa, overrideAccess: true })
      .catch(() => {})
  }
}

let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null

try {
  const atleta = await payload.create({
    collection: 'atletas',
    overrideAccess: true,
    data: {
      _verified: true,
      aceitePrivacidade: { aceitoEm: new Date().toISOString(), versao: '2026-10' },
      cpf,
      dataNascimento: '2000-05-12T00:00:00-03:00',
      email,
      nome,
      password: senha,
      sexo: 'M',
      status: 'ativo',
      telefone: '98999990000',
      cidade: 'São Luís',
      uf: 'MA',
    },
  })
  criados.atleta = atleta.id

  const conta = await payload.findByID({
    collection: 'atletas',
    id: atleta.id,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
  })
  if (typeof conta.pessoa === 'number') criados.pessoa = conta.pessoa
  if (!criados.pessoa) throw new Error('A conta de teste não ganhou o registro de pessoa.')

  const filiacao = await payload.create({
    collection: 'filiacoes',
    overrideAccess: true,
    data: {
      categoria: 'adulto',
      pagamento: 'pendente',
      pessoa: criados.pessoa,
      quantidadeParcelas: 1,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'atleta',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 200,
    },
  })
  criados.filiacao = filiacao.id

  const { docs: parcelas } = await payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacao.id } },
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })
  if (parcelas[0]) {
    await payload.update({
      collection: 'parcelas-filiacao',
      id: parcelas[0].id,
      overrideAccess: true,
      data: { status: 'pago' },
    })
  }

  const ativa = await payload.update({
    collection: 'filiacoes',
    id: filiacao.id,
    overrideAccess: true,
    data: { status: 'ativa' },
  })
  if (!ativa.numeroRegistro) throw new Error('A filiação de teste não ganhou número de registro.')

  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)

  await page.goto(`${base}/area/entrar`)
  await page.fill('#email', email)
  await page.fill('#senha', senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL(`${base}/area`, { timeout: 30_000 })
  await page.getByRole('heading', { name: 'Minha filiação' }).waitFor()

  verificar(
    'área do atleta mostra atalho para a carteirinha',
    (await page.getByRole('link', { name: 'Carteirinha', exact: true }).count()) > 0 ||
      (await page.getByRole('link', { name: 'Abrir carteirinha' }).count()) > 0,
  )

  await page.goto(`${base}/area/carteirinha`)
  await page.getByRole('heading', { name: 'Minha carteirinha' }).waitFor()
  const textoCartao = await page.locator('body').innerText()
  verificar('carteirinha mostra nome do atleta', textoCartao.includes(nome))
  verificar('carteirinha mostra número de registro', textoCartao.includes(ativa.numeroRegistro))
  verificar('carteirinha mostra validade e tipo', textoCartao.includes('Atleta') && textoCartao.includes('2027'))
  verificar(
    'carteirinha mostra QR e não expõe o CPF completo',
    (await page.locator('.carteirinha .qr-pix svg').count()) > 0 && !textoCartao.includes(cpf),
  )
  await page.screenshot({ path: '.docs/e2e-carteirinha.png', fullPage: true })

  const linkVerificacao = await page
    .getByRole('link', { name: 'Abrir verificação' })
    .first()
    .getAttribute('href')
  verificar('carteirinha oferece verificação pública', Boolean(linkVerificacao))

  const linkPdf = await page.getByRole('link', { name: 'Baixar PDF' }).first().getAttribute('href')
  verificar('carteirinha oferece download do PDF', Boolean(linkPdf))

  if (linkPdf) {
    const pdf = await page.request.get(`${base}${linkPdf}`)
    const bytes = await pdf.body()
    verificar(
      'download do PDF autenticado retorna PDF',
      pdf.status() === 200 &&
        (pdf.headers()['content-type'] || '').includes('application/pdf') &&
        bytes.subarray(0, 5).toString() === '%PDF-',
      `HTTP ${pdf.status()}`,
    )

    const anonimo = await request.newContext()
    const semSessao = await anonimo.get(`${base}${linkPdf}`)
    verificar(
      'download do PDF exige sessão do atleta',
      semSessao.status() === 401,
      `HTTP ${semSessao.status()}`,
    )
    await anonimo.dispose()
  }

  if (linkVerificacao) {
    const anonimoVerificacao = await request.newContext()
    const publica = await anonimoVerificacao.get(linkVerificacao)
    const textoPublico = await publica.text()
    verificar(
      'verificação pública funciona sem login',
      publica.status() === 200 && textoPublico.includes('Vínculo ativo'),
      `HTTP ${publica.status()}`,
    )
    await anonimoVerificacao.dispose()

    await page.goto(linkVerificacao)
    await page.getByRole('heading', { name: 'Verificação de carteirinha' }).waitFor()
    const textoVerificacao = await page.locator('body').innerText()
    verificar(
      'verificação pública confirma o vínculo ativo',
      textoVerificacao.includes('Vínculo ativo') &&
        textoVerificacao.includes(nome) &&
        textoVerificacao.includes(ativa.numeroRegistro),
    )
    verificar('verificação pública não expõe CPF', !textoVerificacao.includes(cpf))
  }

  const anonimo = await request.newContext()
  const semLogin = await anonimo.get(`${base}/area/carteirinha`, { maxRedirects: 0 })
  verificar(
    'carteirinha na área exige login',
    semLogin.status() === 307 || semLogin.status() === 302,
    `HTTP ${semLogin.status()}`,
  )
  const tokenRuim = `${base}/verificar-filiacao/${filiacao.id}.invalida`
  const respostaRuim = await anonimo.get(tokenRuim)
  verificar('token adulterado de verificação é recusado', respostaRuim.status() === 404, `HTTP ${respostaRuim.status()}`)
  await anonimo.dispose()

  const falhas = resultados.filter((r) => !r.ok)
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações E2E da carteirinha passaram.`)
  if (falhas.length > 0) {
    console.error('Falhas:', falhas)
    process.exitCode = 1
  }
} catch (erro) {
  console.error('Erro inesperado no E2E da carteirinha', erro)
  process.exitCode = 1
} finally {
  if (browser) await browser.close().catch(() => {})
  await limpar()
}

if (process.exitCode && process.exitCode !== 0) process.exit(process.exitCode)
