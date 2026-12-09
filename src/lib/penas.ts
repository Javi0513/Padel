/**
 * Peñas (grupos habituales): lógica pura (se prueba en penas.test.ts). Sin red ni React.
 * El ranking interno se calcula con los partidos finalizados y confirmados jugados SOLO entre miembros de la peña.
 */
import type { Match } from '../data/types'

export type RolPena = 'admin' | 'miembro'
export interface MiembroPena { id: string; rol: RolPena; desde: string }
export interface Pena {
  id: string
  nombre: string
  emoji: string
  color: string
  ciudad: string
  descripcion: string
  creador: string | null
  creadaEn: string
  miembros: MiembroPena[]
}
export interface InvitacionPena {
  id: string; penaId: string; de: string; nombre: string; emoji: string; color: string; ciudad: string; miembros: number; creadaEn: string
}

export const MAX_MIEMBROS_PENA = 50
export const MAX_PENAS_POR_JUGADOR = 20
export const DIAS_CODIGO = 7
export const COLORES_PENA = ['#3B7500', '#0f7b5f', '#277da1', '#7a4cc2', '#c9184a', '#d2561c', '#b06f00', '#577590']
export const EMOJIS_PENA = ['🎾', '🏆', '🔥', '⚡', '🦁', '🐺', '🌵', '🍻', '🚀', '🎯', '🏓', '⭐']

export const esMiembro = (p: Pena, id: string) => p.miembros.some((m) => m.id === id)
export const esAdminPena = (p: Pena, id: string) => p.miembros.some((m) => m.id === id && m.rol === 'admin')
export const penasDe = (penas: Pena[], id: string) => penas.filter((p) => esMiembro(p, id))
/** Ids de las peñas a las que pertenezco. */
export const idsPenasDe = (penas: Pena[], id: string) => penasDe(penas, id).map((p) => p.id)

/** Un partido abierto «solo peña» solo lo ven los miembros; el resto de partidos son públicos. */
export const visibleParaMi = (o: { penaId?: string }, misPenas: string[]) => !o.penaId || misPenas.includes(o.penaId)

/** Quién hereda el cargo de admin cuando se va el último (el miembro más antiguo; null si no queda nadie). Igual que el trigger del servidor. */
export function siguienteAdmin(p: Pena, saliente: string): string | null {
  const resto = p.miembros.filter((m) => m.id !== saliente)
  if (resto.some((m) => m.rol === 'admin')) return null
  return [...resto].sort((a, b) => a.desde.localeCompare(b.desde) || a.id.localeCompare(b.id))[0]?.id ?? null
}

/** Miembros ordenados: admins primero y luego por nivel descendente (con `nivelDe`) y nombre estable por id. */
export function ordenarMiembros(p: Pena, nivelDe: (id: string) => number): MiembroPena[] {
  return [...p.miembros].sort((a, b) => Number(b.rol === 'admin') - Number(a.rol === 'admin') || nivelDe(b.id) - nivelDe(a.id) || a.id.localeCompare(b.id))
}

/* ---------- Validación ---------- */

export interface DatosPena { nombre: string; emoji: string; color: string; ciudad: string; descripcion: string }
export type ErroresPena = Partial<Record<keyof DatosPena, string>>
export type ResultadoPena = { ok: true; datos: DatosPena } | { ok: false; errores: ErroresPena }

/** Recorta y valida los datos de una peña (mismos límites que la tabla penas). */
export function validarPena(raw: DatosPena): ResultadoPena {
  const datos: DatosPena = {
    nombre: raw.nombre.trim().replace(/\s+/g, ' '),
    emoji: raw.emoji.trim() || '🎾',
    color: raw.color.trim() || COLORES_PENA[0],
    ciudad: raw.ciudad.trim(),
    descripcion: raw.descripcion.trim(),
  }
  const errores: ErroresPena = {}
  const n = [...datos.nombre].length
  if (n < 2) errores.nombre = 'El nombre debe tener al menos 2 caracteres.'
  else if (n > 40) errores.nombre = 'El nombre no puede pasar de 40 caracteres.'
  if ([...datos.emoji].length > 8) errores.emoji = 'El escudo es demasiado largo.'
  if (!/^#[0-9A-Fa-f]{6}$/.test(datos.color)) errores.color = 'Color no válido.'
  if ([...datos.ciudad].length > 80) errores.ciudad = 'La ciudad es demasiado larga (máximo 80).'
  if ([...datos.descripcion].length > 160) errores.descripcion = 'La descripción no puede pasar de 160 caracteres.'
  return Object.keys(errores).length ? { ok: false, errores } : { ok: true, datos }
}

/* ---------- Ranking interno ---------- */

export interface FilaRankingPena {
  id: string
  posicion: number
  partidos: number
  victorias: number
  derrotas: number
  /** Suma de los cambios de nivel de esos partidos (solo cuentan los competitivos confirmados) */
  difNivel: number
}

const DIA_MS = 86400000

/** ¿Cuenta el partido para la peña? Finalizado, no anulado/disputado/pendiente y con los cuatro jugadores miembros. */
export function cuentaParaPena(m: Match, miembros: ReadonlySet<string>): boolean {
  if (m.estado !== 'finalizado' || !m.ganador) return false
  if (m.confirmacion && m.confirmacion !== 'confirmado') return false
  const cuatro = [...m.parejaA, ...m.parejaB]
  return cuatro.length === 4 && cuatro.every((j) => miembros.has(j))
}

/** Partidos de la peña (todos los jugadores son miembros), del más reciente al más antiguo; `dias` limita la ventana (null = todos). */
export function historialPena(miembros: string[], matches: Match[], ahora: number = Date.now(), dias: number | null = null): Match[] {
  const set = new Set(miembros)
  const desde = dias === null ? -Infinity : ahora - dias * DIA_MS
  return matches
    .filter((m) => cuentaParaPena(m, set) && Date.parse(m.fecha) >= desde)
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.id.localeCompare(b.id))
}

/**
 * Ranking: más victorias primero; empate por % de victorias, luego mayor diferencia de nivel y, por último, id (estable).
 * Los miembros sin partidos aparecen al final.
 */
export function rankingPena(miembros: string[], matches: Match[], ahora: number = Date.now(), dias: number | null = null): FilaRankingPena[] {
  const filas = new Map<string, Omit<FilaRankingPena, 'posicion'>>(miembros.map((id) => [id, { id, partidos: 0, victorias: 0, derrotas: 0, difNivel: 0 }]))
  for (const m of historialPena(miembros, matches, ahora, dias)) {
    for (const [lado, pareja] of [['A', m.parejaA], ['B', m.parejaB]] as const) {
      for (const j of pareja) {
        const f = filas.get(j)
        if (!f) continue
        f.partidos++
        if (m.ganador === lado) f.victorias++
        else f.derrotas++
        f.difNivel += m.cambioNivel?.[j] ?? 0
      }
    }
  }
  const pct = (f: { victorias: number; partidos: number }) => (f.partidos ? f.victorias / f.partidos : 0)
  return [...filas.values()]
    .sort((a, b) => b.victorias - a.victorias || Number(b.partidos > 0) - Number(a.partidos > 0) || pct(b) - pct(a) || b.difNivel - a.difNivel || a.id.localeCompare(b.id))
    .map((f, i) => ({ ...f, difNivel: Math.round(f.difNivel * 100) / 100, posicion: i + 1 }))
}

/** «+0,12», «−0,05» o «0,00» (con el signo menos tipográfico). */
export const textoDifNivel = (n: number) => (n > 0 ? `+${n.toFixed(2).replace('.', ',')}` : n < 0 ? `−${Math.abs(n).toFixed(2).replace('.', ',')}` : '0,00')
