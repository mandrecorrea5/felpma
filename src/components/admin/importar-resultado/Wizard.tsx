'use client'

import { useMemo, useRef, useState } from 'react'

import { CATEGORIAS_IDADE, SEXOS } from '@/lib/constants'
import type { AnaliseImportacao, CampoColuna } from '@/lib/importacao-resultados/tipos'

import { CORES, estilos } from './estilos'
import { TabelaConferencia } from './Tabela'
import type { CompeticaoOpcao, LinhaEdicao, RespostaImportacao, ResultadoOpcao } from './tipos'

type Props = {
  competicoes: CompeticaoOpcao[]
  resultadoIdInicial?: string
  resultados: ResultadoOpcao[]
}

type Etapa = 'arquivo' | 'conferencia' | 'pronto'

const lerArquivo = (arquivo: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const leitor = new FileReader()
    leitor.onload = () => resolve(String(leitor.result ?? '').replace(/^data:[^,]*,/, ''))
    leitor.onerror = () => reject(new Error('Não consegui ler o arquivo.'))
    leitor.readAsDataURL(arquivo)
  })

const postar = async <T,>(url: string, corpo: unknown): Promise<T> => {
  const resposta = await fetch(url, {
    body: JSON.stringify(corpo),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })

  const dados = (await resposta.json().catch(() => ({}))) as {
    erro?: string
    erros?: string[]
  }

  if (!resposta.ok) {
    const detalhe = dados.erros?.length ? ` ${dados.erros.slice(0, 3).join(' ')}` : ''
    throw new Error(`${dados.erro ?? `Falha (${resposta.status})`}${detalhe}`)
  }

  return dados as T
}

const ROTULO_CAMPO_CURTO: Partial<Record<CampoColuna, string>> = {
  arranco: 'Arranco (máx)',
  arremesso: 'Arremesso (máx)',
  atleta: 'Atleta',
  categoria: 'Categoria',
  categoriaIdade: 'Idade',
  clube: 'Clube',
  colocacao: 'Colocação',
  ignorar: 'ignorada',
  nascimento: 'Nascimento',
  nome: 'Nome',
  peso: 'Peso',
  pesoCorporal: 'Peso corporal',
  sobrenome: 'Sobrenome',
  sorteio: 'Sorteio',
  sexo: 'Sexo',
  tentativa: 'Tentativa',
  total: 'Total',
}

export function ImportarResultadoWizard({ competicoes, resultadoIdInicial, resultados }: Props) {
  const [etapa, setEtapa] = useState<Etapa>('arquivo')
  const [modoEntrada, setModoEntrada] = useState<'arquivo' | 'texto'>('arquivo')
  const [destino, setDestino] = useState<'existente' | 'novo'>(resultadoIdInicial ? 'existente' : 'novo')
  const [resultadoId, setResultadoId] = useState(resultadoIdInicial ?? '')
  const [modo, setModo] = useState<'acrescentar' | 'substituir'>('acrescentar')
  const [recalcular, setRecalcular] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [data, setData] = useState('')
  const [cidade, setCidade] = useState('')
  const [competicao, setCompeticao] = useState('')
  const [texto, setTexto] = useState('')
  const [sexoPadrao, setSexoPadrao] = useState<'' | 'F' | 'M'>('')
  const [idadePadrao, setIdadePadrao] = useState('')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [analise, setAnalise] = useState<AnaliseImportacao | null>(null)
  const [linhas, setLinhas] = useState<LinhaEdicao[]>([])
  const [erro, setErro] = useState<null | string>(null)
  const [carregando, setCarregando] = useState(false)
  const [soComAviso, setSoComAviso] = useState(false)
  const [resultado, setResultado] = useState<null | RespostaImportacao>(null)
  const campoArquivo = useRef<HTMLInputElement>(null)

  const dataReferencia = useMemo(() => {
    if (destino === 'existente') {
      return resultados.find((item) => String(item.id) === resultadoId)?.data ?? ''
    }
    return data
  }, [data, destino, resultadoId, resultados])

  // O que ainda falta para liberar o botão de ler o arquivo.
  const faltando: string[] = []
  if (destino === 'novo' && !titulo.trim()) faltando.push('o título do resultado')
  if (destino === 'novo' && !data) faltando.push('a data')
  if (destino === 'existente' && !resultadoId) faltando.push('o resultado existente')
  if (modoEntrada === 'arquivo' && !arquivo) faltando.push('o arquivo da súmula')
  if (modoEntrada === 'texto' && !texto.trim()) faltando.push('a tabela colada')
  const podeLer = faltando.length === 0 && !carregando

  const incluídas = linhas.filter((linha) => linha.incluir)
  const semPendencia = incluídas.every(
    (linha) => linha.atleta && linha.sexo && linha.categoriaIdade && linha.categoriaPeso,
  )

  const atualizar = (indice: number, campos: Partial<LinhaEdicao>) => {
    setLinhas((anteriores) =>
      anteriores.map((linha, posicao) => (posicao === indice ? { ...linha, ...campos } : linha)),
    )
  }

  const atualizarMovimento = (indice: number, campo: 'arranco' | 'arremesso', valor: number) => {
    setLinhas((anteriores) =>
      anteriores.map((linha, posicao) => {
        if (posicao !== indice) return linha
        const atualizada = { ...linha, [campo]: valor }
        const soma =
          atualizada.arranco > 0 && atualizada.arremesso > 0
            ? atualizada.arranco + atualizada.arremesso
            : 0
        return { ...atualizada, total: soma }
      }),
    )
  }

  const escolherCompeticao = (valor: string) => {
    setCompeticao(valor)
    const escolhida = competicoes.find((item) => String(item.id) === valor)
    if (!escolhida) return
    if (!cidade && escolhida.cidade) setCidade(escolhida.cidade)
    if (!data && escolhida.dataInicio) setData(escolhida.dataInicio.slice(0, 10))
  }

  const analisar = async () => {
    setErro(null)
    setCarregando(true)

    try {
      const corpo: Record<string, unknown> = {
        opcoes: {
          ...(dataReferencia ? { dataReferencia } : {}),
          ...(sexoPadrao ? { sexoPadrao } : {}),
          ...(idadePadrao ? { categoriaIdadePadrao: idadePadrao } : {}),
        },
      }

      if (modoEntrada === 'texto') {
        if (!texto.trim()) throw new Error('Cole a tabela antes de ler.')
        corpo.arquivo = { nome: 'tabela-colada.txt', texto }
      } else {
        if (!arquivo) throw new Error('Escolha o arquivo da súmula.')
        if (arquivo.size > 15 * 1024 * 1024) throw new Error('O arquivo passa de 15 MB.')
        corpo.arquivo = { base64: await lerArquivo(arquivo), nome: arquivo.name }
      }

      const resposta = await postar<AnaliseImportacao>('/api/resultados/analisar', corpo)
      setAnalise(resposta)
      setLinhas(
        resposta.linhas.map((linha, indice) => ({
          ...linha,
          chave: `${indice}-${linha.atleta}`,
          incluir: true,
        })),
      )
      if (destino === 'novo') {
        // A capa da planilha do owlcms traz o nome da competição e a cidade.
        if (!titulo && resposta.grade.titulo) setTitulo(resposta.grade.titulo)
        if (!cidade && resposta.grade.cidade) setCidade(resposta.grade.cidade)
      }
      setSoComAviso(false)
      setEtapa('conferencia')
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não consegui ler a súmula.')
    } finally {
      setCarregando(false)
    }
  }

  const importar = async () => {
    setErro(null)
    setCarregando(true)

    try {
      const enviar = incluídas.map((linha) => ({
        arranco: linha.arranco,
        arremesso: linha.arremesso,
        atleta: linha.atleta,
        categoriaIdade: linha.categoriaIdade,
        categoriaPeso: linha.categoriaPeso,
        clube: linha.clube,
        ...(linha.colocacao ? { colocacao: linha.colocacao } : {}),
        ...(linha.pesoCorporal ? { pesoCorporal: linha.pesoCorporal } : {}),
        sexo: linha.sexo,
        total: linha.total,
      }))

      const corpo =
        destino === 'existente'
          ? { linhas: enviar, modo, recalcularColocacao: recalcular, resultadoId }
          : {
              linhas: enviar,
              modo: 'substituir',
              novo: {
                ...(cidade ? { cidade } : {}),
                ...(competicao ? { competicao } : {}),
                data,
                titulo,
              },
              recalcularColocacao: recalcular,
            }

      const resposta = await postar<RespostaImportacao>('/api/resultados/importar', corpo)
      setResultado(resposta)
      setEtapa('pronto')
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não consegui gravar as linhas.')
    } finally {
      setCarregando(false)
    }
  }

  const reiniciar = () => {
    setEtapa('arquivo')
    setAnalise(null)
    setLinhas([])
    setResultado(null)
    setErro(null)
    setArquivo(null)
    setTexto('')
    if (campoArquivo.current) campoArquivo.current.value = ''
  }

  if (etapa === 'pronto' && resultado) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 720 }}>
        <div style={{ ...estilos.cartao, borderColor: '#86efac' }}>
          <h2 style={{ fontSize: 18, margin: '0 0 8px' }}>
            {resultado.criado ? 'Resultado criado' : 'Resultado atualizado'}
          </h2>
          <p style={{ color: CORES.fraco, fontSize: 14, margin: 0 }}>
            {resultado.linhas} {resultado.linhas === 1 ? 'linha' : 'linhas'} gravadas
            {resultado.ignoradas
              ? ` · ${resultado.ignoradas} ${resultado.ignoradas === 1 ? 'linha repetida ignorada' : 'linhas repetidas ignoradas'}`
              : ''}
            .
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <a href={resultado.url} style={estilos.botao}>
              Abrir o resultado
            </a>
            <button type="button" onClick={reiniciar} style={estilos.botaoSecundario}>
              Importar outro arquivo
            </button>
          </div>
        </div>
        <p style={{ color: CORES.fraco, fontSize: 13, margin: 0 }}>
          Confira a página pública do resultado. Se algo estiver fora de ordem, abra o resultado
          no painel e ajuste as linhas.
        </p>
      </div>
    )
  }

  if (etapa === 'conferencia' && analise) {
    const visiveis = linhas.filter((linha) => !soComAviso || linha.avisos.length > 0)
    const comAviso = linhas.filter((linha) => linha.avisos.length > 0).length

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ ...estilos.cartao, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ alignItems: 'flex-start', display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ fontSize: 18, margin: 0 }}>Confira antes de gravar</h2>
              <p style={{ color: CORES.fraco, fontSize: 13, margin: '4px 0 0' }}>
                {analise.grade.origem}
                {analise.grade.paginas ? ` · ${analise.grade.paginas} páginas` : ''}
                {analise.grade.titulo ? ` · ${analise.grade.titulo}` : ''}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Indicador rotulo="Atletas" valor={linhas.length} />
              <Indicador rotulo="Com aviso" valor={comAviso} alerta={comAviso > 0} />
              <Indicador rotulo="Sem total" valor={linhas.filter((l) => l.total <= 0).length} />
            </div>
          </div>

          {analise.avisos.length > 0 ? (
            <ul style={{ color: CORES.alerta, fontSize: 13, margin: 0, paddingLeft: 18 }}>
              {analise.avisos.map((aviso) => (
                <li key={aviso}>{aviso}</li>
              ))}
            </ul>
          ) : null}

          <details style={{ fontSize: 13 }}>
            <summary style={{ cursor: 'pointer', color: CORES.fraco }}>
              Colunas reconhecidas no arquivo
            </summary>
            <p style={{ color: CORES.fraco, margin: '8px 0 0' }}>
              {analise.grade.colunas
                .filter((coluna) => coluna.campo !== 'ignorar')
                .map(
                  (coluna) =>
                    `${coluna.titulo} → ${ROTULO_CAMPO_CURTO[coluna.campo] ?? coluna.campo}${coluna.grupo ? ` (${coluna.grupo})` : ''}`,
                )
                .join(' · ')}
            </p>
          </details>

          <div style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            <label style={{ alignItems: 'center', display: 'flex', cursor: 'pointer', fontSize: 13, gap: 6 }}>
              <input
                type="checkbox"
                checked={soComAviso}
                onChange={(evento) => setSoComAviso(evento.target.checked)}
              />
              Mostrar só linhas com aviso ({comAviso})
            </label>

            <label style={{ alignItems: 'center', display: 'flex', cursor: 'pointer', fontSize: 13, gap: 6 }}>
              <input
                type="checkbox"
                checked={recalcular}
                onChange={(evento) => setRecalcular(evento.target.checked)}
              />
              Recalcular a colocação pelo total
            </label>

            {destino === 'existente' ? (
              <label style={{ alignItems: 'center', display: 'flex', cursor: 'pointer', fontSize: 13, gap: 6 }}>
                <input
                  type="checkbox"
                  checked={modo === 'substituir'}
                  onChange={(evento) => setModo(evento.target.checked ? 'substituir' : 'acrescentar')}
                />
                Substituir as linhas já existentes
              </label>
            ) : null}
          </div>
        </div>

        <TabelaConferencia
          aoAlternarTodas={(incluir) =>
            setLinhas((anteriores) => anteriores.map((linha) => ({ ...linha, incluir })))
          }
          aoAtualizar={atualizar}
          aoAtualizarMovimento={atualizarMovimento}
          incluidas={incluídas.length}
          linhas={linhas}
          visiveis={visiveis}
        />

        {erro ? <p style={{ color: '#b91c1c', fontSize: 13, margin: 0 }}>{erro}</p> : null}

        <div style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <button type="button" onClick={importar} disabled={carregando || incluídas.length === 0 || !semPendencia} style={{ ...estilos.botao, opacity: carregando ? 0.6 : 1 }}>
            {carregando
              ? 'Gravando…'
              : `Importar ${incluídas.length} ${incluídas.length === 1 ? 'atleta' : 'atletas'}`}
          </button>
          <button type="button" onClick={reiniciar} style={estilos.botaoSecundario} disabled={carregando}>
            Voltar
          </button>
          {!semPendencia ? (
            <span style={{ color: CORES.alerta, fontSize: 13 }}>
              Há linha sem nome, sexo, idade ou peso — corrija ou desmarque.
            </span>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 920 }}>
      <div style={{ ...estilos.cartao, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <fieldset style={{ border: 0, display: 'flex', flexDirection: 'column', gap: 12, margin: 0, padding: 0 }}>
          <legend style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Onde gravar</legend>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <label style={{ alignItems: 'center', cursor: 'pointer', display: 'flex', fontSize: 13, gap: 7 }}>
              <input
                type="radio"
                name="destino"
                checked={destino === 'novo'}
                onChange={() => setDestino('novo')}
              />
              Criar um resultado novo
            </label>
            <label style={{ alignItems: 'center', cursor: 'pointer', display: 'flex', fontSize: 13, gap: 7 }}>
              <input
                type="radio"
                name="destino"
                checked={destino === 'existente'}
                onChange={() => setDestino('existente')}
              />
              Acrescentar a um resultado que já existe
            </label>
          </div>

          {destino === 'novo' ? (
            <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={estilos.rotulo} htmlFor="importar-titulo">
                  Título do resultado
                </label>
                <input
                  id="importar-titulo"
                  value={titulo}
                  onChange={(evento) => setTitulo(evento.target.value)}
                  placeholder="Ex.: Resultado da Copa Kairós 2026"
                  style={estilos.campo}
                />
              </div>
              <div>
                <label style={estilos.rotulo} htmlFor="importar-data">
                  Data
                </label>
                <input
                  id="importar-data"
                  type="date"
                  value={data}
                  onChange={(evento) => setData(evento.target.value)}
                  style={estilos.campo}
                />
              </div>
              <div>
                <label style={estilos.rotulo} htmlFor="importar-cidade">
                  Cidade
                </label>
                <input
                  id="importar-cidade"
                  value={cidade}
                  onChange={(evento) => setCidade(evento.target.value)}
                  placeholder="São Luís"
                  style={estilos.campo}
                />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={estilos.rotulo} htmlFor="importar-competicao">
                  Competição (opcional)
                </label>
                <select
                  id="importar-competicao"
                  value={competicao}
                  onChange={(evento) => escolherCompeticao(evento.target.value)}
                  style={estilos.campo}
                >
                  <option value="">—</option>
                  {competicoes.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nome}
                      {item.dataInicio ? ` · ${item.dataInicio.slice(0, 10).split('-').reverse().join('/')}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label style={estilos.rotulo} htmlFor="importar-resultado">
                Resultado existente
              </label>
              <select
                id="importar-resultado"
                value={resultadoId}
                onChange={(evento) => setResultadoId(evento.target.value)}
                style={estilos.campo}
              >
                <option value="">Escolha o resultado…</option>
                {resultados.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.titulo}
                    {item.data ? ` · ${item.data.slice(0, 10).split('-').reverse().join('/')}` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </fieldset>

        <div style={{ borderTop: `1px solid ${CORES.borda}`, paddingTop: 16 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button
              type="button"
              onClick={() => setModoEntrada('arquivo')}
              style={modoEntrada === 'arquivo' ? estilos.botaoSecundario : { ...estilos.botaoSecundario, opacity: 0.6 }}
            >
              PDF ou planilha
            </button>
            <button
              type="button"
              onClick={() => setModoEntrada('texto')}
              style={modoEntrada === 'texto' ? estilos.botaoSecundario : { ...estilos.botaoSecundario, opacity: 0.6 }}
            >
              Colar a tabela
            </button>
          </div>

          {modoEntrada === 'arquivo' ? (
            <div>
              <label style={estilos.rotulo} htmlFor="importar-arquivo">
                Arquivo da súmula
              </label>
              <input
                id="importar-arquivo"
                ref={campoArquivo}
                type="file"
                accept=".pdf,.xlsx,.xlsm,.csv,.tsv,.txt"
                onChange={(evento) => setArquivo(evento.target.files?.[0] ?? null)}
                style={{ ...estilos.campo, height: 'auto', padding: 8 }}
              />
              <p style={{ color: CORES.fraco, fontSize: 12, margin: '6px 0 0' }}>
                PDF da súmula oficial, planilha do owlcms (.xlsx) ou CSV. A planilha lê melhor que o
                PDF quando você tem as duas.
              </p>
            </div>
          ) : (
            <div>
              <label style={estilos.rotulo} htmlFor="importar-texto">
                Tabela colada (com a linha de títulos)
              </label>
              <textarea
                id="importar-texto"
                value={texto}
                onChange={(evento) => setTexto(evento.target.value)}
                rows={10}
                placeholder={'Atleta\tClube\tSexo\tCategoria\tArranco\tArremesso\tTotal\nSamir Trinta\tCTLPO-MA\tM\tSub-13 32 kg\t10\t10\t20'}
                style={{ ...estilos.campo, fontFamily: 'monospace', fontSize: 12, height: 'auto', padding: 10 }}
              />
            </div>
          )}
        </div>

        <div style={{ borderTop: `1px solid ${CORES.borda}`, paddingTop: 16 }}>
          <p style={{ color: CORES.fraco, fontSize: 12, margin: '0 0 10px' }}>
            Se a súmula não trouxer sexo ou categoria de idade (é comum em tabela só de marcas),
            escolha o padrão aqui:
          </p>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
            <div>
              <label style={estilos.rotulo} htmlFor="importar-sexo-padrao">
                Sexo padrão
              </label>
              <select
                id="importar-sexo-padrao"
                value={sexoPadrao}
                onChange={(evento) => setSexoPadrao(evento.target.value as '' | 'F' | 'M')}
                style={estilos.campo}
              >
                <option value="">Deduzir do arquivo</option>
                {SEXOS.map((sexo) => (
                  <option key={sexo.value} value={sexo.value}>
                    {sexo.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={estilos.rotulo} htmlFor="importar-idade-padrao">
                Categoria de idade padrão
              </label>
              <select
                id="importar-idade-padrao"
                value={idadePadrao}
                onChange={(evento) => setIdadePadrao(evento.target.value)}
                style={estilos.campo}
              >
                <option value="">Deduzir do arquivo</option>
                {CATEGORIAS_IDADE.map((categoria) => (
                  <option key={categoria.value} value={categoria.value}>
                    {categoria.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {erro ? <p style={{ color: '#b91c1c', fontSize: 13, margin: 0 }}>{erro}</p> : null}

      <div style={{ display: 'flex', gap: 12 }}>
        <button
          type="button"
          onClick={analisar}
          disabled={!podeLer}
          style={{ ...estilos.botao, opacity: podeLer ? 1 : 0.5 }}
        >
          {carregando ? 'Lendo…' : 'Ler súmula'}
        </button>
        {faltando.length > 0 && !carregando ? (
          <span style={{ color: CORES.fraco, fontSize: 13 }}>
            Falta informar {faltando.join(', ')}.
          </span>
        ) : null}
      </div>

      <p style={{ color: CORES.fraco, fontSize: 12, margin: 0 }}>
        Nada é gravado nesta etapa: primeiro você confere o que foi lido.
      </p>
    </div>
  )
}

function Indicador({ alerta, rotulo, valor }: { alerta?: boolean; rotulo: string; valor: number }) {
  return (
    <div
      style={{
        background: alerta ? '#fef3c7' : CORES.fundo,
        border: `1px solid ${alerta ? '#fcd34d' : CORES.borda}`,
        borderRadius: 6,
        minWidth: 78,
        padding: '6px 10px',
      }}
    >
      <div style={{ color: alerta ? CORES.alerta : CORES.fraco, fontSize: 11, textTransform: 'uppercase' }}>
        {rotulo}
      </div>
      <div style={{ fontSize: 18, fontWeight: 700 }}>{valor}</div>
    </div>
  )
}
