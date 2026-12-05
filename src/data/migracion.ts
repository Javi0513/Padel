import { franjasDesdeTexto } from '../lib/compatibilidad'
import { fiabilidadJugador } from '../lib/fiabilidad'
import { purgar } from '../lib/papelera'
import { VERSION_ESQUEMA, type AppState, type Match } from './types'

/**
 * Convierte lo guardado en localStorage (cualquier versión anterior) al esquema actual sin perder datos.
 * v1: players, matches, abiertos, torneos, ligas.
 * v2: + version, papelera, hitos, onboarding. Además purga lo que lleve más de 24 h en la papelera.
 * v3: jugadores con `franjas` (rejilla de disponibilidad, derivada del texto, que queda como nota) y `fiabilidad` (calculada con sus partidos competitivos).
 *     Los partidos sin `tipo` se tratan como competitivos y los abiertos nuevos campos son opcionales.
 * Devuelve null si el contenido no es un estado reconocible.
 */
export function migrarEstado(raw: unknown, ahora = Date.now()): AppState | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Partial<AppState>
  if (!Array.isArray(o.players) || !Array.isArray(o.matches)) return null
  const hitos = o.hitos && typeof o.hitos === 'object' ? { ...o.hitos } : {}
  // Los datos de la demo ya existían antes de los hitos: se da por hecha la ubicación.
  if (o.players.some((p) => p.id === 'me') && !hitos.me) hitos.me = { ubicacion: true }
  const s: AppState = {
    version: VERSION_ESQUEMA,
    players: o.players.map((p) => ({
      ...p,
      disponibilidad: p.disponibilidad ?? '',
      franjas: Array.isArray(p.franjas) ? p.franjas : franjasDesdeTexto(p.disponibilidad ?? ''),
      fiabilidad: typeof p.fiabilidad === 'number' ? p.fiabilidad : fiabilidadJugador(p.id, o.matches as Match[]),
    })),
    matches: o.matches,
    abiertos: Array.isArray(o.abiertos) ? o.abiertos : [],
    torneos: Array.isArray(o.torneos) ? o.torneos : [],
    ligas: Array.isArray(o.ligas) ? o.ligas : [],
    papelera: Array.isArray(o.papelera) ? o.papelera : [],
    hitos,
    onboarding: o.onboarding && typeof o.onboarding === 'object' ? o.onboarding : {},
  }
  return purgar(s, ahora)
}
