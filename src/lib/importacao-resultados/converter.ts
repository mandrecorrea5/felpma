/**
 * Da grade (linhas e colunas cruas) para as linhas do resultado.
 *
 * Aqui ficam as decisões de leitura: juntar nome e sobrenome, tirar sexo e
 * categoria da seção quando a linha não repete, escolher a marca válida do
 * arranco/arremesso, calcular o total e desconfiar do que não fecha. Tudo que
 * gera dúvida vira aviso — o painel mostra antes de gravar.
 */

import { lerCodigoCategoria, lerSexo, categoriaIdadePorAnos } from './categorias'
import { anoNascimento, capitalizarNome, dataISO, foiTentativaPerdida, normalizar, paraNumero, rotuloPeso, soMaiusculas } from './texto'
import type {
  AnaliseImportacao,
  CampoColuna,
  ColunaGrade,
  Grade,
  LinhaGrade,
  LinhaImportada,
  OpcoesAnalise,
} from './tipos'
import { CATEGORIAS_IDADE } from '../constants'

/** Junta os valores de todas as colunas daquele campo (nome + sobrenome). */
const valoresDoCampo = (linha: LinhaGrade, colunas: ColunaGrade[], campo: CampoColuna): string[] =>
  colunas
    .filter((coluna) => coluna.campo === campo)
    .map((coluna) => (linha.valores[coluna.indice] ?? '').trim())
    .filter(Boolean)

const textoDoCampo = (linha: LinhaGrade, colunas: ColunaGrade[], campo: CampoColuna): string =>
  valoresDoCampo(linha, colunas, campo).join(' ').replace(/\s+/g, ' ').trim()

/**
 * Reordena "SOBRENOME Nome" para "Nome SOBRENOME", que é como o site publica.
 *
 * O PDF cola sobrenome e nome na mesma célula quando o nome é comprido. O
 * sobrenome vem em caixa alta e o nome próprio não; é isso que separa os dois.
 */
export const reordenarNome = (texto: string): string => {
  const palavras = texto.split(/\s+/).filter(Boolean)
  if (palavras.length < 2) return texto

  const primeiraMinuscula = palavras.findIndex(
    (palavra) => !soMaiusculas(palavra) && palavra.replace(/[^A-Za-zÀ-ÿ]/g, '').length > 1,
  )

  // Já começa pelo nome próprio: nada a reordenar.
  if (primeiraMinuscula <= 0) return texto

  const nome = palavras.slice(primeiraMinuscula).join(' ')
  const sobrenome = palavras.slice(0, primeiraMinuscula).join(' ')
  return `${nome} ${sobrenome}`
}

/** Nome do atleta como o site publica: nome próprio seguido do sobrenome. */
const montarAtleta = (
  linha: LinhaGrade,
  colunas: ColunaGrade[],
): { atleta: string; aviso?: string } => {
  const nome = textoDoCampo(linha, colunas, 'nome')
  const sobrenome = textoDoCampo(linha, colunas, 'sobrenome')
  const completo = textoDoCampo(linha, colunas, 'atleta')

  if (nome && sobrenome) return { atleta: `${nome} ${sobrenome}`.replace(/\s+/g, ' ').trim() }

  const bruto = completo || nome || sobrenome
  if (!bruto) return { atleta: '' }

  const reordenado = reordenarNome(bruto)
  if (reordenado !== bruto) return { atleta: reordenado }

  // Tudo em caixa alta: não dá para saber qual pedaço é o nome próprio.
  if (bruto.split(/\s+/).length > 1 && bruto === bruto.toLocaleUpperCase('pt-BR')) {
    return { atleta: capitalizarNome(bruto), aviso: 'Nome todo em caixa alta — confira a ordem' }
  }

  return { atleta: bruto }
}

/** Melhor tentativa válida de um movimento (tentativa perdida não conta). */
const melhorTentativa = (
  linha: LinhaGrade,
  colunas: ColunaGrade[],
  grupo: 'arranco' | 'arremesso',
): null | number => {
  const numeros = colunas
    .filter((coluna) => coluna.grupo === grupo && coluna.tentativa != null && coluna.tentativa <= 3)
    .map((coluna) => ({
      perdida: foiTentativaPerdida(linha.valores[coluna.indice]),
      valor: paraNumero(linha.valores[coluna.indice]),
    }))
    .filter((tentativa) => tentativa.valor != null && !tentativa.perdida)
    // Marca negativa é tentativa perdida no owlcms ("-25").
    .map((tentativa) => tentativa.valor as number)
    .filter((valor) => valor > 0)

  return numeros.length > 0 ? Math.max(...numeros) : null
}

const lerMovimento = (linha: LinhaGrade, colunas: ColunaGrade[], grupo: 'arranco' | 'arremesso'): number => {
  // A coluna "Máx" já traz o melhor levantamento válido; 0 ali significa que
  // nenhuma tentativa passou.
  const maxima = paraNumero(textoDoCampo(linha, colunas, grupo))
  if (maxima != null && maxima > 0) return maxima

  return melhorTentativa(linha, colunas, grupo) ?? 0
}

const inteiro = (valor: null | number): number | undefined => {
  if (valor == null || !Number.isFinite(valor) || valor <= 0) return undefined
  return Math.round(valor)
}

/** Peso da categoria como número: "+110 kg" → 110. */
const pesoDaCategoria = (rotulo: string): null | number => {
  const achado = normalizar(rotulo).match(/(\d{1,3}(?:[.,]\d+)?)\s*kg/)
  if (!achado) return null
  const numero = Number(achado[1].replace(',', '.'))
  return Number.isFinite(numero) ? numero : null
}

const categoriaEhAcima = (rotulo: string): boolean => rotulo.trim().startsWith('+')

const anoDaReferencia = (dataReferencia?: string): null | number => {
  if (!dataReferencia) return null
  const iso = dataISO(dataReferencia)
  const ano = iso ? Number(iso.slice(0, 4)) : Number.NaN
  return Number.isFinite(ano) ? ano : null
}

/** Idade na virada do ano da competição — é como as faixas são contadas. */
const idadeNaCompeticao = (
  nascimento: string | undefined,
  anoReferencia: null | number,
): null | number => {
  const ano = anoNascimento(nascimento)
  if (!ano || !anoReferencia) return null
  return anoReferencia - ano
}

const CATEGORIA_VALIDA = new Set<string>(CATEGORIAS_IDADE.map((categoria) => categoria.value))

export type ResultadoConversao = {
  linhas: LinhaImportada[]
  avisos: string[]
  resumo: AnaliseImportacao['resumo']
}

/**
 * Converte a grade em linhas do resultado.
 *
 * Linhas sem nome são descartadas (é o caso de títulos soltos no meio da
 * tabela). Linhas válidas sempre saem com os avisos que precisam de olho
 * humano — o painel deixa corrigir antes de gravar.
 */
export const converterGrade = (grade: Grade, opcoes: OpcoesAnalise = {}): ResultadoConversao => {
  const avisos: string[] = []
  const anoReferencia = anoDaReferencia(opcoes.dataReferencia)
  const linhas: LinhaImportada[] = []
  const repetidos = new Map<string, number>()
  let totalComColocacao = 0
  let colocacoesCalculadas = 0

  for (const linha of grade.linhas) {
    const { atleta, aviso: avisoNome } = montarAtleta(linha, grade.colunas)
    if (!atleta) continue

    const avisosDaLinha: string[] = []
    if (avisoNome) avisosDaLinha.push(avisoNome)

    const categoriaDaColuna = textoDoCampo(linha, grade.colunas, 'categoria')
    const lidaDaColuna = lerCodigoCategoria(categoriaDaColuna)
    // A categoria escrita na própria linha manda; a seção é só o contexto do
    // bloco. Ao contrário, uma seção que o leitor não reconheceu contamina as
    // linhas seguintes.
    const sexo =
      lerSexo(textoDoCampo(linha, grade.colunas, 'sexo')) ??
      lidaDaColuna.sexo ??
      linha.secao?.sexo ??
      lerSexo(opcoes.sexoPadrao)

    const categoriaIdadeExplicita = textoDoCampo(linha, grade.colunas, 'categoriaIdade')
    const lidaIdade = lerCodigoCategoria(categoriaIdadeExplicita)
    const nascimento = textoDoCampo(linha, grade.colunas, 'nascimento')
    const idade = idadeNaCompeticao(nascimento, anoReferencia)

    let categoriaIdade =
      lidaIdade.categoriaIdade ??
      lidaDaColuna.categoriaIdade ??
      linha.secao?.categoriaIdade ??
      (idade != null ? categoriaIdadePorAnos(idade) : undefined) ??
      opcoes.categoriaIdadePadrao ??
      ''

    if (categoriaIdade && !CATEGORIA_VALIDA.has(categoriaIdade)) categoriaIdade = ''

    const categoriaPeso =
      rotuloPeso(textoDoCampo(linha, grade.colunas, 'peso')) ||
      lidaDaColuna.categoriaPeso ||
      linha.secao?.categoriaPeso ||
      ''

    const pesoCorporal = paraNumero(textoDoCampo(linha, grade.colunas, 'pesoCorporal')) ?? undefined
    const arranco = lerMovimento(linha, grade.colunas, 'arranco')
    const arremesso = lerMovimento(linha, grade.colunas, 'arremesso')
    const totalDaColuna = paraNumero(textoDoCampo(linha, grade.colunas, 'total'))
    const soma = arranco > 0 && arremesso > 0 ? arranco + arremesso : 0
    const total = totalDaColuna != null && totalDaColuna > 0 ? totalDaColuna : soma

    const colocacao = inteiro(paraNumero(textoDoCampo(linha, grade.colunas, 'colocacao')))
    if (colocacao) totalComColocacao += 1

    if (!sexo) avisosDaLinha.push('Sem sexo')
    if (!categoriaIdade) avisosDaLinha.push('Sem categoria de idade')
    if (!categoriaPeso) avisosDaLinha.push('Sem categoria de peso')

    const clube = textoDoCampo(linha, grade.colunas, 'clube')
    if (!clube) avisosDaLinha.push('Sem clube')

    if (totalDaColuna != null && totalDaColuna > 0 && soma > 0 && Math.abs(totalDaColuna - soma) > 0.01) {
      avisosDaLinha.push(`Total ${totalDaColuna} kg não bate com ${soma} kg de arranco + arremesso`)
    }

    if (totalDaColuna == null && soma > 0) {
      avisosDaLinha.push('Total calculado por arranco + arremesso')
    }

    if (total <= 0) {
      avisosDaLinha.push('Sem total — nenhuma tentativa válida em arranco ou arremesso')
    }

    if (pesoCorporal && categoriaPeso) {
      const limite = pesoDaCategoria(categoriaPeso)
      if (limite && !categoriaEhAcima(categoriaPeso) && pesoCorporal > limite + 0.01) {
        avisosDaLinha.push(`Peso corporal ${pesoCorporal} kg acima da categoria ${categoriaPeso}`)
      }
    }

    if (linha.secao && sexo && linha.secao.sexo && sexo !== linha.secao.sexo) {
      avisosDaLinha.push('Sexo da linha não confere com a seção')
    }

    const chave = [atleta.toLocaleLowerCase('pt-BR'), sexo, categoriaIdade, categoriaPeso].join('|')
    repetidos.set(chave, (repetidos.get(chave) ?? 0) + 1)

    linhas.push({
      atleta,
      clube,
      sexo: sexo ?? '',
      categoriaIdade,
      categoriaPeso,
      ...(pesoCorporal != null ? { pesoCorporal } : {}),
      arranco,
      arremesso,
      total,
      ...(colocacao ? { colocacao } : {}),
      avisos: avisosDaLinha,
      origem: {
        linha: linha.numero,
        ...(linha.pagina != null ? { pagina: linha.pagina } : {}),
        ...(linha.secao ? { secao: linha.secao.codigo } : {}),
      },
    })
  }

  // Colocação que a súmula não traz: calcula por total dentro da categoria.
  const grupos = new Map<string, LinhaImportada[]>()
  for (const linha of linhas) {
    if (!linha.colocacao && linha.total > 0) {
      const chave = `${linha.sexo}|${linha.categoriaIdade}|${linha.categoriaPeso}`
      grupos.set(chave, [...(grupos.get(chave) ?? []), linha])
    }
  }

  for (const grupo of grupos.values()) {
    grupo.sort((a, b) => b.total - a.total)
    grupo.forEach((linha, indice) => {
      linha.colocacao = indice + 1
      colocacoesCalculadas += 1
    })
  }

  for (const linha of linhas) {
    const chave = [linha.atleta.toLocaleLowerCase('pt-BR'), linha.sexo, linha.categoriaIdade, linha.categoriaPeso].join('|')
    if ((repetidos.get(chave) ?? 0) > 1) {
      linha.avisos.push('Atleta repetido nesta categoria')
    }
  }

  if (linhas.length === 0) {
    avisos.push('Nenhuma linha de atleta foi reconhecida no arquivo.')
  }

  if (colocacoesCalculadas > 0) {
    avisos.push(
      `${colocacoesCalculadas} ${colocacoesCalculadas === 1 ? 'colocação calculada' : 'colocações calculadas'} pelo total — a súmula não trazia a classificação.`,
    )
  }

  if (totalComColocacao === 0 && colocacoesCalculadas === 0) {
    avisos.push('Não há colocações: nem a súmula trouxe, nem deu para calcular pelo total.')
  }

  const semClube = linhas.filter((linha) => !linha.clube).length
  if (semClube > 0) avisos.push(`${semClube} ${semClube === 1 ? 'linha está' : 'linhas estão'} sem clube.`)

  let semCategoriaIdade = 0
  let semCategoriaPeso = 0
  let semSexo = 0
  let semTotal = 0

  for (const linha of linhas) {
    if (!linha.categoriaIdade) semCategoriaIdade += 1
    if (!linha.categoriaPeso) semCategoriaPeso += 1
    if (!linha.sexo) semSexo += 1
    if (linha.total <= 0) semTotal += 1
  }

  const resumo: AnaliseImportacao['resumo'] = {
    total: linhas.length,
    comAviso: linhas.filter((linha) => linha.avisos.length > 0).length,
    semSexo,
    semCategoriaIdade,
    semCategoriaPeso,
    semClube,
    semTotal,
  }

  return { linhas, avisos, resumo }
}
