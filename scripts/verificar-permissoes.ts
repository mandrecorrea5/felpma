/**
 * Verificação da matriz de permissões do papel `secretaria`.
 *
 *   pnpm verificar:permissoes
 *
 * Usa a API local com `overrideAccess: false` e um usuário de cada papel:
 *  - secretaria opera o grupo Filiação (pessoas, clubes, filiações, valores,
 *    configurações) e anexa documentos;
 *  - secretaria lê conta/dependente, mas não edita; lê só o próprio usuário;
 *    não edita conteúdo nem globais do site;
 *  - editor continua editando conteúdo e não entra na Filiação;
 *  - admin acessa os dois.
 *
 * Cria dados [TESTE] e apaga tudo no fim.
 */
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { cnpjValido } from '../src/lib/cnpj'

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

const cnpjValidoFake = (base12: string): string => {
  const digitos = base12.split('').map(Number)
  const calc = (ate: number, pesos: number[]) => {
    let soma = 0
    for (let i = 0; i < ate; i++) soma += digitos[i] * pesos[i]
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  digitos.push(calc(12, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  digitos.push(calc(13, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]))
  return digitos.join('')
}

const sufixo = Date.now().toString(36)
const baseCpf = (offset: number): string =>
  String((Date.now() + offset) % 1_000_000_000).padStart(9, '0')
const cpfConta = cpfValidoFake(baseCpf(101))
const cpfPessoa = cpfValidoFake(baseCpf(202))
const cnpj = cnpjValidoFake(`${String(Date.now()).slice(-8).padStart(8, '0')}0001`)
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

const usuario = <T extends { id: number | string; role?: string | null }>(u: T) => ({
  ...u,
  collection: 'users' as const,
})

const statusDoErro = (erro: unknown): number | undefined =>
  (erro as { status?: number } | null)?.status

type ResultadoTentativa =
  | { ok: true; valor: unknown }
  | { nome?: string; ok: false; status?: number }

const tentar = async (fn: () => Promise<unknown>): Promise<ResultadoTentativa> => {
  try {
    return { ok: true, valor: await fn() }
  } catch (erro) {
    return { ok: false, status: statusDoErro(erro), nome: (erro as { name?: string })?.name }
  }
}

const negado = async (fn: () => Promise<unknown>): Promise<boolean> => {
  const r = await tentar(fn)
  return !r.ok && (r.status === 403 || r.status === 401 || r.nome === 'Forbidden')
}

const criados = {
  atletas: [] as number[],
  centros: [] as number[],
  clubes: [] as number[],
  filiacoes: [] as number[],
  pessoas: [] as number[],
  arquivos: [] as number[],
  usuarios: [] as number[],
}

const limpar = async () => {
  for (const id of criados.arquivos) {
    await payload.delete({ collection: 'arquivos-filiacao', id, overrideAccess: true }).catch(() => {})
  }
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
  for (const id of criados.centros) {
    await payload.delete({ collection: 'centros', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.atletas) {
    await payload.delete({ collection: 'atletas', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.pessoas) {
    await payload.delete({ collection: 'pessoas', id, overrideAccess: true }).catch(() => {})
  }
  for (const id of criados.usuarios) {
    await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
  }
}

const criarUsuario = async (role: 'admin' | 'editor' | 'secretaria', rotulo: string) => {
  const u = await payload.create({
    collection: 'users',
    overrideAccess: true,
    data: {
      nome: `[TESTE] ${rotulo} ${sufixo}`,
      email: `teste.permissoes.${role}.${sufixo}@felpma.test`,
      password: 'TesteSeguro2027',
      role,
    },
  })
  criados.usuarios.push(u.id)
  return u
}

try {
  const admin = await criarUsuario('admin', 'Admin')
  const editor = await criarUsuario('editor', 'Editor')
  const secretaria = await criarUsuario('secretaria', 'Secretaria')
  const adminUser = usuario(admin)
  const editorUser = usuario(editor)
  const secretariaUser = usuario(secretaria)

  // ------------------------------------------------------------- conta de teste
  const atleta = await payload.create({
    collection: 'atletas',
    overrideAccess: true,
    data: {
      _verified: true,
      aceitePrivacidade: { aceitoEm: new Date().toISOString(), versao: '2026-10' },
      cpf: cpfConta,
      dataNascimento: '2000-05-12T00:00:00-03:00',
      email: `teste.permissoes.conta.${sufixo}@felpma.test`,
      nome: `[TESTE] Conta Permissões ${sufixo}`,
      password: 'TesteSeguro2027',
      sexo: 'M',
      status: 'ativo',
    },
  })
  criados.atletas.push(atleta.id)
  const atletaCompleto = await payload.findByID({
    collection: 'atletas',
    id: atleta.id,
    depth: 0,
    showHiddenFields: true,
    overrideAccess: true,
  })
  const pessoaDaContaId = atletaCompleto.pessoa
  if (typeof pessoaDaContaId === 'number') criados.pessoas.push(pessoaDaContaId)

  // ------------------------------------------------------------- pessoa pela secretaria
  const pessoaCriada = await payload.create({
    collection: 'pessoas',
    overrideAccess: false,
    user: secretariaUser,
    data: {
      cpf: cpfPessoa,
      dataNascimento: '1985-01-10T00:00:00-03:00',
      nome: `[TESTE] Árbitro Permissões ${sufixo}`,
      sexo: 'M',
      status: 'ativo',
    },
  })
  criados.pessoas.push(pessoaCriada.id)
  verificar('secretaria cria pessoa com CPF', pessoaCriada.id > 0)

  const pessoaLida = await payload.findByID({
    collection: 'pessoas',
    id: pessoaCriada.id,
    depth: 0,
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar('CPF da pessoa aparece para a secretaria', pessoaLida.cpf === cpfPessoa, String(pessoaLida.cpf ?? 'vazio'))
  verificar('índice cego do CPF fica oculto', !('cpfHash' in pessoaLida) || !pessoaLida.cpfHash)

  const semCpf = await tentar(() =>
    payload.create({
      collection: 'pessoas',
      overrideAccess: false,
      user: secretariaUser,
      data: {
        dataNascimento: '1985-01-10T00:00:00-03:00',
        nome: `[TESTE] Sem CPF ${sufixo}`,
        sexo: 'M',
      } as never,
    }),
  )
  verificar(
    'pessoa sem CPF é recusada na validação (não por permissão)',
    !semCpf.ok && semCpf.status === 400,
    semCpf.ok ? 'ok' : `status ${semCpf.status ?? 'sem status'}`,
  )

  verificar(
    'editor não cria pessoa',
    await negado(() =>
      payload.create({
        collection: 'pessoas',
        overrideAccess: false,
        user: editorUser,
        data: {
          cpf: cpfValidoFake(baseCpf(303)),
          dataNascimento: '1985-01-10T00:00:00-03:00',
          nome: `[TESTE] Editor Pessoa ${sufixo}`,
          sexo: 'M',
        },
      }),
    ),
  )
  verificar(
    'editor não lê pessoas',
    await negado(() =>
      payload.find({ collection: 'pessoas', overrideAccess: false, user: editorUser, limit: 1 }),
    ),
  )

  // ------------------------------------------------------------- conteúdo x filiação
  const centro = await payload.create({
    collection: 'centros',
    overrideAccess: false,
    user: editorUser,
    data: {
      cidade: 'São Luís',
      endereco: 'Rua de Teste, 1',
      nome: `[TESTE] CT Permissões ${sufixo}`,
      slug: `teste-permissoes-${sufixo}`,
    },
  })
  criados.centros.push(centro.id)
  verificar('editor continua criando conteúdo (CT)', centro.id > 0)

  verificar(
    'secretaria não cria conteúdo (CT)',
    await negado(() =>
      payload.create({
        collection: 'centros',
        overrideAccess: false,
        user: secretariaUser,
        data: {
          cidade: 'São Luís',
          endereco: 'Rua de Teste, 2',
          nome: `[TESTE] CT Secretaria ${sufixo}`,
          slug: `teste-secretaria-${sufixo}`,
        },
      }),
    ),
  )

  // ------------------------------------------------------------- clube pela secretaria
  verificar('CNPJ de teste válido', cnpjValido(cnpj), cnpj)
  const clube = await payload.create({
    collection: 'clubes',
    overrideAccess: false,
    user: secretariaUser,
    data: {
      cidade: 'São Luís',
      cnpj,
      nome: `[TESTE] Clube Permissões ${sufixo}`,
      responsavel: pessoaCriada.id,
      status: 'ativo',
      uf: 'MA',
    },
  })
  criados.clubes.push(clube.id)
  verificar('secretaria cria clube', clube.id > 0)

  // ------------------------------------------------------------- filiação de árbitro
  const filiacao = await payload.create({
    collection: 'filiacoes',
    overrideAccess: false,
    user: secretariaUser,
    data: {
      pagamento: 'pendente',
      pessoa: pessoaCriada.id,
      quantidadeParcelas: 1,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'arbitro',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 0,
    },
  })
  criados.filiacoes.push(filiacao.id)
  verificar('secretaria cria filiação de árbitro', filiacao.id > 0)
  verificar('árbitro nasce isento e sem Pix', filiacao.pagamento === 'isento' && !filiacao.pixCopiaECola)

  // ------------------------------------------------------------- parcelamento (controle da secretaria)
  const filiacaoParcelada = await payload.create({
    collection: 'filiacoes',
    overrideAccess: false,
    user: secretariaUser,
    data: {
      categoria: 'adulto',
      pagamento: 'pendente',
      pessoa: pessoaCriada.id,
      quantidadeParcelas: 3,
      status: 'solicitada',
      temporada: 2027,
      tipo: 'atleta',
      validaAte: '2027-12-31T23:59:59-03:00',
      validaDe: '2027-01-01T00:00:00-03:00',
      valor: 200,
    },
  })
  criados.filiacoes.push(filiacaoParcelada.id)

  const parcelasGeradas = await payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacaoParcelada.id } },
    sort: 'numero',
    limit: 10,
    depth: 0,
    overrideAccess: true,
  })
  verificar(
    'secretaria gera as três parcelas da filiação',
    parcelasGeradas.totalDocs === 3,
    `${parcelasGeradas.totalDocs} parcelas`,
  )

  const parcelasLidasPelaSecretaria = await payload.find({
    collection: 'parcelas-filiacao',
    where: { filiacao: { equals: filiacaoParcelada.id } },
    sort: 'numero',
    limit: 10,
    depth: 0,
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar(
    'secretaria lê as parcelas na tela de controle',
    parcelasLidasPelaSecretaria.totalDocs === 3,
    `${parcelasLidasPelaSecretaria.totalDocs} parcelas`,
  )
  verificar(
    'editor não lê as parcelas',
    await negado(() =>
      payload.find({
        collection: 'parcelas-filiacao',
        where: { filiacao: { equals: filiacaoParcelada.id } },
        limit: 1,
        overrideAccess: false,
        user: editorUser,
      }),
    ),
  )

  const primeiraParcela = parcelasGeradas.docs[0]
  if (primeiraParcela) {
    const parcelaPaga = await payload.update({
      collection: 'parcelas-filiacao',
      id: primeiraParcela.id,
      data: { status: 'pago' },
      overrideAccess: false,
      user: secretariaUser,
    })
    verificar('secretaria confirma uma parcela como paga', parcelaPaga.status === 'pago')

    const aposUmaParcela = await payload.findByID({
      collection: 'filiacoes',
      id: filiacaoParcelada.id,
      depth: 0,
      overrideAccess: true,
    })
    verificar(
      'pagamento da filiação segue pendente com duas parcelas em aberto',
      aposUmaParcela.pagamento === 'pendente',
    )

    verificar(
      'editor não atualiza a parcela',
      await negado(() =>
        payload.update({
          collection: 'parcelas-filiacao',
          id: primeiraParcela.id,
          data: { observacoes: `[TESTE] editor ${sufixo}` },
          overrideAccess: false,
          user: editorUser,
        }),
      ),
    )
    verificar(
      'secretaria não cria parcela (criação fica com o admin)',
      await negado(() =>
        payload.create({
          collection: 'parcelas-filiacao',
          data: {
            filiacao: filiacaoParcelada.id,
            numero: 2,
            valor: 1,
            vencimento: '2027-01-01T12:00:00-03:00',
            status: 'pendente',
          },
          overrideAccess: false,
          user: secretariaUser,
        }),
      ),
    )
  }

  const lidaPelaSecretaria = await payload.findByID({
    collection: 'filiacoes',
    id: filiacao.id,
    depth: 0,
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar('secretaria lê a filiação que criou', lidaPelaSecretaria.id === filiacao.id)

  verificar(
    'editor não lê a filiação',
    await negado(() =>
      payload.find({
        collection: 'filiacoes',
        where: { id: { equals: filiacao.id } },
        overrideAccess: false,
        user: editorUser,
        limit: 1,
      }),
    ),
  )
  verificar(
    'editor não atualiza a filiação',
    await negado(() =>
      payload.update({
        collection: 'filiacoes',
        id: filiacao.id,
        data: { observacoes: `[TESTE] editor ${sufixo}` },
        overrideAccess: false,
        user: editorUser,
      }),
    ),
  )

  const aprovada = await payload.update({
    collection: 'filiacoes',
    id: filiacao.id,
    data: { status: 'ativa' },
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar('secretaria aprova e gera o número', Boolean(aprovada.numeroRegistro), aprovada.numeroRegistro ?? '')

  // ------------------------------------------------------------- valores e config
  const valores = await payload.find({
    collection: 'valores-filiacao',
    where: { temporada: { equals: 2027 } },
    overrideAccess: false,
    user: secretariaUser,
    limit: 20,
  })
  verificar('secretaria lê a tabela de valores', valores.totalDocs === 10, `${valores.totalDocs} registros`)
  verificar(
    'editor não lê a tabela de valores',
    await negado(() =>
      payload.find({ collection: 'valores-filiacao', overrideAccess: false, user: editorUser, limit: 1 }),
    ),
  )

  const config = await payload.findGlobal({ slug: 'config-filiacao', depth: 0 })
  const configLida = await payload.findGlobal({
    slug: 'config-filiacao',
    depth: 0,
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar('secretaria lê a configuração de filiação', configLida.temporadaAtual === config.temporadaAtual)
  verificar(
    'editor não lê a configuração de filiação',
    await negado(() =>
      payload.findGlobal({
        slug: 'config-filiacao',
        depth: 0,
        overrideAccess: false,
        user: editorUser,
      }),
    ),
  )

  const textoOriginal = config.textoPagamento ?? ''
  const textoTeste = `${textoOriginal} [teste ${sufixo}]`
  const configCompleta = (patch: Record<string, unknown> = {}) => ({
    filiacaoAberta: config.filiacaoAberta,
    pixChave: config.pixChave ?? null,
    pixCidade: config.pixCidade ?? 'SAO LUIS',
    pixNomeRecebedor: config.pixNomeRecebedor ?? 'FELPMA',
    pixTitular: config.pixTitular ?? null,
    publicarValores: config.publicarValores,
    temporadaAtual: config.temporadaAtual,
    textoComprovante: config.textoComprovante ?? '',
    textoPagamento: config.textoPagamento ?? '',
    ...patch,
  })
  const atualizada = await payload.updateGlobal({
    slug: 'config-filiacao',
    data: configCompleta({ textoPagamento: textoTeste }),
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar('secretaria edita a configuração de filiação', atualizada.textoPagamento === textoTeste)
  await payload.updateGlobal({
    slug: 'config-filiacao',
    data: configCompleta({ textoPagamento: textoOriginal }),
    overrideAccess: true,
  })

  verificar(
    'secretaria não edita configurações do site',
    await negado(() =>
      payload.updateGlobal({
        slug: 'configuracoes',
        data: { sigla: 'FELPMA' },
        overrideAccess: false,
        user: secretariaUser,
      }),
    ),
  )
  verificar(
    'secretaria não edita a página editorial de filiação',
    await negado(() =>
      payload.updateGlobal({
        slug: 'filiacao',
        data: { introducao: 'teste' },
        overrideAccess: false,
        user: secretariaUser,
      }),
    ),
  )

  // ------------------------------------------------------------- conta e dependente
  const contaPelaSecretaria = await payload.find({
    collection: 'atletas',
    where: { id: { equals: atleta.id } },
    overrideAccess: false,
    user: secretariaUser,
    limit: 1,
  })
  verificar('secretaria vê os cadastros de atleta (contexto da filiação)', contaPelaSecretaria.totalDocs === 1)
  const contaPeloEditor = await payload.find({
    collection: 'atletas',
    where: { id: { equals: atleta.id } },
    overrideAccess: false,
    user: editorUser,
    limit: 1,
  })
  verificar('editor também lê a conta (permissão existente preservada)', contaPeloEditor.totalDocs === 1)

  const nomeOriginal = atleta.nome
  const updateConta = await tentar(() =>
    payload.update({
      collection: 'atletas',
      id: atleta.id,
      data: { nome: `${nomeOriginal} alterado` },
      overrideAccess: false,
      user: secretariaUser,
    }),
  )
  if (updateConta.ok) {
    await payload.update({
      collection: 'atletas',
      id: atleta.id,
      data: { nome: nomeOriginal },
      overrideAccess: true,
    })
  }
  verificar('secretaria não altera a conta do atleta', !updateConta.ok && updateConta.status === 403, updateConta.ok ? 'ok' : `status ${updateConta.status ?? 'sem status'}`)

  // ------------------------------------------------------------- cadastros e inscrições (leitura)
  const modulosDeLeitura = [
    ['atletas', 'os cadastros de atleta'],
    ['dependentes', 'os dependentes'],
    ['formularios-inscricao', 'os formulários de inscrição'],
    ['inscricoes', 'as inscrições'],
    ['arquivos-inscricao', 'os arquivos de inscrição'],
  ] as const
  for (const [colecao, rotulo] of modulosDeLeitura) {
    const leitura = await tentar(() =>
      payload.find({
        collection: colecao,
        overrideAccess: false,
        user: secretariaUser,
        limit: 1,
      }),
    )
    verificar(
      `secretaria vê ${rotulo}`,
      leitura.ok,
      leitura.ok ? undefined : `status ${leitura.status ?? 'erro'}`,
    )
  }

  const modulosSomenteLeitura = [
    ['atletas', 'uma conta de atleta'],
    ['dependentes', 'um dependente'],
    ['formularios-inscricao', 'um formulário de inscrição'],
    ['inscricoes', 'uma inscrição'],
    ['arquivos-inscricao', 'um arquivo de inscrição'],
  ] as const
  for (const [colecao, rotulo] of modulosSomenteLeitura) {
    verificar(
      `secretaria não cria ${rotulo}`,
      await negado(() =>
        payload.create({
          collection: colecao,
          overrideAccess: false,
          user: secretariaUser,
          data: {} as never,
        }),
      ),
    )
  }

  // ------------------------------------------------------------- usuários
  const usuariosDaSecretaria = await payload.find({
    collection: 'users',
    overrideAccess: false,
    user: secretariaUser,
    limit: 50,
  })
  verificar(
    'secretaria vê só o próprio usuário',
    usuariosDaSecretaria.totalDocs === 1 && usuariosDaSecretaria.docs[0]?.id === secretaria.id,
    `${usuariosDaSecretaria.totalDocs} registro(s)`,
  )
  verificar(
    'secretaria não lê outro usuário',
    await negado(() =>
      payload.findByID({
        collection: 'users',
        id: admin.id,
        overrideAccess: false,
        user: secretariaUser,
      }),
    ),
  )
  const usuariosDoEditor = await payload.find({
    collection: 'users',
    overrideAccess: false,
    user: editorUser,
    limit: 50,
  })
  verificar(
    'editor também vê só o próprio usuário',
    usuariosDoEditor.totalDocs === 1 && usuariosDoEditor.docs[0]?.id === editor.id,
    `${usuariosDoEditor.totalDocs} registro(s)`,
  )

  verificar(
    'secretaria não cria usuário',
    await negado(() =>
      payload.create({
        collection: 'users',
        overrideAccess: false,
        user: secretariaUser,
        data: {
          email: `teste.permissoes.invasor.${sufixo}@felpma.test`,
          nome: `[TESTE] Invasor ${sufixo}`,
          password: 'TesteSeguro2027',
          role: 'editor',
        },
      }),
    ),
  )
  verificar(
    'secretaria não edita outro usuário',
    await negado(() =>
      payload.update({
        collection: 'users',
        id: editor.id,
        data: { nome: `[TESTE] Editor alterado ${sufixo}` },
        overrideAccess: false,
        user: secretariaUser,
      }),
    ),
  )

  await tentar(() =>
    payload.update({
      collection: 'users',
      id: secretaria.id,
      data: { role: 'admin' },
      overrideAccess: false,
      user: secretariaUser,
    }),
  )
  const secretariaDepois = await payload.findByID({
    collection: 'users',
    id: secretaria.id,
    overrideAccess: true,
  })
  verificar(
    'secretaria não vira admin (campo Perfil é admin-only)',
    secretariaDepois.role === 'secretaria',
    String(secretariaDepois.role),
  )
  verificar('secretaria consegue atualizar o próprio nome', await (async () => {
    const r = await tentar(() =>
      payload.update({
        collection: 'users',
        id: secretaria.id,
        data: { nome: `[TESTE] Secretaria ${sufixo}` },
        overrideAccess: false,
        user: secretariaUser,
      }),
    )
    return r.ok
  })())

  // ------------------------------------------------------------- arquivo de filiação
  const arquivo = await payload.create({
    collection: 'arquivos-filiacao',
    overrideAccess: false,
    user: secretariaUser,
    data: {
      filiacao: filiacao.id,
      pessoa: pessoaCriada.id,
      tipoDocumento: 'atestado-medico',
      titulo: 'teste-permissoes.png',
    },
    file: {
      data: png,
      mimetype: 'image/png',
      name: `teste-permissoes-${sufixo}.png`,
      size: png.length,
    },
  })
  criados.arquivos.push(arquivo.id)
  verificar('secretaria anexa documento à filiação', arquivo.id > 0)

  const arquivoLido = await payload.findByID({
    collection: 'arquivos-filiacao',
    id: arquivo.id,
    depth: 0,
    overrideAccess: false,
    user: secretariaUser,
  })
  verificar('secretaria lê o documento que anexou', arquivoLido.id === arquivo.id)
  verificar(
    'editor não lê documentos de filiação',
    await negado(() =>
      payload.find({ collection: 'arquivos-filiacao', overrideAccess: false, user: editorUser, limit: 1 }),
    ),
  )

  // ------------------------------------------------------------- admin
  const pessoasAdmin = await payload.find({
    collection: 'pessoas',
    overrideAccess: false,
    user: adminUser,
    limit: 1,
  })
  verificar('admin acessa o grupo Filiação', pessoasAdmin.totalDocs >= 1)

  const falhas = resultados.filter((r) => !r.ok)
  console.log(`\n${resultados.length - falhas.length}/${resultados.length} verificações de permissão passaram.`)
  if (falhas.length > 0) {
    console.error('Falhas:', falhas)
    process.exitCode = 1
  }
} catch (erro) {
  console.error('Erro inesperado na verificação de permissões', erro)
  process.exitCode = 1
} finally {
  await limpar()
}

if (process.exitCode && process.exitCode !== 0) process.exit(process.exitCode)
