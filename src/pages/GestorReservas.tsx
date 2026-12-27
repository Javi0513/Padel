import '../reservas.css'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Cabecera, EstadoVacio, Hoja } from '../components/Comunes'
import { ConfigReservasForm } from '../components/ConfigReservasForm'
import { Tabs } from '../components/Tabs'
import { useToast } from '../components/Toast'
import { useClubes } from '../data/clubes'
import { bloquear, cancelarReserva, configGestor, desbloquear, marcarPagada, reservasDia, useCarga, type ReservaDia } from '../data/reservas'
import { esGestorClub } from '../lib/clubes'
import { euros } from '../lib/planes'
import {
  AVISO_SIN_VERIFICAR, ENLACE_VERIFICAR_CLUB, NOMBRE_ESTADO, NOMBRE_FORMA, NOMBRE_MOTIVO, cuadrante, estadoCelda, fechaCortaDia, fechaMadrid, horaMadrid, madridAMs, sumarDias,
  type MotivoBloqueo, type Pista,
} from '../lib/reservas'

type Pestana = 'cuadrante' | 'config'

/** Apartado «Reservas» del gestor de un club: cuadrante del día y configuración. */
export function GestorReservas() {
  const { id = '' } = useParams()
  const { clubes, yo, cargado } = useClubes()
  const club = clubes.find((c) => c.id === id)
  const [pestana, setPestana] = useState<Pestana>('cuadrante')
  const conf = useCarga(() => configGestor(id), `${id}|${yo}|${clubes.length}`)
  const atras = `/clubes/${id}`

  if (!club || !esGestorClub(club, yo)) {
    return (
      <>
        <Cabecera titulo="Reservas" atras={atras} />
        <div className="pagina">{cargado ? <EstadoVacio titulo="Solo el gestor del club puede ver sus reservas" accion={<Link className="btn" to="/clubes">Ver clubes</Link>} /> : <p className="aviso" role="status">Cargando…</p>}</div>
      </>
    )
  }
  const d = conf.datos
  return (
    <>
      <Cabecera titulo="Reservas" atras={atras} />
      <div className="pagina">
        <strong>{club.nombre}</strong>
        <div data-tour="reservas-tabs"><Tabs tabs={[{ id: 'cuadrante', label: 'Cuadrante', tour: 'reservas-tab-cuadrante' }, { id: 'config', label: 'Configuración', tour: 'reservas-tab-config' }]} value={pestana} onChange={setPestana} /></div>
        {conf.error && <p className="aviso error" role="alert">{conf.error}</p>}
        {!d && !conf.error && <p className="aviso" role="status">Cargando…</p>}
        {d && !club.verificado && <p className="aviso" role="status">{AVISO_SIN_VERIFICAR} <a href={ENLACE_VERIFICAR_CLUB}>Escribir</a></p>}
        {d && !d.plan_vigente && <p className="aviso" role="status">Para que los jugadores puedan reservar, el club necesita un plan Club o Club Pro en vigor (o su prueba gratis). <Link to="/planes">Ver planes</Link></p>}
        {d && pestana === 'config' && <ConfigReservasForm club={club} datos={d} onGuardado={conf.recargar} />}
        {d && pestana === 'cuadrante' && (
          d.config && d.pistas.length > 0
            ? <Cuadrante clubId={id} horario={d.config.horario} paso={d.config.paso_min} pistas={d.pistas} />
            : <EstadoVacio titulo="Configura tus pistas y horarios" accion={<button className="btn" onClick={() => setPestana('config')}>Configurar reservas</button>} />
        )}
      </div>
    </>
  )
}

function Cuadrante({ clubId, horario, paso, pistas }: { clubId: string; horario: Parameters<typeof cuadrante>[0]; paso: number; pistas: Pista[] }) {
  const hoy = fechaMadrid(Date.now())
  const [fecha, setFecha] = useState(hoy)
  const [detalle, setDetalle] = useState<ReservaDia | null>(null)
  const [hueco, setHueco] = useState<{ pista: Pista; inicio: number } | null>(null)
  const carga = useCarga(() => reservasDia(clubId, fecha, madridAMs(fecha, '00:00'), madridAMs(fecha, '24:00')), `${clubId}|${fecha}`)
  const reservas = carga.datos ?? []
  const visibles = pistas.filter((p) => p.activa || reservas.some((r) => r.pista_id === p.id))
  const q = cuadrante(horario, paso, visibles, reservas, fecha)
  const hecho = () => { setDetalle(null); setHueco(null); carga.recargar() }

  return (
    <section className="tarjeta" aria-label="Cuadrante del día" data-tour="reservas-cuadrante">
      <div className="nav-dia">
        <button className="btn sec peq" aria-label="Día anterior" onClick={() => setFecha(sumarDias(fecha, -1))}>‹</button>
        <input type="date" aria-label="Día del cuadrante" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        <button className="btn sec peq" aria-label="Día siguiente" onClick={() => setFecha(sumarDias(fecha, 1))}>›</button>
      </div>
      <small>{fecha === hoy ? 'Hoy · ' : ''}{fechaCortaDia(fecha)} · toca una hora libre para bloquearla o una reserva para verla.</small>
      <div className="leyenda">
        <span><i className="libre" /> Libre</span><span><i className="pendiente" /> Pendiente de pago</span><span><i className="pagada" /> Pagada</span><span><i className="bloqueo" /> Bloqueo</span>
      </div>
      {carga.error && <p className="aviso error" role="alert">{carga.error}</p>}
      {!carga.datos && !carga.error && <p className="aviso" role="status">Cargando…</p>}
      {carga.datos && q.horas.length === 0 && <p className="aviso" role="status">El club está cerrado ese día.</p>}
      {carga.datos && q.horas.length > 0 && (
        <div className="cuadrante-caja">
          <table className="cuadrante">
            <thead><tr><th scope="col"><span className="visualmente-oculto">Hora</span></th>{visibles.map((p) => <th key={p.id} scope="col">{p.nombre}</th>)}</tr></thead>
            <tbody>
              {q.horas.map((t, i) => (
                <tr key={t}>
                  <th scope="row">{horaMadrid(t)}</th>
                  {visibles.map((p, col) => {
                    const c = q.columnas[col][i]
                    if (!c) return null
                    const r = c.reserva
                    const estado = estadoCelda(r)
                    return (
                      <td key={p.id} rowSpan={c.filas} style={{ height: c.filas * 43 - 3 }}>
                        <button className={`celda ${estado}`} style={{ minHeight: c.filas * 43 - 3 }} onClick={() => (r ? setDetalle(r) : setHueco({ pista: p, inicio: c.inicio }))}
                          aria-label={`${p.nombre} ${horaMadrid(c.inicio)}: ${r ? (r.tipo === 'bloqueo' ? `bloqueo por ${NOMBRE_MOTIVO[r.motivo!]}` : `${r.nombre}, ${NOMBRE_ESTADO[r.estado]}`) : 'libre'}`}>
                          {r ? (
                            <>
                              <span><strong>{r.tipo === 'bloqueo' ? NOMBRE_MOTIVO[r.motivo!] : r.nombre}</strong></span>
                              <span>{horaMadrid(Date.parse(r.inicio))}–{horaMadrid(Date.parse(r.fin))}</span>
                              {r.tipo === 'reserva' && c.filas > 2 && <span>{r.estado === 'pagada' ? 'Pagada' : 'Pendiente'} · {euros(r.precio)}</span>}
                            </>
                          ) : <span aria-hidden="true">+</span>}
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {detalle && <HojaDetalle reserva={detalle} pista={pistas.find((p) => p.id === detalle.pista_id)?.nombre ?? 'Pista'} onCerrar={() => setDetalle(null)} onCambio={hecho} />}
      {hueco && <HojaBloquear clubId={clubId} pista={hueco.pista} inicio={hueco.inicio} fecha={fecha} onCerrar={() => setHueco(null)} onHecho={hecho} />}
    </section>
  )
}

function HojaDetalle({ reserva: r, pista, onCerrar, onCambio }: { reserva: ReservaDia; pista: string; onCerrar: () => void; onCambio: () => void }) {
  const toast = useToast()
  const [seguro, setSeguro] = useState(false)
  const hacer = async (accion: Promise<{ ok: true } | { ok: false; error: string }>, texto: string) => {
    const res = await accion
    toast(res.ok ? texto : res.error)
    onCambio()
  }
  const bloqueo = r.tipo === 'bloqueo'
  return (
    <Hoja titulo={bloqueo ? 'Bloqueo' : 'Reserva'} onCerrar={onCerrar}>
      <strong>{pista} · {fechaCortaDia(fechaMadrid(Date.parse(r.inicio)))} · {horaMadrid(Date.parse(r.inicio))}–{horaMadrid(Date.parse(r.fin))}</strong>
      {bloqueo ? (
        <>
          <small>Motivo: {NOMBRE_MOTIVO[r.motivo!]}{r.nota ? ` · ${r.nota}` : ''}</small>
          <button className="btn block" onClick={() => void hacer(desbloquear(r.id), 'Franja desbloqueada')}>Desbloquear</button>
        </>
      ) : (
        <>
          <div className="dato-pago"><span><small className="suave">Quién</small><strong>{r.nombre}</strong></span></div>
          <div className="dato-pago"><span><small className="suave">Cómo paga</small><strong>{r.forma_pago ? NOMBRE_FORMA[r.forma_pago] : '—'} · {euros(r.precio)}</strong></span></div>
          <div className="dato-pago"><span><small className="suave">Código (concepto)</small><strong>{r.codigo}</strong></span><span className={`etiqueta${r.estado === 'pagada' ? '' : ' amarilla'}`}>{NOMBRE_ESTADO[r.estado]}</span></div>
          {r.estado === 'pagada'
            ? <button className="btn sec block" onClick={() => void hacer(marcarPagada(r.id, false), 'Desmarcada: queda pendiente de pago')}>Desmarcar pagada</button>
            : <button className="btn block" onClick={() => void hacer(marcarPagada(r.id, true), 'Marcada como pagada')}>Marcar pagada</button>}
          {seguro
            ? <button className="btn peligro block" onClick={() => void hacer(cancelarReserva(r.id), 'Reserva cancelada')}>Sí, cancelar la reserva</button>
            : <button className="btn sec block" onClick={() => setSeguro(true)}>Cancelar reserva</button>}
          <small className="suave">Se avisa al jugador. Si ya había pagado, la devolución la haces tú.</small>
        </>
      )}
    </Hoja>
  )
}

function HojaBloquear({ clubId, pista, inicio, fecha, onCerrar, onHecho }: { clubId: string; pista: Pista; inicio: number; fecha: string; onCerrar: () => void; onHecho: () => void }) {
  const toast = useToast()
  const [minutos, setMinutos] = useState(60)
  const [motivo, setMotivo] = useState<MotivoBloqueo>('clase')
  const [nota, setNota] = useState('')
  return (
    <Hoja titulo="Bloquear franja" onCerrar={onCerrar}>
      <div className="form-reservas">
      <strong>{pista.nombre} · {fechaCortaDia(fecha)} · desde las {horaMadrid(inicio)}</strong>
      <label className="campo"><span>Duración</span>
        <select value={minutos} onChange={(e) => setMinutos(Number(e.target.value))}>
          {[30, 60, 90, 120, 180, 240, 360, 480, 720].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${String(m / 60).replace('.', ',')} h`} · hasta las {horaMadrid(inicio + m * 60000)}</option>)}
        </select>
      </label>
      <label className="campo"><span>Motivo</span>
        <select value={motivo} onChange={(e) => setMotivo(e.target.value as MotivoBloqueo)}>
          {(Object.keys(NOMBRE_MOTIVO) as MotivoBloqueo[]).map((m) => <option key={m} value={m}>{NOMBRE_MOTIVO[m]}</option>)}
        </select>
      </label>
      <label className="campo"><span>Nota (opcional)</span><input type="text" maxLength={100} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      <button className="btn block" onClick={async () => {
        const r = await bloquear({ clubId, pistaId: pista.id, inicio: new Date(inicio).toISOString(), fin: new Date(inicio + minutos * 60000).toISOString(), motivo, nota })
        toast(r.ok ? 'Franja bloqueada' : r.error)
        if (r.ok) onHecho()
      }}>Bloquear</button>
      </div>
    </Hoja>
  )
}
