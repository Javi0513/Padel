import '../clubes.css'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useClubes } from '../data/clubes'
import { buscarClubes, clubesPorDistancia, colorClub, inicialesClub, type Club } from '../lib/clubes'
import type { Coord } from '../lib/distancia'
import { km } from '../lib/formato'
import { limpiarNombre } from '../lib/directoMensajes'

/** Valor del selector: club del catálogo (clubId) o texto libre («Otro club / pista»). */
export interface ValorClub { clubId?: string; texto: string }

export const SIN_CLUB: ValorClub = { texto: '' }

/** Nombre y vínculo que se guardan (club + clubId). Texto libre limpio de caracteres raros. */
export function resolverValorClub(v: ValorClub, clubes: Club[]): { club: string; clubId?: string; lat?: number; lng?: number } {
  const c = v.clubId ? clubes.find((x) => x.id === v.clubId) : undefined
  if (c) return { club: c.nombre, clubId: c.id, lat: c.lat, lng: c.lng }
  return { club: limpiarNombre(v.texto) ?? '' }
}

export const valorClubValido = (v: ValorClub, clubes: Club[]) => resolverValorClub(v, clubes).club.length > 0

export function InicialClub({ club, size = 36 }: { club: Club; size?: number }) {
  return (
    <span className="club-inicial" style={{ width: size, height: size, background: colorClub(club.id), fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {inicialesClub(club.nombre)}
    </span>
  )
}

interface Props {
  valor: ValorClub
  onChange: (v: ValorClub) => void
  ubicacion: Coord
  etiqueta?: string
  /** Si el club es opcional (p. ej. al programar un partido) */
  opcional?: boolean
}

/**
 * Selector de club: búsqueda en el catálogo (por distancia) + «Otro club / pista» de texto libre. Si el catálogo no está disponible
 * (servidor sin la migración 0008) cae a un campo de texto libre sin errores.
 */
export function SelectorClub({ valor, onChange, ubicacion, etiqueta = 'Club', opcional }: Props) {
  const { clubes, disponible, seguidos } = useClubes()
  const [q, setQ] = useState('')
  const [libre, setLibre] = useState(!!valor.texto && !valor.clubId)
  const elegido = valor.clubId ? clubes.find((c) => c.id === valor.clubId) : undefined
  const catalogo = disponible === true && clubes.length > 0
  const lista = useMemo(() => {
    const base = clubesPorDistancia(clubes, ubicacion)
    const f = buscarClubes(base, q)
    // Sin búsqueda: primero los que sigo
    return (q.trim() ? f : [...f.filter((x) => seguidos.includes(x.club.id)), ...f.filter((x) => !seguidos.includes(x.club.id))]).slice(0, 6)
  }, [clubes, ubicacion, q, seguidos])

  const campoLibre = (
    <label className="campo"><span>{etiqueta}{opcional ? ' (opcional)' : ''}{catalogo ? ' · otro club o pista' : ''}</span>
      <input value={valor.texto} maxLength={60} placeholder="Nombre del club o de la pista" onChange={(e) => onChange({ texto: e.target.value })} />
    </label>
  )
  if (!catalogo) return campoLibre

  return (
    <div className="campo selector-club" role="group" aria-label={etiqueta}>
      <span>{etiqueta}{opcional ? ' (opcional)' : ''}</span>
      {elegido ? (
        <div className="club-elegido">
          <InicialClub club={elegido} />
          <span className="fila-texto"><strong>{elegido.nombre}</strong><small>{elegido.municipio}{elegido.verificado ? '' : ' · Añadido por la comunidad'}</small></span>
          <button type="button" className="btn sec peq" onClick={() => { onChange(SIN_CLUB); setLibre(false) }}>Cambiar</button>
        </div>
      ) : libre ? (
        <>
          <input value={valor.texto} maxLength={60} placeholder="Nombre del club o de la pista" aria-label="Otro club o pista" onChange={(e) => onChange({ texto: e.target.value })} />
          <button type="button" className="enlace-btn" onClick={() => { setLibre(false); onChange(SIN_CLUB) }}>Buscar en el catálogo de clubes</button>
        </>
      ) : (
        <>
          <input type="search" value={q} placeholder="Buscar club por nombre o municipio" aria-label="Buscar club" onChange={(e) => setQ(e.target.value)} />
          <div className="lista club-opciones" role="listbox" aria-label="Clubes">
            {lista.map(({ club, km: d }) => (
              <button key={club.id} type="button" role="option" aria-selected={false} className="fila club-opcion" onClick={() => onChange({ clubId: club.id, texto: club.nombre })}>
                <InicialClub club={club} size={32} />
                <span className="fila-texto"><strong>{club.nombre}</strong><small>{club.municipio}{d !== null ? ` · ${km(d)}` : ''}{seguidos.includes(club.id) ? ' · Sigues' : ''}</small></span>
              </button>
            ))}
            {lista.length === 0 && <small>Ningún club con ese nombre.</small>}
          </div>
          <div className="fila-botones" style={{ gap: 8 }}>
            <button type="button" className="btn sec peq" onClick={() => { setLibre(true); onChange({ texto: q.trim() }) }}>Otro club / pista</button>
            <Link className="btn sec peq" to="/clubes/nuevo">Proponer un club</Link>
          </div>
        </>
      )}
    </div>
  )
}
