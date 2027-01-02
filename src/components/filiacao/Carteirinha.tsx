import { QrPix } from '@/components/filiacao/QrPix'
import type { DadosCarteirinha } from '@/lib/filiacao/carteirinha'
import { dataCurta } from '@/lib/format'

/**
 * Carteirinha virtual de filiado.
 *
 * O QR aponta para a página pública de verificação assinada; o cartão não
 * mostra CPF completo, data de nascimento, endereço ou e-mail.
 */
export function Carteirinha({ dados }: { dados: DadosCarteirinha }) {
  return (
    <article
      className="carteirinha"
      aria-label={`Carteirinha de filiação de ${dados.nome}`}
    >
      <header className="carteirinha__topo">
        <div className="carteirinha__marca">
          <span className="carteirinha__logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/email/logo-felpma.png" alt="" width={34} height={40} />
          </span>
          <span>
            <span className="carteirinha__marca-nome">FELPMA</span>
            <span className="carteirinha__marca-sub">
              Federação de Levantamento de Pesos do Maranhão
            </span>
          </span>
        </div>
        <div className="carteirinha__edicao">
          <small>CARTEIRA DE FILIADO</small>
          <strong>{dados.temporada}</strong>
          <span className="carteirinha__status">Filiação ativa</span>
        </div>
      </header>

      <div className="carteirinha__corpo">
        <span className="carteirinha__avatar" aria-hidden="true">
          {dados.iniciais}
        </span>
        <div className="carteirinha__identidade">
          <span className="carteirinha__filiado">
            {dados.dependente ? 'Atleta dependente' : 'Filiado FELPMA'}
          </span>
          <h2 className="carteirinha__nome">{dados.nome}</h2>
          <div className="carteirinha__tags">
            <span className="carteirinha__tag">{dados.tipoRotulo}</span>
            {dados.categoria ? (
              <span className="carteirinha__tag">{dados.categoria}</span>
            ) : null}
          </div>
        </div>
        <div className="carteirinha__qr">
          <QrPix
            codigo={dados.urlVerificacao}
            rotulo="QR Code para verificar a carteirinha"
            tamanho={104}
          />
          <span className="carteirinha__qr-texto">
            Verifique
            <br />
            a autenticidade
          </span>
        </div>
      </div>

      <footer className="carteirinha__rodape">
        <span className="carteirinha__campo carteirinha__campo--registro">
          <small>Registro</small>
          <strong>{dados.numeroRegistro}</strong>
        </span>
        <span className="carteirinha__campo">
          <small>Validade</small>
          <strong>{dataCurta(dados.validaAte) || '—'}</strong>
        </span>
        {dados.clube ? (
          <span className="carteirinha__campo">
            <small>Clube / CT</small>
            <strong>{dados.clube}</strong>
          </span>
        ) : null}
      </footer>
    </article>
  )
}
