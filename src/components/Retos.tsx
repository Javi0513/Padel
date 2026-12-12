import '../retos.css'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from './Avatar'
import { Hoja } from './Comunes'
import { Icono } from './Icono'
import { SelectorTipo } from './SelectorTipo'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'
import { CLUBES } from '../data/seed'
import { crearReto, proponerOtraHora, responderHoraPropuesta, responderPlazaReto, responderRetoRecibido } from '../data/retos'
import { useRetosDisponible, useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import type { Player, TipoPartido } from '../data/types'
import { usePlan, useYo } from '../hooks'
import { mostrarLimite } from '../data/limites'
import { esRetoActivo, puedeCrearReto } from '../lib/planes'
import { fechaCorta, hora } from '../lib/formato'
import {
  accionesDisponibles, caraACara, conEstadoEfectivo, datosRevancha, diasParaCaducar, ETIQUETA_ESTADO_RETO, MAX_MENSAJE_RETO, parejasReto, retosEnviadosPendientes,
  puedeRetar, retosParaRevancha, retosPendientesDeMi, type DatosReto, type Reto,
} from '../lib/retos'

const pila = (p?: Player) => p?.nombre.split(' ')[0] ?? 'Alguien'

/** «Álvaro y Carlos» (o «Álvaro y ¿?» si falta compañero) */
export function textoPareja(par: [string, string | null], players: Player[], yoId?: string): string {
  const n = (id: string | null) => (id === null ? '¿?' : id === yoId ? 'Tú' : pila(players.find((p) => p.id === id)))
  return `${n(par[0])} y ${n(par[1])}`
}

/** Valor de un <input type="datetime-local"> -> ISO (o null si está vacío) */
const aIso = (v: string) => (v ? new Date(v).toISOString() : null)
/** Mínimo para datetime-local: ahora, redondeado a la hora siguiente */
function minAhora() {
  const d = new Date(Date.now() + 3600000)
  d.setMinutes(0, 0, 0)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:00`
}

export const textoFechaReto = (r: Reto) => (r.fecha ? `${fechaCorta(r.fecha)} · ${hora(r.fecha)}` : 'Fecha a convenir')

/* ------------------------------ Formulario «Retar» ------------------------------ */

export function HojaRetar({ retado, revancha, onCerrar }: { retado: Player; revancha?: Reto; onCerrar: () => void }) {
  const toast = useToast()
  const nav = useNavigate()
  const yo = useYo()
  const social = useSocial()
  const plan = usePlan()
  const { players } = useStore()
  const previo: DatosReto | null = revancha ? datosRevancha(revancha, yo.id) : null
  const comunes = social.penas.filter((p) => p.miembros.some((m) => m.id === yo.id) && p.miembros.some((m) => m.id === retado.id))
  const [companero, setCompanero] = useState<string>(previo?.companero ?? '')
  const [aConvenir, setAConvenir] = useState(true)
  const [fecha, setFecha] = useState('')
  const [club, setClub] = useState(previo?.club ?? '')
  const [tipo, setTipo] = useState<TipoPartido>(previo?.tipo ?? 'competitivo')
  const [mensaje, setMensaje] = useState('')
  const [pena, setPena] = useState<string>(previo?.penaId ?? '')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const penaElegida = comunes.find((p) => p.id === pena)
  const candidatos = players.filter((p) => puedeRetar(yo.id, p.id, social) && p.id !== retado.id && (!penaElegida || penaElegida.miembros.some((m) => m.id === p.id)))

  const enviar = async () => {
    setError('')
    if (!aConvenir && !fecha) return setError('Elige fecha y hora, o marca «A convenir».')
    if (!puedeCrearReto(plan.plan, social.retos.filter((x) => x.retador === yo.id && esRetoActivo(x.estado)).length)) { mostrarLimite('retos'); return }
    setOcupado(true)
    const r = await crearReto({
      retado: retado.id, companero: companero || null, fecha: aConvenir ? null : aIso(fecha), club: club || null, tipo, mensaje, penaId: penaElegida?.id ?? null, revanchaDe: revancha?.id ?? null,
    })
    setOcupado(false)
    if (!r.ok) return setError(r.error)
    toast(`Reto enviado a ${pila(retado)}`)
    onCerrar()
    nav(`/reto/${r.valor}`)
  }

  return (
    <Hoja titulo={revancha ? `Revancha contra ${pila(retado)}` : `Retar a ${pila(retado)}`} onCerrar={onCerrar}>
      <div className="reto-versus" aria-label="Parejas">
        <div className="reto-pareja"><small>Tu pareja</small><strong>Tú y {companero ? pila(players.find((p) => p.id === companero)) : '¿?'}</strong></div>
        <span className="reto-vs">VS</span>
        <div className="reto-pareja"><small>Rivales</small><strong>{pila(retado)} y su compañero</strong></div>
      </div>
      <small>El compañero de {pila(retado)} lo elige él al aceptar.</small>

      <div className="campo">
        <label htmlFor="reto-companero"><span>Tu compañero</span></label>
        <select id="reto-companero" value={companero} onChange={(e) => setCompanero(e.target.value)}>
          <option value="">Buscar después</option>
          {candidatos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </div>

      <div className="campo">
        <label htmlFor="reto-fecha"><span>Fecha y hora</span></label>
        <input id="reto-fecha" type="datetime-local" min={minAhora()} value={fecha} disabled={aConvenir} onChange={(e) => setFecha(e.target.value)} />
        <label className="check"><input type="checkbox" checked={aConvenir} onChange={(e) => setAConvenir(e.target.checked)} /> A convenir</label>
      </div>

      <div className="campo">
        <label htmlFor="reto-club"><span>Club (opcional)</span></label>
        <input id="reto-club" list="reto-clubes" value={club} maxLength={120} placeholder="A convenir" onChange={(e) => setClub(e.target.value)} />
        <datalist id="reto-clubes">{CLUBES.map((c) => <option key={c.nombre} value={c.nombre} />)}</datalist>
      </div>

      <SelectorTipo valor={tipo} onChange={setTipo} />

      <div className="campo">
        <label htmlFor="reto-mensaje"><span>Mensaje (opcional)</span></label>
        <textarea id="reto-mensaje" rows={2} maxLength={MAX_MENSAJE_RETO} value={mensaje} placeholder="¿Os atrevéis?" onChange={(e) => setMensaje(e.target.value)} />
        <small>{mensaje.length}/{MAX_MENSAJE_RETO}</small>
      </div>

      {comunes.length > 0 && (
        <div className="campo">
          <label className="check"><input type="checkbox" checked={pena !== ''} onChange={(e) => setPena(e.target.checked ? comunes[0].id : '')} /> Reto de peña {comunes.length === 1 ? `(${comunes[0].nombre})` : ''}</label>
          {comunes.length > 1 && pena !== '' && (
            <select aria-label="Peña del reto" value={pena} onChange={(e) => { setPena(e.target.value); setCompanero('') }}>{comunes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
          )}
          <small>Cuenta para el ranking de la peña. Los cuatro jugadores deben ser miembros.</small>
        </div>
      )}

      {error && <p role="alert" className="aviso error">{error}</p>}
      <div className="fila-botones">
        <button className="btn" disabled={ocupado} onClick={() => void enviar()}>{revancha ? 'Pedir revancha' : 'Enviar reto'}</button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}

/** Botón «Retar» (o «Revancha» si hay un reto perdido contra él) que abre el formulario. Solo con 0007 y entre amigos. */
export function BotonRetar({ jugador, className = 'btn', compacto = false }: { jugador: Player; className?: string; compacto?: boolean }) {
  const yo = useYo()
  const disponible = useRetosDisponible()
  const social = useSocial()
  const { matches } = useStore()
  const [abierta, setAbierta] = useState(false)
  const revancha = useMemo(() => retosParaRevancha(social.retos, matches, yo.id).find((r) => r.retador === jugador.id || r.retado === jugador.id), [social.retos, matches, yo.id, jugador.id])
  if (!disponible || !puedeRetar(yo.id, jugador.id, social)) return null
  return (
    <>
      <button className={className} aria-label={`${revancha ? 'Revancha contra' : 'Retar a'} ${jugador.nombre}`} onClick={() => setAbierta(true)}>
        <Icono n="espadas" size={18} /> {compacto ? '' : revancha ? 'Revancha' : 'Retar'}
      </button>
      {abierta && <HojaRetar retado={jugador} revancha={revancha} onCerrar={() => setAbierta(false)} />}
    </>
  )
}

/* ------------------------------ Filas y tarjeta de Inicio ------------------------------ */

/** Resumen de un reto: quién contra quién, cuándo y estado. Enlaza a su pantalla. */
export function FilaReto({ r, derecha }: { r: Reto; derecha?: React.ReactNode }) {
  const yo = useYo()
  const { players } = useStore()
  const { A, B } = parejasReto(r)
  const miLado = r.plazas.find((p) => p.id === yo.id)?.lado ?? 'A'
  const [mia, rival] = miLado === 'A' ? [A, B] : [B, A]
  const e = conEstadoEfectivo(r).estado
  return (
    <div className="fila reto-fila">
      <Link to={`/reto/${r.id}`} className="fila-main" style={{ color: 'inherit' }} aria-label={`Ver reto contra ${textoPareja(rival, players, yo.id)}`}>
        <Avatar avatar={players.find((p) => p.id === (miLado === 'A' ? r.retado : r.retador))?.avatar ?? { iniciales: '?', color: '#555' }} size={36} />
        <span className="fila-texto">
          <strong>{textoPareja(mia, players, yo.id)} vs {textoPareja(rival, players, yo.id)}</strong>
          <small>{textoFechaReto(r)}{r.club ? ` · ${r.club}` : ''}</small>
          <span className={`etiqueta${e === 'caducado' || e === 'rechazado' || e === 'cancelado' ? ' estado-anulado' : e === 'confirmado' || e === 'jugado' ? '' : ' estado-pendiente'}`}>{ETIQUETA_ESTADO_RETO[e]}</span>
        </span>
      </Link>
      {derecha}
    </div>
  )
}

/** Tarjeta de Inicio: retos que esperan mi respuesta, enviados pendientes y el siguiente confirmado. */
export function TarjetaRetos() {
  const yo = useYo()
  const toast = useToast()
  const disponible = useRetosDisponible()
  const social = useSocial()
  const { players } = useStore()
  const [horaHoja, setHoraHoja] = useState<Reto | null>(null)
  const ahora = Date.now()
  const pendientes = useMemo(() => retosPendientesDeMi(social.retos, yo.id, ahora), [social.retos, yo.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const enviados = useMemo(() => retosEnviadosPendientes(social.retos, yo.id, ahora), [social.retos, yo.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const proximo = useMemo(() => social.retos.map((r) => conEstadoEfectivo(r, ahora)).filter((r) => r.estado === 'confirmado').sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? ''))[0], [social.retos]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!disponible) return null
  const resp = async (f: () => Promise<{ ok: true } | { ok: false; error: string }>, okMsg: string) => {
    const r = await f()
    toast(r.ok ? okMsg : r.error)
  }
  return (
    <Tarjeta titulo="Retos" accion={<Link to="/retos">Ver todos</Link>}>
      {pendientes.map((r) => {
        const acc = accionesDisponibles(r, yo.id)
        const quien = players.find((p) => p.id === r.retador)
        const comoCompanero = acc.includes('responder_plaza')
        const horaPropuesta = acc.includes('aceptar_hora')
        const { A } = parejasReto(r)
        const retado = players.find((p) => p.id === r.retado)
        return (
          <div className="solicitud solicitud-social" key={r.id}>
            <Link to={`/reto/${r.id}`} className="fila-main" style={{ color: 'inherit' }}>
              <Avatar avatar={(horaPropuesta ? retado : quien)?.avatar ?? { iniciales: '?', color: '#555' }} size={36} />
              <span className="fila-texto">
                <strong>{horaPropuesta ? `${pila(retado)} propone otra hora` : comoCompanero ? `${pila(quien)} te quiere de compañero` : `${pila(quien)} te reta`}</strong>
                <small>{horaPropuesta && r.fechaPropuesta ? `${fechaCorta(r.fechaPropuesta)} · ${hora(r.fechaPropuesta)}` : textoFechaReto(r)}{!horaPropuesta && r.club ? ` · ${r.club}` : ''} · {textoPareja(A, players, yo.id)}</small>
                {r.mensaje && <small className="reto-mensaje">«{r.mensaje}»</small>}
              </span>
            </Link>
            <div className="fila-botones">
              {horaPropuesta ? (
                <>
                  <button className="btn peq" onClick={() => void resp(() => responderHoraPropuesta(r.id, true), 'Hora aceptada')}>Aceptar hora</button>
                  <button className="btn sec peq" onClick={() => void resp(() => responderHoraPropuesta(r.id, false), 'Reto cancelado')}>Rechazar</button>
                </>
              ) : comoCompanero ? (
                <>
                  <button className="btn peq" onClick={() => void resp(() => responderPlazaReto(r.id, true), 'Plaza aceptada')}>Aceptar</button>
                  <button className="btn sec peq" onClick={() => void resp(() => responderPlazaReto(r.id, false), 'Plaza rechazada')}>Rechazar</button>
                </>
              ) : (
                <>
                  <button className="btn peq" onClick={() => void resp(() => responderRetoRecibido(r.id, true), '¡Reto aceptado!')}>Aceptar</button>
                  <button className="btn sec peq" onClick={() => void resp(() => responderRetoRecibido(r.id, false), 'Reto rechazado')}>Rechazar</button>
                  <button className="btn sec peq" onClick={() => setHoraHoja(r)}>Proponer hora</button>
                </>
              )}
            </div>
          </div>
        )
      })}
      {enviados.map((r) => {
        const dias = diasParaCaducar(r)
        return <FilaReto key={r.id} r={r} derecha={dias !== null && dias <= 2 ? <small className="suave">Caduca en {dias} {dias === 1 ? 'día' : 'días'}</small> : undefined} />
      })}
      {proximo && <FilaReto r={proximo} />}
      {pendientes.length + enviados.length === 0 && !proximo && (
        <p className="vacio" style={{ margin: 0 }}>Sin retos pendientes. Reta a un amigo desde su ficha: dos parejas, un partido.</p>
      )}
      {horaHoja && <HojaProponerHora reto={horaHoja} onCerrar={() => setHoraHoja(null)} />}
    </Tarjeta>
  )
}

/** Hoja para proponer otra hora (el retado) */
export function HojaProponerHora({ reto, onCerrar }: { reto: Reto; onCerrar: () => void }) {
  const toast = useToast()
  const [fecha, setFecha] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    if (!fecha) return toast('Elige una fecha y hora.')
    setOcupado(true)
    const r = await proponerOtraHora(reto.id, new Date(fecha).toISOString())
    setOcupado(false)
    toast(r.ok ? 'Hora propuesta' : r.error)
    if (r.ok) onCerrar()
  }
  return (
    <Hoja titulo="Proponer otra hora" onCerrar={onCerrar}>
      <div className="campo">
        <label htmlFor="reto-otra-hora"><span>Fecha y hora</span></label>
        <input id="reto-otra-hora" type="datetime-local" min={minAhora()} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </div>
      <div className="fila-botones">
        <button className="btn" disabled={ocupado} onClick={() => void enviar()}>Proponer</button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}

/* ------------------------------ Cara a cara (ficha del jugador) ------------------------------ */

export function TarjetaCaraACara({ jugador }: { jugador: Player }) {
  const yo = useYo()
  const { matches, players } = useStore()
  const c = useMemo(() => caraACara(yo.id, jugador.id, matches), [yo.id, jugador.id, matches])
  const total = c.contra.v + c.contra.d + c.con.v + c.con.d
  if (jugador.id === yo.id) return null
  const nombre = pila(jugador)
  return (
    <Tarjeta titulo={`Cara a cara con ${nombre}`}>
      {total === 0 ? (
        <p className="vacio" style={{ margin: 0 }}>Aún no habéis jugado juntos ni uno contra otro.</p>
      ) : (
        <>
          <div className="cara-cifras">
            <div className="cara-cifra"><small>Contra {nombre}</small><strong aria-label={`${c.contra.v} victorias y ${c.contra.d} derrotas contra ${nombre}`}><span className="v">{c.contra.v}</span> - <span className="d">{c.contra.d}</span></strong><small>victorias - derrotas</small></div>
            <div className="cara-cifra"><small>Con {nombre}</small><strong aria-label={`${c.con.v} victorias y ${c.con.d} derrotas con ${nombre} de compañero`}><span className="v">{c.con.v}</span> - <span className="d">{c.con.d}</span></strong><small>como compañeros</small></div>
          </div>
          <div className="cara-ultimos" aria-label="Últimos resultados">
            {c.ultimos.map((e) => (
              <Link key={e.match.id} to={`/partido/${e.match.id}`} className={`cara-chip ${e.gana ? 'v' : 'd'}`} aria-label={`${e.gana ? 'Victoria' : 'Derrota'} ${e.relacion === 'con' ? 'con' : 'contra'} ${nombre} el ${fechaCorta(e.match.fecha)}`}>
                <strong>{e.gana ? 'V' : 'D'}</strong><small>{e.relacion === 'con' ? 'con' : 'contra'}</small>
              </Link>
            ))}
          </div>
          {c.racha.tipo && c.racha.n >= 2 && <small className="suave">Racha contra {nombre}: {c.racha.n} {c.racha.tipo === 'V' ? 'victorias' : 'derrotas'} seguidas.</small>}
        </>
      )}
      <BotonRetar jugador={players.find((p) => p.id === jugador.id) ?? jugador} />
    </Tarjeta>
  )
}
