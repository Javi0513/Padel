import type { Match } from '../data/types'
import { cuenta } from './confirmacion'

export const FIABILIDAD_MIN_RANKING = 30
/** Partidos competitivos a partir de los cuales ya no se puede rehacer el cuestionario. */
export const PARTIDOS_REHACER = 5

/** Un partido cambia nivel y fiabilidad solo si está finalizado, tiene ganador, no es simulado, no es amistoso y está confirmado. */
export const esCompetitivo = (m: Match) =>
  m.estado === 'finalizado' && !!m.ganador && m.tipo !== 'amistoso' && !m.directo?.simulado && cuenta(m)

/**
 * Fiabilidad 0–100 a partir de los partidos competitivos jugados (satura hacia 100)
 * y, algo, de la variedad de rivales distintos.
 */
export function fiabilidadDesde(partidos: number, rivalesDistintos: number): number {
  if (partidos <= 0) return 0
  const base = 1 - Math.exp(-partidos / 10)
  const variedad = Math.min(1, rivalesDistintos / 12)
  return Math.min(100, Math.round(100 * base * (0.85 + 0.15 * variedad)))
}

export function competitivosDe(id: string, matches: Match[]): Match[] {
  return matches.filter((m) => esCompetitivo(m) && (m.parejaA.includes(id) || m.parejaB.includes(id)))
}

export function fiabilidadJugador(id: string, matches: Match[]): number {
  const mios = competitivosDe(id, matches)
  const rivales = new Set<string>()
  for (const m of mios) for (const r of m.parejaA.includes(id) ? m.parejaB : m.parejaA) rivales.add(r)
  return fiabilidadDesde(mios.length, rivales.size)
}

export function etiquetaFiabilidad(f: number): string {
  return f < 30 ? 'Baja' : f < 70 ? 'Media' : 'Alta'
}
