/**
 * Transiciones del estado de confirmación sobre el AppState (puras: reciben y devuelven estado).
 * El nivel solo se aplica en la transición a 'confirmado', una vez y con el nivel de cada jugador en ese momento
 * (igual que confirmar_partido en supabase/migrations/0003_confirmacion.sql).
 */
import type { AppState, Match, Player, SetScore, Lado } from '../data/types'
import { estadoDe, esRival, estadoInicial, necesitaConfirmacion, puedeAnular, puedeConfirmar, puedeCorregir, puedeDisputar, estaVencido, MAX_MOTIVO, participa } from './confirmacion'
import { fiabilidadJugador } from './fiabilidad'
import { actualizarNiveles } from './nivel'

/** Aplica nivel/fiabilidad/historial de los 4 jugadores del partido con su nivel actual. Devuelve también el cambio por jugador. */
export function aplicarNiveles(s: AppState, m: Match, ahora = Date.now()): { players: Player[]; cambio: Record<string, number> } {
  if (!m.ganador || m.tipo === 'amistoso') return { players: s.players, cambio: {} }
  const get = (id: string) => s.players.find((p) => p.id === id)
  const ids = [...m.parejaA, ...m.parejaB]
  // Con un jugador inexistente (cuenta borrada) no se pueden calcular los niveles de los 4.
  if (ids.some((id) => !get(id))) return { players: s.players, cambio: {} }
  const todos = s.matches.some((x) => x.id === m.id) ? s.matches.map((x) => (x.id === m.id ? m : x)) : [...s.matches, m]
  const j = (id: string) => ({ nivel: get(id)!.nivel, fiabilidad: get(id)!.fiabilidad })
  const r = actualizarNiveles([j(m.parejaA[0]), j(m.parejaA[1])], [j(m.parejaB[0]), j(m.parejaB[1])], m.ganador)
  const nuevos = new Map<string, number>([
    [m.parejaA[0], r.a[0]], [m.parejaA[1], r.a[1]], [m.parejaB[0], r.b[0]], [m.parejaB[1], r.b[1]],
  ])
  const cambio: Record<string, number> = {}
  nuevos.forEach((n, id) => { cambio[id] = Math.round((n - get(id)!.nivel) * 100) / 100 })
  const fecha = new Date(ahora).toISOString()
  const players = s.players.map((p) =>
    nuevos.has(p.id)
      ? { ...p, nivel: nuevos.get(p.id)!, fiabilidad: fiabilidadJugador(p.id, todos), historialNivel: [...p.historialNivel, { fecha, nivel: nuevos.get(p.id)! }] }
      : p,
  )
  return { players, cambio }
}

/** Marca un partido recién registrado: quién lo registró y si queda pendiente de confirmar (competitivo) o confirmado. */
export function sellarRegistro(m: Match, registrador: string, ahora = Date.now()): Match {
  return { ...m, registradoPor: registrador, confirmacion: estadoInicial(m, registrador), versionResultado: 1, pendienteDesde: new Date(ahora).toISOString() }
}

const reemplazar = (s: AppState, m: Match): AppState => ({ ...s, matches: s.matches.map((x) => (x.id === m.id ? m : x)) })

/** Pendiente/disputado -> confirmado y aplica los niveles. `por` = null: confirmación automática por plazo. */
function confirmarInterno(s: AppState, id: string, por: string | null, ahora: number): AppState {
  const m = s.matches.find((x) => x.id === id)
  if (!m || (estadoDe(m) !== 'pendiente' && estadoDe(m) !== 'disputado')) return s
  const { confirmadoPor: _c, disputaMotivo: _d, disputadoPor: _x, ...resto } = m
  // El partido se marca confirmado ANTES de calcular la fiabilidad, para que cuente él mismo.
  const conf: Match = { ...resto, confirmacion: 'confirmado', ...(por ? { confirmadoPor: por } : {}), confirmadoEn: new Date(ahora).toISOString() }
  const { players, cambio } = aplicarNiveles(reemplazar(s, conf), conf, ahora)
  return reemplazar({ ...s, players }, { ...conf, cambioNivel: cambio })
}

/** La pareja rival de quien registró confirma. Idempotente; ignora a quien no puede. */
export function confirmar(s: AppState, id: string, por: string, ahora = Date.now()): AppState {
  const m = s.matches.find((x) => x.id === id)
  if (!m || !puedeConfirmar(m, por)) return s
  return confirmarInterno(s, id, por, ahora)
}

export function disputar(s: AppState, id: string, por: string, motivo?: string): AppState {
  const m = s.matches.find((x) => x.id === id)
  if (!m || !puedeDisputar(m, por)) return s
  const texto = (motivo ?? '').trim().slice(0, MAX_MOTIVO)
  const { disputaMotivo: _d, ...resto } = m
  return reemplazar(s, { ...resto, confirmacion: 'disputado', disputadoPor: por, ...(texto ? { disputaMotivo: texto } : {}) })
}

/** Quien registró corrige el resultado: vuelve a pendiente con una versión más y 72 h nuevas. */
export function corregir(s: AppState, id: string, por: string, sets: SetScore[], ganador: Lado, ahora = Date.now()): AppState {
  const m = s.matches.find((x) => x.id === id)
  if (!m || !puedeCorregir(m, por)) return s
  const { disputaMotivo: _d, disputadoPor: _x, confirmadoPor: _c, confirmadoEn: _e, directo: _dir, ...resto } = m
  return reemplazar(s, {
    ...resto, sets, ganador, confirmacion: 'pendiente', versionResultado: (m.versionResultado ?? 1) + 1, pendienteDesde: new Date(ahora).toISOString(),
  })
}

export function anular(s: AppState, id: string, por: string): AppState {
  const m = s.matches.find((x) => x.id === id)
  if (!m || !puedeAnular(m, por)) return s
  return reemplazar(s, { ...m, confirmacion: 'anulado' })
}

/** Confirma los pendientes con más de 72 h en los que participa `por`, del más antiguo al más nuevo. Devuelve cuántos. */
export function confirmarVencidos(s: AppState, por: string, ahora = Date.now()): { estado: AppState; n: number } {
  const ids = s.matches
    .filter((m) => estaVencido(m, ahora) && participa(m, por))
    .sort((a, b) => (a.pendienteDesde ?? a.fecha).localeCompare(b.pendienteDesde ?? b.fecha))
    .map((m) => m.id)
  let estado = s
  for (const id of ids) estado = confirmarInterno(estado, id, null, ahora)
  return { estado, n: ids.length }
}

/**
 * Simulación del modo local/demo: la pareja rival «demo» confirma sola a los `esperaMs` los pendientes cuya pareja
 * rival NO incluye al usuario (a esos les toca a él). Solo se usa sin servidor.
 */
export function simularRivalesDemo(s: AppState, yo: string, ahora = Date.now(), esperaMs = 5000): AppState {
  if (!yo) return s // sin sesión no se sabe a quién le toca
  let estado = s
  for (const m of s.matches) {
    if (estadoDe(m) !== 'pendiente' || !necesitaConfirmacion(m) || esRival(m, yo) || !m.registradoPor) continue
    if (ahora - Date.parse(m.pendienteDesde ?? m.fecha) < esperaMs) continue
    const rival = m.registradoPor && (m.parejaA.includes(m.registradoPor) ? m.parejaB : m.parejaA)
    if (rival) estado = confirmarInterno(estado, m.id, rival[0], ahora)
  }
  return estado
}
