import 'server-only'
import { MercadoPagoConfig } from 'mercadopago'

/**
 * Cliente do SDK oficial do Mercado Pago (Checkout Pro).
 *
 * O Access Token só existe no servidor (`MP_ACCESS_TOKEN`). Não há sandbox: a
 * API é sempre a de produção e o que muda num teste são as credenciais
 * (aplicação do vendedor de teste × aplicação real).
 */
let cliente: MercadoPagoConfig | null = null

export const mercadoPagoConfigurado = (): boolean =>
  Boolean(process.env.MP_ACCESS_TOKEN?.trim())

export const clienteMercadoPago = (): MercadoPagoConfig => {
  const accessToken = process.env.MP_ACCESS_TOKEN?.trim()
  if (!accessToken) throw new Error('MP_ACCESS_TOKEN não configurado.')
  if (!cliente) cliente = new MercadoPagoConfig({ accessToken, options: { timeout: 10_000 } })
  return cliente
}

/** Endereço público do site (o mesmo do Payload). */
export const urlDoSite = (): string =>
  (process.env.NEXT_PUBLIC_SERVER_URL?.trim() || 'http://localhost:3000').replace(/\/+$/, '')

/**
 * O site está num endereço HTTPS público?
 *
 * Só nesse caso dá para pedir `auto_return` e informar `notification_url`: o
 * Mercado Pago recusa a preferência com `auto_return` e volta para localhost, e
 * não consegue entregar webhook em endereço local.
 */
export const siteEhPublico = (): boolean => {
  const url = urlDoSite()
  return (
    /^https:\/\//i.test(url) &&
    !/^https:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::|\/|$)/i.test(url)
  )
}
