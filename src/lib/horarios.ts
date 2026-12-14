import type { HorarioTorneo, PartidoTorneo, Tournament } from '../data/types'
import { tieneCategorias, vistaCategoria } from './categorias'

export interface Programacion { pista: number; hora?: string; /** Turno (0 = primero): dos partidos con la misma pista y turno se solaparían */ turno?: number }

export const MAX_PISTAS_TORNEO = 16
export const DURACIONES_PARTIDO = [60, 75, 90, 120]

export function validarHorario(h: HorarioTorneo): string | null {
  if (!Number.isInteger(h.pistas) || h.pistas < 1 || h.pistas > MAX_PISTAS_TORNEO) return `Las pistas deben estar entre 1 y ${MAX_PISTAS_TORNEO}.`
  if (h.inicio !== undefined && h.inicio !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(h.inicio)) return 'Hora de inicio no válida.'
  if (!Number.isInteger(h.duracionMin) || h.duracionMin < 30 || h.duracionMin > 240) return 'La duración debe estar entre 30 y 240 minutos.'
  return null
}

export function sumarMinutos(hora: string, min: number): string {
  const [h, m] = hora.split(':').map(Number)
  const total = (h * 60 + m + min) % (24 * 60)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Reparte los partidos en pistas y turnos de forma orientativa y determinista: se llenan las pistas por turnos,
 * en orden de fase (liguilla, cuadro, consolación) y de ronda. Los byes y los partidos aún sin rivales no ocupan pista
 * hasta tener a los dos equipos, pero conservan su hueco para que las horas no se muevan.
 */
export function programarPartidos(t: Pick<Tournament, 'partidos' | 'cuadroFinal' | 'consolacion' | 'formato'>, h?: HorarioTorneo): Map<string, Programacion> {
  const res = new Map<string, Programacion>()
  if (!h || validarHorario(h)) return res
  const orden = (ps: PartidoTorneo[]) =>
    ps.filter((p) => !p.bye).sort((a, b) => Number(!!a.tercer) - Number(!!b.tercer) || a.ronda - b.ronda || (a.grupo ?? 0) - (b.grupo ?? 0) || a.posicion - b.posicion)
  const todos = [...orden(t.partidos), ...orden(t.cuadroFinal ?? []), ...orden(t.consolacion ?? [])]
  todos.forEach((p, k) => {
    const turno = Math.floor(k / h.pistas)
    res.set(p.id, { pista: (k % h.pistas) + 1, turno, ...(h.inicio ? { hora: sumarMinutos(h.inicio, turno * h.duracionMin) } : {}) })
  })
  return res
}

export const textoProgramacion = (p?: Programacion) => (p ? `Pista ${p.pista}${p.hora ? ` · ${p.hora}` : ''}` : undefined)

/** Clave de un partido de una ronda social en la programación (`<id de categoría>:<ronda>:<pista original>`). */
export const claveSocial = (idVista: string, ronda: number, pista: number) => `${idVista}:${ronda}:${pista}`

/**
 * Programación de TODO el torneo: los partidos de todas las categorías comparten las pistas del torneo (`t.horario`) y nunca se solapan
 * (cada partido ocupa un hueco distinto pista+turno). Se ordena por fase (liguilla, cuadro, consolación), ronda y categoría, de modo que las
 * categorías avanzan a la par. Las rondas de los formatos sociales también ocupan huecos (clave `claveSocial`).
 * Un jugador inscrito en varias categorías nunca juega dos partidos en el mismo turno. Sin categorías es exactamente `programarPartidos`.
 */
export function programarTorneo(t: Tournament): Map<string, Programacion> {
  if (!tieneCategorias(t)) return programarPartidos(t, t.opciones?.horario)
  const res = new Map<string, Programacion>()
  const h = t.horario
  if (!h || validarHorario(h)) return res
  interface Item { id: string; fase: number; ronda: number; cat: number; grupo: number; tercer: number; pos: number; jugadores: string[] }
  const items: Item[] = []
  ;(t.categorias ?? []).forEach((c, cat) => {
    const v = vistaCategoria(t, c.id)
    // jugadores de una pareja (por id); un lado aún «por determinar» (null) no aporta jugadores ni genera conflicto
    const jug = (id: string | null) => (id ? (c.parejas.find((x) => x.id === id)?.jugadores ?? [id]) : [])
    const add = (ps: PartidoTorneo[], fase: number) =>
      ps.filter((p) => !p.bye).forEach((p) => items.push({ id: p.id, fase, ronda: p.ronda, cat, grupo: p.grupo ?? 0, tercer: Number(!!p.tercer), pos: p.posicion, jugadores: [...jug(p.a), ...jug(p.b)] }))
    add(c.partidos, 0)
    add(c.cuadroFinal ?? [], 1)
    add(c.consolacion ?? [], 2)
    for (const r of c.rondasSociales ?? []) {
      r.partidos.forEach((p, i) => items.push({ id: claveSocial(v.id, r.numero, p.pista), fase: 0, ronda: r.numero - 1, cat, grupo: 0, tercer: 0, pos: i, jugadores: [...p.a, ...p.b] }))
    }
  })
  items.sort((a, b) => a.fase - b.fase || a.ronda - b.ronda || a.cat - b.cat || a.tercer - b.tercer || a.grupo - b.grupo || a.pos - b.pos)
  // Un partido va en el primer turno con pista libre en el que ninguno de sus jugadores (de ninguna categoría) juega ya, y nunca antes
  // que los de fases/rondas anteriores de su misma categoría. Quien descansa en una ronda social no ocupa turno. Sin conflictos coincide con el reparto lineal.
  const turnos: { pistas: number; jugadores: Set<string> }[] = []
  const suelo = new Map<number, [number, number, number][]>() // categoría → [fase, ronda, turno] ya asignados
  for (const it of items) {
    let turno = 0
    for (const [f, r, t] of suelo.get(it.cat) ?? []) if (f < it.fase || (f === it.fase && r < it.ronda)) turno = Math.max(turno, t)
    while (turnos[turno] && (turnos[turno].pistas >= h.pistas || it.jugadores.some((j) => turnos[turno].jugadores.has(j)))) turno++
    const ocupado = (turnos[turno] ??= { pistas: 0, jugadores: new Set() })
    ocupado.pistas++
    it.jugadores.forEach((j) => ocupado.jugadores.add(j))
    suelo.set(it.cat, [...(suelo.get(it.cat) ?? []), [it.fase, it.ronda, turno]])
    res.set(it.id, { pista: ocupado.pistas, turno, ...(h.inicio ? { hora: sumarMinutos(h.inicio, turno * h.duracionMin) } : {}) })
  }
  return res
}

/** Pares de partidos que comparten pista y turno (debe ser siempre vacío). */
export function solapes(prog: Map<string, Programacion>): [string, string][] {
  const vistos = new Map<string, string>()
  const res: [string, string][] = []
  for (const [id, p] of prog) {
    const k = `${p.pista}@${p.turno ?? p.hora ?? ''}`
    const otro = vistos.get(k)
    if (otro) res.push([otro, id])
    else vistos.set(k, id)
  }
  return res
}
