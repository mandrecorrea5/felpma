import 'server-only'
import { getPayloadClient } from '@/lib/payload'

const idDe = (valor: unknown): null | string => {
  if (valor == null) return null
  if (typeof valor === 'object') {
    const id = (valor as { id?: unknown }).id
    return id == null ? null : String(id)
  }
  return String(valor)
}

/**
 * Competições (ids) em que a conta tem pagamento de inscrição **aprovado** pelo
 * Mercado Pago. Um aprovado quita a pendência de comprovante de todas as
 * inscrições da conta naquele evento — inclusive Pix pago pelo checkout.
 */
export async function eventosPagosOnline(atletaId: number | string): Promise<Set<string>> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'pagamentos-mercadopago',
    where: {
      and: [
        { tipo: { equals: 'inscricao' } },
        { atleta: { equals: atletaId } },
        { quitou: { equals: true } },
      ],
    },
    limit: 500,
    depth: 0,
    overrideAccess: true,
    select: { evento: true },
  })
  const eventos = new Set<string>()
  for (const doc of docs) {
    const id = idDe(doc.evento)
    if (id) eventos.add(id)
  }
  return eventos
}

export async function pagoOnlineNoEvento(
  atletaId: number | string,
  eventoId: number | string,
): Promise<boolean> {
  return (await eventosPagosOnline(atletaId)).has(String(eventoId))
}
