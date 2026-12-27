import { AVISO_PAGO, NOMBRE_FORMA, formatearIban } from '../lib/reservas'
import { euros } from '../lib/planes'
import type { MiReserva } from '../data/reservas'
import { useToast } from './Toast'

function Dato({ etiqueta, valor, copiar }: { etiqueta: string; valor: string; copiar?: string }) {
  const toast = useToast()
  return (
    <div className="dato-pago">
      <span><small className="suave">{etiqueta}</small><strong>{valor}</strong></span>
      {copiar && (
        <button className="btn sec peq" aria-label={`Copiar ${etiqueta}`}
          onClick={() => { void navigator.clipboard?.writeText(copiar).then(() => toast(`${etiqueta} copiado`), () => toast('No se pudo copiar')) }}>
          Copiar
        </button>
      )}
    </div>
  )
}

/** Cómo pagar una reserva pendiente. Los datos de cobro los pone el club; Palazo no cobra. */
export function ComoPagar({ reserva: r }: { reserva: MiReserva }) {
  const p = r.pago ?? {}
  return (
    <div data-testid="como-pagar">
      <Dato etiqueta="Importe" valor={euros(r.precio)} />
      <Dato etiqueta="Concepto" valor={`Reserva ${r.codigo}`} copiar={`Reserva ${r.codigo}`} />
      {r.forma_pago && <Dato etiqueta="Forma de pago" valor={NOMBRE_FORMA[r.forma_pago]} />}
      {r.forma_pago === 'club' && <p>Paga en el club antes de jugar y enseña el código de tu reserva.</p>}
      {p.bizum && <Dato etiqueta="Bizum del club" valor={p.bizum} copiar={p.bizum} />}
      {p.iban && <Dato etiqueta="IBAN" valor={formatearIban(p.iban)} copiar={p.iban} />}
      {p.titular && <Dato etiqueta="Titular" valor={p.titular} copiar={p.titular} />}
      {p.enlace && <a className="btn block" href={p.enlace} target="_blank" rel="noopener noreferrer">Abrir el enlace de pago del club</a>}
      {p.instrucciones && <p><small>{p.instrucciones}</small></p>}
      <p className="aviso" role="note">{AVISO_PAGO}</p>
    </div>
  )
}
