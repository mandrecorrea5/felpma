import type { ValorFiliacao } from '@/payload-types'
import {
  rotuloCategoriaFiliacao,
  rotuloTipoFiliacao,
} from '@/lib/filiacao/constantes'

const brl = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * Tabela pública de valores. Só é renderizada quando a federação liga
 * `publicarValores` no global de configuração da filiação.
 */
export function TabelaValoresFiliacao({
  temporada,
  valores,
}: {
  temporada: number
  valores: ValorFiliacao[]
}) {
  if (valores.length === 0) return null

  return (
    <section className="container section" aria-labelledby="valores-filiacao">
      <h2
        id="valores-filiacao"
        style={{ fontWeight: 900, fontSize: 28, margin: '0 0 6px' }}
      >
        Valores da filiação {temporada}
      </h2>
      <p className="muted" style={{ margin: '0 0 18px', fontSize: 15 }}>
        A tabela vale para a temporada {temporada}. A federação pode ajustar os valores no painel.
      </p>
      <div className="tabela-wrap">
        <table className="tabela" style={{ minWidth: 0 }}>
          <thead>
            <tr>
              <th scope="col">Tipo</th>
              <th scope="col">Categoria</th>
              <th scope="col" className="num">
                Valor
              </th>
            </tr>
          </thead>
          <tbody>
            {valores.map((item) => (
              <tr key={item.id}>
                <td>
                  <span className="tabela__titulo">{rotuloTipoFiliacao(item.tipo)}</span>
                </td>
                <td>
                  {item.tipo === 'atleta' ? rotuloCategoriaFiliacao(item.categoria) : '—'}
                </td>
                <td className="num destaque">
                  {Number(item.valor) === 0 ? 'Sem custo' : brl(Number(item.valor))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ marginTop: 12, fontSize: 14 }}>
        Atletas Sub-23 e Sênior entram na categoria Adulto. Atleta Social tem tarifa própria e não parcela. Árbitros não pagam filiação.
      </p>
    </section>
  )
}
