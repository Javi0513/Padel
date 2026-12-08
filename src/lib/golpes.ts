import type { DetallePunto, Golpe, Lado, Match, TipoPunto } from '../data/types'
import { cuenta } from './confirmacion'

export const GOLPES: Golpe[] = ['remate', 'bandeja', 'vibora', 'volea', 'globo', 'dejada', 'salida', 'fondo', 'saque']
export const TIPOS_PUNTO: TipoPunto[] = ['ganador', 'error']

export const ETIQUETA_GOLPE: Record<Golpe, string> = {
  remate: 'Remate',
  bandeja: 'Bandeja',
  vibora: 'Víbora',
  volea: 'Volea',
  globo: 'Globo',
  dejada: 'Dejada',
  salida: 'Salida de pared',
  fondo: 'Fondo',
  saque: 'Saque',
}

export const esGolpe = (x: unknown): x is Golpe => typeof x === 'string' && (GOLPES as string[]).includes(x)
export const esTipoPunto = (x: unknown): x is TipoPunto => x === 'ganador' || x === 'error'

/** Texto legible del detalle: «Remate ganador de Hugo M.» / «Error de Hugo M. (Volea)». */
export function textoDetalle(tipo: TipoPunto, golpe: Golpe, nombre: string): string {
  return tipo === 'ganador' ? `${ETIQUETA_GOLPE[golpe]} ganador de ${nombre}` : `Error de ${nombre} (${ETIQUETA_GOLPE[golpe]})`
}

/** Lado (A/B) al que pertenece un jugador del partido, o null. */
export function ladoDeJugador(m: Pick<Match, 'parejaA' | 'parejaB'>, id: string): Lado | null {
  if (m.parejaA.includes(id)) return 'A'
  if (m.parejaB.includes(id)) return 'B'
  return null
}

/** Un detalle es coherente con el punto si el jugador es del lado correcto según el tipo. */
export function detalleCoherente(m: Pick<Match, 'parejaA' | 'parejaB'>, lado: Lado, d: DetallePunto): boolean {
  const l = ladoDeJugador(m, d.jugadorId)
  if (!l) return false
  return d.tipo === 'ganador' ? l === lado : l !== lado
}

export interface GolpesJugador {
  ganadores: number
  errores: number
  /** Ganadores por tipo de golpe */
  porGolpe: Record<Golpe, number>
  /** Golpe con más ganadores (empate: el primero de la lista de golpes) */
  golpeEstrella: Golpe | null
  /** Puntos ganados por su pareja */
  puntosPareja: number
  /** Fracción de los puntos de su pareja que vinieron de sus ganadores (0-1) */
  pctGanadores: number
}

const vacioPorGolpe = (): Record<Golpe, number> => Object.fromEntries(GOLPES.map((g) => [g, 0])) as Record<Golpe, number>

export function golpeEstrella(porGolpe: Record<Golpe, number>): Golpe | null {
  let mejor: Golpe | null = null
  for (const g of GOLPES) if (porGolpe[g] > 0 && (mejor === null || porGolpe[g] > porGolpe[mejor])) mejor = g
  return mejor
}

/** ¿El partido tiene algún punto con detalle? */
export const tieneDetalle = (m: Match) => !!m.directo?.detalles?.some((d) => d)

/** Estadísticas de golpes de cada jugador en un partido (solo los 4 participantes). */
export function golpesDePartido(m: Match): Record<string, GolpesJugador> {
  const out: Record<string, GolpesJugador> = {}
  for (const id of [...m.parejaA, ...m.parejaB]) {
    out[id] = { ganadores: 0, errores: 0, porGolpe: vacioPorGolpe(), golpeEstrella: null, puntosPareja: 0, pctGanadores: 0 }
  }
  const puntos = m.directo?.puntos ?? []
  const detalles = m.directo?.detalles ?? []
  puntos.forEach((lado, i) => {
    for (const id of lado === 'A' ? m.parejaA : m.parejaB) out[id].puntosPareja++
    const d = detalles[i]
    if (!d || !out[d.jugadorId]) return
    if (d.tipo === 'ganador') {
      out[d.jugadorId].ganadores++
      out[d.jugadorId].porGolpe[d.golpe]++
    } else out[d.jugadorId].errores++
  })
  for (const j of Object.values(out)) {
    j.golpeEstrella = golpeEstrella(j.porGolpe)
    j.pctGanadores = j.puntosPareja ? j.ganadores / j.puntosPareja : 0
  }
  return out
}

/** Ganadores del partido por golpe (ambas parejas), para el gráfico de barras. */
export function distribucionGolpes(m: Match): { golpe: Golpe; ganadores: number; errores: number }[] {
  const r = GOLPES.map((golpe) => ({ golpe, ganadores: 0, errores: 0 }))
  for (const d of m.directo?.detalles ?? []) {
    if (!d) continue
    const f = r.find((x) => x.golpe === d.golpe)
    if (f) d.tipo === 'ganador' ? f.ganadores++ : f.errores++
  }
  return r
}

export interface GolpesAgregados {
  /** Partidos con detalle de golpes en los que ha jugado */
  partidos: number
  ganadores: number
  errores: number
  porGolpe: Record<Golpe, number>
  golpeEstrella: Golpe | null
  puntosPareja: number
  pctGanadores: number
}

/** Agregado de un jugador a lo largo de todos sus partidos con detalle. */
export function golpesPorJugador(id: string, matches: Match[]): GolpesAgregados {
  const a: GolpesAgregados = { partidos: 0, ganadores: 0, errores: 0, porGolpe: vacioPorGolpe(), golpeEstrella: null, puntosPareja: 0, pctGanadores: 0 }
  for (const m of matches) {
    if (m.estado !== 'finalizado' || !cuenta(m) || !tieneDetalle(m) || !ladoDeJugador(m, id)) continue
    const j = golpesDePartido(m)[id]
    a.partidos++
    a.ganadores += j.ganadores
    a.errores += j.errores
    a.puntosPareja += j.puntosPareja
    for (const g of GOLPES) a.porGolpe[g] += j.porGolpe[g]
  }
  a.golpeEstrella = golpeEstrella(a.porGolpe)
  a.pctGanadores = a.puntosPareja ? a.ganadores / a.puntosPareja : 0
  return a
}
