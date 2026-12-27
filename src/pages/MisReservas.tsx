import '../reservas.css'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ComoPagar } from '../components/ComoPagar'
import { Cabecera, EstadoVacio, HojaConfirmar } from '../components/Comunes'
import { useToast } from '../components/Toast'
import { TituloSeccion } from '../components/TituloSeccion'
import { useClubes } from '../data/clubes'
import { cancelarReserva, misReservas, useCarga, type MiReserva } from '../data/reservas'
import { euros } from '../lib/planes'
import { NOMBRE_ESTADO, fechaCortaDia, fechaMadrid, horaMadrid, jugadorPuedeCancelar, textoPlazo } from '../lib/reservas'

const cuando = (r: MiReserva) => `${fechaCortaDia(fechaMadrid(Date.parse(r.inicio)))} · ${horaMadrid(Date.parse(r.inicio))}–${horaMadrid(Date.parse(r.fin))}`

/** Mis reservas: próximas (con cómo pagar y cancelar) y anteriores. */
export function MisReservas() {
  const { yo, clubes } = useClubes()
  const toast = useToast()
  const carga = useCarga(misReservas, `${yo}|${clubes.length}`)
  const [cancelar, setCancelar] = useState<MiReserva | null>(null)
  const ahora = Date.now()
  const todas = carga.datos ?? []
  const proximas = todas.filter((r) => r.estado !== 'cancelada' && Date.parse(r.fin) > ahora)
  const anteriores = todas.filter((r) => !proximas.includes(r)).reverse()

  return (
    <>
      <Cabecera titulo="Mis reservas" atras="/" />
      <div className="pagina">
        {carga.error && <p className="aviso error" role="alert">{carga.error}</p>}
        {!carga.datos && !carga.error && <p className="aviso" role="status">Cargando…</p>}
        {carga.datos && proximas.length === 0 && <EstadoVacio titulo="No tienes reservas" texto="Entra en la página de tu club y pulsa «Reservar pista»." accion={<Link className="btn" to="/clubes">Ver clubes</Link>} />}
        {proximas.map((r, n) => (
          <section key={r.id} className="tarjeta" aria-label={`Reserva ${r.codigo}`} data-tour={n === 0 ? 'mis-reservas' : undefined}>
            <div className="fila-sep">
              <TituloSeccion className="peq">{cuando(r)}</TituloSeccion>
              <span className={`etiqueta${r.estado === 'pagada' ? '' : ' amarilla'}`}>{NOMBRE_ESTADO[r.estado]}</span>
            </div>
            <Link to={`/clubes/${r.club_id}`} style={{ color: 'inherit' }}><strong>{r.club} · {r.pista}</strong></Link>
            <small>Código {r.codigo} · {euros(r.precio)}</small>
            {r.estado === 'pendiente_pago' && (
              <details>
                <summary className="enlace-btn">Cómo pagar</summary>
                <ComoPagar reserva={r} />
              </details>
            )}
            <small>{textoPlazo(r.horas_cancelacion)}</small>
            {jugadorPuedeCancelar(r, ahora)
              ? <button className="btn sec" onClick={() => setCancelar(r)}>Cancelar reserva</button>
              : <p className="aviso" role="note">El plazo para cancelar ya ha pasado: habla con el club.</p>}
          </section>
        ))}
        {anteriores.length > 0 && (
          <section className="tarjeta" aria-label="Anteriores y canceladas">
            <TituloSeccion className="peq">Anteriores y canceladas</TituloSeccion>
            <div className="lista">
              {anteriores.map((r) => (
                <div key={r.id} className="fila">
                  <span className="fila-texto"><strong>{cuando(r)}</strong><small>{r.club} · {r.pista} · {r.estado === 'cancelada' && r.cancelada_por_club ? 'Cancelada por el club' : NOMBRE_ESTADO[r.estado]}</small></span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
      {cancelar && (
        <HojaConfirmar titulo="Cancelar reserva" confirmar="Sí, cancelar" onCerrar={() => setCancelar(null)}
          texto={`${cancelar.club}, ${cuando(cancelar)}.${cancelar.estado === 'pagada' ? ' Ya está pagada: la devolución la gestiona el club.' : ''}`}
          onConfirmar={async () => {
            const r = await cancelarReserva(cancelar.id)
            setCancelar(null)
            toast(r.ok ? 'Reserva cancelada' : r.error)
            carga.recargar()
          }} />
      )}
    </>
  )
}
