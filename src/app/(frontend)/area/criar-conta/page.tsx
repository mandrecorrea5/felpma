import type { Metadata } from 'next'
import Link from 'next/link'
import { FormularioCadastro } from '@/components/area/FormularioCadastro'
import { PageHero } from '@/components/ui'
import { criarConta } from '../actions'

export const metadata: Metadata = { title: 'Criar conta', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function CriarContaPage() {
  return (
    <>
      <PageHero
        titulo="Criar conta"
        intro="Atletas, treinadores e responsáveis legais usam esta conta. É por ela que você se inscreve nos eventos e solicita a filiação."
        crumbs={[{ href: '/area', label: 'Área do atleta' }, { label: 'Criar conta' }]}
      />
      <div className="container section" style={{ maxWidth: 640 }}>
        <FormularioCadastro acao={criarConta} />
        <p className="muted" style={{ marginTop: 16, fontSize: 14 }}>
          Já tem conta? <Link href="/area/entrar">Entrar</Link>.
        </p>
        <div className="alerta alerta--ok" role="note" style={{ marginTop: 20 }}>
          <strong>Menor de 18 anos?</strong> Peça ao seu responsável legal para criar a conta dele,
          cadastrar você em <strong>Dependentes</strong> e solicitar a sua filiação por lá. A conta
          do atleta e do treinador é obrigatória para solicitar a filiação.
        </div>
      </div>
    </>
  )
}
