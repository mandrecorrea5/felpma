'use server'

import { redirect } from 'next/navigation'
import type { RequiredDataFromCollectionSlug } from 'payload'
import type { Inscricao } from '@/payload-types'
import { atletaAtual } from '@/lib/atleta/sessao'
import type { EstadoFormulario } from '@/lib/atleta/tipos'
import { cpfValido, normalizarCpf } from '@/lib/cpf'
import { cifrar, decifrar, ehCifrado } from '@/lib/crypto/campos'
import {
  categoriaIdadeDeRespostas,
  categoriaIdadeValorDeRespostas,
  categoriaPesoDaInscricao,
  categoriaPesoDeRespostas,
  ehCategoriaIdade,
  mesmaCategoria,
  pesoDaCategoria,
} from '@/lib/inscricoes/categoria-peso'
import { normalizaCategoriasDoFormulario } from '@/lib/inscricoes/categorias-rotulo'
import { limitar } from '@/lib/rate-limit'
import { origemDaRequisicao, provaConsentimento } from '@/lib/inscricoes/consentimento'
import {
  aplicarDadosDoCadastro,
  sexoDaResposta,
} from '@/lib/inscricoes/dados-cadastro'
import {
  estadoInscricao,
  type EventoParaInscricao,
} from '@/lib/inscricoes/estado'
import {
  eventoPorSlug,
  formularioPublicado,
  inscricoesDoInscritoNoEvento,
  inscritosNoEvento,
} from '@/lib/inscricoes/consultas'
import { carregarInscrito } from '@/lib/inscricoes/inscrito'
import {
  type ArquivoSnapshot,
  type CampoFormulario,
  camposVisiveis,
  montarSnapshot,
  type RespostaSnapshot,
  validarRespostas,
  type Respostas,
} from '@/lib/inscricoes/validacao'
import { LIMITE_ARQUIVO_BYTES, nomeArmazenado } from '@/lib/inscricoes/arquivo'
import { type ArquivoPreparado, prepararArquivo } from '@/lib/inscricoes/arquivo-servidor'
import { getPayloadClient } from '@/lib/payload'
import { enviarConfirmacaoInscricao } from '@/lib/inscricoes/confirmacao'
import {
  type AnexoFederacao,
  enviarInscricaoParaFederacao,
} from '@/lib/inscricoes/notificacao-federacao'
import { gerarProtocolo } from '@/lib/inscricoes/protocolo'

/**
 * Grava a inscrição. Tudo é revalidado aqui — a tela pode ter sido aberta antes
 * da janela abrir, o link pode estar salvo há semanas, e o corpo pode ter sido
 * forjado. O servidor é a única fonte de verdade.
 */
export async function enviarInscricao(
  _prev: EstadoFormulario,
  form: FormData,
): Promise<EstadoFormulario> {
  const atleta = await atletaAtual()
  if (!atleta) return { ok: false, erro: 'Sua sessão expirou. Entre novamente para se inscrever.' }

  const origem = await origemDaRequisicao()
  if (!limitar(`inscricao:${atleta.id}`, 5, 10 * 60 * 1000)) {
    return { ok: false, erro: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos.' }
  }

  const eventoSlug = String(form.get('evento') ?? '')
  const formularioId = String(form.get('formulario') ?? '')

  const evento = await eventoPorSlug(eventoSlug)
  if (!evento) return { ok: false, erro: 'Evento não encontrado.' }

  const formulario = await formularioPublicado(evento.id)
  if (!formulario || String(formulario.id) !== formularioId) {
    return { ok: false, erro: 'Este formulário não está mais disponível.' }
  }

  // Quem está sendo inscrito: o titular da conta ou um dependente menor. A
  // consulta é filtrada pela conta — o id de um dependente de outra família não
  // serve — e a idade é revalidada (a modalidade é só para menores de 18).
  const resolvido = await carregarInscrito(atleta, form.get('para'))
  if (!resolvido.ok) return { ok: false, erro: resolvido.erro }
  const inscrito = resolvido.inscrito

  const inscritos = await inscritosNoEvento(evento)
  const existentes = await inscricoesDoInscritoNoEvento(
    evento.id,
    atleta.id,
    inscrito.dependenteId,
  )
  const estado = estadoInscricao(evento as EventoParaInscricao, {
    temFormulario: true,
    inscritos,
    inscricoesDoAtleta: existentes.length,
    limitePorAtleta: formulario.limitePorAtleta ?? 1,
  })

  if (!estado.podeInscrever) return { ok: false, erro: estado.detalhe }

  const payload = await getPayloadClient()

  let respostas: Respostas
  let aceitos: string[]
  try {
    const bruto = String(form.get('respostas') ?? '{}')
    if (bruto.length > 100_000) return { ok: false, erro: 'Respostas muito longas.' }
    respostas = JSON.parse(bruto) as Respostas
    aceitos = JSON.parse(String(form.get('aceitos') ?? '[]')) as string[]
    if (!respostas || typeof respostas !== 'object' || Array.isArray(respostas)) {
      return { ok: false, erro: 'Respostas inválidas.' }
    }
    if (!Array.isArray(aceitos)) aceitos = []
  } catch {
    return { ok: false, erro: 'Não foi possível ler as respostas. Recarregue a página.' }
  }

  // Rótulos padronizados (idade com a faixa entre parênteses, peso só com os
  // kg). O valor da opção não muda — só o que o atleta lê e o que fica no
  // snapshot de exibição.
  const campos = normalizaCategoriasDoFormulario(
    (formulario.campos ?? []) as CampoFormulario[],
  )

  // Os dados do inscrito são a fonte da verdade para nome, e-mail, sexo,
  // nascimento e idade. Para um dependente, o nome/nascimento/sexo são do menor
  // e o contato é do responsável. O corpo da requisição pode trazer outro valor;
  // aqui ele é trocado pelo cadastro antes de qualquer validação.
  respostas = aplicarDadosDoCadastro(campos, respostas, inscrito, evento.dataInicio)

  // ------------------------------------------------------------- arquivos
  // O navegador manda cada arquivo em `arquivo:<nome do campo>`. Antes de validar
  // as respostas, o upload é conferido (tipo e tamanho reais) e o nome entra na
  // resposta para a revisão; o binário só é gravado depois, junto da inscrição.
  type Preparado = Extract<ArquivoPreparado, { ok: true }>
  const arquivos = new Map<string, { nome: string; preparado: Preparado }>()
  let bytesEnviados = 0

  for (const campo of camposVisiveis(campos, respostas)) {
    if (campo.blockType !== 'arquivo' || !campo.nome) continue
    const enviado = form.get(`arquivo:${campo.nome}`)
    const arquivo = enviado instanceof File ? enviado : null
    const rotulo = campo.rotulo ?? campo.nome

    if (!arquivo || arquivo.size === 0) {
      if (campo.obrigatorio) {
        return {
          ok: false,
          erro: `Envie o arquivo em "${rotulo}".`,
          erros: [{ campo: campo.nome, mensagem: 'Arquivo obrigatório.' }],
        }
      }
      continue
    }

    const preparado = await prepararArquivo(arquivo, campo.aceita)
    if (!preparado.ok) {
      return {
        ok: false,
        erro: preparado.erro,
        erros: [{ campo: campo.nome, mensagem: preparado.erro }],
      }
    }

    bytesEnviados += preparado.tamanho
    if (bytesEnviados > LIMITE_ARQUIVO_BYTES * 5) {
      return {
        ok: false,
        erro: 'Os arquivos somam mais de 10 MB. Envie menos arquivos ou reduza o tamanho.',
      }
    }

    arquivos.set(campo.nome, { nome: arquivo.name, preparado })
    respostas[campo.nome] = arquivo.name
  }

  const validacao = validarRespostas(campos, respostas)
  if (!validacao.ok) {
    return { ok: false, erro: 'Confira os campos destacados.', erros: validacao.erros }
  }

  // ---------------------------------------------------------------- menores
  const idade = inscrito.idade
  const menor = inscrito.menor
  // O responsável é o titular da conta quando ela é de um adulto. Se a conta é
  // de um menor (pais que cadastraram o filho, caso permitido), os dados do
  // responsável precisam ser informados à mão — não dá para reaproveitar o
  // cadastro da criança.
  const usarResponsavelDaConta = inscrito.ehDependente && !inscrito.contaMenor
  const responsavel = {
    nome:
      String(form.get('responsavelNome') ?? '').trim() ||
      (usarResponsavelDaConta ? atleta.nome : ''),
    parentesco:
      String(form.get('responsavelParentesco') ?? '').trim() ||
      (inscrito.ehDependente ? (inscrito.parentesco ?? '') : ''),
    telefone:
      String(form.get('responsavelTelefone') ?? '').replace(/\D/g, '') ||
      (usarResponsavelDaConta ? (atleta.telefone ?? '').replace(/\D/g, '') : ''),
    cpf: normalizarCpf(String(form.get('responsavelCpf') ?? '')),
  }

  // O CPF do responsável nunca volta ao navegador. Quando a conta é adulta, o
  // servidor resolve o CPF do próprio cadastro (cifrado) e o grava na prova.
  if (menor && !responsavel.cpf && usarResponsavelDaConta) {
    try {
      const conta = await payload.findByID({
        collection: 'atletas',
        id: atleta.id,
        depth: 0,
        showHiddenFields: true,
        overrideAccess: true,
      })
      const bruto = conta?.cpf
      if (typeof bruto === 'string' && bruto) {
        responsavel.cpf = normalizarCpf(ehCifrado(bruto) ? decifrar(bruto) : bruto)
      }
    } catch {
      // Sem o CPF da conta, a validação abaixo pede o preenchimento manual.
    }
  }

  if (menor) {
    if (responsavel.nome.length < 5 || !responsavel.nome.includes(' ')) {
      return { ok: false, erro: 'Informe o nome completo do responsável.' }
    }
    if (!cpfValido(responsavel.cpf)) {
      return { ok: false, erro: 'Informe um CPF válido para o responsável.' }
    }
    if (!responsavel.parentesco) {
      return { ok: false, erro: 'Informe o parentesco do responsável.' }
    }
  }

  // --------------------------------------------------------- consentimentos
  const consentimentosDoFormulario = formulario.consentimentos ?? []
  const obrigatoriosPendentes = consentimentosDoFormulario.filter(
    (c) => c.obrigatorio && !aceitos.includes(String(c.identificador)),
  )
  if (obrigatoriosPendentes.length > 0) {
    return { ok: false, erro: 'É necessário aceitar os consentimentos obrigatórios.' }
  }

  const provas = consentimentosDoFormulario.map((c) =>
    provaConsentimento({
      aceito: aceitos.includes(String(c.identificador)),
      consentimento: c,
      ipHash: origem.ipHash,
      versaoAviso: formulario.lgpd?.versaoAviso ?? '2026-10',
      userAgentHash: origem.userAgentHash,
    }),
  )

  // ------------------------------------------------------ snapshot + cifra
  const respostasSnapshot = montarSnapshot(campos, validacao.valores)

  // ------------------------------------------------- categorias de idade
  // O atleta pode marcar várias categorias de idade na mesma inscrição. Cada
  // uma vira uma inscrição própria (protocolo e comprovante separados), como se
  // ele tivesse preenchido o formulário uma vez por categoria — é o mesmo
  // modelo de antes, só que sem precisar repetir o preenchimento.
  const campoIdade = campos.find((campo) => campo.nome && ehCategoriaIdade(campo)) ?? null
  const valorIdade = campoIdade?.nome ? validacao.valores[campoIdade.nome] : undefined
  const escolhidas = (Array.isArray(valorIdade) ? valorIdade : valorIdade ? [valorIdade] : [])
    .map((valor) => String(valor).trim())
    .filter(Boolean)
    .map((valor) => ({
      rotulo: campoIdade?.opcoes?.find((opcao) => opcao.valor === valor)?.rotulo ?? valor,
      valor,
    }))

  const limitePorAtleta = Math.max(1, Number(formulario.limitePorAtleta ?? 1))
  if (existentes.length + escolhidas.length > limitePorAtleta) {
    const restantes = Math.max(0, limitePorAtleta - existentes.length)
    return {
      ok: false,
      erro:
        restantes === 0
          ? `Você já usou as ${limitePorAtleta} inscrições deste evento.`
          : `Este evento aceita ${limitePorAtleta} inscrições por atleta e você já tem ${existentes.length}. Escolha até ${restantes} categoria${restantes === 1 ? '' : 's'} de idade.`,
    }
  }

  // Cada inscrição ocupa uma vaga — a menos que o evento conte vagas por atleta.
  if (evento.limiteVagas && (evento.contarVagasPor ?? 'inscricoes') !== 'atletas') {
    const restantes = evento.limiteVagas - inscritos
    if (escolhidas.length > restantes) {
      return {
        ok: false,
        erro:
          restantes <= 0
            ? 'As vagas deste evento se esgotaram.'
            : `Restam ${restantes} vaga${restantes === 1 ? '' : 's'} neste evento — escolha menos categorias de idade.`,
      }
    }
  }

  // A mesma faixa etária não se repete, nem entre as escolhidas nem com as
  // inscrições que o atleta já tem. A comparação usa o valor da opção: o rótulo
  // pode ganhar a faixa entre parênteses sem quebrar o histórico.
  const chavesNovas = new Set<string>()
  for (const escolhida of escolhidas) {
    if (chavesNovas.has(escolhida.valor)) {
      return { ok: false, erro: `A categoria ${escolhida.rotulo} foi escolhida mais de uma vez.` }
    }
    chavesNovas.add(escolhida.valor)

    for (const anterior of existentes) {
      const valorAnterior = categoriaIdadeValorDeRespostas(anterior.respostas)
      const rotuloAnterior = categoriaIdadeDeRespostas(anterior.respostas)
      if (
        mesmaCategoria(escolhida.valor, valorAnterior) ||
        mesmaCategoria(escolhida.rotulo, rotuloAnterior)
      ) {
        return {
          ok: false,
          erro: `Você já tem uma inscrição na categoria ${escolhida.rotulo} neste evento.`,
        }
      }
    }
  }

  // Peso: uma pesagem só para todas as categorias do atleta no evento.
  const categoriaPesoNova = categoriaPesoDeRespostas(respostasSnapshot)
  const pesoNovo = pesoDaCategoria(categoriaPesoNova)
  for (const anterior of existentes) {
    const categoriaAnterior = categoriaPesoDaInscricao(anterior)
    const pesoAnterior = pesoDaCategoria(categoriaAnterior)
    if (pesoNovo != null && pesoAnterior != null && pesoAnterior !== pesoNovo) {
      return {
        ok: false,
        erro:
          `Todas as suas inscrições neste evento precisam ser na mesma categoria de peso. ` +
          `Já existe uma em ${categoriaAnterior ?? `${pesoAnterior} kg`} e esta é em ` +
          `${categoriaPesoNova ?? `${pesoNovo} kg`}.`,
      }
    }
  }

  // Sem campo de idade (cursos e eventos), a inscrição é uma só, como antes.
  const categoriasParaCriar = escolhidas.length > 0 ? escolhidas : [null]

  type Criada = {
    anexos: AnexoFederacao[]
    exibicao: RespostaSnapshot[]
    inscricao: Inscricao
  }

  const criadas: Criada[] = []
  const arquivosGravados: Array<number | string> = []

  try {
    for (const categoria of categoriasParaCriar) {
      const protocolo = gerarProtocolo()
      const arquivosPorCampo = new Map<string, ArquivoSnapshot>()
      const anexos: AnexoFederacao[] = []

      // Os uploads vêm antes da inscrição: se um falhar, nada fica pela metade.
      // Com mais de uma categoria, cada inscrição fica com a própria cópia do
      // arquivo — o download é privado por inscrição.
      for (const [campo, { nome, preparado }] of arquivos) {
        const rotulo = campos.find((c) => c.nome === campo)?.rotulo ?? campo
        const criado = await payload.create({
          collection: 'arquivos-inscricao',
          data: {
            titulo: nome,
            campo,
            rotulo,
            atleta: atleta.id,
            // O comprovante fecha a competição inteira, então o evento vai junto
            // (é por ele que a pendência e o limite de comprovantes são contados).
            evento: evento.id,
            formulario: formulario.id,
          },
          file: {
            data: preparado.buffer,
            mimetype: preparado.mimetype,
            name: nomeArmazenado(protocolo, campo, preparado.extensao),
            size: preparado.tamanho,
          },
          overrideAccess: true,
        })

        arquivosGravados.push(criado.id)
        arquivosPorCampo.set(campo, {
          id: criado.id,
          mimetype: preparado.mimetype,
          nome,
          tamanho: preparado.tamanho,
        })
        anexos.push({
          buffer: preparado.buffer,
          mimetype: preparado.mimetype,
          nome,
        })
      }

      // Cada inscrição guarda só a categoria de idade dela, mesmo que o atleta
      // tenha marcado várias: a área, o CSV e o comprovante trabalham com uma
      // categoria por protocolo.
      const exibicao = respostasSnapshot.map((item) =>
        categoria && campoIdade?.nome && item.campo === campoIdade.nome
          ? { ...item, exibicao: categoria.rotulo, valor: categoria.valor }
          : item,
      )

      const snapshot = exibicao.map((item) => {
        const arquivo = arquivosPorCampo.get(item.campo)
        const comArquivo = arquivo ? { ...item, arquivo, valor: arquivo.nome } : item
        if (!comArquivo.sensivel) return comArquivo
        return { ...comArquivo, cifrado: true, valor: cifrar(JSON.stringify(comArquivo.valor)) }
      })

      const dados: RequiredDataFromCollectionSlug<'inscricoes'> = {
        protocolo,
        enviadaEm: new Date().toISOString(),
        atleta: atleta.id,
        evento: evento.id,
        formulario: formulario.id,
        formularioVersao: formulario.versao ?? 1,
        status: 'recebida',
        respostas: snapshot,
        consentimentos: provas,
        inscritoNome: inscrito.nome,
        menorDeIdade: menor,
        idadeNaInscricao: idade,
        ...(inscrito.dependenteId != null ? { dependente: inscrito.dependenteId } : {}),
        ...(menor
          ? {
              responsavel: {
                nome: responsavel.nome,
                parentesco: responsavel.parentesco,
                telefone: responsavel.telefone || undefined,
                cpf: responsavel.cpf,
              },
            }
          : {}),
      }

      const inscricao = await payload.create({
        collection: 'inscricoes',
        overrideAccess: true,
        data: dados,
      })

      // Vincula os uploads à inscrição — é o vínculo que a área do atleta usa
      // para liberar o download. Falhar aqui não derruba a inscrição já gravada.
      for (const arquivo of arquivosPorCampo.values()) {
        try {
          await payload.update({
            collection: 'arquivos-inscricao',
            id: arquivo.id,
            data: { inscricao: inscricao.id },
            overrideAccess: true,
          })
        } catch (erro) {
          console.error('Falha ao vincular arquivo à inscrição', arquivo.id, erro)
        }
      }

      criadas.push({ anexos, exibicao, inscricao })
    }

    // Conta antiga sem sexo: a primeira inscrição que pedir o dado completa a
    // conta. Depois disso o campo fica travado e as próximas já vêm preenchidas.
    // A inscrição de um dependente não altera o sexo da conta.
    if (!inscrito.ehDependente && !atleta.sexo) {
      const sexo = sexoDaResposta(campos, validacao.valores)
      if (sexo) {
        try {
          await payload.update({
            collection: 'atletas',
            id: atleta.id,
            data: { sexo },
            overrideAccess: true,
          })
        } catch (erro) {
          // A inscrição já está gravada; completar o cadastro é conveniência.
          console.error('Falha ao salvar sexo do atleta a partir da inscrição', erro)
        }
      }
    }

    // E-mails só depois de todas as inscrições gravadas: uma falha de envio não
    // deixa o atleta com metade das categorias. As funções engolem o erro —
    // inscrição gravada não pode falhar por causa de e-mail.
    for (const criada of criadas) {
      await enviarConfirmacaoInscricao({
        atleta,
        evento,
        ...(inscrito.ehDependente
          ? {
              inscrito: {
                dataNascimento: inscrito.dataNascimento,
                dependente: true,
                nome: inscrito.nome,
              },
            }
          : {}),
        inscricao: criada.inscricao,
        payload,
        respostas: criada.exibicao,
      })

      // Cópia operacional para a federação, com os arquivos enviados em anexo.
      await enviarInscricaoParaFederacao({
        anexos: criada.anexos,
        atleta,
        evento,
        ...(inscrito.ehDependente
          ? { inscrito: { dependente: true, nome: inscrito.nome } }
          : {}),
        inscricao: criada.inscricao,
        payload,
        respostas: criada.exibicao,
      }).catch((erro) => {
        console.error('Falha ao enviar a inscrição para a federação', erro)
      })
    }

    redirect(`/area/inscricoes/${criadas[0].inscricao.protocolo}?enviada=1`)
  } catch (e) {
    // `redirect` lança um erro especial do Next — não pode cair no catch como falha.
    if (e && typeof e === 'object' && 'digest' in e) throw e

    // Falhou no meio: desfaz o que já foi gravado nesta tentativa para o atleta
    // não ficar com metade das categorias. Best-effort: o erro original importa
    // mais do que a limpeza.
    for (const criada of criadas) {
      try {
        await payload.delete({
          collection: 'inscricoes',
          id: criada.inscricao.id,
          overrideAccess: true,
        })
      } catch {
        // A inscrição órfã é um problema menor do que mascarar o erro original.
      }
    }
    for (const id of arquivosGravados) {
      try {
        await payload.delete({ collection: 'arquivos-inscricao', id, overrideAccess: true })
      } catch {
        // O arquivo órfão é um problema menor do que mascarar o erro original.
      }
    }

    console.error('Falha ao gravar inscrição', e)
    // O Payload valida o conteúdo do arquivo (não só a extensão). Um PDF
    // corrompido ou uma foto que não abre merece uma mensagem acionável.
    if (e && typeof e === 'object' && 'name' in e && e.name === 'ValidationError') {
      return {
        ok: false,
        erro: 'Não foi possível anexar um dos arquivos. Verifique se ele abre e envie de novo.',
      }
    }
    return { ok: false, erro: 'Não foi possível enviar agora. Tente novamente em instantes.' }
  }
}
