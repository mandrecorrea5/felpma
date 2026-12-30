/** CNPJ: normalização e validação dos dígitos verificadores. */

export const normalizarCnpj = (valor: string): string => valor.replace(/\D/g, '')

export const cnpjValido = (valor: string): boolean => {
  const cnpj = normalizarCnpj(valor)
  if (cnpj.length !== 14) return false
  if (/^(\d)\1{13}$/.test(cnpj)) return false

  const digito = (ate: number): number => {
    const pesos =
      ate === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    let soma = 0
    for (let i = 0; i < ate; i++) soma += Number(cnpj[i]) * pesos[i]
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }

  return digito(12) === Number(cnpj[12]) && digito(13) === Number(cnpj[13])
}

export const mascararCnpj = (valor: string): string => {
  const cnpj = normalizarCnpj(valor)
  if (cnpj.length !== 14) return valor
  return `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`
}
