import type { CollectionBeforeValidateHook } from 'payload'
import { APIError } from 'payload'
import { cifrar, ehCifrado, hashBusca } from './crypto/campos'
import { cpfValido, mascararCpf, normalizarCpf } from './cpf'

/**
 * Prepara o CPF para gravação: valida, cifra e gera o índice cego.
 *
 * É o mesmo hook para `atletas`, `pessoas` e `dependentes`. Quando o valor já
 * chega cifrado (ex.: cópia de uma conta para a pessoa), não recifra: só
 * mantém o que veio. Nesse caso, quem chama precisa enviar `cpfHash` e
 * `cpfMascara` junto.
 */
export const preparaCpf: CollectionBeforeValidateHook = ({ data }) => {
  const bruto = data?.cpf
  if (typeof bruto !== 'string' || bruto.length === 0) return data
  if (ehCifrado(bruto)) return data

  const digitos = normalizarCpf(bruto)
  if (!cpfValido(digitos)) {
    throw new APIError('CPF inválido. Confira os números e tente de novo.', 400)
  }

  return {
    ...data,
    cpf: cifrar(digitos),
    cpfHash: hashBusca(digitos),
    cpfMascara: mascararCpf(digitos),
  }
}
