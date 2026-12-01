import { CATEGORIAS_IDADE, SEXOS } from '@/lib/constants'

import { CORES, estilos } from './estilos'
import type { LinhaEdicao } from './tipos'

type Props = {
  aoAlternarTodas: (incluir: boolean) => void
  aoAtualizar: (indice: number, campos: Partial<LinhaEdicao>) => void
  aoAtualizarMovimento: (indice: number, campo: 'arranco' | 'arremesso', valor: number) => void
  incluidas: number
  linhas: LinhaEdicao[]
  visiveis: LinhaEdicao[]
}

const inteiro = (valor: string): number => {
  const numero = Number.parseInt(valor.replace(/[^\d]/g, ''), 10)
  return Number.isFinite(numero) && numero >= 0 ? numero : 0
}

const decimal = (valor: string): number => {
  const numero = Number.parseFloat(valor.replace(',', '.').replace(/[^\d.]/g, ''))
  return Number.isFinite(numero) && numero >= 0 ? numero : 0
}

/**
 * Tabela de conferência da importação.
 *
 * Cada célula é editável porque a leitura automática erra em caso de borda
 * (nome colado, categoria fora do padrão). O que não serve pode ser desmarcado
 * em vez de apagado — assim ninguém perde a linha inteira por engano.
 */
export function TabelaConferencia({
  aoAlternarTodas,
  aoAtualizar,
  aoAtualizarMovimento,
  incluidas,
  linhas,
  visiveis,
}: Props) {
  return (
        <div className="importar-sumula__rolagem">
          <table className="importar-sumula__tabela" style={{ minWidth: 1180 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Incluir todas"
                    checked={incluidas === linhas.length}
                    onChange={(evento) => aoAlternarTodas(evento.target.checked)}
                  />
                </th>
                <th scope="col" style={{ minWidth: 60 }}>
                  Pos.
                </th>
                <th scope="col" style={{ minWidth: 300 }}>
                  Atleta
                </th>
                <th scope="col" style={{ minWidth: 150 }}>
                  Clube / CT
                </th>
                <th scope="col" style={{ minWidth: 110 }}>
                  Sexo
                </th>
                <th scope="col" style={{ minWidth: 120 }}>
                  Idade
                </th>
                <th scope="col" style={{ minWidth: 100 }}>
                  Peso
                </th>
                <th scope="col" style={{ minWidth: 80 }}>
                  PC
                </th>
                <th scope="col" style={{ minWidth: 80 }}>
                  Arranco
                </th>
                <th scope="col" style={{ minWidth: 80 }}>
                  Arremesso
                </th>
                <th scope="col" style={{ minWidth: 110 }}>
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((linha, indice) => {
                const visivel = visiveis.includes(linha)
                if (!visivel) return null
                return (
                  <tr key={linha.chave} style={linha.avisos.length ? { background: '#fefce8' } : undefined}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Incluir ${linha.atleta}`}
                        checked={linha.incluir}
                        onChange={(evento) => aoAtualizar(indice, { incluir: evento.target.checked })}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        value={linha.colocacao ?? ''}
                        onChange={(evento) =>
                          aoAtualizar(indice, { colocacao: inteiro(evento.target.value) || undefined })
                        }
                        style={{ ...estilos.campo, height: 30, width: 66 }}
                      />
                    </td>
                    <td>
                      <div style={{ alignItems: 'center', display: 'flex', gap: 6 }}>
                        <input
                          value={linha.atleta}
                          onChange={(evento) => aoAtualizar(indice, { atleta: evento.target.value })}
                          style={{ ...estilos.campo, height: 30, minWidth: 260 }}
                        />
                        {linha.avisos.length > 0 ? (
                          <span
                            style={{ color: CORES.alerta, cursor: 'help', fontSize: 15, lineHeight: 1 }}
                            title={linha.avisos.join(' · ')}
                          >
                            ⚠
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <input
                        value={linha.clube}
                        onChange={(evento) => aoAtualizar(indice, { clube: evento.target.value })}
                        style={{ ...estilos.campo, height: 30, width: 140 }}
                      />
                    </td>
                    <td>
                      <select
                        value={linha.sexo}
                        onChange={(evento) =>
                          aoAtualizar(indice, { sexo: evento.target.value as '' | 'F' | 'M' })
                        }
                        style={{ ...estilos.campo, height: 30, width: 104 }}
                      >
                        <option value="">—</option>
                        {SEXOS.map((sexo) => (
                          <option key={sexo.value} value={sexo.value}>
                            {sexo.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select
                        value={linha.categoriaIdade}
                        onChange={(evento) => aoAtualizar(indice, { categoriaIdade: evento.target.value })}
                        style={{ ...estilos.campo, height: 30, width: 114 }}
                      >
                        <option value="">—</option>
                        {CATEGORIAS_IDADE.map((categoria) => (
                          <option key={categoria.value} value={categoria.value}>
                            {categoria.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input
                        value={linha.categoriaPeso}
                        onChange={(evento) => aoAtualizar(indice, { categoriaPeso: evento.target.value })}
                        style={{ ...estilos.campo, height: 30, width: 92 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        value={linha.pesoCorporal ?? ''}
                        onChange={(evento) =>
                          aoAtualizar(indice, {
                            pesoCorporal: decimal(evento.target.value) || undefined,
                          })
                        }
                        style={{ ...estilos.campo, height: 30, width: 74 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        value={linha.arranco || ''}
                        onChange={(evento) =>
                          aoAtualizarMovimento(indice, 'arranco', decimal(evento.target.value))
                        }
                        style={{ ...estilos.campo, height: 30, width: 74 }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        value={linha.arremesso || ''}
                        onChange={(evento) =>
                          aoAtualizarMovimento(indice, 'arremesso', decimal(evento.target.value))
                        }
                        style={{ ...estilos.campo, height: 30, width: 74 }}
                      />
                    </td>
                    <td style={{ fontWeight: 600 }}>{linha.total > 0 ? `${linha.total} kg` : 'N/T'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

  )
}
