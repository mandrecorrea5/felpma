import { DefaultTemplate } from '@payloadcms/next/templates'
import Link from 'next/link'
import { Gutter } from '@payloadcms/ui'
import type { AdminViewServerProps } from 'payload'

import { ImportarResultadoWizard } from './importar-resultado/Wizard'
import type { CompeticaoOpcao, ResultadoOpcao } from './importar-resultado/tipos'

/**
 * Tela de importação de súmula (`/admin/importar-resultado`).
 *
 * O trabalho pesado (ler PDF/planilha) fica no servidor, nos endpoints
 * `/api/resultados/analisar` e `/api/resultados/importar`. Aqui só carregamos
 * as opções de evento/resultado e entregamos o assistente para o cliente.
 */
export async function ImportarResultado({
  initPageResult,
  params,
  searchParams,
}: AdminViewServerProps) {
  const { req, permissions, visibleEntities, locale } = initPageResult
  const { payload } = req
  const user = req.user
  const podeImportar = user?.collection === 'users' && user.role === 'admin'

  let competicoes: CompeticaoOpcao[] = []
  let resultados: ResultadoOpcao[] = []

  if (podeImportar) {
    try {
      const [listaCompeticoes, listaResultados] = await Promise.all([
        payload.find({
          collection: 'competicoes',
          depth: 0,
          limit: 300,
          overrideAccess: true,
          sort: '-dataInicio',
        }),
        payload.find({
          collection: 'resultados',
          depth: 0,
          limit: 40,
          overrideAccess: true,
          sort: '-data',
        }),
      ])

      competicoes = listaCompeticoes.docs.map((competicao) => ({
        id: competicao.id,
        nome: competicao.nome,
        ...(competicao.dataInicio ? { dataInicio: competicao.dataInicio } : {}),
        ...(competicao.cidade ? { cidade: competicao.cidade } : {}),
      }))

      resultados = listaResultados.docs.map((resultado) => ({
        id: resultado.id,
        titulo: resultado.titulo,
        ...(resultado.data ? { data: resultado.data } : {}),
      }))
    } catch {
      // Sem as listas, o assistente ainda funciona digitando os dados.
    }
  }

  const resultadoInicial =
    typeof searchParams?.resultado === 'string' ? searchParams.resultado : undefined

  return (
    <DefaultTemplate
      i18n={req.i18n}
      locale={locale}
      params={params}
      payload={payload}
      permissions={permissions}
      req={req}
      searchParams={searchParams}
      user={user ?? undefined}
      visibleEntities={visibleEntities}
    >
      <Gutter>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 20 }}>
          <Link
            href="/admin/collections/resultados"
            style={{
              color: 'var(--theme-elevation-500)',
              fontSize: 13,
              textDecoration: 'none',
            }}
          >
            ← Resultados
          </Link>
          <h1 style={{ fontSize: 28, margin: 0 }}>Importar súmula</h1>
          <p style={{ color: 'var(--theme-elevation-600)', fontSize: 14, margin: 0, maxWidth: 760 }}>
            Mande a súmula oficial em PDF ou a planilha da competição. A aplicação reconhece as
            colunas, monta as linhas de resultado e mostra tudo para conferência antes de gravar.
          </p>
        </div>

        {podeImportar ? (
          <ImportarResultadoWizard
            competicoes={competicoes}
            resultados={resultados}
            {...(resultadoInicial ? { resultadoIdInicial: resultadoInicial } : {})}
          />
        ) : (
          <p style={{ color: 'var(--theme-elevation-600)', fontSize: 14 }}>
            Só administradores da federação podem importar resultados.
          </p>
        )}
      </Gutter>
    </DefaultTemplate>
  )
}
