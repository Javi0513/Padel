import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FilaJugador, Hoja, Vacio, Estadistica } from '../components/Comunes'
import { useToast } from '../components/Toast'
import { NivelBadge } from '../components/NivelBadge'
import { useStore } from '../data/store'
import { useUbicacion, useYo } from '../hooks'
import { haversineKm } from '../lib/distancia'
import { estadisticasJugador } from '../lib/estadisticas'
import { km, pct } from '../lib/formato'
import type { Player } from '../data/types'

const RADIOS = [5, 10, 25, 50]

export function JugarCerca() {
  const { players, matches } = useStore()
  const yo = useYo()
  const toast = useToast()
  const { ubicacion, pedir, error } = useUbicacion()
  const [radio, setRadio] = useState(25)
  const [min, setMin] = useState(1)
  const [max, setMax] = useState(7)
  const [orden, setOrden] = useState<'distancia' | 'nivel'>('distancia')
  const [sel, setSel] = useState<Player | null>(null)

  const lista = players
    .filter((p) => p.id !== yo.id && p.nivel >= min && p.nivel <= max)
    .map((p) => ({ p, d: haversineKm(ubicacion, p) }))
    .filter((x) => x.d <= radio)
    .sort((a, b) => (orden === 'distancia' ? a.d - b.d : b.p.nivel - a.p.nivel))

  const invitar = (p: Player) => toast(`Invitación enviada a ${p.nombre.split(' ')[0]} (simulada)`)

  return (
    <>
      <div className="tarjeta">
        <div className="fila-sep">
          <small>Ubicación: {ubicacion.fuente === 'gps' ? 'tu posición actual' : `perfil (${yo.ciudad})`}</small>
          <button className="btn sec peq" onClick={pedir}>Usar mi ubicación</button>
        </div>
        {error && <small role="alert">{error}</small>}
        <div className="filtros" role="group" aria-label="Radio">
          {RADIOS.map((r) => (
            <button key={r} className={`chip${radio === r ? ' activa' : ''}`} onClick={() => setRadio(r)} aria-pressed={radio === r}>{r} km</button>
          ))}
        </div>
        <div className="dos">
          <label className="campo"><span>Nivel mínimo</span>
            <input type="number" min={1} max={7} step={0.5} value={min} onChange={(e) => setMin(Number(e.target.value) || 1)} /></label>
          <label className="campo"><span>Nivel máximo</span>
            <input type="number" min={1} max={7} step={0.5} value={max} onChange={(e) => setMax(Number(e.target.value) || 7)} /></label>
        </div>
        <div className="filtros" role="group" aria-label="Ordenar por">
          <small>Ordenar por</small>
          <button className={`chip${orden === 'distancia' ? ' activa' : ''}`} onClick={() => setOrden('distancia')}>Distancia</button>
          <button className={`chip${orden === 'nivel' ? ' activa' : ''}`} onClick={() => setOrden('nivel')}>Nivel</button>
        </div>
      </div>

      <div className="tarjeta">
        <small>{lista.length} jugadores encontrados</small>
        {lista.length === 0 && <Vacio>Nadie con esos filtros. Prueba a ampliar el radio.</Vacio>}
        <div className="lista">
          {lista.map(({ p, d }) => (
            <FilaJugador
              key={p.id}
              player={p}
              sub={`${km(d)} · ${p.ciudad} · ${p.posicion}`}
              onClick={() => setSel(p)}
              derecha={<button className="btn peq" onClick={() => invitar(p)} aria-label={`Invitar a ${p.nombre}`}>Invitar</button>}
            />
          ))}
        </div>
      </div>

      {sel && (() => {
        const e = estadisticasJugador(sel, matches)
        return (
          <Hoja titulo={sel.nombre} onCerrar={() => setSel(null)}>
            <div className="fila-sep"><span>{sel.ciudad} · {km(haversineKm(ubicacion, sel))}</span><NivelBadge nivel={sel.nivel} grande /></div>
            <small>{sel.posicion} · {sel.mano} · {sel.disponibilidad}</small>
            <div className="grid-est">
              <Estadistica valor={e.partidos} etiqueta="Partidos" />
              <Estadistica valor={pct(e.pctVictorias)} etiqueta="Victorias" />
              <Estadistica valor={e.mejorRacha} etiqueta="Mejor racha" />
            </div>
            <div className="fila-botones">
              <button className="btn" onClick={() => invitar(sel)}>Invitar</button>
              <Link className="btn sec" to={`/jugador/${sel.id}`}>Ver perfil completo</Link>
            </div>
          </Hoja>
        )
      })()}
    </>
  )
}
