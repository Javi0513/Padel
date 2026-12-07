import type { HorarioTorneo, PartidoTorneo, Tournament } from '../data/types'

export interface Programacion { pista: number; hora?: string }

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
    res.set(p.id, { pista: (k % h.pistas) + 1, ...(h.inicio ? { hora: sumarMinutos(h.inicio, turno * h.duracionMin) } : {}) })
  })
  return res
}

export const textoProgramacion = (p?: Programacion) => (p ? `Pista ${p.pista}${p.hora ? ` · ${p.hora}` : ''}` : undefined)
