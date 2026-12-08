import { ELIMINADO_ID, esReal, type Match, type Player } from '../data/types'
import { cuenta } from './confirmacion'

export interface ResultadoJugador {
  match: Match
  gana: boolean
  companero: string
  rivales: [string, string]
  setsF: number
  setsC: number
  juegosF: number
  juegosC: number
}

export interface EstadisticasJugador {
  partidos: number
  victorias: number
  derrotas: number
  pctVictorias: number
  rachaActual: { tipo: 'V' | 'D' | null; n: number }
  mejorRacha: number
  ultimos: ('V' | 'D')[]
  companeroHabitual: { id: string; partidos: number } | null
  mejorCompanero: { id: string; partidos: number; pct: number } | null
  rivalFrecuente: { id: string; partidos: number } | null
  /** Partidos en los que ha sido elegido MVP */
  mvps: number
  setsGanados: number
  setsPerdidos: number
  juegosGanados: number
  juegosPerdidos: number
  evolucionNivel: { fecha: string; nivel: number }[]
}

/** MVP de un partido: el más votado entre sus 4 jugadores (en empate, el que antes alcanzó ese número de votos). */
export function mvpDe(m: Pick<Match, 'parejaA' | 'parejaB' | 'votosMvp'>): string | null {
  const jugadores = new Set([...m.parejaA, ...m.parejaB])
  const cuenta = new Map<string, number>()
  let mejor: string | null = null
  for (const voto of Object.values(m.votosMvp ?? {})) {
    if (!jugadores.has(voto)) continue
    const n = (cuenta.get(voto) ?? 0) + 1
    cuenta.set(voto, n)
    if (mejor === null || n > (cuenta.get(mejor) ?? 0)) mejor = voto
  }
  return mejor
}

/** Cuenta para estadísticas: finalizado, con ganador y confirmado (los amistosos nacen confirmados; pendientes, en disputa y anulados no cuentan). */
const finalizado = (m: Match) => m.estado === 'finalizado' && m.ganador !== null && cuenta(m)

/**
 * Resultados de un jugador, de más antiguo a más reciente. Por defecto solo los confirmados;
 * con `incluirNoConfirmados` también pendientes, en disputa y anulados (para el historial, con su chip de estado).
 */
export function resultadosDeJugador(id: string, matches: Match[], incluirNoConfirmados = false): ResultadoJugador[] {
  return matches
    .filter((m) => (incluirNoConfirmados ? m.estado === 'finalizado' && m.ganador !== null : finalizado(m)))
    .filter((m) => m.parejaA.includes(id) || m.parejaB.includes(id))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((m) => {
      const enA = m.parejaA.includes(id)
      const mia = enA ? m.parejaA : m.parejaB
      const rival = enA ? m.parejaB : m.parejaA
      let setsF = 0
      let setsC = 0
      let juegosF = 0
      let juegosC = 0
      for (const [x, y] of m.sets) {
        const [f, c] = enA ? [x, y] : [y, x]
        juegosF += f
        juegosC += c
        if (f > c) setsF++
        else if (c > f) setsC++
      }
      return {
        match: m,
        gana: m.ganador === (enA ? 'A' : 'B'),
        companero: mia[0] === id ? mia[1] : mia[0],
        rivales: [rival[0], rival[1]] as [string, string],
        setsF,
        setsC,
        juegosF,
        juegosC,
      }
    })
}

export function estadisticasJugador(player: Player, matches: Match[]): EstadisticasJugador {
  const res = resultadosDeJugador(player.id, matches)
  const victorias = res.filter((r) => r.gana).length
  let mejorRacha = 0
  let actual = 0
  for (const r of res) {
    actual = r.gana ? actual + 1 : 0
    mejorRacha = Math.max(mejorRacha, actual)
  }
  let rachaActual: EstadisticasJugador['rachaActual'] = { tipo: null, n: 0 }
  if (res.length) {
    const ultimo = res[res.length - 1].gana
    let n = 0
    for (let i = res.length - 1; i >= 0 && res[i].gana === ultimo; i--) n++
    rachaActual = { tipo: ultimo ? 'V' : 'D', n }
  }
  const comp = new Map<string, { p: number; v: number }>()
  const riv = new Map<string, number>()
  for (const r of res) {
    const c = comp.get(r.companero) ?? { p: 0, v: 0 }
    c.p++
    if (r.gana) c.v++
    comp.set(r.companero, c)
    for (const x of r.rivales) riv.set(x, (riv.get(x) ?? 0) + 1)
  }
  const compArr = [...comp.entries()].map(([id, c]) => ({ id, partidos: c.p, pct: c.v / c.p }))
  const habitual = [...compArr].sort((a, b) => b.partidos - a.partidos || b.pct - a.pct || a.id.localeCompare(b.id))[0]
  const mejor = compArr
    .filter((c) => c.partidos >= 2)
    .sort((a, b) => b.pct - a.pct || b.partidos - a.partidos || a.id.localeCompare(b.id))[0]
  const rivArr = [...riv.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  const suma = (k: 'setsF' | 'setsC' | 'juegosF' | 'juegosC') => res.reduce((s, r) => s + r[k], 0)
  return {
    partidos: res.length,
    victorias,
    derrotas: res.length - victorias,
    pctVictorias: res.length ? victorias / res.length : 0,
    rachaActual,
    mejorRacha,
    ultimos: res.slice(-5).map((r) => (r.gana ? 'V' : 'D')),
    companeroHabitual: habitual ? { id: habitual.id, partidos: habitual.partidos } : null,
    mejorCompanero: mejor ?? null,
    rivalFrecuente: rivArr ? { id: rivArr[0], partidos: rivArr[1] } : null,
    mvps: res.filter((r) => mvpDe(r.match) === player.id).length,
    setsGanados: suma('setsF'),
    setsPerdidos: suma('setsC'),
    juegosGanados: suma('juegosF'),
    juegosPerdidos: suma('juegosC'),
    evolucionNivel: player.historialNivel,
  }
}

export interface EstadisticasGlobales {
  totalPartidos: number
  totalJugadores: number
  nivelMedio: number
  distribucion: { etiqueta: string; min: number; max: number; cantidad: number }[]
  topNivel: { id: string; valor: number }[]
  topVictorias: { id: string; valor: number; partidos: number }[]
  masActivo: { id: string; partidos: number } | null
  mejorPareja: { ids: [string, string]; victorias: number } | null
}

export function estadisticasGlobales(todos: Player[], matches: Match[], top = 5): EstadisticasGlobales {
  const players = todos.filter(esReal)
  const fin = matches.filter(finalizado)
  const victorias = new Map<string, number>()
  const partidos = new Map<string, number>()
  const parejas = new Map<string, number>()
  for (const m of fin) {
    const ganadores = m.ganador === 'A' ? m.parejaA : m.parejaB
    for (const id of [...m.parejaA, ...m.parejaB].filter((i) => i !== ELIMINADO_ID)) partidos.set(id, (partidos.get(id) ?? 0) + 1)
    for (const id of ganadores.filter((i) => i !== ELIMINADO_ID)) victorias.set(id, (victorias.get(id) ?? 0) + 1)
    if (!ganadores.includes(ELIMINADO_ID)) {
      const key = [...ganadores].sort().join('|')
      parejas.set(key, (parejas.get(key) ?? 0) + 1)
    }
  }
  const distribucion = [1, 2, 3, 4, 5, 6].map((min) => ({
    etiqueta: `${min}–${min + 1}`,
    min,
    max: min + 1,
    // el último tramo incluye el 7.0
    cantidad: players.filter((p) => p.nivel >= min && (min === 6 ? p.nivel <= 7 : p.nivel < min + 1)).length,
  }))
  const activo = [...partidos.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  const par = [...parejas.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
  return {
    totalPartidos: fin.length,
    totalJugadores: players.length,
    nivelMedio: players.length ? players.reduce((s, p) => s + p.nivel, 0) / players.length : 0,
    distribucion,
    topNivel: [...players]
      .sort((a, b) => b.nivel - a.nivel || a.id.localeCompare(b.id))
      .slice(0, top)
      .map((p) => ({ id: p.id, valor: p.nivel })),
    topVictorias: [...victorias.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, top)
      .map(([id, valor]) => ({ id, valor, partidos: partidos.get(id) ?? 0 })),
    masActivo: activo ? { id: activo[0], partidos: activo[1] } : null,
    mejorPareja: par ? { ids: par[0].split('|') as [string, string], victorias: par[1] } : null,
  }
}
