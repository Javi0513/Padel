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
import { DIAS_LARGO, FRANJAS, compatibilidad, disponibleEn } from '../lib/compatibilidad'
import { Fiabilidad } from '../components/Fiabilidad'
import { RejillaDisponibilidad } from '../components/RejillaDisponibilidad'
import { esReal, type Player } from '../data/types'
import { modoRemoto } from '../lib/supabase'
import { HojaInvitarJugador } from '../components/Social'
import { useSocialDisponible } from '../data/socialEstado'
import { compartirApp } from '../lib/enlace'

const RADIOS = [5, 10, 25, 50]

export function JugarCerca() {
  const { players, matches } = useStore()
  const yo = useYo()
  const toast = useToast()
  const { ubicacion, pedir, error } = useUbicacion()
  const [radio, setRadio] = useState(25)
  const [min, setMin] = useState(1)
  const [max, setMax] = useState(7)
  const [orden, setOrden] = useState<'compatibilidad' | 'distancia' | 'nivel'>('compatibilidad')
  const [dia, setDia] = useState('')
  const [franja, setFranja] = useState('')
  const [sel, setSel] = useState<Player | null>(null)
  const socialOk = useSocialDisponible()
  const [invitando, setInvitando] = useState<Player | null>(null)

  const miPerfil = { id: yo.id, nivel: yo.nivel, posicion: yo.posicion, franjas: yo.franjas, lat: ubicacion.lat, lng: ubicacion.lng }
  const lista = players
    .filter((p) => esReal(p) && p.id !== yo.id && p.nivel >= min && p.nivel <= max)
    .filter((p) => disponibleEn(p.franjas, dia === '' ? null : Number(dia), franja || null))
    .map((p) => ({ p, d: haversineKm(ubicacion, p), c: compatibilidad(miPerfil, p) }))
    .filter((x) => x.d <= radio)
    .sort((a, b) =>
      orden === 'compatibilidad' ? b.c.puntuacion - a.c.puntuacion || a.d - b.d : orden === 'distancia' ? a.d - b.d : b.p.nivel - a.p.nivel)

  const invitar = async (p: Player) => {
    if (socialOk) { setInvitando(p); return }
    if (!modoRemoto) { toast(`Invitación enviada a ${p.nombre.split(' ')[0]} (simulada)`); return }
    // Sin servidor de mensajería en la fase 1: se comparte el enlace de la app.
    const r = await compartirApp(`${p.nombre.split(' ')[0]}, ¿echamos un pádel? Quedamos en Palazo`)
    if (r === 'copiado') toast('Enlace copiado: envíaselo para quedar')
  }
  const invitarAmigos = async () => {
    const r = await compartirApp()
    if (r === 'copiado') toast('Enlace copiado: compártelo con tus amigos')
  }

  return (
    <>
      <div className="tarjeta" data-tour="jugar-filtros">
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
        <div className="dos">
          <label className="campo"><span>Disponible en: día</span>
            <select value={dia} onChange={(e) => setDia(e.target.value)} aria-label="Día disponible">
              <option value="">Cualquier día</option>
              {DIAS_LARGO.map((d, i) => <option key={d} value={i}>{d[0].toUpperCase() + d.slice(1)}</option>)}
            </select></label>
          <label className="campo"><span>Franja</span>
            <select value={franja} onChange={(e) => setFranja(e.target.value)} aria-label="Franja disponible">
              <option value="">Cualquiera</option>
              {FRANJAS.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </select></label>
        </div>
        <div className="filtros" role="group" aria-label="Ordenar por">
          <small>Ordenar por</small>
          <button className={`chip${orden === 'compatibilidad' ? ' activa' : ''}`} onClick={() => setOrden('compatibilidad')}>Compatibilidad</button>
          <button className={`chip${orden === 'distancia' ? ' activa' : ''}`} onClick={() => setOrden('distancia')}>Distancia</button>
          <button className={`chip${orden === 'nivel' ? ' activa' : ''}`} onClick={() => setOrden('nivel')}>Nivel</button>
        </div>
      </div>

      <div className="tarjeta" data-tour="jugar-lista">
        <small>{lista.length} jugadores encontrados</small>
        {lista.length === 0 && (modoRemoto && players.filter(esReal).length <= 1 ? (
          <>
            <Vacio>Aún no hay jugadores cerca. ¡Invita a tus amigos a unirse!</Vacio>
            <button className="btn" onClick={invitarAmigos}>Compartir el enlace</button>
          </>
        ) : <Vacio>Nadie con esos filtros. Prueba a ampliar el radio.</Vacio>)}
        <div className="lista">
          {lista.map(({ p, d, c }) => (
            <FilaJugador
              key={p.id}
              player={p}
              sub={`${km(d)} · ${p.ciudad} · ${p.posicion}`}
              extra={
                <span className="compat-linea" data-compat={c.puntuacion}>
                  <b aria-label={`Compatibilidad ${c.puntuacion} sobre 100`}>{c.puntuacion} %</b> compatible
                  {c.etiqueta && <span className="etiqueta">{c.etiqueta}</span>}
                </span>
              }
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
            <small>{sel.posicion} · {sel.mano}{sel.disponibilidad ? ` · ${sel.disponibilidad}` : ''}</small>
            <Fiabilidad valor={sel.fiabilidad} info={false} />
            {sel.franjas.length > 0 && <RejillaDisponibilidad valor={sel.franjas} />}
            <div className="grid-est">
              <Estadistica valor={e.partidos} etiqueta="Partidos" />
              <Estadistica valor={pct(e.pctVictorias)} etiqueta="Victorias" />
              <Estadistica valor={e.mejorRacha} etiqueta="Mejor racha" />
            </div>
            <div className="fila-botones">
              <button className="btn" onClick={() => { void invitar(sel); if (socialOk) setSel(null) }}>Invitar</button>
              <Link className="btn sec" to={`/jugador/${sel.id}`}>Ver perfil completo</Link>
            </div>
          </Hoja>
        )
      })()}
      {invitando && <HojaInvitarJugador jugador={invitando} onCerrar={() => setInvitando(null)} />}
    </>
  )
}
