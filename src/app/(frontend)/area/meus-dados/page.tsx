import type { Metadata } from 'next'
import Link from 'next/link'
import { FormularioAcao } from '@/components/area/FormularioAcao'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { labelOf, SEXOS } from '@/lib/constants'
import { dataCurta, ymd } from '@/lib/format'
import { atualizarDadosAction } from '../actions'

export const metadata: Metadata = { title: 'Meus dados', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function MeusDadosPage() {
  const atleta = await exigirAtleta('/area/meus-dados')

  return (
    <>
      <PageHero
        titulo="Meus dados"
        intro="Você pode corrigir contato, endereço e data de nascimento. O CPF exige atendimento da federação; o sexo pode ser informado uma vez e depois só a federação altera."
        crumbs={[{ href: '/area', label: 'Área do atleta' }, { label: 'Meus dados' }]}
      />
      <div className="container section" style={{ maxWidth: 640 }}>
        <div className="alerta alerta--ok" role="note" style={{ marginBottom: 24 }}>
          <strong>Inscreve menores sob sua responsabilidade?</strong> Cadastre-os em{' '}
          <Link href="/area/dependentes">Dependentes</Link> e escolha a pessoa na hora de
          preencher o formulário. A inscrição de terceiros é exclusiva para menores de 18 anos.
        </div>
        <div className="card card--pad" style={{ marginBottom: 24 }}>
          <ul className="info-list">
            <li>
              <div>
                <small>E-mail da conta</small>
                <span data-ndovu-mask>{atleta.email}</span>
              </div>
            </li>
            <li>
              <div>
                <small>CPF</small>
                <span data-ndovu-mask>{atleta.cpfMascara ?? '***.***.***-**'}</span>
              </div>
            </li>
            <li>
              <div>
                <small>Data de nascimento</small>
                <span data-ndovu-mask>{dataCurta(atleta.dataNascimento)}</span>
              </div>
            </li>
            {atleta.sexo ? (
              <li>
                <div>
                  <small>Sexo</small>
                  <span>{labelOf(SEXOS, atleta.sexo)}</span>
                </div>
              </li>
            ) : null}
          </ul>
        </div>

        <FormularioAcao acao={atualizarDadosAction} rotulo="Salvar dados">
          {!atleta.sexo ? (
            <div className="field">
              <label htmlFor="sexo">Sexo</label>
              <select id="sexo" name="sexo" className="select" defaultValue="">
                <option value="">Selecione…</option>
                {SEXOS.map((opcao) => (
                  <option key={opcao.value} value={opcao.value}>
                    {opcao.label}
                  </option>
                ))}
              </select>
              <small className="muted">
                Usado para definir sua categoria de peso nas inscrições. Você pode informar agora ou
                na primeira inscrição; depois de informado, só a federação altera.
              </small>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="nome">Nome completo</label>
            <input
              id="nome"
              name="nome"
              data-ndovu-mask
              className="input"
              defaultValue={atleta.nome}
              autoComplete="name"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="nascimento">Data de nascimento</label>
            <input
              id="nascimento"
              name="nascimento"
              type="date"
              data-ndovu-mask
              className="input"
              defaultValue={ymd(atleta.dataNascimento)}
              max={ymd(new Date().toISOString())}
              autoComplete="bday"
              required
            />
            <small className="muted">
              Define a categoria de idade nas inscrições. Se você já enviou alguma inscrição, a
              federação será avisada para revisar a categoria.
            </small>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="telefone">Telefone (WhatsApp)</label>
              <input
                id="telefone"
                name="telefone"
                type="tel"
                data-ndovu-mask
                className="input"
                defaultValue={atleta.telefone ?? ''}
                autoComplete="tel"
              />
            </div>
            <div className="field">
              <label htmlFor="uf">UF</label>
              <input
                id="uf"
                name="uf"
                className="input"
                defaultValue={atleta.uf ?? 'MA'}
                maxLength={2}
              />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="cep">CEP</label>
              <input
                id="cep"
                name="cep"
                className="input"
                data-ndovu-mask
                inputMode="numeric"
                defaultValue={atleta.cep ?? ''}
                autoComplete="postal-code"
              />
            </div>
            <div className="field">
              <label htmlFor="endereco">Endereço</label>
              <input
                id="endereco"
                name="endereco"
                className="input"
                defaultValue={atleta.endereco ?? ''}
                autoComplete="street-address"
              />
            </div>
            <div className="field">
              <label htmlFor="bairro">Bairro</label>
              <input
                id="bairro"
                name="bairro"
                className="input"
                defaultValue={atleta.bairro ?? ''}
                autoComplete="address-level3"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="cidade">Cidade</label>
            <input
              id="cidade"
              name="cidade"
              className="input"
              defaultValue={atleta.cidade ?? ''}
              autoComplete="address-level2"
            />
          </div>
        </FormularioAcao>

        <p style={{ marginTop: 20, fontSize: 14 }}>
          Quer trocar a senha? <Link href="/area/recuperar-senha">Enviar link por e-mail</Link>.
        </p>
        <p style={{ marginTop: 8, fontSize: 14 }}>
          Precisa corrigir CPF ou sexo? <Link href="/contato">Fale com a federação</Link>.
        </p>
      </div>
    </>
  )
}
