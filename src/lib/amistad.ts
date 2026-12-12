import { mensajeLimite } from './planes'
/**
 * Amigos: lógica pura (se prueba en amistad.test.ts). Sin red ni React.
 * La relación entre dos jugadores se deduce de las listas que ve el cliente (amigos, solicitudes, bloqueos).
 */
import type { Match, Player } from '../data/types'
import { esReal } from '../data/types'

export interface SolicitudAmistad { id: string; de: string; para: string; creadaEn: string }
export interface InvitacionPartido { id: string; partidoId: string; de: string; para: string; creadaEn: string }

export interface DatosAmistad {
  amigos: string[]
  /** Solicitudes que he enviado y esperan respuesta */
  enviadas: string[]
  /** Solicitudes que me han enviado */
  recibidas: string[]
  /** Jugadores que he bloqueado (el cliente nunca sabe si le han bloqueado a él) */
  bloqueados: string[]
}

/** yo: soy yo · amigos · enviada: espero su respuesta · recibida: me la envió él · bloqueado: lo he bloqueado · ninguna. */
export type EstadoRelacion = 'yo' | 'amigos' | 'enviada' | 'recibida' | 'bloqueado' | 'ninguna'

export function estadoRelacion(yo: string, otro: string, d: DatosAmistad): EstadoRelacion {
  if (yo === otro) return 'yo'
  if (d.bloqueados.includes(otro)) return 'bloqueado'
  if (d.amigos.includes(otro)) return 'amigos'
  if (d.recibidas.includes(otro)) return 'recibida'
  if (d.enviadas.includes(otro)) return 'enviada'
  return 'ninguna'
}

/** ¿Se puede enviar una solicitud de amistad en este estado? */
export const puedeSolicitar = (e: EstadoRelacion) => e === 'ninguna'
/** Con una solicitud recibida, pedir amistad la acepta directamente. */
export const puedeAceptar = (e: EstadoRelacion) => e === 'recibida'
/** Solo se escribe, invita o ve actividad de amigos. */
export const puedeEscribir = (e: EstadoRelacion) => e === 'amigos'

export const ETIQUETA_RELACION: Record<EstadoRelacion, string> = {
  yo: 'Tú', amigos: 'Amigos', enviada: 'Solicitud enviada', recibida: 'Te ha enviado una solicitud', bloqueado: 'Bloqueado', ninguna: '',
}

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Busca jugadores por nombre (sin acentos ni mayúsculas, todas las palabras deben aparecer). Excluye al propio usuario y al fantasma. */
export function buscarJugadores(players: Player[], texto: string, yo: string, max = 30): Player[] {
  const palabras = sinAcentos(texto).split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return []
  return players
    .filter((p) => esReal(p) && p.id !== yo)
    .filter((p) => { const n = sinAcentos(p.nombre); return palabras.every((w) => n.includes(w)) })
    .sort((a, b) => {
      const na = sinAcentos(a.nombre), nb = sinAcentos(b.nombre)
      return Number(nb.startsWith(palabras[0])) - Number(na.startsWith(palabras[0])) || na.localeCompare(nb)
    })
    .slice(0, max)
}

/** Fecha (ISO) del último partido finalizado de un jugador, o null. */
export function ultimaActividad(jugador: string, matches: Match[]): string | null {
  let ultima: string | null = null
  for (const m of matches) {
    if (m.estado !== 'finalizado') continue
    if (!m.parejaA.includes(jugador) && !m.parejaB.includes(jugador)) continue
    if (ultima === null || m.fecha > ultima) ultima = m.fecha
  }
  return ultima
}

/** «Jugó hoy», «Jugó ayer», «Jugó hace 3 días», «Jugó hace 2 semanas», «Jugó hace 5 meses» o «Sin partidos aún». */
export function textoUltimaActividad(iso: string | null, ahora: number = Date.now()): string {
  if (!iso) return 'Sin partidos aún'
  const dias = Math.floor((ahora - Date.parse(iso)) / 86400000)
  if (dias <= 0) return 'Jugó hoy'
  if (dias === 1) return 'Jugó ayer'
  if (dias < 14) return `Jugó hace ${dias} días`
  if (dias < 60) return `Jugó hace ${Math.floor(dias / 7)} semanas`
  return `Jugó hace ${Math.floor(dias / 30)} meses`
}

/** Amigos ordenados: primero los activos recientemente, luego por nombre. */
export function ordenarAmigos(amigos: Player[], matches: Match[]): Player[] {
  const act = new Map(amigos.map((p) => [p.id, ultimaActividad(p.id, matches) ?? '']))
  return [...amigos].sort((a, b) => (act.get(b.id) ?? '').localeCompare(act.get(a.id) ?? '') || a.nombre.localeCompare(b.nombre, 'es'))
}

/** Amigos que se pueden invitar a un partido: los que no juegan ya ni tienen una invitación pendiente. */
export function invitables(amigos: string[], jugadores: string[], pendientes: string[]): string[] {
  return amigos.filter((a) => !jugadores.includes(a) && !pendientes.includes(a))
}

/** Traduce los errores del servidor (0006) a mensajes claros. */
export function traducirErrorSocial(e: unknown): string {
  const o = (typeof e === 'object' && e !== null ? e : { message: String(e) }) as { code?: string | number; message?: string }
  const msg = o.message ?? ''
  const code = String(o.code ?? '')
  const tabla: [RegExp, string][] = [
    [/plan_limite_penas/, mensajeLimite('penas').texto],
    [/plan_limite_retos/, mensajeLimite('retos').texto],
    [/no_permitido/, 'No se puede hacer esto con este jugador.'],
    [/demasiadas_solicitudes/, 'Tienes demasiadas solicitudes pendientes.'],
    [/jugador_invalido/, 'Ese jugador no existe.'],
    [/partido_completo/, 'El partido ya está completo.'],
    [/partido_pasado|partido_inexistente/, 'Ese partido ya no está disponible.'],
    [/no_miembro/, 'Solo los miembros de la peña pueden jugar este partido.'],
    [/invitacion_inexistente/, 'Esa invitación ya no existe.'],
    [/pena_llena/, 'La peña ya tiene el máximo de 50 miembros.'],
    [/demasiadas_penas/, 'Ya perteneces al máximo de 20 peñas.'],
    [/pena_nombre_invalido/, 'El nombre de la peña debe tener entre 2 y 40 caracteres.'],
    [/codigo_invalido/, 'El código no es válido o ha caducado.'],
    [/reto_inexistente/, 'Ese reto ya no admite esta acción.'],
    [/reto_caducado/, 'Ese reto ha caducado.'],
    [/reto_duplicado/, 'Ya tienes un reto pendiente con este jugador.'],
    [/demasiados_retos/, 'Tienes demasiados retos pendientes.'],
    [/fecha_pasada/, 'La fecha debe ser futura.'],
    [/mensaje_largo/, 'El mensaje admite como máximo 140 caracteres.'],
    [/revancha_invalida/, 'No se puede pedir esa revancha.'],
    [/plaza_ocupada/, 'Esa plaza ya está ocupada.'],
    [/partido_no_coincide|reto_ya_enlazado/, 'Ese partido no corresponde al reto.'],
    [/sin_permiso/, 'No tienes permiso para hacer esto.'],
  ]
  for (const [re, texto] of tabla) if (re.test(msg)) return texto
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) return 'No tienes permiso para hacer esto.'
  if (/failed to fetch|network|timeout/i.test(msg)) return 'Sin conexión. Inténtalo de nuevo cuando tengas red.'
  return 'No se pudo completar la acción. Inténtalo de nuevo.'
}
