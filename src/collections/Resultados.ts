import type { CollectionConfig } from 'payload'
import { anyone, authenticated, isAdminUser } from '../access'
import { slugField } from '../fields/slug'
import { revalidateHooks } from '../hooks/revalidate'
import { CATEGORIAS_IDADE, SEXOS } from '../lib/constants'
import { analisarArquivo } from '../lib/importacao-resultados'
import { chaveDaLinha, recalcularColocacao, validarLinhas } from '../lib/importacao-resultados/gravar'
import type { Resultado } from '../payload-types'

/** O `json()` do PayloadRequest é opcional na tipagem; lê com calma e devolve null. */
const lerCorpo = async <T,>(req: { json?: () => Promise<unknown> }): Promise<null | T> => {
  if (typeof req.json !== 'function') return null
  try {
    return (await req.json()) as T
  } catch {
    return null
  }
}

/**
 * Resultado oficial de uma competição.
 * A tabela de atletas é opcional: dá para publicar só a súmula em PDF.
 */
export const Resultados: CollectionConfig = {
  slug: 'resultados',
  labels: { singular: 'Resultado', plural: 'Resultados' },
  admin: {
    useAsTitle: 'titulo',
    group: 'Competições',
    defaultColumns: ['titulo', 'competicao', 'data'],
    preview: (doc) => (doc?.slug ? `/resultados/${doc.slug}` : null),
    description:
      'Um resultado por competição (ou por dia/sexo). Em vez de digitar atleta por atleta, use "Importar súmula" no topo da lista: a aplicação lê o PDF ou a planilha e monta as linhas.',
    components: {
      beforeListTable: ['/components/admin/ImportarResultadoLink#ImportarResultadoLink'],
      edit: {
        beforeDocumentControls: ['/components/admin/ImportarResultadoLink#ImportarResultadoLink'],
      },
    },
  },
  access: { read: anyone, create: authenticated, update: authenticated, delete: authenticated },
  hooks: revalidateHooks,
  endpoints: [
    {
      // Lê o arquivo e devolve as linhas para conferência, sem gravar nada.
      path: '/analisar',
      method: 'post',
      handler: async (req) => {
        if (!isAdminUser(req.user)) {
          return Response.json(
            { erro: 'Apenas administradores podem importar resultados.' },
            { status: 403 },
          )
        }

        const corpo = await lerCorpo<{
          arquivo?: { base64?: string; nome?: string; texto?: string }
          opcoes?: {
            categoriaIdadePadrao?: string
            dataReferencia?: string
            sexoPadrao?: '' | 'F' | 'M'
          }
        }>(req)

        if (!corpo) {
          return Response.json({ erro: 'Corpo da requisição inválido.' }, { status: 400 })
        }

        const arquivo = corpo.arquivo ?? {}
        if (!arquivo.base64 && !arquivo.texto) {
          return Response.json({ erro: 'Mande o arquivo ou o texto da tabela.' }, { status: 400 })
        }

        // base64 infla ~33%: corta antes de decodificar, não depois.
        if (arquivo.base64 && arquivo.base64.length > 21_000_000) {
          return Response.json(
            { erro: 'O arquivo passa de 15 MB. Mande só a súmula, sem imagens.' },
            { status: 413 },
          )
        }

        try {
          const analise = await analisarArquivo(
            {
              nome: arquivo.nome ?? 'súmula',
              ...(arquivo.base64 ? { base64: arquivo.base64 } : {}),
              ...(arquivo.texto ? { texto: arquivo.texto } : {}),
            },
            corpo.opcoes ?? {},
          )

          req.payload.logger.info(
            `[importacao] ${arquivo.nome ?? 'texto'}: ${analise.resumo.total} linhas lidas (${analise.resumo.comAviso} com aviso) por ${req.user?.email ?? req.user?.id}`,
          )

          return Response.json(analise)
        } catch (erro) {
          req.payload.logger.warn(
            `[importacao] falha ao ler ${arquivo.nome ?? 'texto'}: ${erro instanceof Error ? erro.message : String(erro)}`,
          )
          return Response.json(
            {
              erro:
                erro instanceof Error
                  ? erro.message
                  : 'Não consegui ler a súmula. Confira o arquivo e tente de novo.',
            },
            { status: 422 },
          )
        }
      },
    },
    {
      // Grava as linhas revisadas no resultado (novo ou existente).
      path: '/importar',
      method: 'post',
      handler: async (req) => {
        if (!isAdminUser(req.user)) {
          return Response.json(
            { erro: 'Apenas administradores podem importar resultados.' },
            { status: 403 },
          )
        }

        const corpo = await lerCorpo<{
          linhas?: unknown
          modo?: 'acrescentar' | 'substituir'
          novo?: {
            cidade?: string
            competicao?: number | string
            data?: string
            titulo?: string
          }
          recalcularColocacao?: boolean
          resultadoId?: number | string
        }>(req)

        if (!corpo) {
          return Response.json({ erro: 'Corpo da requisição inválido.' }, { status: 400 })
        }

        const { linhas, erros } = validarLinhas(corpo.linhas)
        if (erros.length > 0) {
          return Response.json({ erro: 'Confira as linhas antes de gravar.', erros }, { status: 400 })
        }

        if (corpo.recalcularColocacao) recalcularColocacao(linhas)
        const modo = corpo.modo === 'acrescentar' ? 'acrescentar' : 'substituir'

        try {
          if (corpo.resultadoId != null && corpo.resultadoId !== '') {
            const identificador =
              typeof corpo.resultadoId === 'string' && /^\d+$/.test(corpo.resultadoId)
                ? Number(corpo.resultadoId)
                : corpo.resultadoId

            const resultado = await req.payload.findByID({
              collection: 'resultados',
              id: identificador,
              depth: 0,
              overrideAccess: true,
            })

            const existentes = (resultado.linhas ?? []).map(({ id: _id, ...linha }) => linha)
            const chaves = new Set(existentes.map(chaveDaLinha))
            const novas =
              modo === 'acrescentar' ? linhas.filter((linha) => !chaves.has(chaveDaLinha(linha))) : linhas
            const ignoradas = linhas.length - novas.length

            await req.payload.update({
              collection: 'resultados',
              id: resultado.id,
              data: {
                linhas: (modo === 'acrescentar'
                  ? [...existentes, ...novas]
                  : novas) as NonNullable<Resultado['linhas']>,
              },
              overrideAccess: true,
            })

            req.payload.logger.info(
              `[importacao] resultado ${resultado.id}: ${novas.length} linhas (${modo}) por ${req.user?.email ?? req.user?.id}`,
            )

            return Response.json({
              id: resultado.id,
              criado: false,
              linhas: modo === 'acrescentar' ? existentes.length + novas.length : novas.length,
              ignoradas,
              url: `/admin/collections/resultados/${resultado.id}`,
            })
          }

          const novo = corpo.novo ?? {}
          if (!novo.titulo?.trim() || !novo.data?.trim()) {
            return Response.json(
              { erro: 'Para criar um resultado novo, informe título e data.' },
              { status: 400 },
            )
          }

          const criado = await req.payload.create({
            collection: 'resultados',
            data: {
              titulo: novo.titulo.trim(),
              data: novo.data,
              ...(novo.cidade ? { cidade: novo.cidade.trim() } : {}),
              ...(novo.competicao && Number.isFinite(Number(novo.competicao))
                ? { competicao: Number(novo.competicao) }
                : {}),
              linhas: linhas as NonNullable<Resultado['linhas']>,
            },
            overrideAccess: true,
          })

          req.payload.logger.info(
            `[importacao] resultado ${criado.id} criado com ${linhas.length} linhas por ${req.user?.email ?? req.user?.id}`,
          )

          return Response.json({
            id: criado.id,
            criado: true,
            linhas: linhas.length,
            ignoradas: 0,
            url: `/admin/collections/resultados/${criado.id}`,
          })
        } catch (erro) {
          req.payload.logger.error({ err: erro, msg: 'Falha ao importar resultado' })
          return Response.json(
            {
              erro:
                erro instanceof Error
                  ? erro.message
                  : 'Não consegui gravar as linhas. Tente de novo.',
            },
            { status: 500 },
          )
        }
      },
    },
  ],
  defaultSort: '-data',
  fields: [
    { name: 'titulo', label: 'Título', type: 'text', required: true },
    {
      type: 'row',
      fields: [
        {
          name: 'competicao',
          label: 'Competição',
          type: 'relationship',
          relationTo: 'competicoes',
          admin: { width: '50%' },
        },
        {
          name: 'data',
          type: 'date',
          required: true,
          admin: {
            width: '25%',
            date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
          },
        },
        { name: 'cidade', type: 'text', admin: { width: '25%' } },
      ],
    },
    { name: 'sumula', label: 'Súmula oficial (PDF)', type: 'upload', relationTo: 'documentos' },
    { name: 'observacoes', label: 'Observações', type: 'textarea' },
    {
      name: 'linhas',
      label: 'Resultados por atleta',
      type: 'array',
      admin: {
        description:
          'Uma linha por atleta. Marcas em kg; deixe 0 para tentativa sem sucesso (bomb out).',
        initCollapsed: true,
        components: { RowLabel: '@/components/admin/ResultadoRowLabel#ResultadoRowLabel' },
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'sexo',
              type: 'select',
              required: true,
              options: [...SEXOS],
              admin: { width: '20%' },
            },
            {
              name: 'categoriaIdade',
              label: 'Idade',
              type: 'select',
              required: true,
              options: [...CATEGORIAS_IDADE],
              admin: { width: '25%' },
            },
            {
              name: 'categoriaPeso',
              label: 'Categoria de peso',
              type: 'text',
              required: true,
              admin: { width: '25%', placeholder: 'Ex.: 61 kg, +109 kg' },
            },
            { name: 'colocacao', label: 'Colocação', type: 'number', admin: { width: '15%' } },
            {
              name: 'pesoCorporal',
              label: 'Peso corporal',
              type: 'number',
              admin: { width: '15%' },
            },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'atleta', type: 'text', required: true, admin: { width: '40%' } },
            { name: 'clube', label: 'Clube / CT', type: 'text', admin: { width: '30%' } },
            { name: 'arranco', type: 'number', admin: { width: '10%' } },
            { name: 'arremesso', type: 'number', admin: { width: '10%' } },
            {
              name: 'total',
              type: 'number',
              admin: { width: '10%', description: 'Calculado se vazio.' },
              hooks: {
                beforeChange: [
                  ({ value, siblingData }) => {
                    if (typeof value === 'number' && value > 0) return value
                    const a = Number(siblingData?.arranco) || 0
                    const b = Number(siblingData?.arremesso) || 0
                    return a > 0 && b > 0 ? a + b : 0
                  },
                ],
              },
            },
          ],
        },
      ],
    },
    slugField('titulo'),
  ],
}
