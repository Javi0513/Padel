import { useState } from 'react'
import { Avatar } from '../components/Avatar'
import { Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { useToast } from '../components/Toast'
import { apuntarse, crearAbierto, desapuntarse } from '../data/acciones'
import { CLUBES } from '../data/seed'
import { useStore } from '../data/store'
import { useEliminar, useUbicacion, usePlayerMap, useYo } from '../hooks'
import { haversineKm } from '../lib/distancia'
import { aInputFecha, desdeInputs, fechaCorta, hora, km } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'

export function JugarAbiertos() {
  const { abiertos } = useStore()
  const yo = useYo()
  const players = usePlayerMap()
  const toast = useToast()
  const { ubicacion } = useUbicacion()
  const [crear, setCrear] = useState(false)
  const [aEliminar, setAEliminar] = useState<string | null>(null)
  const eliminar = useEliminar()
  const lista = [...abiertos].sort((a, b) => a.fecha.localeCompare(b.fecha))

  return (
    <>
      <button className="btn" onClick={() => setCrear(true)}>+ Crear partido abierto</button>
      {lista.length === 0 && <Vacio>No hay partidos abiertos. ¡Crea el primero!</Vacio>}
      {lista.map((o) => {
        const dentro = o.jugadores.includes(yo.id)
        const libres = 4 - o.jugadores.length
        const compatible = yo.nivel >= o.nivelMin && yo.nivel <= o.nivelMax
        return (
          <article key={o.id} className="tarjeta" aria-label={`Partido en ${o.club}`}>
            <div className="fila-sep">
              <strong>{fechaCorta(o.fecha)} · {hora(o.fecha)}</strong>
              <span className={`etiqueta${libres === 0 ? ' amarilla' : ''}`}>{libres === 0 ? 'Completo' : `${libres} ${libres === 1 ? 'plaza libre' : 'plazas libres'}`}</span>
            </div>
            <small>{o.club} · {km(haversineKm(ubicacion, o))} · Nivel {formatoNivel(o.nivelMin)}–{formatoNivel(o.nivelMax)}</small>
            <div className="fila-sep">
              <div style={{ display: 'flex', gap: 4 }}>
                {Array.from({ length: 4 }, (_, i) => {
                  const p = players.get(o.jugadores[i])
                  return p ? <Avatar key={i} avatar={p.avatar} size={36} /> : (
                    <span key={i} className="avatar" style={{ width: 36, height: 36, background: 'var(--superficie-2)', color: 'var(--suave)', textShadow: 'none' }} aria-label="Plaza libre">+</span>
                  )
                })}
              </div>
              {dentro ? (
                <button className="btn sec peq" onClick={() => { desapuntarse(o.id); toast('Te has desapuntado') }}>Desapuntarme</button>
              ) : (
                <button className="btn peq" disabled={libres === 0} onClick={() => {
                  apuntarse(o.id)
                  toast(compatible ? '¡Apuntado!' : '¡Apuntado! (ojo: está fuera de tu nivel)')
                }}>Apuntarme</button>
              )}
            </div>
            {o.creador === yo.id && <button className="btn peligro peq" onClick={() => setAEliminar(o.id)}>Eliminar partido</button>}
            {!compatible && !dentro && <small>Tu nivel ({formatoNivel(yo.nivel)}) está fuera del rango.</small>}
          </article>
        )
      })}
      {crear && <FormularioAbierto onCerrar={() => setCrear(false)} />}
      {aEliminar && (
        <HojaConfirmar
          titulo="Eliminar partido abierto"
          texto="Dejará de verse para los demás jugadores. Irá a la papelera 24 h y podrás restaurarlo desde tu perfil."
          onConfirmar={() => { eliminar('abierto', aEliminar, 'Partido abierto'); setAEliminar(null) }}
          onCerrar={() => setAEliminar(null)}
        />
      )}
    </>
  )
}

function FormularioAbierto({ onCerrar }: { onCerrar: () => void }) {
  const yo = useYo()
  const toast = useToast()
  const manana = new Date(Date.now() + 86400000)
  const [fecha, setFecha] = useState(aInputFecha(manana))
  const [h, setH] = useState('19:00')
  const [club, setClub] = useState(CLUBES[0].nombre)
  const [min, setMin] = useState(Math.max(1, Math.round((yo.nivel - 0.8) * 10) / 10))
  const [max, setMax] = useState(Math.min(7, Math.round((yo.nivel + 0.8) * 10) / 10))
  const valido = fecha && h && min <= max
  const guardar = () => {
    const c = CLUBES.find((x) => x.nombre === club)!
    crearAbierto({ fecha: desdeInputs(fecha, h), club: c.nombre, lat: c.lat, lng: c.lng, nivelMin: min, nivelMax: max })
    toast('Partido abierto creado')
    onCerrar()
  }
  return (
    <Hoja titulo="Nuevo partido abierto" onCerrar={onCerrar}>
      <div className="dos">
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className="campo"><span>Hora</span><input type="time" value={h} onChange={(e) => setH(e.target.value)} /></label>
      </div>
      <label className="campo"><span>Club</span>
        <select value={club} onChange={(e) => setClub(e.target.value)}>{CLUBES.map((c) => <option key={c.nombre}>{c.nombre}</option>)}</select>
      </label>
      <div className="dos">
        <label className="campo"><span>Nivel mínimo</span><input type="number" min={1} max={7} step={0.1} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
        <label className="campo"><span>Nivel máximo</span><input type="number" min={1} max={7} step={0.1} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
      </div>
      {min > max && <small role="alert" style={{ color: 'var(--peligro)' }}>El mínimo no puede superar al máximo.</small>}
      <button className="btn" disabled={!valido} onClick={guardar}>Publicar partido</button>
    </Hoja>
  )
}
