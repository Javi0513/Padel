import '../reservas.css'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ComoPagar } from '../components/ComoPagar'
import { Cabecera, EstadoVacio, Hoja } from '../components/Comunes'
import { useToast } from '../components/Toast'
import { TituloSeccion } from '../components/TituloSeccion'
import { useClubes } from '../data/clubes'
import { disponibilidadDia, infoReservas, reservar, useCarga, type MiReserva } from '../data/reservas'
import { euros } from '../lib/planes'
import {
  AVISO_PAGO, NOMBRE_FORMA, fechaCortaDia, fechaMadrid, horaMadrid, sumarDias, textoDuracion, textoPlazo, type FormaPago, type Hueco,
} from '../lib/reservas'

interface Elegido { pistaId: string; pista: string; hueco: Hueco }

/** Reservar pista: día, duración, huecos por pista con precio y confirmación con cómo pagar. */
export function ReservarPista() {
  const { id = '' } = useParams()
  const { clubes, yo } = useClubes()
  const club = clubes.find((c) => c.id === id)
  const toast = useToast()
  const hoy = fechaMadrid(Date.now())
  const [fecha, setFecha] = useState(hoy)
  const [duracionElegida, setDuracion] = useState<number | null>(null)
  const [elegido, setElegido] = useState<Elegido | null>(null)
  const [formaElegida, setForma] = useState<FormaPago | null>(null)
  const [hecha, setHecha] = useState<MiReserva | null>(null)
  const [enviando, setEnviando] = useState(false)
  const info = useCarga(() => infoReservas(id), `${id}|${yo}`)
  const disp = useCarga(() => disponibilidadDia(id, fecha), `${id}|${fecha}|${yo}`)
  const i = info.datos
  const duracion = duracionElegida ?? i?.duraciones[0] ?? 60
  const forma = formaElegida ?? i?.formas[0] ?? 'club'
  const atras = `/clubes/${id}`

  if (hecha) {
    return (
      <>
        <Cabecera titulo="Reserva hecha" atras={atras} />
        <div className="pagina">
          <section className="tarjeta" aria-label="Confirmación de la reserva">
            <TituloSeccion className="peq">¡Pista reservada!</TituloSeccion>
            <strong>{hecha.club} · {hecha.pista}</strong>
            <small>{fechaCortaDia(fechaMadrid(Date.parse(hecha.inicio)))} · {horaMadrid(Date.parse(hecha.inicio))}–{horaMadrid(Date.parse(hecha.fin))} · código {hecha.codigo}</small>
            <ComoPagar reserva={hecha} />
            <small>{textoPlazo(hecha.horas_cancelacion)}</small>
            <Link className="btn block" to="/reservas">Ver mis reservas</Link>
          </section>
        </div>
      </>
    )
  }

  const confirmar = async () => {
    if (!elegido) return
    setEnviando(true)
    const r = await reservar({ clubId: id, pistaId: elegido.pistaId, inicio: elegido.hueco.inicio, duracion, forma })
    setEnviando(false)
    setElegido(null)
    if (r.ok) setHecha(r.valor)
    else { toast(r.error); disp.recargar() }
  }

  return (
    <>
      <Cabecera titulo="Reservar pista" atras={atras} />
      <div className="pagina">
        {info.error && <p className="aviso error" role="alert">{info.error}</p>}
        {!i && !info.error && <p className="aviso" role="status">Cargando…</p>}
        {i && !i.activo && <EstadoVacio titulo="Este club no admite reservas ahora" accion={<Link className="btn" to={atras}>Volver al club</Link>} />}
        {i?.activo && (
          <>
            <section className="tarjeta" aria-label="Día y duración" data-tour="reservar-dia">
              <strong>{club?.nombre}</strong>
              <div className="tira" role="group" aria-label="Día">
                {Array.from({ length: i.antelacion_dias + 1 }, (_, n) => sumarDias(hoy, n)).map((f) => (
                  <button key={f} className={`chip${f === fecha ? ' activa' : ''}`} aria-pressed={f === fecha} onClick={() => setFecha(f)}>{f === hoy ? 'Hoy' : fechaCortaDia(f)}</button>
                ))}
              </div>
              <div className="filtros" role="group" aria-label="Duración">
                {i.duraciones.map((d) => (
                  <button key={d} className={`chip${d === duracion ? ' activa' : ''}`} aria-pressed={d === duracion} onClick={() => setDuracion(d)}>{textoDuracion(d)}</button>
                ))}
              </div>
            </section>

            {disp.error && <p className="aviso error" role="alert">{disp.error}</p>}
            {!disp.datos && !disp.error && <p className="aviso" role="status">Buscando huecos…</p>}
            {disp.datos && !disp.datos.abierto && <p className="aviso" role="status">{disp.datos.motivo === 'cerrado' ? 'El club está cerrado ese día.' : 'Todavía no se puede reservar ese día.'}</p>}
            <div data-tour="reservar-huecos" style={{ display: 'contents' }}>
              {disp.datos?.pistas.map((p) => (
                <section key={p.id} className="tarjeta" aria-label={p.nombre}>
                  <div className="fila-sep"><TituloSeccion className="peq">{p.nombre}</TituloSeccion><span className="etiqueta">{p.cubierta ? 'Cubierta' : 'Exterior'}</span></div>
                  {p.huecos.length === 0 && <small>No quedan horas para este día.</small>}
                  <div className="huecos">
                    {p.huecos.map((h) => {
                      const precio = h.precios[String(duracion)]
                      return (
                        <button key={h.inicio} className="hueco" disabled={precio === undefined} onClick={() => setElegido({ pistaId: p.id, pista: p.nombre, hueco: h })}
                          aria-label={`${p.nombre} a las ${h.hora}: ${precio === undefined ? 'no disponible' : euros(precio)}`}>
                          <strong>{h.hora}</strong>
                          <small>{precio === undefined ? 'Ocupado' : euros(precio)}</small>
                        </button>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
            <p className="aviso" role="note">{AVISO_PAGO}</p>
          </>
        )}
      </div>

      {elegido && i && (
        <Hoja titulo="Confirmar reserva" onCerrar={() => setElegido(null)}>
          <strong>{elegido.pista} · {fechaCortaDia(fecha)} · {elegido.hueco.hora}</strong>
          <small>{textoDuracion(duracion)} · {euros(elegido.hueco.precios[String(duracion)])}</small>
          <fieldset className="opciones">
            <legend><small>¿Cómo vas a pagar?</small></legend>
            {i.formas.map((f) => (
              <label key={f}><input type="radio" name="forma" checked={forma === f} onChange={() => setForma(f)} /> {NOMBRE_FORMA[f]}</label>
            ))}
          </fieldset>
          <small>{textoPlazo(i.horas_cancelacion)}</small>
          <small className="suave">{AVISO_PAGO}</small>
          <button className="btn block" disabled={enviando} onClick={() => void confirmar()}>Reservar · {euros(elegido.hueco.precios[String(duracion)])}</button>
        </Hoja>
      )}
    </>
  )
}
