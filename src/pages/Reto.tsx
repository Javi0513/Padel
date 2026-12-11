import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { BotonChat } from '../components/BotonChat'
import { Cabecera, EstadoVacio, Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { EntradaSets } from '../components/EntradaSets'
import { HojaProponerHora, HojaRetar, FilaReto, textoFechaReto, textoPareja } from '../components/Retos'
import { EtiquetaTipo } from '../components/SelectorTipo'
import { Tabs } from '../components/Tabs'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import {
  cancelarRetoPropio, fijarFechaReto, invitarCompaneroReto, registrarResultadoReto, responderHoraPropuesta, responderPlazaReto, responderRetoRecibido,
} from '../data/retos'
import { useRetosDisponible, useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import type { Lado, Player, SetScore } from '../data/types'
import { useYo } from '../hooks'
import { estadoDe } from '../lib/confirmacion'
import { fechaCorta, hora, textoSets } from '../lib/formato'
import { ganadorDeSets } from '../lib/torneo'
import {
  accionesDisponibles, conEstadoEfectivo, esActivo, ETIQUETA_ESTADO_RETO, ordenarRetos, parejasReto, pendientesReto, resultadoDeReto, puedeRetar, retoConResultado, retosParaRevancha, type PlazaReto, type Reto,
} from '../lib/retos'

const pila = (p?: Player) => p?.nombre.split(' ')[0] ?? 'Alguien'
const ETIQUETA_PLAZA: Record<PlazaReto['estado'], string> = { pendiente: 'Pendiente', aceptado: 'Confirmado', rechazado: 'Rechazó' }

function minAhora() {
  const d = new Date(Date.now() + 3600000)
  d.setMinutes(0, 0, 0)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`
}

function HojaElegirCompanero({ reto, onCerrar }: { reto: Reto; onCerrar: () => void }) {
  const toast = useToast()
  const yo = useYo()
  const social = useSocial()
  const { players } = useStore()
  const pena = reto.penaId ? social.penas.find((p) => p.id === reto.penaId) : undefined
  const candidatos = players.filter((p) => puedeRetar(yo.id, p.id, social) && !reto.plazas.some((x) => x.id === p.id && x.estado !== 'rechazado') && p.id !== yo.id && (!pena || pena.miembros.some((m) => m.id === p.id)))
  const [sel, setSel] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    setOcupado(true)
    const r = await invitarCompaneroReto(reto.id, sel)
    setOcupado(false)
    toast(r.ok ? 'Compañero invitado' : r.error)
    if (r.ok) onCerrar()
  }
  return (
    <Hoja titulo="Elige a tu compañero" onCerrar={onCerrar}>
      {candidatos.length === 0 ? <p className="vacio">No tienes amigos disponibles{pena ? ` en la peña ${pena.nombre}` : ''}. Añade amigos desde la pantalla Amigos.</p> : (
        <div className="lista" role="radiogroup" aria-label="Compañero">
          {candidatos.map((p) => (
            <label key={p.id} className="fila fila-elegir">
              <input type="radio" name="companero-reto" checked={sel === p.id} onChange={() => setSel(p.id)} aria-label={`Elegir a ${p.nombre}`} />
              <Avatar avatar={p.avatar} size={36} />
              <span className="fila-texto"><strong>{p.nombre}</strong><small>{p.ciudad}</small></span>
            </label>
          ))}
        </div>
      )}
      <div className="fila-botones">
        <button className="btn" disabled={!sel || ocupado} onClick={() => void enviar()}>Invitar</button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}

function HojaFijarFecha({ reto, onCerrar }: { reto: Reto; onCerrar: () => void }) {
  const toast = useToast()
  const [fecha, setFecha] = useState('')
  const [club, setClub] = useState(reto.club ?? '')
  const [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    if (!fecha) return toast('Elige una fecha y hora.')
    setOcupado(true)
    const r = await fijarFechaReto(reto.id, new Date(fecha).toISOString(), club)
    setOcupado(false)
    toast(r.ok ? 'Fecha fijada' : r.error)
    if (r.ok) onCerrar()
  }
  return (
    <Hoja titulo="Fijar fecha y hora" onCerrar={onCerrar}>
      <div className="campo">
        <label htmlFor="reto-fijar-fecha"><span>Fecha y hora</span></label>
        <input id="reto-fijar-fecha" type="datetime-local" min={minAhora()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </div>
      <div className="campo">
        <label htmlFor="reto-fijar-club"><span>Club (opcional)</span></label>
        <input id="reto-fijar-club" value={club} maxLength={120} onChange={(e) => setClub(e.target.value)} />
      </div>
      <div className="fila-botones">
        <button className="btn" disabled={ocupado} onClick={() => void enviar()}>Fijar</button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}

function HojaResultado({ reto, onCerrar }: { reto: Reto; onCerrar: () => void }) {
  const toast = useToast()
  const nav = useNavigate()
  const { players } = useStore()
  const yo = useYo()
  const { A, B } = parejasReto(reto)
  const guardar = (sets: SetScore[]) => {
    const ganador = ganadorDeSets(sets) as Lado
    const m = registrarResultadoReto(reto, sets, ganador)
    toast(reto.tipo === 'competitivo' ? 'Resultado registrado. Tu nivel cambiará cuando la otra pareja lo confirme' : 'Amistoso registrado (el nivel no cambia)', { ms: 4500 })
    onCerrar()
    nav(`/partido/${m.id}`)
  }
  return (
    <Hoja titulo="Registrar resultado del reto" onCerrar={onCerrar}>
      <EntradaSets nombreA={textoPareja(A, players, yo.id)} nombreB={textoPareja(B, players, yo.id)} onGuardar={guardar} />
    </Hoja>
  )
}

function Pareja({ lado, r, players, yoId }: { lado: Lado; r: Reto; players: Player[]; yoId: string }) {
  const principal = lado === 'A' ? r.retador : r.retado
  const plazas = r.plazas.filter((p) => p.lado === lado && p.estado !== 'rechazado')
  const rechazadas = r.plazas.filter((p) => p.lado === lado && p.estado === 'rechazado' && p.id !== principal)
  const orden = [...plazas].sort((a, b) => Number(b.id === principal) - Number(a.id === principal))
  const hueco = orden.length < 2
  return (
    <div className="reto-pareja-card" data-lado={lado}>
      <small>{lado === 'A' ? 'Retador' : 'Retado'}</small>
      {orden.map((pl) => {
        const p = players.find((x) => x.id === pl.id)
        return (
          <Link key={pl.id} to={`/jugador/${pl.id}`} className="reto-jugador" style={{ color: 'inherit' }}>
            <Avatar avatar={p?.avatar ?? { iniciales: '?', color: '#555' }} size={34} />
            <span className="fila-texto"><strong>{pl.id === yoId ? 'Tú' : p?.nombre ?? 'Jugador'}</strong><small>{ETIQUETA_PLAZA[pl.estado]}</small></span>
          </Link>
        )
      })}
      {hueco && <div className="reto-jugador hueco"><span className="reto-hueco" aria-hidden="true">?</span><span className="fila-texto"><strong>Sin elegir</strong><small>{lado === 'A' ? 'El retador elige compañero' : 'El retado elige compañero'}</small></span></div>}
      {rechazadas.length > 0 && <small className="suave">{rechazadas.map((x) => pila(players.find((p) => p.id === x.id))).join(', ')} no puede jugar</small>}
    </div>
  )
}

export function RetoPagina() {
  const { id } = useParams()
  const toast = useToast()
  const yo = useYo()
  const disponible = useRetosDisponible()
  const social = useSocial()
  const { players, matches } = useStore()
  const [hoja, setHoja] = useState<null | 'companero' | 'fecha' | 'hora' | 'resultado' | 'cancelar' | 'revancha'>(null)
  const bruto = social.retos.find((r) => r.id === id)
  const r = useMemo(() => (bruto ? retoConResultado(conEstadoEfectivo(bruto), matches) : null), [bruto, matches])
  if (!disponible) return <Navigate to="/" replace />
  if (!r) return <><Cabecera titulo="Reto" atras="/retos" /><Vacio>Este reto no existe o ya no está disponible.</Vacio></>
  const acc = accionesDisponibles(r, yo.id)
  const resultado = resultadoDeReto(r, matches)
  const revancha = retosParaRevancha(social.retos, matches, yo.id).find((x) => x.id === r.id)
  const rival = r.retador === yo.id ? r.retado : r.retador
  const faltan = r.estado === 'confirmado' || r.estado === 'jugado' || !esActivo(r) ? [] : pendientesReto(r)
  const resp = async (f: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg: string) => {
    const x = await f()
    toast(x.ok ? okMsg : x.error)
  }
  const ganoYo = resultado?.confirmado ? (r.plazas.find((p) => p.id === yo.id)?.lado === resultado.ganadora) : null
  const estadoPartido = resultado ? estadoDe(resultado.match) : null

  return (
    <>
      <Cabecera titulo="Reto" atras="/retos" />
      <div className="pagina detalle">
        <Tarjeta>
          <div className="fila-sep">
            <span className={`etiqueta${r.estado === 'confirmado' || r.estado === 'jugado' ? '' : r.estado === 'rechazado' || r.estado === 'cancelado' || r.estado === 'caducado' ? ' estado-anulado' : ' estado-pendiente'}`}>{ETIQUETA_ESTADO_RETO[r.estado]}</span>
            <EtiquetaTipo tipo={r.tipo} />
          </div>
          <div className="reto-versus-grande">
            <Pareja lado="A" r={r} players={players} yoId={yo.id} />
            <span className="reto-vs">VS</span>
            <Pareja lado="B" r={r} players={players} yoId={yo.id} />
          </div>
          <div className="reto-datos">
            <span>{textoFechaReto(r)}</span>
            <span>{r.club ?? 'Club a convenir'}</span>
            {r.penaId && <span className="etiqueta">Reto de peña{social.penas.find((p) => p.id === r.penaId) ? ` · ${social.penas.find((p) => p.id === r.penaId)!.nombre}` : ''}</span>}
            {r.revanchaDe && <span className="etiqueta amarilla">Revancha</span>}
          </div>
          {r.mensaje && <blockquote className="reto-cita">«{r.mensaje}»</blockquote>}
          {r.estado === 'contrapropuesta' && r.fechaPropuesta && (
            <p className="aviso" role="status">{pila(players.find((p) => p.id === r.retado))} propone el {fechaCorta(r.fechaPropuesta)} a las {hora(r.fechaPropuesta)}.</p>
          )}
        </Tarjeta>

        {resultado && (
          <Tarjeta titulo="Resultado" className={ganoYo === null ? '' : ganoYo ? 'reto-ganado' : 'reto-perdido'}>
            <strong className="reto-gano">Ganó el reto {textoPareja(resultado.ganadores, players, yo.id)}</strong>
            <small>{textoSets(resultado.match.sets)}{resultado.confirmado ? '' : ` · ${estadoPartido === 'disputado' ? 'En disputa' : 'Pendiente de confirmar por la pareja rival'}`}</small>
            <Link className="btn sec peq" to={`/partido/${resultado.match.id}`}>Ver partido</Link>
          </Tarjeta>
        )}

        {faltan.length > 0 && (
          <Tarjeta titulo="Para confirmarlo falta">
            <ul className="reto-faltan">{faltan.map((f) => <li key={f}>{f}</li>)}</ul>
          </Tarjeta>
        )}

        {r.estado === 'confirmado' && r.partidoId && (
          <Tarjeta titulo="Partido">
            <small>El partido ya está creado con las cuatro plazas. Hablad en el chat y, al terminar, registrad el resultado.</small>
            <div className="fila-botones"><BotonChat sala={{ tipo: 'p', id: r.partidoId }} />
              <button className="btn" onClick={() => setHoja('resultado')}>Registrar resultado</button></div>
          </Tarjeta>
        )}

        <div className="acciones-reto">
          {acc.includes('aceptar') && (
            <>
              <button className="btn" onClick={() => void resp(() => responderRetoRecibido(r.id, true), '¡Reto aceptado!')}>Aceptar reto</button>
              <div className="fila-botones">
                <button className="btn sec" onClick={() => setHoja('hora')}>Proponer otra hora</button>
                <button className="btn sec" onClick={() => void resp(() => responderRetoRecibido(r.id, false), 'Reto rechazado')}>Rechazar</button>
              </div>
            </>
          )}
          {acc.includes('aceptar_hora') && (
            <div className="fila-botones">
              <button className="btn" onClick={() => void resp(() => responderHoraPropuesta(r.id, true), 'Hora aceptada')}>Aceptar la hora</button>
              <button className="btn sec" onClick={() => void resp(() => responderHoraPropuesta(r.id, false), 'Reto cancelado')}>Rechazar</button>
            </div>
          )}
          {acc.includes('responder_plaza') && (
            <div className="fila-botones">
              <button className="btn" onClick={() => void resp(() => responderPlazaReto(r.id, true), 'Plaza aceptada')}>Aceptar mi plaza</button>
              <button className="btn sec" onClick={() => void resp(() => responderPlazaReto(r.id, false), 'Plaza rechazada')}>Rechazar</button>
            </div>
          )}
          {acc.includes('invitar') && <button className="btn" onClick={() => setHoja('companero')}>Elegir mi compañero</button>}
          {acc.includes('fijar_fecha') && <button className="btn" onClick={() => setHoja('fecha')}>Fijar fecha y hora</button>}
          {revancha && <button className="btn acento" onClick={() => setHoja('revancha')}>Revancha</button>}
          {acc.includes('cancelar') && <button className="btn peligro" onClick={() => setHoja('cancelar')}>Cancelar reto</button>}
        </div>
        {!esActivo(r) && !resultado && <small className="suave">Este reto ya ha terminado. Puedes retar de nuevo desde la ficha de {pila(players.find((p) => p.id === rival))}.</small>}
      </div>

      {hoja === 'companero' && <HojaElegirCompanero reto={r} onCerrar={() => setHoja(null)} />}
      {hoja === 'fecha' && <HojaFijarFecha reto={r} onCerrar={() => setHoja(null)} />}
      {hoja === 'hora' && <HojaProponerHora reto={r} onCerrar={() => setHoja(null)} />}
      {hoja === 'resultado' && <HojaResultado reto={r} onCerrar={() => setHoja(null)} />}
      {hoja === 'revancha' && players.find((p) => p.id === rival) && <HojaRetar retado={players.find((p) => p.id === rival)!} revancha={r} onCerrar={() => setHoja(null)} />}
      {hoja === 'cancelar' && (
        <HojaConfirmar titulo="Cancelar reto" texto="Se avisará a los demás jugadores." confirmar="Cancelar reto" onCerrar={() => setHoja(null)}
          onConfirmar={() => { setHoja(null); void resp(() => cancelarRetoPropio(r.id), 'Reto cancelado') }} />
      )}
    </>
  )
}

type Pestana = 'activos' | 'historial'

/** Lista de retos: activos y historial. */
export function Retos() {
  const social = useSocial()
  const disponible = useRetosDisponible()
  const { matches } = useStore()
  const [tab, setTab] = useState<Pestana>('activos')
  const todos = useMemo(() => ordenarRetos(social.retos).map((r) => retoConResultado(conEstadoEfectivo(r), matches)), [social.retos, matches])
  if (!disponible) return <Navigate to="/" replace />
  const activos = todos.filter(esActivo)
  const historial = todos.filter((r) => !esActivo(r))
  const lista = tab === 'activos' ? activos : historial
  return (
    <>
      <Cabecera titulo="Retos" atras="/" accion={<Link className="btn sec peq" to="/amigos" data-tour="retos-retar">Retar a un amigo</Link>} />
      <div className="pagina">
        <div data-tour="retos-tabs"><Tabs<Pestana> tabs={[{ id: 'activos', label: `Activos (${activos.length})` }, { id: 'historial', label: `Historial (${historial.length})` }]} value={tab} onChange={setTab} /></div>
        {lista.length === 0
          ? <EstadoVacio titulo={tab === 'activos' ? 'Sin retos activos' : 'Aún no hay retos terminados'} texto="Reta a un amigo desde su ficha: forma las dos parejas y organiza un encuentro de cuatro." accion={<Link className="btn" to="/amigos">Ir a Amigos</Link>} />
          : <div className="lista">{lista.map((r) => <FilaReto key={r.id} r={r} />)}</div>}
      </div>
    </>
  )
}
