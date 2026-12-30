/**
 * E2E do fluxo de filiação na área do filiado.
 *
 *   pnpm e2e:filiacao
 *
 * Exige o site rodando em NEXT_PUBLIC_SERVER_URL e o banco migrado. Cria uma
 * conta de teste, um dependente e um clube, exercita o navegador (login,
 * solicitação, Pix, comprovante, menor, treinador e árbitro) e apaga tudo.
 */
import { chromium, request } from 'playwright'
import { getPayload, type Where } from 'payload'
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
const baseCpf = (offset: number): string =>
  String((Date.now() + offset) % 1_000_000_000).padStart(9, '0')
const cpfConta = cpfValidoFake(baseCpf(55))
const cpfMenor = cpfValidoFake(baseCpf(66))
const email = `teste.e2e.filiacao.${sufixo}@felpma.test`
const senha = 'TesteSeguro2027'
const nomeConta = 'Atleta Exemplo'
const nomeMenor = 'Menor Exemplo'
const nomeClube = 'Clube Exemplo'
const cnpj = '11222333000181'
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

const criados = {
  atletas: [] as number[],
  clubes: [] as number[],
  dependentes: [] as number[],
  filiacoes: [] as number[],
  pessoas: [] as number[],
}

const limpar = async () => {
  // As filiações criadas pelo navegador não passam por `criados.filiacoes`.
  // Busca pelas pessoas/contas/clubes do teste antes de apagar os donos.
  const condicoes: Where[] = []
  if (criados.pessoas.length > 0) condicoes.push({ pessoa: { in: criados.pessoas } })
  if (criados.atletas.length > 0) condicoes.push({ responsavel: { in: criados.atletas } })
  if (criados.clubes.length > 0) condicoes.push({ clube: { in: criados.clubes } })
  const idsFiliacoes = new Set<number>(criados.filiacoes)
  if (condicoes.length > 0) {
    const restantes = await payload.find({
      collection: 'filiacoes',
      where: { or: condicoes },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
    for (const filiacao of restantes.docs) idsFiliacoes.add(filiacao.id)
  }

  // O arquivo é privado e não some junto com a filiação: o FK vira null.
  // Apaga o upload antes da filiação para não deixar comprovante órfão.
  if (idsFiliacoes.size > 0) {
    const arquivos = await payload.find({
      collection: 'arquivos-filiacao',
      where: { filiacao: { in: [...idsFiliacoes] } },
      limit: 200,
      depth: 0,
      overrideAccess: true,
    })
    for (const arquivo of arquivos.docs) {
      await payload
        .delete({ collection: 'arquivos-filiacao', id: arquivo.id, overrideAccess: true })
        .catch(() => {})
    }
  }

  for (const id of idsFiliacoes) {
    const { docs: parcelas } = await payload
      .find({
        collection: 'parcelas-filiacao',
        where: { filiacao: { equals: id } },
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
  }

  for (const id of idsFiliacoes) {
    await payload.delete({ collection: 'filiacoes', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.clubes) {
    await payload.delete({ collection: 'clubes', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.dependentes) {
    await payload.delete({ collection: 'dependentes', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.atletas) {
    await payload.delete({ collection: 'atletas', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.pessoas) {
    await payload.delete({ collection: 'pessoas', id, overrideAccess: true }).catch(() => {})
  }
}

const configOriginal = await payload.findGlobal({ slug: 'config-filiacao', depth: 0 })
let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null

try {
  // ------------------------------------------------------------- dados de teste
  const atleta = await payload.create({
    collection: 'atletas',
    overrideAccess: true,
    data: {
      _verified: true,
      aceitePrivacidade: { aceitoEm: new Date().toISOString(), versao: '2026-10' },
      cpf: cpfConta,
      dataNascimento: '2000-05-12T00:00:00-03:00',
      email,
      nome: nomeConta,
      password: senha,
      sexo: 'M',
      status: 'ativo',
      telefone: '98999990000',
      cidade: 'São Luís',
      uf: 'MA',
    },
  })
  criados.atletas.push(atleta.id)

  const conta = await payload.findByID({
    collection: 'atletas',
    id: atleta.id,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
  })
  const pessoaContaId = conta.pessoa
  if (typeof pessoaContaId === 'number') criados.pessoas.push(pessoaContaId)

  const dependente = await payload.create({
    collection: 'dependentes',
    overrideAccess: true,
    data: {
      cpf: cpfMenor,
      dataNascimento: '2014-03-10T00:00:00-03:00',
      nome: nomeMenor,
      parentesco: 'filho',
      responsavel: atleta.id,
      sexo: 'F',
    },
  })
  criados.dependentes.push(dependente.id)

  const dependenteCompleto = await payload.findByID({
    collection: 'dependentes',
    id: dependente.id,
    depth: 0,
    overrideAccess: true,
  })
  if (typeof dependenteCompleto.pessoa === 'number') criados.pessoas.push(dependenteCompleto.pessoa)

  const clube = await payload.create({
    collection: 'clubes',
    overrideAccess: true,
    data: {
      cidade: 'São Luís',
      cnpj,
      nome: nomeClube,
      responsavel: pessoaContaId as number,
      status: 'ativo',
      uf: 'MA',
    },
  })
  criados.clubes.push(clube.id)

  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: {
      filiacaoAberta: true,
      pixChave: 'pix@felpma.test',
      pixCidade: 'SAO LUIS',
      pixNomeRecebedor: 'FELPMA',
      pixTitular: 'FELPMA',
      publicarValores: false,
      temporadaAtual: 2027,
      textoComprovante: configOriginal.textoComprovante ?? 'Envie o comprovante.',
      textoPagamento: configOriginal.textoPagamento ?? 'Pague pelo Pix.',
    },
  })

  // ------------------------------------------------------------- navegador
  browser = await chromium.launch({ headless: true })
  const context = await browser.newContext()
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)

  // Login
  await page.goto(`${base}/area/entrar`)
  await page.fill('#email', email)
  await page.fill('#senha', senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.waitForURL(`${base}/area`, { timeout: 30_000 })
  await page.getByRole('heading', { name: 'Minha filiação' }).waitFor()
  verificar('login e área com seção Minha filiação', true)

  // Área de filiação
  await page.goto(`${base}/area/filiacao`)
  await page.getByRole('heading', { name: nomeConta }).waitFor()
  await page.getByRole('heading', { name: nomeMenor }).waitFor()
  verificar('área lista titular e dependente', true)

  // Página pública: tabela oculta por padrão
  await page.goto(`${base}/filiacao`)
  const tabelaOculta = (await page.getByRole('heading', { name: 'Valores da filiação 2027' }).count()) === 0
  verificar('tabela de valores oculta no site por padrão', tabelaOculta)
  const ctaAtleta = await page.getByRole('link', { name: /Solicitar filiação de Atleta/ }).count()
  verificar('CTA público leva para a área', ctaAtleta > 0)

  // Publica a tabela e confere
  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: {
      filiacaoAberta: true,
      pixChave: 'pix@felpma.test',
      pixCidade: 'SAO LUIS',
      pixNomeRecebedor: 'FELPMA',
      pixTitular: 'FELPMA',
      publicarValores: true,
      temporadaAtual: 2027,
    },
  })
  await page.reload()
  await page.getByRole('heading', { name: 'Valores da filiação 2027' }).waitFor()
  verificar('tabela pública aparece quando publicada', true)
  verificar(
    'tabela pública mostra R$ 100,00',
    (await page.getByText(/R\$\s*100,00/).count()) > 0,
  )
  await page.getByRole('button', { name: /Clube/ }).click()
  const ctaClube = await page.getByRole('link', { name: 'Falar com a secretaria' }).count()
  verificar('clube não tem CTA de cadastro no site', ctaClube > 0)

  // Volta a ocultar
  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: {
      filiacaoAberta: true,
      pixChave: 'pix@felpma.test',
      pixCidade: 'SAO LUIS',
      pixNomeRecebedor: 'FELPMA',
      pixTitular: 'FELPMA',
      publicarValores: false,
      temporadaAtual: 2027,
    },
  })

  // ------------------------------------------------------------- atleta social (sem parcelamento)
  await page.goto(`${base}/area/filiacao`)
  const linkAtletaSocial = page.getByRole('link', {
    name: 'Filiar como atleta social',
    exact: true,
  })
  verificar('área oferece a modalidade Atleta Social', (await linkAtletaSocial.count()) > 0)
  await linkAtletaSocial.click()
  await page.waitForURL(/\/area\/filiacao\/solicitar\?tipo=atleta-social/)
  await page.getByRole('heading', { name: 'Resumo da solicitação' }).waitFor()
  verificar(
    'formulário de Atleta Social não oferece parcelamento e mostra Sem custo',
    (await page.getByText('Sem custo').count()) > 0 &&
      (await page.locator('#parcelas-2').count()) === 0 &&
      (await page.locator('#parcelas-3').count()) === 0,
  )
  await page.goto(`${base}/area/filiacao`)

  // ------------------------------------------------------------- atleta adulto
  await page.goto(`${base}/area/filiacao`)
  await page.getByRole('link', { name: 'Filiar como atleta', exact: true }).click()
  await page.waitForURL(/\/area\/filiacao\/solicitar\?tipo=atleta/)
  await page.getByRole('heading', { name: 'Resumo da solicitação' }).waitFor()
  verificar('formulário de atleta mostra R$ 200,00', (await page.getByText(/R\$\s*200,00/).count()) > 0)
  verificar(
    'formulário de atleta oferece parcelamento de até 3x',
    (await page.locator('#parcelas-2').count()) > 0 &&
      (await page.locator('#parcelas-3').count()) > 0,
  )
  await page.check('#parcelas-3')
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto'
    document.body.style.scrollBehavior = 'auto'
    window.scrollTo(0, 0)
  })
  await page.waitForTimeout(250)
  await page.screenshot({ path: '.docs/e2e-filiacao-solicitar.png', fullPage: true })
  await page.selectOption('#clubeVinculado', { label: nomeClube })
  await page.check('#aceite')
  await page.getByRole('button', { name: 'Enviar solicitação' }).click()
  await page.waitForURL(/\/area\/filiacao\/\d+$/)
  await page.locator('.qr-pix svg').first().waitFor()
  verificar('detalhe da filiação mostra QR Pix', true)
  verificar('detalhe mostra R$ 200,00', (await page.getByText(/R\$\s*200,00/).count()) > 0)
  verificar(
    'detalhe mostra as três parcelas do 3x',
    (await page.getByRole('heading', { name: /^Parcela \d de 3$/ }).count()) === 3,
  )

  // Comprovante
  await page.locator('input[name="arquivo"]').first().setInputFiles({
    buffer: png,
    mimeType: 'image/png',
    name: 'comprovante.png',
  })
  await page.getByRole('button', { name: 'Enviar comprovante' }).first().click()
  await page.getByText(/Comprovante enviado/).first().waitFor()
  verificar('comprovante aceito na área', true)

  const linkComprovante = await page
    .getByRole('link', { name: 'Abrir comprovante' })
    .first()
    .getAttribute('href')
  if (linkComprovante) {
    const baixar = await page.request.get(`${base}${linkComprovante}`)
    verificar('download do comprovante pela área', baixar.status() === 200, `HTTP ${baixar.status()}`)
    const anonimo = await request.newContext()
    const semSessao = await anonimo.get(`${base}${linkComprovante}`)
    verificar('download do comprovante exige sessão', semSessao.status() === 401, `HTTP ${semSessao.status()}`)
    await anonimo.dispose()
  } else {
    verificar('link do comprovante presente na área', false)
  }

  await page.goto(`${base}/area/filiacao`)
  await page.getByText('Em análise').first().waitFor()
  verificar('filiação passa para Em análise após o comprovante', true)
  verificar(
    'card mostra acompanhar pagamento',
    (await page.getByRole('link', { name: 'Acompanhar pagamento' }).count()) > 0,
  )
  verificar(
    'card mostra o progresso das parcelas',
    (await page.getByText('Parcelas: 0/3').count()) > 0,
  )
  verificar(
    'botão de nova filiação de atleta some',
    (await page.getByRole('link', { name: 'Filiar como atleta', exact: true }).count()) === 0,
  )

  // ------------------------------------------------------------- menor
  await page.getByRole('link', { name: 'Filiar este menor', exact: true }).click()
  await page.waitForURL(/\/area\/filiacao\/solicitar\?tipo=atleta&dependente=\d+/)
  await page.getByRole('heading', { name: 'Resumo da solicitação' }).waitFor()
  verificar('formulário do menor mostra R$ 100,00', (await page.getByText(/R\$\s*100,00/).count()) > 0)
  await page.check('#aceite')
  await page.getByRole('button', { name: 'Enviar solicitação' }).click()
  await page.waitForURL(/\/area\/filiacao\/\d+$/)
  await page.locator('.qr-pix svg').first().waitFor()
  verificar('filiação do menor mostra QR Pix', true)

  // ------------------------------------------------------------- treinador
  await page.goto(`${base}/area/filiacao`)
  await page.getByRole('link', { name: 'Filiar como treinador' }).click()
  await page.waitForURL(/\/area\/filiacao\/solicitar\?tipo=tecnico/)
  await page.getByRole('heading', { name: 'Resumo da solicitação' }).waitFor()
  verificar('formulário de treinador mostra R$ 150,00', (await page.getByText(/R\$\s*150,00/).count()) > 0)
  verificar(
    'formulário de treinador também oferece parcelamento',
    (await page.locator('#parcelas-3').count()) > 0,
  )
  await page.check('#parcelas-2')
  await page.check('#aceite')
  await page.getByRole('button', { name: 'Enviar solicitação' }).click()
  await page.waitForURL(/\/area\/filiacao\/\d+$/)
  await page.locator('.qr-pix svg').first().waitFor()
  verificar('filiação de treinador mostra QR Pix', true)

  // ------------------------------------------------------------- árbitro
  await page.goto(`${base}/area/filiacao`)
  await page.getByRole('link', { name: 'Registrar como árbitro' }).click()
  await page.waitForURL(/\/area\/filiacao\/solicitar\?tipo=arbitro/)
  await page.getByRole('heading', { name: 'Resumo da solicitação' }).waitFor()
  verificar('formulário de árbitro mostra Sem custo', (await page.getByText('Sem custo').count()) > 0)
  await page.check('#aceite')
  await page.getByRole('button', { name: 'Enviar solicitação' }).click()
  await page.waitForURL(/\/area\/filiacao\/\d+$/)
  await page.getByText('Sem custo').first().waitFor()
  verificar('filiação de árbitro não mostra QR Pix', (await page.locator('.qr-pix').count()) === 0)

  // ------------------------------------------------------------- resultado
  const falhas = resultados.filter((r) => !r.ok)
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações E2E passaram.`)
  if (falhas.length > 0) {
    console.error('Falhas:', falhas)
    process.exitCode = 1
  }
} catch (erro) {
  console.error('Erro inesperado no E2E de filiação', erro)
  process.exitCode = 1
} finally {
  if (browser) await browser.close().catch(() => {})
  await limpar()
  await payload
    .updateGlobal({
      slug: 'config-filiacao',
      data: {
        filiacaoAberta: configOriginal.filiacaoAberta ?? false,
        pixChave: configOriginal.pixChave ?? null,
        pixCidade: configOriginal.pixCidade ?? 'SAO LUIS',
        pixNomeRecebedor: configOriginal.pixNomeRecebedor ?? 'FELPMA',
        pixTitular: configOriginal.pixTitular ?? null,
        publicarValores: configOriginal.publicarValores ?? false,
        temporadaAtual: configOriginal.temporadaAtual ?? 2027,
        textoComprovante: configOriginal.textoComprovante ?? 'Envie o comprovante.',
        textoPagamento: configOriginal.textoPagamento ?? 'Pague pelo Pix.',
      },
    })
    .catch((erro) => console.error('Falha ao restaurar config-filiacao', erro))
}

if (process.exitCode && process.exitCode !== 0) process.exit(process.exitCode)
