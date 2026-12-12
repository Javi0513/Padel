import type { Match, Player } from '../data/types'
import { resultadosDeJugador } from './estadisticas'

/** Estadísticas avanzadas del plan Pro, calculadas con los mismos datos que las básicas (solo partidos confirmados). */

export interface FilaPct { clave: string; partidos: number; victorias: number; pct: number }

export interface EstadisticasPro {
  partidos: number
  /** % de victorias por compañero, de más partidos a menos */
  porCompanero: FilaPct[]
  /** % de victorias por club (texto del partido), de más partidos a menos */
  porClub: FilaPct[]
  rachas: { mejorVictorias: number; peorDerrotas: number; actual: { tipo: 'V' | 'D' | null; n: number }; ultimos: ('V' | 'D')[] }
  evolucion: { puntos: { fecha: string; nivel: number }[]; inicial: number; actual: number; cambio: number; cambio30: number | null }
}

function agrupar(filas: { clave: string; gana: boolean }[]): FilaPct[] {
  const m = new Map<string, { p: number; v: number }>()
  for (const f of filas) {
    const c = m.get(f.clave) ?? { p: 0, v: 0 }
    c.p++
    if (f.gana) c.v++
    m.set(f.clave, c)
  }
  return [...m.entries()]
    .map(([clave, c]) => ({ clave, partidos: c.p, victorias: c.v, pct: c.v / c.p }))
    .sort((a, b) => b.partidos - a.partidos || b.pct - a.pct || a.clave.localeCompare(b.clave))
}

export function estadisticasPro(player: Player, matches: Match[], ahora: number = Date.now()): EstadisticasPro {
  const res = resultadosDeJugador(player.id, matches)
  let mejorV = 0, peorD = 0, v = 0, d = 0
  for (const r of res) {
    v = r.gana ? v + 1 : 0
    d = r.gana ? 0 : d + 1
    mejorV = Math.max(mejorV, v)
    peorD = Math.max(peorD, d)
  }
  let actual: EstadisticasPro['rachas']['actual'] = { tipo: null, n: 0 }
  if (res.length) {
    const ult = res[res.length - 1].gana
    let n = 0
    for (let i = res.length - 1; i >= 0 && res[i].gana === ult; i--) n++
    actual = { tipo: ult ? 'V' : 'D', n }
  }
  const h = [...player.historialNivel].sort((a, b) => a.fecha.localeCompare(b.fecha))
  const inicial = h[0]?.nivel ?? player.nivel
  const final = h.length ? h[h.length - 1].nivel : player.nivel
  const limite = ahora - 30 * 86400000
  const antes = [...h].reverse().find((x) => Date.parse(x.fecha) <= limite)
  return {
    partidos: res.length,
    porCompanero: agrupar(res.map((r) => ({ clave: r.companero, gana: r.gana }))),
    porClub: agrupar(res.filter((r) => r.match.club?.trim()).map((r) => ({ clave: r.match.club!.trim(), gana: r.gana }))),
    rachas: { mejorVictorias: mejorV, peorDerrotas: peorD, actual, ultimos: res.slice(-10).map((r) => (r.gana ? 'V' : 'D')) },
    evolucion: { puntos: h, inicial, actual: final, cambio: final - inicial, cambio30: antes ? final - antes.nivel : null },
  }
}
