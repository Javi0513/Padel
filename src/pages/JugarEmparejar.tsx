import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Hoja } from '../components/Comunes'
import { TituloSeccion } from '../components/TituloSeccion'
import { SelectorTipo } from '../components/SelectorTipo'
import { EntradaSets } from '../components/EntradaSets'
import { NivelBadge } from '../components/NivelBadge'
import { useToast } from '../components/Toast'
import { registrarPartido } from '../data/acciones'
import { useStore } from '../data/store'
import { useUbicacion, useYo } from '../hooks'
import { sugerirCompatibles } from '../lib/compatibilidad'
import { mejorDivision } from '../lib/emparejamiento'
import { nombrePareja, pct } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import { ganadorDeSets } from '../lib/torneo'
import { esReal, type SetScore, type TipoPartido } from '../data/types'

export function JugarEmparejar() {
  const { players } = useStore()
  const yo = useYo()
  const toast = useToast()
  const nav = useNavigate()
  const { ubicacion } = useUbicacion()
  const [ids, setIds] = useState<string[]>([yo.id])
  const [registrando, setRegistrando] = useState(false)
  const [tipo, setTipo] = useState<TipoPartido>('competitivo')

  const alternar = (id: string) =>
    setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < 4 ? [...cur, id] : cur))

  const sugerir = () => {
    const sug = sugerirCompatibles({ ...yo, lat: ubicacion.lat, lng: ubicacion.lng }, players, 3)
    setIds([yo.id, ...sug.map((s) => s.jugador.id)])
    toast('Jugadores sugeridos por compatibilidad')
  }

  const grupo = ids.map((id) => players.find((p) => p.id === id)!)
  const div = grupo.length === 4 ? mejorDivision(grupo) : null
  const nom = (a: readonly string[]) => nombrePareja(a, players)

  const guardar = (sets: SetScore[]) => {
    if (!div) return
    const ganador = ganadorDeSets(sets)!
    const partido = registrarPartido({
      fecha: new Date().toISOString(),
      parejaA: [div.parejaA[0].id, div.parejaA[1].id],
      parejaB: [div.parejaB[0].id, div.parejaB[1].id],
      sets,
      ganador,
      tipo,
    })
    setRegistrando(false)
    toast(tipo === 'competitivo' ? 'Resultado registrado. Tu nivel cambiará cuando la otra pareja confirme el resultado' : 'Amistoso registrado (el nivel no cambia)', { ms: 4500 })
    nav(`/partido/${partido.id}`)
  }

  return (
    <>
      <div className="tarjeta" data-tour="emparejar-jugadores">
        <div className="fila-sep">
          <strong>Elige 4 jugadores ({ids.length}/4)</strong>
          <button className="btn acento peq" onClick={sugerir} data-tour="emparejar-sugerir">Sugerir</button>
        </div>
        <div className="lista" style={{ maxHeight: 280, overflow: 'auto' }}>
          {[...players].filter(esReal).sort((a, b) => (a.id === yo.id ? -1 : b.id === yo.id ? 1 : a.nombre.localeCompare(b.nombre))).map((p) => {
            const on = ids.includes(p.id)
            return (
              <label key={p.id} className="fila" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={on} disabled={!on && ids.length >= 4} onChange={() => alternar(p.id)} style={{ width: 20, minHeight: 20 }} aria-label={`Seleccionar a ${p.nombre}`} />
                <span className="fila-texto"><strong>{p.nombre}</strong><small>{p.ciudad} · {p.posicion}</small></span>
                <NivelBadge nivel={p.nivel} />
              </label>
            )
          })}
        </div>
      </div>

      {div && (
        <div className="tarjeta" aria-live="polite">
          <TituloSeccion className="peq">Parejas equilibradas</TituloSeccion>
          <div className="pareja-bloque">
            <div className="fila-sep"><strong>Pareja A</strong><span>Nivel medio {formatoNivel(div.nivelA)}</span></div>
            <span>{nom(div.parejaA.map((p) => p.id))}</span>
          </div>
          <div className="pareja-bloque">
            <div className="fila-sep"><strong>Pareja B</strong><span>Nivel medio {formatoNivel(div.nivelB)}</span></div>
            <span>{nom(div.parejaB.map((p) => p.id))}</span>
          </div>
          <div className="barra-prob" role="img" aria-label={`Probabilidad de victoria: A ${pct(div.probA)}, B ${pct(1 - div.probA)}`}>
            <div style={{ width: `${div.probA * 100}%` }} /><div style={{ width: `${(1 - div.probA) * 100}%` }} />
          </div>
          <div className="fila-sep"><small>A gana: {pct(div.probA)}</small><small>B gana: {pct(1 - div.probA)}</small></div>
          <button className="btn" onClick={() => setRegistrando(true)} data-tour="emparejar-registrar">Registrar resultado</button>
        </div>
      )}
      {!div && <p className="vacio">Selecciona 4 jugadores o pulsa «Sugerir».</p>}

      {registrando && div && (
        <Hoja titulo="Registrar resultado" onCerrar={() => setRegistrando(false)}>
          <div data-tour="emparejar-tipo"><SelectorTipo valor={tipo} onChange={setTipo} /></div>
          <div data-tour="emparejar-sets"><EntradaSets nombreA={nom(div.parejaA.map((p) => p.id))} nombreB={nom(div.parejaB.map((p) => p.id))} onGuardar={guardar} /></div>
        </Hoja>
      )}
    </>
  )
}
