import type { Payload, PayloadRequest } from 'payload'
import type { ParcelaFiliacao } from '@/payload-types'
import { gerarPixCopiaECola, txidDaParcela } from './pix'

/**
 * Regera o Pix Copia e Cola das parcelas pendentes.
 *
 * Chamado quando a chave/nome/cidade do Pix mudam no global. O código é
 * derivado (chave + valor + txid da parcela), então não precisa ser recriado à
 * mão em cada parcela. Se a chave for removida, os códigos pendentes são
 * limpos.
 */
export async function regenerarPixPendentes(
  payload: Payload,
  req?: PayloadRequest,
): Promise<number> {
  const config = await payload.findGlobal({
    slug: 'config-filiacao',
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })

  let pagina = 1
  let atualizadas = 0

  while (pagina <= 50) {
    const resultado = await payload.find({
      collection: 'parcelas-filiacao',
      where: {
        and: [{ status: { equals: 'pendente' } }, { valor: { greater_than: 0 } }],
      },
      limit: 200,
      page: pagina,
      depth: 1,
      overrideAccess: true,
      ...(req ? { req } : {}),
    })

    for (const doc of resultado.docs) {
      const parcela = doc as ParcelaFiliacao
      const filiacao = typeof parcela.filiacao === 'object' ? parcela.filiacao : null
      if (!filiacao) continue

      const codigo = config.pixChave
        ? gerarPixCopiaECola({
            chave: config.pixChave,
            cidade: config.pixCidade,
            descricao: `Filiacao FELPMA ${filiacao.temporada} - parcela ${parcela.numero}`,
            nome: config.pixNomeRecebedor,
            txid: txidDaParcela({
              id: filiacao.id,
              numero: parcela.numero,
              temporada: filiacao.temporada,
              tipo: filiacao.tipo,
            }),
            valor: parcela.valor,
          })
        : null

      if ((parcela.pixCopiaECola ?? null) !== codigo) {
        await payload.update({
          collection: 'parcelas-filiacao',
          id: parcela.id,
          data: { pixCopiaECola: codigo },
          overrideAccess: true,
          context: { ignorandoPixParcela: true },
          ...(req ? { req } : {}),
        })
        atualizadas++
      }
    }

    if (!resultado.hasNextPage) break
    pagina++
  }

  return atualizadas
}
