import Link from 'next/link'
import type { Inscrito } from '@/lib/inscricoes/inscrito'

/**
 * Escolha de quem está sendo inscrito.
 *
 * A conta pode inscrever o próprio titular e um ou mais dependentes menores. A
 * troca é uma navegação (o formulário é renderizado no servidor com os dados da
 * pessoa), então cada opção vira um link para o mesmo formulário com `?para=`.
 */
export function SeletorInscrito({
  pessoas,
  retorno,
  selecionado,
  slug,
}: {
  pessoas: Inscrito[]
  /** Caminho do formulário, para voltar depois de cadastrar um dependente. */
  retorno: string
  /** `null` = titular da conta. */
  selecionado: null | number
  slug: string
}) {
  const href = (pessoa: Inscrito): string =>
    `/inscricoes/${slug}/formulario${pessoa.dependenteId != null ? `?para=${pessoa.dependenteId}` : ''}`
  // Dependente que completou 18 anos continua no histórico, mas não entra na
  // escolha: a modalidade de terceiros é só para menores.
  const elegiveis = pessoas.filter((pessoa) => !pessoa.ehDependente || pessoa.menor)
  const temDependentes = elegiveis.some((pessoa) => pessoa.ehDependente)

  return (
    <section className="card card--pad" aria-labelledby="para-quem">
      <h2 id="para-quem" className="eyebrow">
        Para quem é esta inscrição?
      </h2>
      <p className="muted" style={{ marginTop: 8, fontSize: 14 }}>
        Você pode inscrever o seu próprio nome ou um menor sob sua responsabilidade. Cada pessoa tem
        inscrição, protocolo e categoria próprios.
      </p>

      <div className="comp-card__tags" style={{ marginTop: 14 }}>
        {elegiveis.map((pessoa) => {
          const atual = (pessoa.dependenteId ?? null) === selecionado
          return (
            <Link
              key={pessoa.dependenteId ?? 'conta'}
              href={href(pessoa)}
              className={atual ? 'btn btn--sm btn--azul' : 'btn btn--sm btn--contorno'}
              aria-current={atual ? 'true' : undefined}
              data-ndovu-mask
            >
              {pessoa.ehDependente
                ? `${pessoa.nome} · ${pessoa.idade} anos`
                : `Eu — ${pessoa.nome}`}
            </Link>
          )
        })}
      </div>

      <p className="muted" style={{ marginTop: 14, fontSize: 13 }}>
        {temDependentes ? 'Precisa de outro menor? ' : 'Vai inscrever um filho ou outro menor? '}
        <Link href={`/area/dependentes?retorno=${encodeURIComponent(retorno)}`}>
          {temDependentes ? 'Cadastrar outro dependente' : 'Cadastre o dependente'}
        </Link>
        . A inscrição para terceiros é exclusiva para menores de 18 anos — para inscrever um adulto,
        ele precisa criar a própria conta.
      </p>
    </section>
  )
}
