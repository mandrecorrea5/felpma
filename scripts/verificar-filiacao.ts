/**
 * Verificação do módulo de filiação (API local, hooks e isolamento).
 *
 *   pnpm verificar:filiacao
 *   (precisa de DATABASE_URL apontando para um banco migrado)
 *
 * Não sobe o site: exercita a API local, a tabela de valores, a geração de
 * número/Pix, a filiação de menor pelo responsável e a leitura por conta.
 * Cria dados marcados com [TESTE] e apaga tudo no fim.
 */
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { cnpjValido } from '../src/lib/cnpj'
import { categoriaFiliacaoPorIdade } from '../src/lib/filiacao/categoria'
import {
  filiacaoDaConta,
  filiacoesDaConta,
  parcelasDaFiliacao,
  valorDaFiliacao,
} from '../src/lib/filiacao/consultas'
import { permiteParcelamento } from '../src/lib/filiacao/constantes'
import { dividirEmParcelas } from '../src/lib/filiacao/parcelas'
import { formatarNumeroRegistro } from '../src/lib/filiacao/numero'
import { crc16 } from '../src/lib/filiacao/pix'
import { idDoRelacionamento } from '../src/lib/filiacao/pessoas'
import { situacaoDaFiliacao } from '../src/lib/filiacao/estado'

const payload = await getPayload({ config })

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

const cpfConta = cpfValidoFake(baseCpf(11))
const cpfOutra = cpfValidoFake(baseCpf(22))
const cpfMenor = cpfValidoFake(baseCpf(33))
const cpfArbitro = cpfValidoFake(baseCpf(44))
const emailConta = `teste.filiacao.${sufixo}@felpma.test`
const emailOutra = `teste.filiacao.outra.${sufixo}@felpma.test`
const senha = 'TesteSeguro2027'
const cnpj = '11222333000181'

const criados = {
  atletas: [] as number[],
  clubes: [] as number[],
  dependentes: [] as number[],
  filiacoes: [] as number[],
  pessoas: [] as number[],
}

const limpar = async () => {
  for (const id of criados.filiacoes) {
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
  for (const id of criados.filiacoes) {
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
let limpando = false

try {
  // ------------------------------------------------------------- configuração
  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: {
      filiacaoAberta: true,
      pixChave: 'pix@felpma.test',
      pixCidade: configOriginal.pixCidade ?? 'SAO LUIS',
      pixNomeRecebedor: configOriginal.pixNomeRecebedor ?? 'FELPMA',
      pixTitular: configOriginal.pixTitular ?? 'FELPMA',
      publicarValores: configOriginal.publicarValores ?? false,
      temporadaAtual: 2027,
      textoComprovante: configOriginal.textoComprovante ?? 'Envie o comprovante.',
      textoPagamento: configOriginal.textoPagamento ?? 'Pague pelo Pix.',
    },
  })

  // ------------------------------------------------------------- tabela
  const valores = await payload.find({
    collection: 'valores-filiacao',
    where: { and: [{ temporada: { equals: 2027 } }, { ativo: { equals: true } }] },
    limit: 30,
    depth: 0,
    overrideAccess: true,
  })
  verificar('tabela 2027 tem os dez valores', valores.totalDocs === 10, `${valores.totalDocs} registros`)

  const valorAdulto = await valorDaFiliacao({ categoria: 'adulto', temporada: 2027, tipo: 'atleta' })
  const valorTecnico = await valorDaFiliacao({ categoria: null, temporada: 2027, tipo: 'tecnico' })
  const valorClube = await valorDaFiliacao({ categoria: null, temporada: 2027, tipo: 'clube' })
  const valorSocial = await valorDaFiliacao({
    categoria: null,
    temporada: 2027,
    tipo: 'atleta-social',
  })
  verificar('adulto = 200', Number(valorAdulto?.valor) === 200, String(valorAdulto?.valor))
  verificar('treinador = 150', Number(valorTecnico?.valor) === 150, String(valorTecnico?.valor))
  verificar('clube = 300', Number(valorClube?.valor) === 300, String(valorClube?.valor))
  verificar(
    'Atleta Social configurado (tarifa própria)',
    Boolean(valorSocial),
    `R$ ${String(valorSocial?.valor ?? '?')}`,
  )
  verificar(
    'parcelamento só para Atleta regular e Treinador',
    permiteParcelamento('atleta') &&
      permiteParcelamento('tecnico') &&
      !permiteParcelamento('atleta-social') &&
      !permiteParcelamento('arbitro') &&
      !permiteParcelamento('clube'),
  )

  verificar('categoria de adulto', categoriaFiliacaoPorIdade('2000-05-12', 2027) === 'adulto')
  verificar('categoria de menor', categoriaFiliacaoPorIdade('2014-03-10', 2027) === 'sub13')

  // ------------------------------------------------------------- conta adulta
  const atleta = await payload.create({
    collection: 'atletas',
    overrideAccess: true,
    data: {
      aceitePrivacidade: { aceitoEm: new Date().toISOString(), versao: '2026-10' },
      cpf: cpfConta,
      dataNascimento: '2000-05-12T00:00:00-03:00',
      email: emailConta,
      nome: `[TESTE] Filiação ${sufixo}`,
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
  const pessoaContaId = idDoRelacionamento(conta.pessoa)
  if (pessoaContaId) criados.pessoas.push(pessoaContaId)
  verificar('conta ganhou pessoa automaticamente', Boolean(pessoaContaId))

  const pessoaConta = pessoaContaId
    ? await payload.findByID({ collection: 'pessoas', id: pessoaContaId, depth: 0, overrideAccess: true })
    : null
  verificar('pessoa da conta tem CPF mascarado', Boolean(pessoaConta?.cpfMascara))

  // ------------------------------------------------------------- menor
  const dependente = await payload.create({
    collection: 'dependentes',
    overrideAccess: true,
    data: {
      cpf: cpfMenor,
      dataNascimento: '2014-03-10T00:00:00-03:00',
      nome: `[TESTE] Menor ${sufixo}`,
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
    showHiddenFields: true,
    overrideAccess: true,
  })
  const pessoaMenorId = idDoRelacionamento(dependenteCompleto.pessoa)
  if (pessoaMenorId) criados.pessoas.push(pessoaMenorId)
  verificar('dependente com CPF ganhou pessoa', Boolean(pessoaMenorId))

  // ------------------------------------------------------------- filiação adulta (3x)
  const afiliacao = await payload.create({
    collection: 'filiacoes',
    overrideAccess: true,
    data: {
      categoria: 'adulto',
      pagamento: 'pendente',
      pessoa: pessoaContaId as number,
      quantidadeParcelas: 3,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'atleta',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 200,
    },
  })
  criados.filiacoes.push(afiliacao.id)

  verificar('chave composta gerada', afiliacao.chave === `p${pessoaContaId}:atleta:2027`, afiliacao.chave ?? '')
  verificar('rótulo do painel gerado', Boolean(afiliacao.rotulo), afiliacao.rotulo ?? '')
  verificar('número só nasce na aprovação', !afiliacao.numeroRegistro)

  const parcelasIniciais = await parcelasDaFiliacao(afiliacao.id)
  verificar('3x gerou três parcelas', parcelasIniciais.length === 3, `${parcelasIniciais.length} parcelas`)
  verificar(
    'parcelas somam o valor da anuidade',
    Math.round(
      parcelasIniciais.reduce((soma, parcela) => soma + Number(parcela.valor ?? 0), 0) * 100,
    ) === 20000,
  )
  const valoresEsperados = dividirEmParcelas(200, 3)
  verificar(
    'divisão dos centavos correta (66,67 + 66,67 + 66,66)',
    parcelasIniciais.every(
      (parcela, indice) =>
        Math.round(Number(parcela.valor ?? 0) * 100) ===
        Math.round(valoresEsperados[indice] * 100),
    ),
    parcelasIniciais.map((parcela) => String(parcela.valor)).join(' / '),
  )
  verificar(
    'cada parcela tem Pix',
    parcelasIniciais.every((parcela) => Boolean(parcela.pixCopiaECola)),
  )
  const primeiraParcela = parcelasIniciais[0]
  verificar(
    'Pix da 1ª parcela com valor 66,67 e CRC válido',
    Boolean(
      primeiraParcela?.pixCopiaECola?.includes('540566.67') &&
        primeiraParcela.pixCopiaECola.endsWith(
          crc16(primeiraParcela.pixCopiaECola.slice(0, -4)),
        ),
    ),
  )
  verificar(
    'Pix das parcelas usa txid da parcela',
    Boolean(primeiraParcela?.pixCopiaECola?.includes('P1')),
  )
  verificar('Pix legacy da filiação não é mais gerado', !afiliacao.pixCopiaECola)
  verificar(
    'vencimentos mensais (1ª na solicitação)',
    Boolean(
      parcelasIniciais[0]?.vencimento &&
        parcelasIniciais[1]?.vencimento &&
        parcelasIniciais[2]?.vencimento &&
        new Date(parcelasIniciais[1].vencimento).getMonth() !==
          new Date(parcelasIniciais[0].vencimento).getMonth(),
    ),
  )

  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: {
      filiacaoAberta: true,
      pixChave: 'pix2@felpma.test',
      pixCidade: configOriginal.pixCidade ?? 'SAO LUIS',
      pixNomeRecebedor: configOriginal.pixNomeRecebedor ?? 'FELPMA',
      pixTitular: configOriginal.pixTitular ?? 'FELPMA',
      publicarValores: configOriginal.publicarValores ?? false,
      temporadaAtual: 2027,
      textoComprovante: configOriginal.textoComprovante ?? 'Envie o comprovante.',
      textoPagamento: configOriginal.textoPagamento ?? 'Pague pelo Pix.',
    },
  })
  const parcelasComPixNovo = await parcelasDaFiliacao(afiliacao.id)
  verificar(
    'trocar a chave Pix regenera o Pix das parcelas',
    parcelasComPixNovo.every((parcela) =>
      Boolean(parcela.pixCopiaECola?.includes('pix2@felpma.test')),
    ),
  )
  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: {
      filiacaoAberta: true,
      pixChave: 'pix@felpma.test',
      pixCidade: configOriginal.pixCidade ?? 'SAO LUIS',
      pixNomeRecebedor: configOriginal.pixNomeRecebedor ?? 'FELPMA',
      pixTitular: configOriginal.pixTitular ?? 'FELPMA',
      publicarValores: configOriginal.publicarValores ?? false,
      temporadaAtual: 2027,
      textoComprovante: configOriginal.textoComprovante ?? 'Envie o comprovante.',
      textoPagamento: configOriginal.textoPagamento ?? 'Pague pelo Pix.',
    },
  })

  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[0].id,
    overrideAccess: true,
    data: { valor: 70 },
  })
  const comValorAjustado = await payload.findByID({
    collection: 'filiacoes',
    id: afiliacao.id,
    depth: 0,
    overrideAccess: true,
  })
  verificar(
    'valor total acompanha a soma das parcelas',
    Math.round(Number(comValorAjustado.valor ?? 0) * 100) === 20333,
    String(comValorAjustado.valor),
  )
  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[0].id,
    overrideAccess: true,
    data: { valor: 66.67 },
  })

  // Tentar forçar "pago" sem pagar parcela não pode furar o controle.
  const pagamentoForcado = await payload.update({
    collection: 'filiacoes',
    id: afiliacao.id,
    overrideAccess: true,
    data: { pagamento: 'pago' },
  })
  verificar(
    'pagamento manual não vira pago com parcela em aberto',
    pagamentoForcado.pagamento === 'pendente',
  )

  let ativouCedo = false
  try {
    await payload.update({
      collection: 'filiacoes',
      id: afiliacao.id,
      overrideAccess: true,
      data: { status: 'ativa' },
    })
  } catch {
    ativouCedo = true
  }
  verificar('não ativa com parcelas em aberto', ativouCedo)

  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[0].id,
    overrideAccess: true,
    data: { status: 'pago' },
  })
  const aposPrimeira = await payload.findByID({
    collection: 'filiacoes',
    id: afiliacao.id,
    depth: 0,
    overrideAccess: true,
  })
  verificar('pagamento continua pendente após a 1ª parcela', aposPrimeira.pagamento === 'pendente')

  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[1].id,
    overrideAccess: true,
    data: { status: 'pago' },
  })
  const aposSegunda = await payload.findByID({
    collection: 'filiacoes',
    id: afiliacao.id,
    depth: 0,
    overrideAccess: true,
  })
  verificar('pagamento continua pendente após a 2ª parcela', aposSegunda.pagamento === 'pendente')

  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[2].id,
    overrideAccess: true,
    data: { status: 'pago' },
  })
  const paga = await payload.findByID({
    collection: 'filiacoes',
    id: afiliacao.id,
    depth: 0,
    overrideAccess: true,
  })
  verificar('pagamento fica pago só depois da última parcela', paga.pagamento === 'pago')
  verificar('pagamentoEm preenchido', Boolean(paga.pagamentoEm))
  const parcelasPagas = await parcelasDaFiliacao(afiliacao.id)
  verificar(
    'Pix das parcelas é limpo após o pagamento',
    parcelasPagas.every((parcela) => !parcela.pixCopiaECola),
  )

  const aprovada = await payload.update({
    collection: 'filiacoes',
    id: afiliacao.id,
    overrideAccess: true,
    data: { status: 'ativa' },
  })
  verificar(
    'número gerado na aprovação',
    aprovada.numeroRegistro ===
      formatarNumeroRegistro({ id: afiliacao.id, temporada: 2027, tipo: 'atleta' }),
    aprovada.numeroRegistro ?? '',
  )
  verificar('aprovadaEm preenchida', Boolean(aprovada.aprovadaEm))
  verificar('situação ativa calculada', situacaoDaFiliacao(aprovada) === 'ativa')

  // Reabrir uma parcela de filiação ativa: ela volta para em análise.
  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[2].id,
    overrideAccess: true,
    data: { status: 'pendente' },
  })
  const reaberta = await payload.findByID({
    collection: 'filiacoes',
    id: afiliacao.id,
    depth: 0,
    overrideAccess: true,
  })
  verificar(
    'desmarcar a última parcela reabre a filiação (em análise)',
    reaberta.status === 'em-analise' && reaberta.pagamento === 'pendente',
  )
  await payload.update({
    collection: 'parcelas-filiacao',
    id: parcelasIniciais[2].id,
    overrideAccess: true,
    data: { status: 'pago' },
  })
  const reativavel = await payload.findByID({
    collection: 'filiacoes',
    id: afiliacao.id,
    depth: 0,
    overrideAccess: true,
  })
  verificar('pagamento volta a pago após regularizar a parcela', reativavel.pagamento === 'pago')
  await payload.update({
    collection: 'filiacoes',
    id: afiliacao.id,
    overrideAccess: true,
    data: { status: 'ativa' },
  })

  let duplicou = false
  try {
    await payload.create({
      collection: 'filiacoes',
      overrideAccess: true,
      data: {
        categoria: 'adulto',
        pagamento: 'pendente',
        pessoa: pessoaContaId as number,
        quantidadeParcelas: 1,
        status: 'solicitada',
        temporada: 2027,
        tipo: 'atleta',
        validaAte: '2027-12-31T23:59:59-03:00',
        validaDe: '2027-01-01T00:00:00-03:00',
        valor: 200,
      },
    })
  } catch {
    duplicou = true
  }
  verificar('duplicidade por dono/tipo/temporada bloqueada', duplicou)

  // ------------------------------------------------------------- isolamento
  const doDono = await filiacaoDaConta(atleta, afiliacao.id)
  verificar('dono vê a própria filiação', Boolean(doDono))

  const outra = await payload.create({
    collection: 'atletas',
    overrideAccess: true,
    data: {
      aceitePrivacidade: { aceitoEm: new Date().toISOString(), versao: '2026-10' },
      cpf: cpfOutra,
      dataNascimento: '1985-08-20T00:00:00-03:00',
      email: emailOutra,
      nome: `[TESTE] Outra conta ${sufixo}`,
      password: senha,
      sexo: 'F',
      status: 'ativo',
    },
  })
  criados.atletas.push(outra.id)
  const outraCompleta = await payload.findByID({
    collection: 'atletas',
    id: outra.id,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
  })
  const pessoaOutraId = idDoRelacionamento(outraCompleta.pessoa)
  if (pessoaOutraId) criados.pessoas.push(pessoaOutraId)

  const deOutro = await filiacaoDaConta(outra, afiliacao.id)
  verificar('outra conta não vê a filiação', deOutro === null)

  // ------------------------------------------------------------- menor
  const afiliacaoMenor = await payload.create({
    collection: 'filiacoes',
    overrideAccess: true,
    data: {
      categoria: 'sub13',
      pagamento: 'pendente',
      pessoa: pessoaMenorId as number,
      quantidadeParcelas: 1,
      responsavel: atleta.id,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'atleta',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 100,
    },
  })
  criados.filiacoes.push(afiliacaoMenor.id)

  const responsavelVe = await filiacaoDaConta(atleta, afiliacaoMenor.id)
  verificar('responsável vê a filiação do menor', Boolean(responsavelVe))
  const outraNaoVeMenor = await filiacaoDaConta(outra, afiliacaoMenor.id)
  verificar('outra conta não vê a filiação do menor', outraNaoVeMenor === null)

  const lista = await filiacoesDaConta(atleta)
  verificar(
    'lista da conta traz adulto e menor',
    lista.some((f) => f.id === afiliacao.id) && lista.some((f) => f.id === afiliacaoMenor.id),
  )

  // ------------------------------------------------------------- árbitro sem conta
  const pessoaArbitro = await payload.create({
    collection: 'pessoas',
    overrideAccess: true,
    data: {
      cpf: cpfArbitro,
      dataNascimento: '1980-01-01T00:00:00-03:00',
      nome: `[TESTE] Árbitro ${sufixo}`,
      sexo: 'M',
      status: 'ativo',
    },
  })
  criados.pessoas.push(pessoaArbitro.id)

  const afiliacaoArbitro = await payload.create({
    collection: 'filiacoes',
    overrideAccess: true,
    data: {
      pagamento: 'pendente',
      pessoa: pessoaArbitro.id,
      quantidadeParcelas: 1,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'arbitro',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 0,
    },
  })
  criados.filiacoes.push(afiliacaoArbitro.id)
  verificar('árbitro é isento', afiliacaoArbitro.pagamento === 'isento')
  verificar('árbitro não tem Pix', !afiliacaoArbitro.pixCopiaECola)
  verificar('árbitro tem valor zero', Number(afiliacaoArbitro.valor) === 0)

  // ------------------------------------------------------------- clube
  verificar('CNPJ de teste válido', cnpjValido(cnpj))
  const clube = await payload.create({
    collection: 'clubes',
    overrideAccess: true,
    data: {
      cidade: 'São Luís',
      cnpj,
      nome: `[TESTE] Clube ${sufixo}`,
      responsavel: pessoaContaId as number,
      status: 'ativo',
      uf: 'MA',
    },
  })
  criados.clubes.push(clube.id)
  verificar('CNPJ normalizado e formatado', clube.cnpj === cnpj && Boolean(clube.cnpjFormatado))

  const afiliacaoClube = await payload.create({
    collection: 'filiacoes',
    overrideAccess: true,
    data: {
      clube: clube.id,
      pagamento: 'pendente',
      quantidadeParcelas: 1,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'clube',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 300,
    },
  })
  criados.filiacoes.push(afiliacaoClube.id)
  verificar('chave do clube', afiliacaoClube.chave === `c${clube.id}:clube:2027`, afiliacaoClube.chave ?? '')
  const parcelasClube = await parcelasDaFiliacao(afiliacaoClube.id)
  verificar('clube tem uma única parcela (não parcela)', parcelasClube.length === 1)
  verificar('clube tem Pix na parcela', Boolean(parcelasClube[0]?.pixCopiaECola))

  // ------------------------------------------------------------- Atleta Social (sem parcelamento)
  const afiliacaoSocial = await payload.create({
    collection: 'filiacoes',
    overrideAccess: true,
    data: {
      pagamento: 'pendente',
      pessoa: pessoaOutraId as number,
      quantidadeParcelas: 1,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'atleta-social',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 0,
    },
  })
  criados.filiacoes.push(afiliacaoSocial.id)
  verificar('Atleta Social é isento (tarifa zero)', afiliacaoSocial.pagamento === 'isento')
  const parcelasSocial = await parcelasDaFiliacao(afiliacaoSocial.id)
  verificar('Atleta Social não gera parcelamento', parcelasSocial.length === 0)
  verificar(
    'chave do Atleta Social',
    afiliacaoSocial.chave === `p${pessoaOutraId}:atleta-social:2027`,
    afiliacaoSocial.chave ?? '',
  )

  let socialVirouRegular = false
  try {
    await payload.create({
      collection: 'filiacoes',
      overrideAccess: true,
      data: {
        categoria: 'adulto',
        pagamento: 'pendente',
        pessoa: pessoaOutraId as number,
        quantidadeParcelas: 1,
        status: 'solicitada',
        temporada: 2027,
        tipo: 'atleta',
        validaAte: '2027-12-31T23:59:59-03:00',
        validaDe: '2027-01-01T00:00:00-03:00',
        valor: 200,
      },
    })
  } catch {
    socialVirouRegular = true
  }
  verificar(
    'Atleta Social não pode abrir Atleta regular na mesma temporada',
    socialVirouRegular,
  )

  // ------------------------------------------------------------- acesso da API
  let negado = false
  try {
    await payload.find({
      collection: 'filiacoes',
      limit: 1,
      overrideAccess: false,
      user: { ...atleta, collection: 'atletas' },
    })
  } catch {
    negado = true
  }
  verificar('atleta não lê filiações sem overrideAccess', negado)

  // ------------------------------------------------------------- resultado
  const falhas = resultados.filter((r) => !r.ok)
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações passaram.`)
  if (falhas.length > 0) {
    console.error('Falhas:', falhas)
    process.exitCode = 1
  }
} catch (erro) {
  console.error('Erro inesperado na verificação de filiação', erro)
  process.exitCode = 1
} finally {
  if (!limpando) {
    limpando = true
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
}

if (process.exitCode && process.exitCode !== 0) process.exit(process.exitCode)
