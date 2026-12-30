import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FormularioInscricao } from '@/components/inscricoes/FormularioInscricao'
import { PagamentoInscricao } from '@/components/inscricoes/PagamentoInscricao'
import { SeletorInscrito } from '@/components/inscricoes/SeletorInscrito'
import { RichText } from '@/components/RichText'
import { PageHero } from '@/components/ui'
import { exigirAtleta } from '@/lib/atleta/guarda'
import { periodo } from '@/lib/format'
import {
  eventoPorSlug,
  formularioPublicado,
  inscricoesDoInscritoNoEvento,
  inscritosNoEvento,
} from '@/lib/inscricoes/consultas'
import { estadoInscricao, type EventoParaInscricao } from '@/lib/inscricoes/estado'
import {
  categoriaIdadeDeRespostas,
  categoriaPesoDaInscricao,
  pesoDaCategoria,
} from '@/lib/inscricoes/categoria-peso'
import { normalizaCategoriasDoFormulario } from '@/lib/inscricoes/categorias-rotulo'
import { dadosIniciaisDoCadastro } from '@/lib/inscricoes/dados-cadastro'
import { carregarInscrito, dependentesDoAtleta, inscritoDaConta, inscritoDoDependente } from '@/lib/inscricoes/inscrito'
import type { CampoFormulario } from '@/lib/inscricoes/validacao'
import { enviarInscricao } from '../actions'

export const metadata: Metadata = { title: 'Formulário de inscrição', robots: { index: false } }
export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ evento: string }>
  searchParams: Promise<{ para?: string }>
}

export default async function FormularioPage({ params, searchParams }: Props) {
  const { evento: slug } = await params
  const { para } = await searchParams
  const evento = await eventoPorSlug(slug)
  if (!evento) notFound()

  // O retorno do login preserva a pessoa escolhida (`?para=`); o retorno do
  // cadastro de dependente volta para o formulário sem escolher ninguém, para a
  // página de dependentes poder oferecer o menor recém-cadastrado.
  const retornoBase = `/inscricoes/${slug}/formulario`
  const retornoLogin = `${retornoBase}${para ? `?para=${encodeURIComponent(para)}` : ''}`
  const atleta = await exigirAtleta(retornoLogin)

  const formulario = await formularioPublicado(evento.id)
  if (!formulario) notFound()

  const dependentes = await dependentesDoAtleta(atleta.id)
  const pessoas = [
    inscritoDaConta(atleta),
    ...dependentes.map((dependente) => inscritoDoDependente(atleta, dependente)),
  ]
  const resolvido = await carregarInscrito(atleta, para)
  if (!resolvido.ok) {
    return (
      <>
        <PageHero
          titulo={`Inscrição — ${evento.nome}`}
          crumbs={[
            { href: '/area', label: 'Área do atleta' },
            { label: 'Inscrição' },
          ]}
        />
        <div className="container section" style={{ maxWidth: 820, display: 'grid', gap: 18 }}>
          <div className="alerta alerta--erro" role="alert">
            {resolvido.erro}
          </div>
          <SeletorInscrito
            pessoas={pessoas}
            retorno={retornoBase}
            selecionado={null}
            slug={slug}
          />
          <div>
            <Link href="/area" className="btn btn--contorno">
              Voltar à área do atleta
            </Link>
          </div>
        </div>
      </>
    )
  }

  const inscrito = resolvido.inscrito
  const inscritos = await inscritosNoEvento(evento)
  const inscricoes = await inscricoesDoInscritoNoEvento(
    evento.id,
    atleta.id,
    inscrito.dependenteId,
  )
  const estado = estadoInscricao(evento as EventoParaInscricao, {
    temFormulario: true,
    inscritos,
    inscricoesDoAtleta: inscricoes.length,
    limitePorAtleta: formulario.limitePorAtleta ?? 1,
  })

  if (!estado.podeInscrever) {
    return (
      <>
        <PageHero
          titulo={`Inscrição — ${evento.nome}`}
          crumbs={[
            { href: '/area', label: 'Área do atleta' },
            { label: 'Inscrição' },
          ]}
        />
        <div className="container section" style={{ maxWidth: 820, display: 'grid', gap: 18 }}>
          <div className="alerta alerta--erro" role="alert">
            {estado.rotulo}: {estado.detalhe}
          </div>
          <SeletorInscrito
            pessoas={pessoas}
            retorno={retornoBase}
            selecionado={inscrito.dependenteId}
            slug={slug}
          />
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {inscricoes[0] ? (
              <Link
                href={`/area/inscricoes/${inscricoes[0].protocolo}`}
                className="btn btn--azul"
              >
                {inscricoes.length > 1 ? 'Ver as inscrições' : 'Ver a inscrição'}
              </Link>
            ) : null}
            <Link href={`/calendario/${evento.slug}`} className="btn btn--contorno">
              Voltar ao evento
            </Link>
          </div>
        </div>
      </>
    )
  }

  // Peso já usado nas inscrições desta pessoa no evento: a nova tem de repetir o
  // kg, então o formulário nem oferece outra categoria de peso.
  const pesoPermitido =
    inscricoes
      .map((inscricao) => pesoDaCategoria(categoriaPesoDaInscricao(inscricao)))
      .find((peso) => peso != null) ?? null

  // Rótulos padronizados na tela: idade com a faixa entre parênteses, peso só
  // com os kg. O valor da opção não muda — é só apresentação.
  const campos = normalizaCategoriasDoFormulario(
    (formulario.campos ?? []) as CampoFormulario[],
  )
  const { respostas: respostasIniciais, bloqueados: camposBloqueados } = dadosIniciaisDoCadastro(
    campos,
    inscrito,
    evento.dataInicio,
  )

  // Categorias de idade que a pessoa já tem neste evento não voltam na lista:
  // ela escolhe só as que faltam (cada uma vira uma inscrição).
  const categoriasUsadas = inscricoes
    .map((inscricao) => categoriaIdadeDeRespostas(inscricao.respostas))
    .filter((categoria): categoria is string => Boolean(categoria))

  // Só dá para marcar várias categorias se o formulário aceitar mais de uma
  // inscrição por pessoa (o limite é o mesmo que o servidor cobra).
  const limiteInscricoes = Math.max(1, Number(formulario.limitePorAtleta ?? 1))
  const permiteMultiplasIdades = limiteInscricoes > 1
  const maximoCategorias = Math.max(0, limiteInscricoes - inscricoes.length)

  // A taxa desta competição depende da categoria e da modalidade ("Situação do
  // atleta"). Destacar um valor único na caixa de pagamento faria todo mundo
  // achar que paga o mesmo preço — a tabela vai nas instruções do formulário.
  const taxaVariaPorModalidade =
    Number(evento.valorInscricao ?? 0) > 0 &&
    campos.some((campo) => campo.nome?.trim() === 'situacao')

  // O modal só é montado se houver algo para mostrar. O documento precisa estar
  // público: o link aponta para a rota de arquivo do Payload, que respeita
  // `publico` e devolveria 403 para quem não está no painel.
  const relacaoDoModal = formulario.confirmacao?.arquivo
  const arquivoDoModal =
    relacaoDoModal &&
    typeof relacaoDoModal === 'object' &&
    relacaoDoModal.publico &&
    relacaoDoModal.filename
      ? {
          href: `/api/documentos/file/${encodeURIComponent(relacaoDoModal.filename)}`,
          nome: relacaoDoModal.titulo,
        }
      : null
  const textoDoModal = formulario.confirmacao?.texto?.trim() ?? ''
  const temConfirmacao = Boolean(arquivoDoModal || textoDoModal)

  // O responsável é o titular da conta quando ele é adulto; se a conta é de um
  // menor (o caso permitido de pais que cadastram o filho), o bloco do
  // responsável precisa ser preenchido à mão com os dados do adulto.
  const usarResponsavelDaConta = inscrito.ehDependente && !inscrito.contaMenor

  return (
    <>
      <PageHero
        titulo={formulario.titulo}
        intro={`${evento.nome} · ${periodo(evento.dataInicio, evento.dataFim)}`}
        crumbs={[
          { href: '/area', label: 'Área do atleta' },
          { href: `/inscricoes/${slug}`, label: 'Inscrição' },
          { label: 'Formulário' },
        ]}
      />

      <div className="container section" style={{ maxWidth: 820, display: 'grid', gap: 18 }}>
        <SeletorInscrito
          pessoas={pessoas}
          retorno={retornoBase}
          selecionado={inscrito.dependenteId}
          slug={slug}
        />

        {formulario.descricao ? (
          <section className="card card--pad" aria-labelledby="instrucoes-inscricao">
            <h2 id="instrucoes-inscricao" className="eyebrow">
              Antes de preencher
            </h2>
            <RichText data={formulario.descricao} />
          </section>
        ) : null}

        <PagamentoInscricao
          valor={taxaVariaPorModalidade ? null : evento.valorInscricao}
          valorVariaPorModalidade={taxaVariaPorModalidade}
          pixChave={evento.pixChave}
          pixTitular={evento.pixTitular}
        />

        {inscricoes.length > 0 ? (
          <div className="alerta alerta--ok" role="status">
            <strong>
              {inscrito.ehDependente ? `${inscrito.nome} já tem` : 'Você já tem'}{' '}
              {inscricoes.length === 1 ? 'uma inscrição' : `${inscricoes.length} inscrições`} neste
              evento.
            </strong>{' '}
            {permiteMultiplasIdades
              ? `Marque todas as categorias de idade que faltam de uma vez (até ${maximoCategorias} ${maximoCategorias === 1 ? 'categoria' : 'categorias'}): cada uma vira uma inscrição com protocolo próprio. A categoria de peso é a mesma para todas.`
              : 'Pode se inscrever em outra categoria de idade, desde que a categoria de peso seja a mesma.'}
          </div>
        ) : null}

        <FormularioInscricao
          acao={enviarInscricao}
          camposBloqueados={camposBloqueados}
          categoriasUsadas={categoriasUsadas}
          respostasIniciais={respostasIniciais}
          pesoPermitido={pesoPermitido}
          permiteMultiplasIdades={permiteMultiplasIdades}
          maximoCategorias={maximoCategorias}
          dependenteId={inscrito.dependenteId}
          confirmacao={
            temConfirmacao
              ? {
                  titulo: formulario.confirmacao?.titulo ?? 'Confirme sua inscrição',
                  texto: textoDoModal || null,
                  arquivo: arquivoDoModal,
                }
              : null
          }
          evento={{
            slug,
            nome: evento.nome,
            prazo: estado.detalhe,
          }}
          formulario={{
            id: String(formulario.id),
            titulo: formulario.titulo,
            versaoAviso: formulario.lgpd?.versaoAviso ?? '2026-10',
            campos,
            consentimentos: (formulario.consentimentos ?? []).map((c) => ({
              identificador: String(c.identificador ?? ''),
              texto: c.texto ?? '',
              obrigatorio: Boolean(c.obrigatorio),
            })),
          }}
          atleta={{
            nome: inscrito.nome,
            email: inscrito.email ?? atleta.email,
            cpfMascara: inscrito.ehDependente ? '' : (atleta.cpfMascara ?? '***.***.***-**'),
            nascimento: inscrito.dataNascimento,
            idade: inscrito.idade,
            menor: inscrito.menor,
            dependente: inscrito.ehDependente,
            contaNome: atleta.nome,
            responsavelNome: usarResponsavelDaConta ? atleta.nome : '',
            responsavelTelefone: usarResponsavelDaConta ? (atleta.telefone ?? '') : '',
            responsavelCpfMascara: usarResponsavelDaConta ? (atleta.cpfMascara ?? '') : '',
            responsavelParentesco: inscrito.parentesco ?? '',
          }}
          aviso={formulario.lgpd?.avisoPrivacidade ? (
            <RichText data={formulario.lgpd.avisoPrivacidade} />
          ) : null}
        />
      </div>
    </>
  )
}
