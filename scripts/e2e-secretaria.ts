/**
 * E2E do papel `secretaria` no painel.
 *
 *   pnpm e2e:secretaria
 *
 * Exige o site rodando em NEXT_PUBLIC_SERVER_URL e o banco migrado. Cria um
 * usuário secretaria e uma pessoa de teste, entra no /admin e confere:
 *  - a secretaria cria pessoa/clube/filiação/valor/arquivo (links de criação);
 *  - o formulário de Pessoas tem o CPF editável e o CPF existente é exibido
 *    decifrado (não o enc:v1:);
 *  - conteúdo e configurações do site aparecem somente-leitura;
 *  - a lista de usuários mostra só o próprio usuário.
 *
 * Apaga os dados de teste no fim.
 */
import { chromium } from 'playwright'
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
const email = `teste.secretaria.admin.${sufixo}@felpma.test`
const senha = 'TesteSeguro2027'
const cpf = cpfValidoFake(String((Date.now() + 909) % 1_000_000_000).padStart(9, '0'))

const secretaria = await payload.create({
  collection: 'users',
  overrideAccess: true,
  data: { nome: `[TESTE] Secretaria Admin ${sufixo}`, email, password: senha, role: 'secretaria' },
})

const pessoa = await payload.create({
  collection: 'pessoas',
  overrideAccess: true,
  data: {
    cpf,
    dataNascimento: '1988-04-20T00:00:00-03:00',
    nome: `[TESTE] Pessoa Admin ${sufixo}`,
    sexo: 'F',
    status: 'ativo',
  },
})

const filiacao = await payload.create({
  collection: 'filiacoes',
  overrideAccess: true,
  data: {
    categoria: 'adulto',
    pagamento: 'pendente',
    pessoa: pessoa.id,
    quantidadeParcelas: 3,
    status: 'solicitada',
    temporada: 2027,
    tipo: 'atleta',
    validaAte: '2027-12-31T23:59:59-03:00',
    validaDe: '2027-01-01T00:00:00-03:00',
    valor: 200,
  },
})
const { docs: parcelas } = await payload.find({
  collection: 'parcelas-filiacao',
  where: { filiacao: { equals: filiacao.id } },
  sort: 'numero',
  limit: 10,
  depth: 0,
  overrideAccess: true,
})
const criados = {
  filiacao: filiacao.id,
  parcela: parcelas[0]?.id ?? null,
  pessoa: pessoa.id,
  usuario: secretaria.id,
}

if (parcelas.length !== 3) {
  throw new Error(`E2E da secretaria esperava 3 parcelas; encontrou ${parcelas.length}.`)
}
let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null

try {
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
  page.setDefaultTimeout(30_000)

  // Login no painel
  await page.goto(`${base}/admin/login`)
  await page.fill('input[name="email"]', email)
  await page.fill('input[name="password"]', senha)
  await page.locator('button[type="submit"]').click()
  await page.waitForURL(`${base}/admin`, { timeout: 30_000 })
  await page.waitForLoadState('networkidle')
  const dashboard = await page.locator('body').innerText()
  verificar('secretaria entra no painel', dashboard.includes('Filiação'))
  verificar(
    'dashboard mostra o grupo Filiação',
    await page.locator('a[href="/admin/collections/pessoas"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/filiacoes"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/parcelas-filiacao"]').count() > 0,
  )
  verificar(
    'dashboard oferece criação nas coleções da Filiação',
    await page.locator('a[href="/admin/collections/pessoas/create"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/filiacoes/create"]').count() > 0,
  )
  verificar(
    'dashboard não oferece criação de conteúdo',
    (await page.locator('a[href="/admin/collections/noticias/create"]').count()) === 0,
  )
  verificar(
    'dashboard mostra Cadastros e Inscrições para consulta',
    await page.locator('a[href="/admin/collections/atletas"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/dependentes"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/formularios-inscricao"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/inscricoes"]').count() > 0 &&
      await page.locator('a[href="/admin/collections/arquivos-inscricao"]').count() > 0,
  )
  verificar(
    'dashboard mostra o atalho de cadastros aguardando ativação',
    (await page.getByRole('link', { name: /Cadastros aguardando ativação/ }).count()) > 0,
  )
  await page.screenshot({ path: '.docs/e2e-secretaria-admin.png', fullPage: true })

  // Parcelas: tela de controle da secretaria
  await page.goto(`${base}/admin/collections/parcelas-filiacao`)
  await page.waitForLoadState('networkidle')
  const textoParcelas = await page.locator('body').innerText()
  verificar(
    'secretaria vê as três parcelas da filiação',
    textoParcelas.includes('Parcelas de filiação') &&
      textoParcelas.includes('Parcela 1') &&
      textoParcelas.includes('Parcela 2') &&
      textoParcelas.includes('Parcela 3'),
  )
  verificar(
    'lista de parcelas não oferece criação para a secretaria',
    (await page.locator('a[href="/admin/collections/parcelas-filiacao/create"]').count()) === 0,
  )
  await page.screenshot({ path: '.docs/e2e-secretaria-parcelas.png', fullPage: true })

  if (criados.parcela) {
    await page.goto(`${base}/admin/collections/parcelas-filiacao/${criados.parcela}`)
    await page.waitForLoadState('networkidle')
    const textoParcela = await page.locator('body').innerText()
    verificar(
      'secretaria abre a parcela e vê os controles',
      textoParcela.includes('Parcela 1') &&
        textoParcela.includes('Status') &&
        textoParcela.includes('Vencimento') &&
        textoParcela.includes('Observações internas') &&
        (await page.locator('input[name="valor"]').count()) === 1,
    )
    await page.screenshot({ path: '.docs/e2e-secretaria-parcela.png', fullPage: true })
  }

  // Pessoas: formulário com CPF editável e CPF existente decifrado
  await page.goto(`${base}/admin/collections/pessoas/create`)
  await page.waitForLoadState('networkidle')
  verificar(
    'formulário de Pessoa tem campo CPF editável',
    (await page.locator('input[name="cpf"]').count()) === 1 &&
      (await page.locator('input[name="cpf"]').isVisible()),
  )

  await page.goto(`${base}/admin/collections/pessoas/${criados.pessoa}`)
  await page.waitForLoadState('networkidle')
  const cpfNoFormulario = await page.locator('input[name="cpf"]').inputValue()
  verificar(
    'CPF existente aparece decifrado no formulário',
    cpfNoFormulario === cpf,
    cpfNoFormulario.startsWith('enc:') ? 'veio cifrado' : 'ok',
  )
  await page.screenshot({ path: '.docs/e2e-secretaria-pessoa.png', fullPage: true })

  // Filiações: criação disponível
  await page.goto(`${base}/admin/collections/filiacoes/create`)
  await page.waitForLoadState('networkidle')
  verificar(
    'secretaria abre o formulário de nova filiação',
    page.url().endsWith('/admin/collections/filiacoes/create') &&
      (await page.locator('body').innerText()).includes('Filiação'),
  )

  // Conteúdo: leitura sem criação
  await page.goto(`${base}/admin/collections/noticias`)
  await page.waitForLoadState('networkidle')
  verificar(
    'secretaria lê notícias, mas não cria notícia',
    (await page.locator('body').innerText()).includes('Notícias') &&
      (await page.locator('a[href="/admin/collections/noticias/create"]').count()) === 0,
  )
  await page.goto(`${base}/admin/collections/atletas`)
  await page.waitForLoadState('networkidle')
  verificar(
    'secretaria consulta contas de atleta, mas não cria conta',
    (await page.locator('body').innerText()).includes('Contas de atleta') &&
      (await page.locator('a[href="/admin/collections/atletas/create"]').count()) === 0,
  )

  const modulosInscricao = [
    { caminho: 'dependentes', rotulo: 'Dependentes (menores)' },
    { caminho: 'formularios-inscricao', rotulo: 'Formulários de inscrição' },
    { caminho: 'inscricoes', rotulo: 'Inscrições' },
    { caminho: 'arquivos-inscricao', rotulo: 'Arquivos de inscrição' },
  ]
  for (const modulo of modulosInscricao) {
    await page.goto(`${base}/admin/collections/${modulo.caminho}`)
    await page.waitForLoadState('networkidle')
    verificar(
      `secretaria vê ${modulo.rotulo}, mas não cria`,
      (await page.locator('body').innerText()).includes(modulo.rotulo) &&
        (await page.locator(`a[href="/admin/collections/${modulo.caminho}/create"]`).count()) === 0,
    )
  }

  // Globais: ConfigFiliacao editável, Configuracoes somente-leitura
  await page.goto(`${base}/admin/globals/config-filiacao`)
  await page.waitForLoadState('networkidle')
  verificar(
    'secretaria edita Configurações de filiação',
    await page.locator('input[name="temporadaAtual"]').count() === 1 &&
      (await page.getByRole('button', { name: 'Salvar' }).count()) > 0,
  )
  await page.goto(`${base}/admin/globals/configuracoes`)
  await page.waitForLoadState('networkidle')
  verificar(
    'secretaria não edita Configurações do site',
    (await page.getByRole('button', { name: 'Salvar' }).count()) === 0,
  )

  // Usuários: só o próprio
  await page.goto(`${base}/admin/collections/users`)
  await page.waitForLoadState('networkidle')
  const textoUsuarios = await page.locator('body').innerText()
  verificar(
    'lista de usuários mostra só a própria secretaria',
    textoUsuarios.includes(email) && !textoUsuarios.includes('admin@felpma.org.br'),
  )

  const falhas = resultados.filter((r) => !r.ok)
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações do painel da secretaria passaram.`)
  if (falhas.length > 0) {
    console.error('Falhas:', falhas)
    process.exitCode = 1
  }
} catch (erro) {
  console.error('Erro inesperado no E2E da secretaria', erro)
  process.exitCode = 1
} finally {
  if (browser) await browser.close().catch(() => {})
  const { docs: restantes } = await payload
    .find({
      collection: 'parcelas-filiacao',
      where: { filiacao: { equals: criados.filiacao } },
      limit: 20,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => ({ docs: [] }))
  for (const parcela of restantes) {
    await payload
      .delete({ collection: 'parcelas-filiacao', id: parcela.id, overrideAccess: true })
      .catch(() => {})
  }
  await payload
    .delete({ collection: 'filiacoes', id: criados.filiacao, overrideAccess: true })
    .catch(() => {})
  await payload.delete({ collection: 'pessoas', id: criados.pessoa, overrideAccess: true }).catch(() => {})
  await payload.delete({ collection: 'users', id: criados.usuario, overrideAccess: true }).catch(() => {})
}

if (process.exitCode && process.exitCode !== 0) process.exit(process.exitCode)
