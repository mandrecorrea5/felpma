import type { Metadata } from 'next'
import Link from 'next/link'
import { FormularioAcao } from '@/components/area/FormularioAcao'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { caminhoInterno } from '@/lib/atleta/caminho'
import { labelOf, PARENTESCOS, SEXOS } from '@/lib/constants'
import { dataCurta, ymd } from '@/lib/format'
import { dependentesDoAtleta } from '@/lib/inscricoes/inscrito'
import { idadeEm } from '@/lib/inscricoes/idade'
import {
  adicionarDependenteAction,
  editarDependenteAction,
  removerDependenteAction,
} from './actions'

export const metadata: Metadata = { title: 'Dependentes', robots: { index: false } }
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ retorno?: string }> }

export default async function DependentesPage({ searchParams }: Props) {
  const sp = await searchParams
  const retornoBruto = (sp.retorno ?? '').trim()
  const retorno = retornoBruto ? caminhoInterno(retornoBruto) : ''
  const atleta = await exigirAtleta(
    retorno ? `/area/dependentes?retorno=${encodeURIComponent(retorno)}` : '/area/dependentes',
  )
  const dependentes = await dependentesDoAtleta(atleta.id)

  const linkInscricao = (id: number): string =>
    `${retorno}${retorno.includes('?') ? '&' : '?'}para=${id}`

  return (
    <>
      <PageHero
        titulo="Dependentes"
        intro="Cadastre os menores sob sua responsabilidade para inscrevê-los nos eventos e, com o CPF, solicitar a filiação deles. Eles não têm login: as inscrições e a filiação ficam na sua conta."
        crumbs={[{ href: '/area', label: 'Área do atleta' }, { label: 'Dependentes' }]}
      />

      <div className="container section" style={{ display: 'grid', gap: 32, maxWidth: 820 }}>
        <div className="alerta alerta--ok" role="note">
          <strong>Inscrição e filiação de terceiros são só para menores de 18 anos.</strong> Para
          inscrever ou filiar um adulto, ele precisa criar a própria conta. Com o CPF do menor você
          pode solicitar a filiação dele pelo botão <strong>Filiar este menor</strong>; sem o CPF,
          ainda dá para inscrevê-lo nos eventos.
        </div>

        {retorno ? (
          <div className="alerta alerta--ok" role="status">
            Escolha o dependente e use <strong>Inscrever neste evento</strong> para voltar ao
            formulário. Se ainda não cadastrou o menor, use o formulário abaixo.
          </div>
        ) : null}

        <section aria-labelledby="cadastrar-dependente">
          <h2 id="cadastrar-dependente" className="eyebrow">
            Cadastrar um menor
          </h2>
          <div className="card card--pad" style={{ marginTop: 12 }}>
            <FormularioAcao
              key={dependentes.length}
              acao={adicionarDependenteAction}
              rotulo="Cadastrar dependente"
            >
              <div className="field">
                <label htmlFor="nome">Nome completo do menor *</label>
                <input
                  id="nome"
                  name="nome"
                  className="input"
                  data-ndovu-mask
                  autoComplete="off"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="cpf">CPF do menor (opcional para inscrição, obrigatório para filiação)</label>
                <input
                  id="cpf"
                  name="cpf"
                  className="input"
                  data-ndovu-mask
                  inputMode="numeric"
                  placeholder="000.000.000-00"
                  autoComplete="off"
                />
                <small className="muted">
                  O CPF identifica o menor no registro esportivo. Ele é obrigatório para solicitar a
                  filiação.
                </small>
              </div>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="nascimento">Data de nascimento *</label>
                  <input id="nascimento" name="nascimento" type="date" className="input" required />
                </div>
                <div className="field">
                  <label htmlFor="sexo">Sexo *</label>
                  <select id="sexo" name="sexo" className="select" required defaultValue="">
                    <option value="">Selecione…</option>
                    {SEXOS.map((opcao) => (
                      <option key={opcao.value} value={opcao.value}>
                        {opcao.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="parentesco">Parentesco com você *</label>
                <select
                  id="parentesco"
                  name="parentesco"
                  className="select"
                  required
                  defaultValue=""
                >
                  <option value="">Selecione…</option>
                  {PARENTESCOS.map((opcao) => (
                    <option key={opcao.value} value={opcao.value}>
                      {opcao.label}
                    </option>
                  ))}
                </select>
                <small className="muted">
                  O sexo define a categoria de peso; a data de nascimento define a categoria de
                  idade e comprova que o inscrito é menor de 18 anos.
                </small>
              </div>
            </FormularioAcao>
          </div>
        </section>

        <section aria-labelledby="meus-dependentes">
          <h2 id="meus-dependentes" className="eyebrow">
            Menores cadastrados ({dependentes.length})
          </h2>

          {dependentes.length === 0 ? (
            <div className="empty" style={{ marginTop: 12 }}>
              Nenhum dependente cadastrado ainda. Use o formulário acima para cadastrar o primeiro
              menor.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 16, marginTop: 12 }}>
              {dependentes.map((dependente) => {
                const idade = idadeEm(dependente.dataNascimento)
                return (
                  <article key={dependente.id} className="card card--pad">
                    <div
                      style={{
                        alignItems: 'baseline',
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 10,
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <h3 style={{ fontSize: 18, margin: 0 }} data-ndovu-mask>
                          {dependente.nome}
                        </h3>
                        <p className="muted" data-ndovu-mask style={{ fontSize: 14, margin: '4px 0 0' }}>
                          {dependente.cpfMascara ? `CPF ${dependente.cpfMascara} · ` : ''}
                          {dataCurta(dependente.dataNascimento)} · {idade} anos ·{' '}
                          {labelOf(SEXOS, dependente.sexo)} ·{' '}
                          {labelOf(PARENTESCOS, dependente.parentesco)}
                        </p>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {retorno ? (
                          <Link
                            href={linkInscricao(dependente.id)}
                            className="btn btn--sm btn--azul"
                          >
                            Inscrever neste evento
                          </Link>
                        ) : null}
                        {dependente.cpfMascara ? (
                          <Link
                            href={`/area/filiacao/solicitar?tipo=atleta&dependente=${dependente.id}`}
                            className="btn btn--sm btn--azul"
                          >
                            Filiar este menor
                          </Link>
                        ) : (
                          <span className="muted" style={{ fontSize: 13 }}>
                            Adicione o CPF para filiar
                          </span>
                        )}
                      </div>
                    </div>

                    <details style={{ marginTop: 14 }}>
                      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                        Editar dados de {dependente.nome.split(' ')[0]}
                      </summary>
                      <div style={{ marginTop: 14 }}>
                        <FormularioAcao acao={editarDependenteAction} rotulo="Salvar alterações">
                          <input type="hidden" name="id" value={dependente.id} />
                          <div className="field">
                            <label htmlFor={`dep-${dependente.id}-nome`}>
                              Nome completo do menor *
                            </label>
                            <input
                              id={`dep-${dependente.id}-nome`}
                              name="nome"
                              className="input"
                              data-ndovu-mask
                              defaultValue={dependente.nome}
                              required
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`dep-${dependente.id}-cpf`}>CPF do menor</label>
                            <input
                              id={`dep-${dependente.id}-cpf`}
                              name="cpf"
                              className="input"
                              data-ndovu-mask
                              inputMode="numeric"
                              placeholder={
                                dependente.cpfMascara
                                  ? `Atual: ${dependente.cpfMascara}`
                                  : '000.000.000-00'
                              }
                            />
                            <small className="muted">
                              {dependente.cpfMascara
                                ? 'Deixe em branco para manter o CPF atual.'
                                : 'Obrigatório para solicitar a filiação.'}
                            </small>
                          </div>
                          <div className="field-row">
                            <div className="field">
                              <label htmlFor={`dep-${dependente.id}-nascimento`}>
                                Data de nascimento *
                              </label>
                              <input
                                id={`dep-${dependente.id}-nascimento`}
                                name="nascimento"
                                type="date"
                                className="input"
                                data-ndovu-mask
                                defaultValue={ymd(dependente.dataNascimento)}
                                required
                              />
                            </div>
                            <div className="field">
                              <label htmlFor={`dep-${dependente.id}-sexo`}>Sexo *</label>
                              <select
                                id={`dep-${dependente.id}-sexo`}
                                name="sexo"
                                className="select"
                                defaultValue={dependente.sexo}
                                required
                              >
                                {SEXOS.map((opcao) => (
                                  <option key={opcao.value} value={opcao.value}>
                                    {opcao.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                          <div className="field">
                            <label htmlFor={`dep-${dependente.id}-parentesco`}>
                              Parentesco com você *
                            </label>
                            <select
                              id={`dep-${dependente.id}-parentesco`}
                              name="parentesco"
                              className="select"
                              defaultValue={dependente.parentesco}
                              required
                            >
                              {PARENTESCOS.map((opcao) => (
                                <option key={opcao.value} value={opcao.value}>
                                  {opcao.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </FormularioAcao>

                        <div
                          style={{
                            borderTop: '1px solid var(--linha)',
                            marginTop: 18,
                            paddingTop: 14,
                          }}
                        >
                          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
                            Só é possível remover um dependente que ainda não tenha inscrição. Se
                            ele já competiu, fale com a federação.
                          </p>
                          <FormularioAcao
                            acao={removerDependenteAction}
                            rotulo="Remover dependente"
                          >
                            <input type="hidden" name="id" value={dependente.id} />
                          </FormularioAcao>
                        </div>
                      </div>
                    </details>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <p className="muted" style={{ fontSize: 14 }}>
          A inscrição de um dependente é feita na sua conta: você recebe o protocolo, o comprovante
          e os avisos por e-mail. <Link href="/area">Voltar à área do atleta</Link>.
        </p>
      </div>
    </>
  )
}
