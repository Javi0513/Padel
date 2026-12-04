import { actualizarNiveles, nivelPareja } from '../lib/nivel'
import { generarParejas } from '../lib/emparejamiento'
import { reproducir, setsFinales, sumarPunto } from '../lib/puntuacion'
import {
  campeon, generarEliminatoria, generarPartidosLiguilla, registrarResultadoCuadro,
} from '../lib/torneo'
import { setState } from './store'
import { idActual } from './authStore'
import {
  type AppState, type FormatoTorneo, type Lado, type Match, type OpenMatch, type Pareja, type Player, type SetScore, type Tournament,
} from './types'

export const uid = (prefijo: string) => `${prefijo}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

export function actualizarPerfil(patch: Partial<Player>) {
  setState((s) => ({ ...s, players: s.players.map((p) => (p.id === idActual() ? { ...p, ...patch } : p)) }))
}

/* ---------- Partidos abiertos ---------- */

export function apuntarse(id: string) {
  const ME_ID = idActual()
  setState((s) => ({
    ...s,
    abiertos: s.abiertos.map((o) =>
      o.id === id && o.jugadores.length < 4 && !o.jugadores.includes(ME_ID) ? { ...o, jugadores: [...o.jugadores, ME_ID] } : o,
    ),
  }))
}

export function desapuntarse(id: string) {
  const ME_ID = idActual()
  setState((s) => ({
    ...s,
    abiertos: s.abiertos
      .map((o) => (o.id === id ? { ...o, jugadores: o.jugadores.filter((j) => j !== ME_ID) } : o))
      .filter((o) => o.jugadores.length > 0),
  }))
}

export function crearAbierto(datos: Omit<OpenMatch, 'id' | 'creador' | 'jugadores'>) {
  const ME_ID = idActual()
  setState((s) => ({ ...s, abiertos: [{ ...datos, id: uid('o'), creador: ME_ID, jugadores: [ME_ID] }, ...s.abiertos] }))
}

/* ---------- Partidos y niveles ---------- */

function aplicarNiveles(s: AppState, m: Match): Player[] {
  if (!m.ganador) return s.players
  const fin = s.matches.filter((x) => x.estado === 'finalizado')
  const cuenta = (id: string) => fin.filter((x) => x.parejaA.includes(id) || x.parejaB.includes(id)).length
  const get = (id: string) => s.players.find((p) => p.id === id)!
  const j = (id: string) => ({ nivel: get(id).nivel, partidos: cuenta(id) })
  const r = actualizarNiveles([j(m.parejaA[0]), j(m.parejaA[1])], [j(m.parejaB[0]), j(m.parejaB[1])], m.ganador)
  const nuevos = new Map<string, number>([
    [m.parejaA[0], r.a[0]], [m.parejaA[1], r.a[1]], [m.parejaB[0], r.b[0]], [m.parejaB[1], r.b[1]],
  ])
  return s.players.map((p) =>
    nuevos.has(p.id)
      ? { ...p, nivel: nuevos.get(p.id)!, historialNivel: [...p.historialNivel, { fecha: m.fecha, nivel: nuevos.get(p.id)! }] }
      : p,
  )
}

/** Guarda un partido finalizado y actualiza niveles. */
export function registrarPartido(datos: Omit<Match, 'id' | 'estado'>, conNiveles = true): Match {
  const match: Match = { ...datos, id: uid('m'), estado: 'finalizado' }
  setState((s) => {
    const conMatch = { ...s, matches: [...s.matches, match] }
    return conNiveles ? { ...conMatch, players: aplicarNiveles(s, match) } : conMatch
  })
  return match
}

/* ---------- Directo ---------- */

export function crearDirecto(parejaA: [string, string], parejaB: [string, string], puntoOro: boolean, club?: string): Match {
  const m: Match = {
    id: uid('d'), fecha: new Date().toISOString(), parejaA, parejaB, sets: [], ganador: null, estado: 'en_directo',
    club, directo: { puntoOro, puntos: [] },
  }
  setState((s) => ({ ...s, matches: [m, ...s.matches] }))
  return m
}

function conPunto(m: Match, lado: Lado): Match {
  if (!m.directo || m.estado !== 'en_directo') return m
  const e = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
  if (e.ganador) return m
  const nuevo = sumarPunto(e, lado)
  const base = { ...m, directo: { ...m.directo, puntos: nuevo.historial } }
  if (!nuevo.ganador) return base
  return { ...base, sets: setsFinales(nuevo), ganador: nuevo.ganador }
}

export function sumarPuntoDirecto(id: string, lado: Lado) {
  setState((s) => ({ ...s, matches: s.matches.map((m) => (m.id === id ? conPunto(m, lado) : m)) }))
}

export function deshacerPuntoDirecto(id: string) {
  setState((s) => ({
    ...s,
    matches: s.matches.map((m) =>
      m.id === id && m.directo && m.estado === 'en_directo'
        ? { ...m, ganador: null, sets: [], directo: { ...m.directo, puntos: m.directo.puntos.slice(0, -1) } }
        : m,
    ),
  }))
}

/** Cierra un partido en directo (terminado o abandonado), lo guarda y actualiza niveles si hay ganador. */
export function finalizarDirecto(id: string) {
  setState((s) => {
    const m = s.matches.find((x) => x.id === id)
    if (!m || !m.directo || m.estado !== 'en_directo') return s
    const e = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
    const fin: Match = { ...m, estado: 'finalizado', sets: setsFinales(e), ganador: e.ganador }
    const matches = s.matches.map((x) => (x.id === id ? fin : x))
    const base = { ...s, matches }
    return fin.ganador && !m.directo.simulado ? { ...base, players: aplicarNiveles({ ...s, matches }, fin) } : base
  })
}

export function eliminarDirecto(id: string) {
  setState((s) => ({ ...s, matches: s.matches.filter((m) => m.id !== id) }))
}

/** Avanza un punto en cada partido simulado en directo; cierra los que terminan. */
export function avanzarSimulados() {
  setState((s) => {
    if (!s.matches.some((m) => m.estado === 'en_directo' && m.directo?.simulado)) return s
    const matches = s.matches.map((m) => {
      if (m.estado !== 'en_directo' || !m.directo?.simulado) return m
      const mov = conPunto(m, Math.random() < 0.5 ? 'A' : 'B')
      return mov.ganador ? { ...mov, estado: 'finalizado' as const } : mov
    })
    return { ...s, matches }
  })
}

/* ---------- Torneos ---------- */

export function crearTorneo(datos: { nombre: string; formato: FormatoTorneo; fecha: string; club: string; nivelMin: number; nivelMax: number }) {
  const t: Tournament = { ...datos, id: uid('t'), estado: 'inscripcion', parejas: [], sueltos: [], partidos: [] }
  setState((s) => ({ ...s, torneos: [t, ...s.torneos] }))
  return t
}

const actualizarTorneo = (id: string, fn: (t: Tournament, s: AppState) => Tournament) =>
  setState((s) => ({ ...s, torneos: s.torneos.map((t) => (t.id === id ? fn(t, s) : t)) }))

export function inscribirPareja(torneoId: string, companeroId: string) {
  const ME_ID = idActual()
  actualizarTorneo(torneoId, (t, s) => {
    const lv = (id: string) => s.players.find((p) => p.id === id)!.nivel
    const p: Pareja = { id: `t-${ME_ID}-${companeroId}`, jugadores: [ME_ID, companeroId], nivel: nivelPareja(lv(ME_ID), lv(companeroId)) }
    return { ...t, parejas: [...t.parejas, p], sueltos: t.sueltos.filter((x) => x !== companeroId && x !== ME_ID) }
  })
}

export function inscribirSuelto(torneoId: string) {
  const ME_ID = idActual()
  actualizarTorneo(torneoId, (t) => (t.sueltos.includes(ME_ID) ? t : { ...t, sueltos: [...t.sueltos, ME_ID] }))
}

export function cancelarInscripcion(torneoId: string) {
  const ME_ID = idActual()
  actualizarTorneo(torneoId, (t) => ({
    ...t,
    sueltos: t.sueltos.filter((x) => x !== ME_ID),
    parejas: t.parejas.filter((p) => !p.jugadores.includes(ME_ID)),
  }))
}

/** Empareja a los sueltos y genera el cuadro/calendario. */
export function iniciarTorneo(torneoId: string) {
  actualizarTorneo(torneoId, (t, s) => {
    if (t.estado !== 'inscripcion') return t
    const jugadores = t.sueltos.map((id) => s.players.find((p) => p.id === id)!).filter(Boolean)
    const { parejas: nuevas, sobrante } = generarParejas(jugadores)
    const parejas: Pareja[] = [
      ...t.parejas,
      ...nuevas.map(([a, b]) => ({ id: `t-${a.id}-${b.id}`, jugadores: [a.id, b.id] as [string, string], nivel: nivelPareja(a.nivel, b.nivel) })),
    ]
    if (parejas.length < 2) return t
    const partidos = t.formato === 'eliminatoria' ? generarEliminatoria(parejas, t.id) : generarPartidosLiguilla(parejas, t.id)
    return { ...t, parejas, sueltos: sobrante ? [sobrante.id] : [], partidos, estado: 'en_curso' }
  })
}

export function registrarResultadoTorneo(torneoId: string, partidoId: string, sets: SetScore[]) {
  actualizarTorneo(torneoId, (t) => {
    if (t.formato === 'eliminatoria') {
      const partidos = registrarResultadoCuadro(t.partidos, partidoId, sets)
      return { ...t, partidos, estado: campeon(partidos) ? 'finalizado' : 'en_curso' }
    }
    const partidos = t.partidos.map((p) => {
      if (p.id !== partidoId) return p
      let a = 0
      let b = 0
      sets.forEach(([x, y]) => (x > y ? a++ : y > x && b++))
      return { ...p, sets, ganador: a === b ? null : a > b ? ('A' as const) : ('B' as const) }
    })
    return { ...t, partidos, estado: partidos.every((p) => p.ganador) ? 'finalizado' : 'en_curso' }
  })
}
