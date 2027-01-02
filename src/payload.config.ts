import { postgresAdapter } from '@payloadcms/db-postgres'
import { EXPERIMENTAL_TableFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { pt } from '@payloadcms/translations/languages/pt'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { Atletas } from './collections/Atletas'
import { Dependentes } from './collections/Dependentes'
import { Pessoas } from './collections/Pessoas'
import { Clubes } from './collections/Clubes'
import { Filiacoes } from './collections/Filiacoes'
import { ParcelasFiliacao } from './collections/ParcelasFiliacao'
import { ArquivosFiliacao } from './collections/ArquivosFiliacao'
import { ValoresFiliacao } from './collections/ValoresFiliacao'
import { FormulariosInscricao } from './collections/FormulariosInscricao'
import { Inscricoes } from './collections/Inscricoes'
import { ArquivosInscricao } from './collections/ArquivosInscricao'
import { PagamentosMercadoPago } from './collections/PagamentosMercadoPago'
import { Media } from './collections/Media'
import { Documentos } from './collections/Documentos'
import { Noticias } from './collections/Noticias'
import { Curtidas } from './collections/Curtidas'
import { Competicoes } from './collections/Competicoes'
import { Convocacoes } from './collections/Convocacoes'
import { Editais } from './collections/Editais'
import { Resultados } from './collections/Resultados'
import { Recordes } from './collections/Recordes'
import { Centros } from './collections/Centros'
import { Diretoria } from './collections/Diretoria'
import { Paginas } from './collections/Paginas'
import { Mensagens } from './collections/Mensagens'
import { Configuracoes } from './globals/Configuracoes'
import { Home } from './globals/Home'
import { Filiacao } from './globals/Filiacao'
import { ConfigFiliacao } from './globals/ConfigFiliacao'
import { Federacao } from './globals/Federacao'
import { migrations } from './migrations'
import { emailAdapter } from './lib/email'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  serverURL: process.env.NEXT_PUBLIC_SERVER_URL || '',
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    components: {
      // Atalho para a fila de aprovação de cadastros de atleta.
      afterNavLinks: ['/components/admin/LinkPendentes#LinkPendentes'],
      views: {
        // Importação de súmula: lê PDF/planilha e monta as linhas do resultado.
        importarResultado: {
          Component: '/components/admin/ImportarResultado#ImportarResultado',
          exact: true,
          path: '/importar-resultado',
        },
      },
    },
    meta: { titleSuffix: ' · Painel FELPMA' },
    dateFormat: 'dd/MM/yyyy HH:mm',
  },
  i18n: {
    supportedLanguages: { pt },
    fallbackLanguage: 'pt',
  },
  collections: [
    Noticias,
    Curtidas,
    Paginas,
    Mensagens,
    Competicoes,
    Convocacoes,
    Editais,
    Resultados,
    Recordes,
    Centros,
    Diretoria,
    Documentos,
    Media,
    Users,
    Atletas,
    Dependentes,
    Pessoas,
    Clubes,
    Filiacoes,
    ParcelasFiliacao,
    ArquivosFiliacao,
    ValoresFiliacao,
    FormulariosInscricao,
    Inscricoes,
    ArquivosInscricao,
    PagamentosMercadoPago,
  ],
  globals: [Home, Filiacao, ConfigFiliacao, Federacao, Configuracoes],
  // Resend por variáveis de ambiente. Sem credenciais, em dev o link sai no
  // terminal; em produção o cadastro fica bloqueado até configurar
  // (ver src/lib/email.ts).
  email: emailAdapter,
  // Tabelas no texto rico (notícias, páginas, editais): o editor ganha a
  // ferramenta de inserir/editar tabela e o conteúdo passa a aceitar os nós
  // table/tablerow/tablecell do Lexical.
  editor: lexicalEditor({
    features: ({ defaultFeatures }) => [...defaultFeatures, EXPERIMENTAL_TableFeature()],
  }),
  // O site não usa a API GraphQL. Deixá-la de pé abria uma porta lateral para as
  // operações de autenticação do Payload (`loginAtleta`, `forgotPasswordAtleta`…)
  // que o `src/proxy.ts` fecha no REST — e era por ali que o rate limit e as
  // regras de e-mail do cadastro podiam ser contornados. O painel usa REST.
  graphQL: { disable: true },
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL || '' },
    // Em desenvolvimento o schema é sincronizado sozinho; em produção use migrations (ver README).
    push: process.env.NODE_ENV !== 'production',
    // Em produção, as migrations pendentes rodam sozinhas quando o servidor inicia.
    prodMigrations: migrations,
  }),
  sharp,
  upload: { limits: { fileSize: 20_000_000 } },
})
