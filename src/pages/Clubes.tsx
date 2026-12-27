import '../clubes.css'
import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Cabecera, EstadoVacio } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { Mapa } from '../components/Mapa'
import { InicialClub } from '../components/SelectorClub'
import { Tabs } from '../components/Tabs'
import { useToast } from '../components/Toast'
import { alternarSeguir, useClubes } from '../data/clubes'
import { useStore } from '../data/store'
import { useUbicacion, useYo } from '../hooks'
import {
  buscarClubes, clubesPorDistancia, colorClub, contarAbiertosPorClub, filtrarClubes, FILTROS_CLUBES_INICIALES, hayFiltrosClubes, NOMBRE_TIPO_CLUB,
  type ClubDist, type FiltrosClubes,
} from '../lib/clubes'
import { km } from '../lib/formato'
import { idsPenasDe, visibleParaMi } from '../lib/penas'
import { useSocial } from '../data/socialEstado'

type Vista = 'lista' | 'mapa'
const KMS = [5, 10, 25, 50]

/** Hook común de las pantallas de clubes: clubes filtrados y ordenados por distancia. */
export function useListaClubes(f: FiltrosClubes, q: string) {
  const { clubes, seguidos } = useClubes()
  const { abiertos } = useStore()
  const yo = useYo()
  const social = useSocial()
  const { ubicacion, pedir, error } = useUbicacion()
  const misPenas = idsPenasDe(social.penas, yo.id)
  const porClub = useMemo(() => contarAbiertosPorClub(abiertos, clubes, Date.now(), (o) => visibleParaMi(o, misPenas)), [abiertos, clubes, misPenas])
  const lista = useMemo(
    () => filtrarClubes(buscarClubes(clubesPorDistancia(clubes, ubicacion), q), f, porClub, new Set(seguidos)),
    [clubes, ubicacion, q, f, porClub, seguidos],
  )
  return { lista, porClub, ubicacion, pedir, error, total: clubes.length }
}

export function Clubes() {
  const { disponible, seguidos, yo } = useClubes()
  const nav = useNavigate()
  const toast = useToast()
  const [vista, setVista] = useState<Vista>('lista')
  const [q, setQ] = useState('')
  const [f, setF] = useState<FiltrosClubes>(FILTROS_CLUBES_INICIALES)
  const [activo, setActivo] = useState<string | null>(null)
  const { lista, porClub, ubicacion, pedir, error, total } = useListaClubes(f, q)
  if (disponible === false) return <Navigate to="/" replace />
  if (disponible === null) return <><Cabecera titulo="Clubes" atras="/jugar" /><div className="pagina"><p className="aviso" role="status">Cargando…</p></div></>

  const seleccionado = lista.find((x) => x.club.id === activo)
  const sigue = (id: string) => seguidos.includes(id)
  const alternar = async (id: string) => {
    const r = await alternarSeguir(id)
    toast(r.ok ? (r.valor ? 'Sigues este club' : 'Has dejado de seguir el club') : r.error)
  }

  return (
    <>
      <Cabecera titulo="Clubes" atras="/jugar" accion={<Link className="btn peq" to="/clubes/nuevo" data-tour="clubes-proponer">+ Proponer</Link>} />
      <div className="pagina">
        <div className="tarjeta ancha">
          <label className="campo" data-tour="clubes-buscar"><span>Buscar club</span>
            <input type="search" value={q} placeholder="Nombre o municipio" onChange={(e) => setQ(e.target.value)} /></label>
          <div className="fila-sep">
            <small>Ubicación: {ubicacion.fuente === 'gps' ? 'tu posición actual' : 'la de tu perfil'}</small>
            <button className="btn sec peq" onClick={pedir}>Usar mi ubicación</button>
          </div>
          {error && <small role="alert">{error}</small>}
          <div className="filtros" role="group" aria-label="Distancia" data-tour="clubes-filtros">
            <button className={`chip${f.maxKm === null ? ' activa' : ''}`} aria-pressed={f.maxKm === null} onClick={() => setF({ ...f, maxKm: null })}>Cualquier distancia</button>
            {KMS.map((k) => <button key={k} className={`chip${f.maxKm === k ? ' activa' : ''}`} aria-pressed={f.maxKm === k} onClick={() => setF({ ...f, maxKm: k })}>{k} km</button>)}
          </div>
          <div className="filtros" role="group" aria-label="Filtros">
            {([['todos', 'Todos'], ['indoor', 'Indoor'], ['outdoor', 'Outdoor']] as const).map(([id, et]) => (
              <button key={id} className={`chip${f.tipo === id ? ' activa' : ''}`} aria-pressed={f.tipo === id} onClick={() => setF({ ...f, tipo: id })}>{et}</button>
            ))}
            <button className={`chip${f.conAbiertos ? ' activa' : ''}`} aria-pressed={f.conAbiertos} onClick={() => setF({ ...f, conAbiertos: !f.conAbiertos })}>Con partidos abiertos</button>
            <button className={`chip${f.favoritos ? ' activa' : ''}`} aria-pressed={f.favoritos} onClick={() => setF({ ...f, favoritos: !f.favoritos })}>Mis favoritos</button>
            {hayFiltrosClubes(f) && <button className="chip" onClick={() => setF(FILTROS_CLUBES_INICIALES)}>Quitar filtros</button>}
          </div>
        </div>

        <div data-tour="clubes-vista"><Tabs<Vista> tabs={[{ id: 'lista', label: 'Lista' }, { id: 'mapa', label: 'Mapa' }]} value={vista} onChange={setVista} /></div>

        {lista.length === 0 && (
          total === 0
            ? <EstadoVacio titulo="Aún no hay clubes" texto="Sé el primero en añadir el tuyo: nombre, dirección y ubicación." accion={<Link className="btn" to="/clubes/nuevo">Proponer un club</Link>} />
            : <EstadoVacio titulo="Ningún club con esos filtros" texto="Prueba a ampliar la distancia o quitar filtros." />
        )}

        {vista === 'mapa' && lista.length > 0 && (
          <>
            <Mapa
              etiqueta="Mapa de clubes" centro={ubicacion} yo={ubicacion.fuente === 'gps' ? ubicacion : null} ajustar alto={340}
              marcadores={lista.map(({ club }) => ({ id: club.id, lat: club.lat, lng: club.lng, titulo: club.nombre, color: colorClub(club.id), activo: club.id === activo }))}
              onMarcador={setActivo}
            />
            {seleccionado ? (
              <FilaClub x={seleccionado} abiertos={porClub.get(seleccionado.club.id) ?? 0} sigue={sigue(seleccionado.club.id)} onSeguir={() => void alternar(seleccionado.club.id)} onAbrir={() => nav(`/clubes/${seleccionado.club.id}`)} />
            ) : <small>Toca un marcador para ver el club.</small>}
          </>
        )}

        {vista === 'lista' && (
          <div className="lista">
            {lista.map((x, i) => (
              <FilaClub key={x.club.id} x={x} primero={i === 0} mio={x.club.creadoPor === yo} abiertos={porClub.get(x.club.id) ?? 0} sigue={sigue(x.club.id)} onSeguir={() => void alternar(x.club.id)} onAbrir={() => nav(`/clubes/${x.club.id}`)} />
            ))}
          </div>
        )}
      </div>
    </>
  )
}

function FilaClub({ x, abiertos, sigue, onSeguir, onAbrir, primero, mio }: { x: ClubDist; abiertos: number; sigue: boolean; onSeguir: () => void; onAbrir: () => void; primero?: boolean; mio?: boolean }) {
  const { club, km: d } = x
  return (
    <article className="tarjeta club-fila" aria-label={club.nombre}>
      <button type="button" className="club-fila-main" onClick={onAbrir} aria-label={`Abrir ${club.nombre}`} data-tour={mio ? 'clubes-mio' : undefined}>
        <InicialClub club={club} size={44} />
        <span className="fila-texto">
          <strong>{club.nombre}</strong>
          <small>{club.municipio}{d !== null ? ` · ${km(d)}` : ''} · {club.pistas} {club.pistas === 1 ? 'pista' : 'pistas'} · {NOMBRE_TIPO_CLUB[club.tipo]}</small>
          <span className="filtros" style={{ gap: 6 }}>
            {club.verificado ? <span className="etiqueta">Verificado</span> : <span className="etiqueta amarilla">Añadido por la comunidad</span>}
            {abiertos > 0 && <span className="etiqueta">{abiertos} {abiertos === 1 ? 'partido abierto' : 'partidos abiertos'}</span>}
          </span>
        </span>
      </button>
      <button type="button" className={`icono-btn estrella${sigue ? ' activa' : ''}`} aria-pressed={sigue} aria-label={sigue ? `Dejar de seguir ${club.nombre}` : `Seguir ${club.nombre}`} onClick={onSeguir} data-tour={primero ? 'clubes-seguir' : undefined}>
        <Icono n="estrella" />
      </button>
    </article>
  )
}
