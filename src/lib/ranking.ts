import { esReal, type Match, type Player } from '../data/types'
import { cuenta as confirmado } from './confirmacion'
import { FIABILIDAD_MIN_RANKING } from './fiabilidad'
import { redondear2 } from './nivel'

export type Ambito = { tipo: 'global' } | { tipo: 'ciudad'; ciudad: string } | { tipo: 'club'; club: string }

/** Partidos mínimos en un club para pertenecer a él. */
export const PARTIDOS_CLUB = 2

const norm = (s: string) => s.trim().toLowerCase()

/** Clubes donde el jugador ha jugado al menos `min` partidos finalizados y confirmados. */
export function clubesDeJugador(id: string, matches: Match[], min = PARTIDOS_CLUB): string[] {
  const cuenta = new Map<string, number>()
  for (const m of matches) {
    if (m.estado !== 'finalizado' || !m.club || !confirmado(m)) continue
    if (!m.parejaA.includes(id) && !m.parejaB.includes(id)) continue
    cuenta.set(m.club, (cuenta.get(m.club) ?? 0) + 1)
  }
  return [...cuenta].filter(([, n]) => n >= min).map(([c]) => c).sort((a, b) => a.localeCompare(b))
}

/** Todos los clubes con al menos un jugador perteneciente. */
export function clubesConJugadores(players: Player[], matches: Match[]): string[] {
  const s = new Set<string>()
  for (const p of players.filter(esReal)) clubesDeJugador(p.id, matches).forEach((c) => s.add(c))
  return [...s].sort((a, b) => a.localeCompare(b))
}

export function ciudadesConJugadores(players: Player[]): string[] {
  return [...new Set(players.map((p) => p.ciudad.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

export interface EntradaRanking {
  player: Player
  posicion: number
}

export interface Ranking {
  clasificados: EntradaRanking[]
  sinClasificar: Player[]
}

export function enAmbito(p: Player, ambito: Ambito, matches: Match[]): boolean {
  if (ambito.tipo === 'global') return true
  if (ambito.tipo === 'ciudad') return norm(p.ciudad) === norm(ambito.ciudad)
  return clubesDeJugador(p.id, matches).includes(ambito.club)
}

/** Ranking por nivel dentro de un ámbito. Solo clasifica con fiabilidad ≥ 30 %; empates: más fiabilidad, luego nombre. */
export function rankingPor(players: Player[], matches: Match[], ambito: Ambito): Ranking {
  const enc = players.filter((p) => esReal(p) && enAmbito(p, ambito, matches))
  const ok = enc
    .filter((p) => p.fiabilidad >= FIABILIDAD_MIN_RANKING)
    .sort((a, b) => b.nivel - a.nivel || b.fiabilidad - a.fiabilidad || a.nombre.localeCompare(b.nombre))
  const sin = enc
    .filter((p) => p.fiabilidad < FIABILIDAD_MIN_RANKING)
    .sort((a, b) => b.fiabilidad - a.fiabilidad || a.nombre.localeCompare(b.nombre))
  return { clasificados: ok.map((player, i) => ({ player, posicion: i + 1 })), sinClasificar: sin }
}

export interface MiPosicion {
  posicion: number
  total: number
  /** Puntos de nivel que faltan para superar al de arriba (null si eres el primero) */
  puntosParaSubir: number | null
}

/** Posición de un jugador en el ranking; null si está sin clasificar o fuera del ámbito. */
export function miPosicion(r: Ranking, id: string): MiPosicion | null {
  const i = r.clasificados.findIndex((e) => e.player.id === id)
  if (i < 0) return null
  const yo = r.clasificados[i].player
  const arriba = i > 0 ? r.clasificados[i - 1].player : null
  return {
    posicion: i + 1,
    total: r.clasificados.length,
    // Mínimo 0,01: con empate hay que superar igualmente al de arriba
    puntosParaSubir: arriba ? Math.max(0.01, redondear2(arriba.nivel - yo.nivel)) : null,
  }
}
