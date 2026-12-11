import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Cabecera } from '../components/Comunes'
import { Campo } from '../components/Campo'
import { EnlacesPartido } from '../components/EnlacesPartido'
import { Tarjeta } from '../components/Tarjeta'
import { crearProgramado, type Programado } from '../data/programados'
import { useClubes } from '../data/clubes'
import { resolverValorClub, SelectorClub, SIN_CLUB, type ValorClub } from '../components/SelectorClub'
import { useStore } from '../data/store'
import { esReal } from '../data/types'
import { useUbicacion, useYo } from '../hooks'
import { aInputFecha, aInputHora, desdeInputs, nombreAbreviado } from '../lib/formato'
import { limpiarNombre } from '../lib/directoMensajes'
import { enlacesPartido, nombresPareja } from '../lib/partidoProgramado'

const LIBRE = '__libre__'

/** Programar un partido: jugadores (de la app o nombres libres), club/pista, fecha/hora y punto de oro. Genera los 3 enlaces. */
export function Programar() {
  const { players } = useStore()
  const yo = useYo()
  const { clubes, seguidos } = useClubes()
  const { ubicacion } = useUbicacion()
  const nav = useNavigate()
  const ahora = useMemo(() => { const d = new Date(Date.now() + 3600_000); d.setMinutes(0, 0, 0); return d }, [])
  const [sel, setSel] = useState<string[]>([yo.id, LIBRE, LIBRE, LIBRE])
  const [libres, setLibres] = useState<string[]>(['', '', '', ''])
  const [club, setClub] = useState<ValorClub>(() => { const c = clubes.find((x) => x.id === seguidos[0]); return c ? { clubId: c.id, texto: c.nombre } : SIN_CLUB })
  const [pista, setPista] = useState('')
  const [fecha, setFecha] = useState(aInputFecha(ahora))
  const [hora, setHora] = useState(aInputHora(ahora))
  const [oro, setOro] = useState(false)
  const [creado, setCreado] = useState<Programado | null>(null)
  const [error, setError] = useState('')
  const etiquetas = ['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2']
  const reales = players.filter(esReal)

  const nombreDe = (i: number): string | null => {
    if (sel[i] === LIBRE) return limpiarNombre(libres[i])
    const p = reales.find((x) => x.id === sel[i])
    return p ? nombreAbreviado(p) : null
  }
  const nombres = [0, 1, 2, 3].map(nombreDe)
  const idsApp = sel.filter((s) => s !== LIBRE)
  const repetidos = new Set(idsApp).size !== idsApp.length
  const valido = nombres.every((n) => n !== null) && !repetidos && !!fecha && !!hora

  const guardar = async () => {
    if (!valido) { setError('Rellena los cuatro jugadores (sin repetir) y la fecha y hora.'); return }
    const rc = resolverValorClub(club, clubes)
    const c = rc.club
    const p = limpiarNombre(pista)
    const iso = desdeInputs(fecha, hora)
    if (Number.isNaN(Date.parse(iso))) { setError('La fecha no es válida.'); return }
    const prog = await crearProgramado({
      jugadores: nombres as [string, string, string, string],
      jugadorIds: sel.map((s) => (s === LIBRE ? null : s)),
      oro, fecha: iso, ...(c ? { club: c } : {}), ...(rc.clubId ? { clubId: rc.clubId } : {}), ...(p ? { pista: p } : {}),
    })
    setCreado(prog)
  }

  if (creado) {
    const [nA, nB] = nombresPareja(creado.jugadores)
    const enlaces = enlacesPartido(location.origin, location.pathname, creado, creado.tokenA, creado.tokenE)
    return (
      <>
        <Cabecera titulo="Partido programado" atras="/directo" />
        <div className="pagina">
          <Tarjeta titulo="Enlaces del partido">
            <strong>{nA} vs {nB}</strong>
            <small>Guarda o comparte los enlaces ahora; también los tendrás en Directo, en «Próximo». Funcionan aunque los envíes antes de empezar.</small>
            <EnlacesPartido enlaces={enlaces} nombres={`${nA} vs ${nB}`} />
          </Tarjeta>
          <div className="fila-botones">
            <Link className="btn acento" to={`/directo/programado/${creado.id}`}>Empezar ahora</Link>
            <button className="btn sec" onClick={() => nav('/directo')}>Listo</button>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <Cabecera titulo="Programar partido" atras="/directo" />
      <div className="pagina">
        <Tarjeta className="centrada form-emitir">
          {etiquetas.map((e, i) => (
            <div key={e} className="campo-jugador">
              <label className="campo"><span>{e}</span>
                <select value={sel[i]} onChange={(ev) => setSel((s) => s.map((x, k) => (k === i ? ev.target.value : x)))}>
                  {reales.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  <option value={LIBRE}>Otro (escribir nombre)…</option>
                </select></label>
              {sel[i] === LIBRE && (
                <Campo id={`libre-${i}`} etiqueta="Nombre" value={libres[i]} maxLength={60} onChange={(ev) => setLibres((l) => l.map((x, k) => (k === i ? ev.target.value : x)))} placeholder="Nombre del jugador" />
              )}
            </div>
          ))}
          {repetidos && <small role="alert" style={{ color: 'var(--peligro)' }}>Un jugador de la app no puede repetirse.</small>}
          <SelectorClub valor={club} onChange={setClub} ubicacion={ubicacion} opcional />
          <label className="campo"><span>Pista (opcional)</span><input value={pista} maxLength={60} placeholder="Pista 4" onChange={(e) => setPista(e.target.value)} /></label>
          <div className="dos">
            <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
            <label className="campo"><span>Hora</span><input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
          </div>
          <label className="fila-sep" style={{ cursor: 'pointer' }}>
            <span><strong>Punto de oro</strong><br /><small>A 40-40 el siguiente punto decide el juego</small></span>
            <input type="checkbox" checked={oro} onChange={(e) => setOro(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
          </label>
          {error && <small role="alert" style={{ color: 'var(--peligro)' }}>{error}</small>}
          <button className="btn" disabled={!valido} onClick={() => void guardar()} data-tour="programar-guardar">Guardar y crear enlaces</button>
        </Tarjeta>
      </div>
    </>
  )
}
