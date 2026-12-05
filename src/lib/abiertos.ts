import type { OpenMatch, TipoPartido } from '../data/types'
import { haversineKm, type Coord } from './distancia'

export const DURACIONES = [60, 90, 120] as const

/** Precio por persona: total / 4, redondeado a 0,05 €. */
export function precioPorPersona(total: number): number {
  return (Math.round(Math.round(total * 100) / 4 / 5) * 5) / 100
}

export const tipoDe = (o: { tipo?: TipoPartido }): TipoPartido => o.tipo ?? 'competitivo'

export type FiltroFecha = 'todas' | 'hoy' | 'manana' | 'semana'

export interface FiltrosAbiertos {
  tipo: 'todos' | TipoPartido
  /** Solo los que caben en mi nivel */
  compatibles: boolean
  /** Distancia máxima en km (null = sin límite) */
  maxKm: number | null
  fecha: FiltroFecha
}

export const FILTROS_INICIALES: FiltrosAbiertos = { tipo: 'todos', compatibles: false, maxKm: null, fecha: 'todas' }

const inicioDia = (t: number) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function coincideFecha(iso: string, f: FiltroFecha, ahora: number): boolean {
  if (f === 'todas') return true
  const t = Date.parse(iso)
  const hoy = inicioDia(ahora)
  const dia = 24 * 3600 * 1000
  if (f === 'hoy') return t >= hoy && t < hoy + dia
  if (f === 'manana') return t >= hoy + dia && t < hoy + 2 * dia
  return t >= hoy && t < hoy + 7 * dia
}

export function filtrarAbiertos(abiertos: OpenMatch[], f: FiltrosAbiertos, nivel: number, desde: Coord, ahora = Date.now()): OpenMatch[] {
  return abiertos.filter(
    (o) =>
      (f.tipo === 'todos' || tipoDe(o) === f.tipo) &&
      (!f.compatibles || (nivel >= o.nivelMin && nivel <= o.nivelMax)) &&
      (f.maxKm === null || haversineKm(desde, o) <= f.maxKm) &&
      coincideFecha(o.fecha, f.fecha, ahora),
  )
}
