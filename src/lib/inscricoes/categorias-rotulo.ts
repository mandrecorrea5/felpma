import { ehCategoriaIdade, ehCategoriaPeso } from './categoria-peso'
import type { CampoFormulario } from './validacao'

/**
 * Rótulos padronizados das categorias de idade e de peso.
 *
 * A federação escreve as opções livres no formulário ("Sub-20 – 18 a 20 anos",
 * "Sub-20, Adulto e Master — 95 kg"). No site, no comprovante e na exportação a
 * mesma informação aparece mais limpa:
 *
 *  - idade: **"Sub-20 (18 a 20 anos)"** — a faixa etária vai entre parênteses;
 *  - peso:  **"95 kg"** — o nome do peso não repete as categorias de idade.
 *
 * A transformação é só de exibição: o `valor` gravado na opção não muda, então
 * inscrições antigas continuam válidas e nenhum dado é reescrito.
 */

/** Separador entre o nome e a explicação (traço cercado de espaço, não "Sub-20"). */
const SEPARADOR = /\s+[–—-]\s+/

/** Faixa entre parênteses no fim do texto. */
const PARENTESES_NO_FIM = /\s*\([^)]*\)\s*$/

export const rotuloCategoriaIdade = (valor?: null | string): string => {
  const texto = (valor ?? '').trim()
  if (!texto) return ''
  // Já está no formato pedido: "Sub-20 (18 a 20 anos)".
  if (PARENTESES_NO_FIM.test(texto)) return texto

  const partes = texto.split(SEPARADOR).map((parte) => parte.trim()).filter(Boolean)
  if (partes.length < 2) return texto

  const [nome, ...resto] = partes
  const explicacao = resto.join(' ').trim()
  return explicacao ? `${nome} (${explicacao})` : texto
}

const PESO = /(\+?\d{1,3}(?:[.,]\d+)?)\s*kg/i

export const rotuloCategoriaPeso = (valor?: null | string): string => {
  const texto = (valor ?? '').trim()
  if (!texto) return ''

  // "Sub-20, Adulto e Master — 95 kg" → "95 kg"; "Infantil – +40 kg" → "+40 kg".
  const encontrado = texto.match(PESO)
  return encontrado ? `${encontrado[1]} kg` : texto
}

/**
 * Nome da categoria sem a explicação: "Sub-20 (18 a 20 anos)" → "Sub-20".
 * Usado para comparar categorias já usadas pelo atleta com as opções da tela.
 */
export const nomeBaseCategoria = (valor?: null | string): string => {
  const texto = (valor ?? '').trim()
  if (!texto) return ''
  return texto.replace(PARENTESES_NO_FIM, '').split(SEPARADOR)[0].trim()
}

/**
 * Aplica os rótulos padronizados nas opções dos campos de categoria do
 * formulário. É o que faz a tela mostrar "95 kg" e "Sub-20 (18 a 20 anos)" sem
 * obrigar a federação a reescrever as opções no painel.
 */
export const normalizaCategoriasDoFormulario = (
  campos: CampoFormulario[],
): CampoFormulario[] =>
  campos.map((campo) => {
    if (!campo.opcoes?.length) return campo

    const idade = ehCategoriaIdade(campo)
    const peso = ehCategoriaPeso(campo)
    if (!idade && !peso) return campo

    return {
      ...campo,
      opcoes: campo.opcoes.map((opcao) => ({
        ...opcao,
        rotulo: idade ? rotuloCategoriaIdade(opcao.rotulo) : rotuloCategoriaPeso(opcao.rotulo),
      })),
    }
  })
