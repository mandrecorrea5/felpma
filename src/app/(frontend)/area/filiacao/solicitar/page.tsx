import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FormularioAcao } from '@/components/area/FormularioAcao'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { categoriaFiliacaoPorIdade, menorDeIdade } from '@/lib/filiacao/categoria'
import {
  TEXTO_CONSENTIMENTO_FILIACAO,
  TEXTO_CONSENTIMENTO_MENOR,
} from '@/lib/filiacao/consentimento'
import {
  clubesAtivos,
  getConfigFiliacao,
  valorDaFiliacao,
} from '@/lib/filiacao/consultas'
import {
  permiteParcelamento,
  rotuloCategoriaFiliacao,
  rotuloTipoFiliacao,
} from '@/lib/filiacao/constantes'
import { garantirPessoaDaConta, idDoRelacionamento } from '@/lib/filiacao/pessoas'
import { datasDeVencimento, dividirEmParcelas } from '@/lib/filiacao/parcelas'
import { dataCurta } from '@/lib/format'
import { getPayloadClient } from '@/lib/payload'
import type { Dependente, Pessoa } from '@/payload-types'
import { solicitarFiliacaoAction } from '../actions'
import { mercadoPagoConfigurado } from '@/lib/mercadopago/cliente'

export const metadata: Metadata = {
  title: 'Solicitar filiação',
  robots: { index: false },
}
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ dependente?: string; tipo?: string }> }

type TipoSolicitavel = 'arbitro' | 'atleta' | 'atleta-social' | 'tecnico'

const brl = (valor: number): string =>
  valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const ehTipoSolicitavel = (valor: string): valor is TipoSolicitavel =>
  valor === 'atleta' ||
  valor === 'atleta-social' ||
  valor === 'tecnico' ||
  valor === 'arbitro'

export default async function SolicitarFiliacaoPage({ searchParams }: Props) {
  const sp = await searchParams
  const tipoBruto = (sp.tipo ?? 'atleta').trim()
  const dependenteBruto = (sp.dependente ?? '').trim()

  const query = new URLSearchParams()
  if (tipoBruto) query.set('tipo', tipoBruto)
  if (dependenteBruto) query.set('dependente', dependenteBruto)
  const retorno = `/area/filiacao/solicitar${query.toString() ? `?${query.toString()}` : ''}`

  const atleta = await exigirAtleta(retorno)
  const config = await getConfigFiliacao()
  const temporada = Number(config.temporadaAtual ?? new Date().getFullYear())

  if (!ehTipoSolicitavel(tipoBruto)) {
    return (
      <Aviso
        titulo="Tipo de filiação inválido"
        texto="Escolha atleta, atleta social, treinador ou árbitro. A filiação de clube é feita pela secretaria."
      />
    )
  }
  const tipo: TipoSolicitavel = tipoBruto

  if (!config.filiacaoAberta) {
    return (
      <Aviso
        titulo={`Filiação ${temporada} ainda não está aberta`}
        texto="As solicitações de filiação desta temporada ainda não foram abertas. Acompanhe o site e a sua área."
      />
    )
  }

  let dependente: Dependente | null = null
  let pessoa: Pessoa | null = null
  let nome = ''
  let nascimento = ''
  let responsavelId: null | number = null

  if (dependenteBruto) {
    if (tipo !== 'atleta' && tipo !== 'atleta-social') {
      return (
        <Aviso
          titulo="Dependente só pode ser filiado como Atleta ou Atleta Social"
          texto="Treinadores e árbitros precisam ser maiores de 18 anos e ter a própria conta."
        />
      )
    }

    const dependenteId = Number(dependenteBruto)
    if (!Number.isInteger(dependenteId) || dependenteId <= 0) {
      return <Aviso titulo="Dependente inválido" texto="Volte para Dependentes e escolha o menor." />
    }

    const payload = await getPayloadClient()
    let dep: Dependente
    try {
      dep = await payload.findByID({
        collection: 'dependentes',
        id: dependenteId,
        depth: 0,
        showHiddenFields: true,
        overrideAccess: true,
      })
    } catch {
      notFound()
    }

    if (idDoRelacionamento(dep.responsavel) !== atleta.id) notFound()
    if (!menorDeIdade(dep.dataNascimento)) {
      return (
        <Aviso
          titulo="A filiação de dependente é exclusiva para menores"
          texto="Para um adulto, ele precisa criar a própria conta e solicitar a filiação."
        />
      )
    }
    if (!dep.cpfHash) {
      return (
        <Aviso
          titulo={`Falta o CPF de ${dep.nome}`}
          texto="O CPF do menor é obrigatório para o registro esportivo. Volte para Dependentes, edite o cadastro e informe o CPF."
        />
      )
    }

    dependente = dep
    nome = dep.nome
    nascimento = dep.dataNascimento
    responsavelId = atleta.id
  } else {
    const payload = await getPayloadClient()
    try {
      pessoa = await garantirPessoaDaConta({ atletaId: atleta.id, payload })
    } catch (erro) {
      return (
        <Aviso
          titulo="Complete seu cadastro"
          texto={
            erro instanceof Error
              ? erro.message
              : 'Não foi possível preparar o seu cadastro para a filiação.'
          }
        />
      )
    }

    if (menorDeIdade(pessoa.dataNascimento)) {
      return (
        <Aviso
          titulo="Menores são filiados pelo responsável legal"
          texto="Peça ao seu responsável para entrar na conta dele, cadastrar você em Dependentes e solicitar a filiação por lá."
        />
      )
    }

    nome = pessoa.nome
    nascimento = pessoa.dataNascimento
  }

  const categoria = tipo === 'atleta' ? categoriaFiliacaoPorIdade(nascimento, temporada) : null
  if (tipo === 'atleta' && !categoria) {
    return (
      <Aviso
        titulo="Categoria de idade não definida"
        texto="Confira a data de nascimento no cadastro. Sem ela não é possível calcular o valor da filiação."
      />
    )
  }

  let valor = 0
  if (tipo === 'arbitro') {
    valor = 0
  } else {
    const tabela = await valorDaFiliacao({ categoria, temporada, tipo })
    if (!tabela) {
      return (
        <Aviso
          titulo="Valores ainda não cadastrados"
          texto={`A federação ainda não cadastrou os valores da filiação de ${temporada}. Fale com a secretaria.`}
        />
      )
    }
    valor = Number(tabela.valor ?? 0)
  }

  const clubes = tipo === 'arbitro' ? [] : await clubesAtivos()
  const textoConsentimento = dependente
    ? TEXTO_CONSENTIMENTO_MENOR
    : TEXTO_CONSENTIMENTO_FILIACAO

  const podeParcelar = permiteParcelamento(tipo) && valor > 0
  const opcoesDeParcela = podeParcelar
    ? [1, 2, 3].map((quantidade) => ({
        quantidade,
        valores: dividirEmParcelas(valor, quantidade),
        vencimentos: datasDeVencimento(new Date().toISOString(), quantidade),
      }))
    : []

  const pagamentoOnline = mercadoPagoConfigurado()
  const introPagamento =
    tipo === 'arbitro' || valor <= 0
      ? 'Este registro não tem pagamento. A secretaria vai analisar seus dados.'
      : pagamentoOnline
        ? podeParcelar
          ? 'Depois você escolhe: pagar a anuidade no cartão em até 3x pelo Mercado Pago, ou parcela por parcela (Pix ou Mercado Pago).'
          : 'Depois você paga pelo Mercado Pago (cartão em até 3x, Pix ou boleto) ou pelo QR Pix.'
        : podeParcelar
          ? 'Depois você recebe o QR Pix de cada parcela e envia o comprovante parcela por parcela.'
          : 'Depois você recebe o QR Pix para pagar à vista.'

  return (
    <>
      <PageHero
        titulo={`Solicitar filiação ${temporada}`}
        intro={
          dependente
            ? `Você está solicitando a filiação de ${nome}, menor sob sua responsabilidade. ${introPagamento}`
            : `Confira os dados, o valor e envie a solicitação. ${introPagamento}`
        }
        crumbs={[
          { href: '/area', label: 'Área do atleta' },
          { href: '/area/filiacao', label: 'Filiação' },
          { label: 'Solicitar' },
        ]}
      >
        <div className="comp-card__tags">
          <span className="tag">{rotuloTipoFiliacao(tipo)}</span>
          {categoria ? (
            <span className="tag">{rotuloCategoriaFiliacao(categoria)}</span>
          ) : null}
          <span className="tag tag--cinza">Temporada {temporada}</span>
        </div>
      </PageHero>

      <div className="container section" style={{ display: 'grid', gap: 28, maxWidth: 760 }}>
        <section aria-labelledby="resumo-solicitacao">
          <h2 id="resumo-solicitacao" className="eyebrow">
            Resumo da solicitação
          </h2>
          <div className="card card--pad" style={{ marginTop: 12 }}>
            <dl className="info-list">
              <div>
                <dt>Quem será filiado</dt>
                <dd>{nome}</dd>
              </div>
              <div>
                <dt>Tipo</dt>
                <dd>{rotuloTipoFiliacao(tipo)}</dd>
              </div>
              {categoria ? (
                <div>
                  <dt>Categoria</dt>
                  <dd>{rotuloCategoriaFiliacao(categoria)}</dd>
                </div>
              ) : null}
              <div>
                <dt>Temporada</dt>
                <dd>{temporada}</dd>
              </div>
              <div>
                <dt>Valor</dt>
                <dd>
                  <strong>{valor > 0 ? brl(valor) : 'Sem custo'}</strong>
                </dd>
              </div>
              {responsavelId ? (
                <div>
                  <dt>Responsável</dt>
                  <dd>{atleta.nome}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>

        <section aria-labelledby="formulario-solicitacao">
          <h2 id="formulario-solicitacao" className="eyebrow">
            Confirmar e enviar
          </h2>
          <div className="card card--pad" style={{ marginTop: 12 }}>
            <FormularioAcao acao={solicitarFiliacaoAction} rotulo="Enviar solicitação">
              <input type="hidden" name="tipo" value={tipo} />
              {dependente ? (
                <input type="hidden" name="dependente" value={dependente.id} />
              ) : null}

              {tipo !== 'arbitro' ? (
                <div className="field">
                  <label htmlFor="clubeVinculado">Clube/CT vinculado (opcional)</label>
                  <select
                    id="clubeVinculado"
                    name="clubeVinculado"
                    className="select"
                    defaultValue=""
                  >
                    <option value="">Sem clube</option>
                    {clubes.map((clube) => (
                      <option key={clube.id} value={clube.id}>
                        {clube.nome}
                      </option>
                    ))}
                  </select>
                  <small className="muted">
                    {clubes.length === 0
                      ? 'Nenhum clube cadastrado ainda. Você pode solicitar sem clube.'
                      : 'Opcional. A federação pode ajustar o vínculo depois.'}
                  </small>
                </div>
              ) : null}

              {podeParcelar ? (
                <fieldset className="field">
                  <legend>Forma de pagamento</legend>
                  {opcoesDeParcela.map((opcao) => (
                    <label
                      key={opcao.quantidade}
                      className="check-item"
                      htmlFor={`parcelas-${opcao.quantidade}`}
                    >
                      <input
                        id={`parcelas-${opcao.quantidade}`}
                        name="parcelas"
                        type="radio"
                        value={opcao.quantidade}
                        defaultChecked={opcao.quantidade === 1}
                        required
                      />
                      <span>
                        <strong>
                          {opcao.quantidade === 1
                            ? 'À vista (1x)'
                            : `${opcao.quantidade}x`}
                        </strong>
                        {opcao.quantidade === 1 ? ` — ${brl(valor)}` : ' — parcelas mensais'}
                        <span className="muted" style={{ display: 'block', fontSize: 14 }}>
                          {opcao.valores
                            .map(
                              (parcela, indice) =>
                                `${indice + 1}ª: ${brl(parcela)} · vence ${dataCurta(
                                  opcao.vencimentos[indice] ?? '',
                                )}`,
                            )
                            .join(' · ')}
                        </span>
                      </span>
                    </label>
                  ))}
                  <small className="muted">
                    Até 3x, com vencimentos mensais. A 1ª parcela vence no dia da solicitação. A
                    secretaria confirma cada parcela paga.
                  </small>
                </fieldset>
              ) : tipo !== 'arbitro' && valor > 0 ? (
                <div className="alerta alerta--ok" role="note">
                  {tipo === 'atleta-social'
                    ? 'Atleta Social tem pagamento à vista (sem parcelamento).'
                    : 'Este registro tem pagamento à vista.'}
                </div>
              ) : null}

              <div className="field">
                <label className="check-item" htmlFor="aceite">
                  <input id="aceite" name="aceite" type="checkbox" required />
                  <span>
                    {textoConsentimento}{' '}
                    <Link href="/institucional/politica-de-privacidade" target="_blank">
                      Ler o aviso de privacidade
                    </Link>
                    . *
                  </span>
                </label>
              </div>

              <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                {tipo === 'arbitro' || valor <= 0
                  ? 'Este registro não tem pagamento. A secretaria vai analisar seus dados.'
                  : pagamentoOnline
                    ? podeParcelar
                      ? 'Depois de enviar, você pode pagar a anuidade no cartão em até 3x pelo Mercado Pago (confirmação automática) ou cada parcela pelo Pix/Mercado Pago.'
                      : 'Depois de enviar, você pode pagar pelo Mercado Pago (cartão em até 3x, Pix ou boleto, com confirmação automática) ou pelo QR Pix com envio do comprovante.'
                    : podeParcelar
                      ? 'Depois de enviar, você verá o QR Pix de cada parcela e poderá enviar o comprovante de cada uma.'
                      : 'Depois de enviar, você verá o QR Pix (pagamento à vista) e poderá enviar o comprovante.'}
              </p>
            </FormularioAcao>
          </div>
        </section>

        <div>
          <Link href="/area/filiacao" className="btn btn--contorno">
            Voltar para filiação
          </Link>
        </div>
      </div>
    </>
  )
}

function Aviso({ texto, titulo }: { texto: string; titulo: string }) {
  return (
    <>
      <PageHero
        titulo={titulo}
        crumbs={[
          { href: '/area', label: 'Área do atleta' },
          { href: '/area/filiacao', label: 'Filiação' },
          { label: 'Solicitar' },
        ]}
      />
      <div className="container section" style={{ maxWidth: 760 }}>
        <div className="alerta alerta--erro" role="note">
          {texto}
        </div>
        <div style={{ marginTop: 20, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <Link href="/area/filiacao" className="btn btn--azul">
            Ver minha filiação
          </Link>
          <Link href="/area/dependentes" className="btn btn--contorno">
            Dependentes
          </Link>
          <Link href="/contato" className="btn btn--contorno">
            Falar com a federação
          </Link>
        </div>
      </div>
    </>
  )
}
