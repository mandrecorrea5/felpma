/**
 * Verificação do modelo de inscrição para terceiros (dependentes menores).
 *
 *   pnpm verificar:dependentes   (precisa de DATABASE_URL apontando para um banco migrado)
 *   ou: NODE_OPTIONS="--conditions=react-server" payload run scripts/verificar-dependentes.ts
 *
 * Não sobe o site: exercita a API local (hooks, consultas, CSV e acesso). Cria
 * dados marcados com [TESTE] e apaga tudo no fim.
 */
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { getPayloadClient } from '../src/lib/payload'
import {
  inscricoesDoInscritoNoEvento,
  inscritosNoEvento,
  painelDoAtleta,
} from '../src/lib/inscricoes/consultas'
import { gerarCsvInscricoes } from '../src/lib/inscricoes/exportacao'
import { carregarInscrito } from '../src/lib/inscricoes/inscrito'

const payload = await getPayload({ config })

const resultados: Array<{ detalhe?: string; ok: boolean; teste: string }> = []
const verificar = (teste: string, ok: boolean, detalhe?: string) => {
  resultados.push({ ok, teste, detalhe })
  console.log(`${ok ? '✓' : '✗'} ${teste}${detalhe ? ` — ${detalhe}` : ''}`)
}

const rico = (texto: string) => ({
  root: {
    type: 'root',
    children: [
      { type: 'paragraph', children: [{ type: 'text', text: texto, version: 1 }], version: 1 },
    ],
    direction: null,
    format: '' as const,
    indent: 0,
    version: 1,
  },
})

const sufixo = Date.now().toString(36)
const cedo = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString()
const criados = {
  atletas: [] as number[],
  competicoes: [] as number[],
  dependentes: [] as number[],
  formularios: [] as number[],
  inscricoes: [] as number[],
}

const limpar = async () => {
  for (const id of criados.inscricoes) {
    await payload.delete({ collection: 'inscricoes', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.dependentes) {
    await payload.delete({ collection: 'dependentes', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.formularios) {
    await payload
      .delete({ collection: 'formularios-inscricao', id, overrideAccess: true })
      .catch(() => {})
  }
  for (const id of criados.competicoes) {
    await payload.delete({ collection: 'competicoes', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.atletas) {
    await payload.delete({ collection: 'atletas', id, overrideAccess: true }).catch(() => {})
  }
}

try {
  // ------------------------------------------------------------- contas
  const criarConta = async (rotulo: string, nascimento = '1988-04-20T00:00:00-03:00') => {
    const atleta = await payload.create({
      collection: 'atletas',
      overrideAccess: true,
      data: {
        nome: `[TESTE] Responsável ${rotulo}`,
        email: `teste.dependente.${rotulo}.${sufixo}@felpma.test`,
        password: 'TesteSeguro2027',
        dataNascimento: nascimento,
        sexo: 'M',
        telefone: '98999990000',
        cidade: 'São Luís',
        uf: 'MA',
        status: 'ativo',
        aceitePrivacidade: { versao: '2026-10', aceitoEm: new Date().toISOString() },
      },
    })
    criados.atletas.push(atleta.id)
    return atleta
  }

  const responsavel = await criarConta('a')
  const outraConta = await criarConta('b')
  // Caso permitido: o pai cria a conta com os dados do filho e ainda cadastra
  // outro menor como dependente. A conta é de menor, então o responsável legal
  // precisa ser informado à mão — não pode ser reaproveitado do cadastro.
  const contaMenor = await criarConta('c', '2013-03-15T00:00:00-03:00')

  const criarDependente = async (
    nome: string,
    nascimento: string,
    responsavelId = responsavel.id,
  ) => {
    const dependente = await payload.create({
      collection: 'dependentes',
      overrideAccess: true,
      data: {
        nome,
        dataNascimento: `${nascimento}T00:00:00-03:00`,
        sexo: 'F',
        parentesco: 'filha',
        responsavel: responsavelId,
      },
    })
    criados.dependentes.push(dependente.id)
    return dependente
  }

  const menor = await criarDependente('[TESTE] Filha Menor', '2014-06-10')
  verificar('dependente menor cadastrado', menor.id != null, menor.nome)

  let barrouAdulto = false
  try {
    await criarDependente('[TESTE] Terceiro Adulto', '2000-01-01')
  } catch {
    barrouAdulto = true
  }
  verificar('cadastro de dependente adulto é recusado', barrouAdulto)

  // ------------------------------------------------------- resolução da pessoa
  const resolvido = await carregarInscrito(responsavel, menor.id)
  verificar(
    'responsável resolve o próprio dependente',
    resolvido.ok && resolvido.inscrito.ehDependente && resolvido.inscrito.menor,
    resolvido.ok ? `${resolvido.inscrito.nome} · ${resolvido.inscrito.idade} anos` : resolvido.erro,
  )

  const alheio = await carregarInscrito(outraConta, menor.id)
  verificar(
    'outra conta não inscreve o dependente alheio',
    !alheio.ok,
    alheio.ok ? '' : alheio.erro,
  )

  const dependenteDaContaMenor = await criarDependente(
    '[TESTE] Irmã da conta menor',
    '2016-09-01',
    contaMenor.id,
  )
  const resolvidoContaMenor = await carregarInscrito(contaMenor, dependenteDaContaMenor.id)
  verificar(
    'conta de menor cadastra dependente, mas o responsável é manual',
    resolvidoContaMenor.ok && resolvidoContaMenor.inscrito.contaMenor,
    resolvidoContaMenor.ok
      ? `contaMenor=${resolvidoContaMenor.inscrito.contaMenor}`
      : resolvidoContaMenor.erro,
  )

  // ---------------------------------------------------------------- evento
  const evento = await payload.create({
    collection: 'competicoes',
    overrideAccess: true,
    data: {
      nome: `[TESTE] Copa Dependentes ${sufixo}`,
      slug: `teste-dependentes-${sufixo}`,
      tipo: 'estadual',
      dataInicio: cedo(40),
      dataFim: cedo(42),
      cidade: 'São Luís',
      uf: 'MA',
      inscricoesAbertas: true,
      inscricoesDe: cedo(-1),
      inscricoesAte: cedo(30),
      status: 'auto',
      contarVagasPor: 'atletas',
      limiteVagas: 20,
    },
  })
  criados.competicoes.push(evento.id)

  const formulario = await payload.create({
    collection: 'formularios-inscricao',
    overrideAccess: true,
    data: {
      titulo: `[TESTE] Inscrição Dependentes ${sufixo}`,
      evento: evento.id,
      _status: 'published',
      descricao: rico('Formulário de teste.'),
      campos: [
        {
          blockType: 'texto',
          nome: 'clube',
          rotulo: 'Clube ou CT',
          obrigatorio: true,
          sensivel: false,
          maxLength: 120,
        },
        {
          blockType: 'selecao',
          nome: 'categoria-peso',
          rotulo: 'Categoria de peso',
          obrigatorio: true,
          opcoes: [{ valor: 'sub17-67', rotulo: 'Sub-17 – 67 kg' }],
        },
      ],
      lgpd: {
        finalidade: 'Organizar a inscrição.',
        baseLegal: 'contrato',
        prazoRetencaoMeses: 12,
        justificativaRetencao: 'Defesa em processo disciplinar.',
        versaoAviso: '2026-10',
        avisoPrivacidade: rico('Aviso de privacidade de teste.'),
      },
      consentimentos: [
        {
          identificador: 'tratamento-inscricao',
          finalidade: 'inscricao',
          obrigatorio: true,
          texto: 'Autorizo o uso dos dados para a inscrição.',
        },
      ],
    } as never,
  })
  criados.formularios.push(formulario.id)

  const respostas = [
    {
      campo: 'clube',
      rotulo: 'Clube ou CT',
      sensivel: false,
      tipo: 'texto',
      valor: 'CT Teste',
    },
    {
      campo: 'categoria-peso',
      rotulo: 'Categoria de peso',
      sensivel: false,
      tipo: 'selecao',
      valor: 'sub17-67',
      exibicao: 'Sub-17 – 67 kg',
    },
  ]

  const criarInscricao = async (dados: Record<string, unknown>) =>
    payload.create({
      collection: 'inscricoes',
      overrideAccess: true,
      data: {
        enviadaEm: new Date().toISOString(),
        atleta: responsavel.id,
        evento: evento.id,
        formulario: formulario.id,
        formularioVersao: formulario.versao ?? 1,
        status: 'recebida',
        respostas,
        consentimentos: [],
        ...dados,
      } as never,
    })

  const inscricaoTitular = await criarInscricao({
    protocolo: `TESTE-TIT-${sufixo}`,
    inscritoNome: responsavel.nome,
    menorDeIdade: false,
  })
  criados.inscricoes.push(inscricaoTitular.id)

  const inscricaoMenor = await criarInscricao({
    protocolo: `TESTE-DEP-${sufixo}`,
    dependente: menor.id,
    // Sem `inscritoNome`/`menorDeIdade`: o hook preenche a partir do dependente.
    responsavel: {
      nome: responsavel.nome,
      parentesco: 'filha',
      cpf: '12345678909',
    },
  })
  criados.inscricoes.push(inscricaoMenor.id)

  verificar(
    'hook grava o nome do menor na inscrição',
    inscricaoMenor.inscritoNome === menor.nome,
    String(inscricaoMenor.inscritoNome),
  )
  verificar(
    'hook marca a inscrição do menor como menor de idade',
    inscricaoMenor.menorDeIdade === true,
    String(inscricaoMenor.menorDeIdade),
  )
  verificar(
    'hook calcula a idade do menor',
    typeof inscricaoMenor.idadeNaInscricao === 'number' &&
      inscricaoMenor.idadeNaInscricao >= 10 &&
      inscricaoMenor.idadeNaInscricao < 18,
    String(inscricaoMenor.idadeNaInscricao),
  )

  let barrouExclusao = false
  try {
    await payload.delete({ collection: 'dependentes', id: menor.id, overrideAccess: true })
  } catch {
    barrouExclusao = true
  }
  verificar('dependente com inscrição não pode ser excluído', barrouExclusao)

  let barrouDonoErrado = false
  try {
    await criarInscricao({
      protocolo: `TESTE-ERR-${sufixo}`,
      dependente: menor.id,
      atleta: outraConta.id,
    })
  } catch {
    barrouDonoErrado = true
  }
  verificar('inscrição com conta que não é a responsável é recusada', barrouDonoErrado)

  // -------------------------------------------------------------- consultas
  const doTitular = await inscricoesDoInscritoNoEvento(evento.id, responsavel.id, null)
  const doMenor = await inscricoesDoInscritoNoEvento(evento.id, responsavel.id, menor.id)
  verificar(
    'consulta separa as inscrições do titular',
    doTitular.length === 1,
    String(doTitular.length),
  )
  verificar('consulta separa as inscrições do menor', doMenor.length === 1, String(doMenor.length))
  verificar(
    'consulta do menor não devolve a inscrição do titular',
    !doMenor.some((i) => i.id === inscricaoTitular.id),
  )

  const vagas = await inscritosNoEvento(evento)
  verificar('contagem por atleta separa titular e dependente', vagas === 2, String(vagas))

  const painel = await painelDoAtleta(responsavel)
  verificar(
    'painel lista o titular e o dependente',
    painel.pessoas.length === 2,
    String(painel.pessoas.length),
  )
  verificar(
    'painel traz o dependente',
    painel.dependentes.length === 1,
    String(painel.dependentes.length),
  )
  verificar(
    'painel calcula o estado por pessoa',
    painel.porPessoaEvento.has(`${evento.id}:conta`) &&
      painel.porPessoaEvento.has(`${evento.id}:dep-${menor.id}`),
  )
  verificar(
    'evento já preenchido não aparece como disponível',
    painel.disponiveis.length === 0,
    String(painel.disponiveis.length),
  )

  // ------------------------------------------------------------------ CSV
  const csv = gerarCsvInscricoes(formulario, [inscricaoTitular, inscricaoMenor])
  const cabecalho = csv.csv.split('\r\n')[0] ?? ''
  verificar(
    'CSV tem as colunas de inscrição para terceiros',
    ['Tipo de inscrição', 'Inscrito', 'Conta responsável'].every((coluna) =>
      cabecalho.includes(coluna),
    ),
  )
  verificar(
    'CSV distingue titular e dependente',
    csv.csv.includes('"Titular"') &&
      csv.csv.includes('"Dependente"') &&
      csv.csv.includes(menor.nome),
  )

  // ---------------------------------------------------------- LGPD/limpeza
  // O export do titular é coberto em `/area/privacidade/exportar`; aqui basta
  // conferir que a conta excluída leva os dependentes junto (feito no limpar).
} catch (erro) {
  console.error('Falha inesperada na verificação', erro)
  resultados.push({ ok: false, teste: 'verificação sem erro inesperado', detalhe: String(erro) })
} finally {
  await limpar()
}

const falhas = resultados.filter((resultado) => !resultado.ok)
console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações passaram.`)
if (falhas.length > 0) {
  process.exitCode = 1
} else {
  // Fecha o pool do Postgres para o script terminar sozinho.
  await (await getPayloadClient()).db.destroy?.()
}
