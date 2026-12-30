import Link from 'next/link'
import { Icon } from '@/components/Icon'
import { periodo } from '@/lib/format'
import type { FormularioDoPainel } from '@/lib/inscricoes/consultas'

/**
 * Um formulário na lista da área do atleta.
 *
 * Quando a conta tem dependentes, o mesmo evento pode aparecer uma vez para o
 * titular e outra para cada menor que ainda não se inscreveu. O cartão diz
 * sempre **para quem** é a inscrição e leva ao formulário já com `?para=`.
 */
export function FormularioCard({
  item,
  destaque = false,
}: {
  item: FormularioDoPainel
  destaque?: boolean
}) {
  const { evento, estado, pessoa } = item
  const local = [evento.local, evento.cidade].filter(Boolean).join(' · ')
  const detalhes = evento.slug ? `/calendario/${evento.slug}` : '/calendario'
  const formulario = evento.slug
    ? `/inscricoes/${evento.slug}/formulario${pessoa.dependenteId != null ? `?para=${pessoa.dependenteId}` : ''}`
    : null

  return (
    <article
      className={
        destaque ? 'card card--pad form-card form-card--destaque' : 'card card--pad form-card'
      }
      aria-labelledby={`formulario-${item.formularioId}-${pessoa.dependenteId ?? 'conta'}`}
    >
      <div className="form-card__topo">
        {destaque ? <span className="kicker">Continue de onde parou</span> : null}
        <span className={`status ${estado.podeInscrever ? 'status--green' : 'status--gray'}`}>
          {estado.rotulo}
        </span>
      </div>

      <div>
        <h3
          id={`formulario-${item.formularioId}-${pessoa.dependenteId ?? 'conta'}`}
          className="form-card__titulo"
        >
          {evento.nome}
        </h3>
        <p className="form-card__meta">
          {periodo(evento.dataInicio, evento.dataFim)}
          {local ? ` · ${local}` : ''}
        </p>
        <div className="comp-card__tags" style={{ marginTop: 8 }}>
          <span className="tag tag--cinza" data-ndovu-mask>
            {pessoa.ehDependente ? `Para: ${pessoa.nome}` : 'Para: você'}
          </span>
          {pessoa.ehDependente ? <span className="tag">Dependente</span> : null}
          {evento.categorias ? <span className="tag">{evento.categorias}</span> : null}
        </div>
      </div>

      <p className="form-card__prazo">{estado.detalhe}</p>

      <div className="form-card__acoes">
        {formulario && estado.podeInscrever ? (
          <Link href={formulario} className="btn btn--azul">
            {pessoa.ehDependente ? `Inscrever ${pessoa.nome.split(' ')[0]}` : 'Preencher agora'}
            <Icon name="seta" size={18} strokeWidth={2.2} />
          </Link>
        ) : (
          <Link href={detalhes} className="btn btn--contorno">
            Ver evento
          </Link>
        )}
        {estado.podeInscrever ? (
          <Link href={detalhes} className="btn btn--contorno">
            Detalhes
          </Link>
        ) : null}
      </div>
    </article>
  )
}
