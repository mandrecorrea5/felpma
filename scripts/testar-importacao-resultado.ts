/**
 * Testa o leitor de súmula sem abrir o painel.
 *
 * Uso:
 *   pnpm testar:importacao arquivo.pdf
 *   pnpm testar:importacao planilha.xlsx --data 2026-09-12 --sexo M
 *   pnpm testar:importacao tabela.csv
 *
 * Mostra as colunas reconhecidas, as linhas montadas e os avisos — o mesmo que
 * a tela `/admin/importar-resultado` mostra antes de gravar. Serve para
 * conferir uma súmula nova antes de publicá-la e para investigar uma leitura
 * estranha.
 */

import fs from 'node:fs'
import path from 'node:path'

import { analisarArquivo } from '../src/lib/importacao-resultados'

const argumentos = process.argv.slice(2)
const arquivo = argumentos.find((argumento) => !argumento.startsWith('--'))

const opcao = (nome: string): string | undefined => {
  const indice = argumentos.indexOf(`--${nome}`)
  return indice >= 0 ? argumentos[indice + 1] : undefined
}

if (!arquivo) {
  console.error(
    'Informe o arquivo: pnpm testar:importacao caminho/da/sumula.pdf [--data 2026-09-12] [--sexo M|F] [--idade sub17]',
  )
  process.exit(1)
}

const caminho = path.resolve(arquivo)
if (!fs.existsSync(caminho)) {
  console.error(`Arquivo não encontrado: ${caminho}`)
  process.exit(1)
}

const extensao = path.extname(caminho).toLowerCase()
const bytes = fs.readFileSync(caminho)
const sexo = opcao('sexo')
const idade = opcao('idade')

const analise = await analisarArquivo(
  extensao === '.csv' || extensao === '.tsv' || extensao === '.txt'
    ? { nome: path.basename(caminho), texto: bytes.toString('utf8') }
    : { nome: path.basename(caminho), base64: bytes.toString('base64') },
  {
    ...(opcao('data') ? { dataReferencia: opcao('data') } : {}),
    ...(sexo === 'M' || sexo === 'F' ? { sexoPadrao: sexo } : {}),
    ...(idade ? { categoriaIdadePadrao: idade } : {}),
  },
)

const { grade, linhas, avisos, resumo } = analise

console.log(`\nArquivo: ${grade.origem}`)
if (grade.titulo) console.log(`Título:  ${grade.titulo}`)
console.log(`Formato: ${grade.formato}${grade.paginas ? ` · ${grade.paginas} páginas` : ''}`)
console.log(`Colunas: ${grade.colunas.map((coluna) => `${coluna.titulo} → ${coluna.campo}`).join(' | ')}`)

if (avisos.length > 0) {
  console.log('\nAvisos do arquivo:')
  for (const aviso of avisos) console.log(`  ! ${aviso}`)
}

console.log(
  `\n${resumo.total} linhas · ${resumo.comAviso} com aviso · sem sexo ${resumo.semSexo} · sem idade ${resumo.semCategoriaIdade} · sem peso ${resumo.semCategoriaPeso} · sem total ${resumo.semTotal}\n`,
)

for (const linha of linhas) {
  const posicao = linha.colocacao ? `${linha.colocacao}º` : '—'
  const categoria = [linha.sexo || '?', linha.categoriaIdade || '?', linha.categoriaPeso || '?'].join(' ')
  console.log(
    [
      posicao.padStart(4),
      linha.atleta.padEnd(36).slice(0, 36),
      (linha.clube || '—').padEnd(14).slice(0, 14),
      categoria.padEnd(18),
      `${linha.arranco}+${linha.arremesso}=${linha.total}`.padStart(12),
      linha.avisos.length > 0 ? `  ⚠ ${linha.avisos.join('; ')}` : '',
    ].join(' '),
  )
}

console.log('')
