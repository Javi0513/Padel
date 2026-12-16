/**
 * Estado compartido de lo social (amigos, invitaciones, conversaciones directas y peñas). Solo el contenedor y los hooks:
 * las acciones, el modo demo y la capa de servidor viven en social.ts. Está aparte para que chat.ts pueda leerlo sin ciclos.
 */
import { useSyncExternalStore } from 'react'
import type { DatosAmistad, InvitacionPartido, SolicitudAmistad } from '../lib/amistad'
import type { Conversacion } from '../lib/conversaciones'
import type { InvitacionPena, Pena } from '../lib/penas'
import { retosPendientesDeMi, type Reto } from '../lib/retos'
import { modoRemoto } from '../lib/supabase'
import { clave } from '../lib/entorno'

export interface EstadoSocial {
  /** null = aún sin saber (con servidor). false = la migración 0006 no está aplicada: las secciones sociales se ocultan. */
  disponible: boolean | null
  /** Ya se han cargado los datos al menos una vez */
  cargado: boolean
  amigos: string[]
  recibidas: SolicitudAmistad[]
  enviadas: SolicitudAmistad[]
  bloqueados: string[]
  invitacionesPartido: InvitacionPartido[]
  conversaciones: Conversacion[]
  penas: Pena[]
  invitacionesPena: InvitacionPena[]
  /** Retos en los que participo (v0.14, migración 0007) */
  retos: Reto[]
  /** Jugador de la sesión (para contar lo que espera mi respuesta) */
  yo: string | null
  /** null = aún sin saber (con servidor). false = la migración 0007 no está aplicada: los retos se ocultan sin errores. */
  retosDisponible: boolean | null
}

const CLAVE_OK = clave('palazo-social-ok')
const CLAVE_RETOS_OK = clave('palazo-retos-ok')

export const socialVacio = (): EstadoSocial => ({
  disponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_OK) === '1' ? true : null } catch { return null } })() : true,
  cargado: false,
  amigos: [], recibidas: [], enviadas: [], bloqueados: [], invitacionesPartido: [], conversaciones: [], penas: [], invitacionesPena: [], retos: [], yo: null,
  retosDisponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_RETOS_OK) === '1' ? true : null } catch { return null } })() : true,
})

let estado: EstadoSocial = socialVacio()
const oyentes = new Set<() => void>()

export const getSocial = () => estado
export function ponerSocial(f: (e: EstadoSocial) => EstadoSocial) {
  estado = f(estado)
  oyentes.forEach((o) => o())
}
export const suscribirSocial = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }

/** Recuerda si el servidor tiene la migración (para no parpadear al recargar). */
export function recordarDisponible(v: boolean) {
  try { if (v) localStorage.setItem(CLAVE_OK, '1'); else localStorage.removeItem(CLAVE_OK) } catch { /* sin almacenamiento */ }
}

export const useSocial = (): EstadoSocial => useSyncExternalStore(suscribirSocial, getSocial, getSocial)
/** ¿Se pueden mostrar las secciones sociales? (con servidor, solo si la migración 0006 está aplicada) */
/** ¿Se pueden mostrar los retos? (con servidor, solo si la migración 0007 está aplicada) */
export const useRetosDisponible = (): boolean => useSyncExternalStore(suscribirSocial, getSocial, getSocial).retosDisponible === true

export function recordarRetosDisponible(v: boolean) {
  try { if (v) localStorage.setItem(CLAVE_RETOS_OK, '1'); else localStorage.removeItem(CLAVE_RETOS_OK) } catch { /* sin almacenamiento */ }
}

export const useSocialDisponible = (): boolean => useSyncExternalStore(suscribirSocial, getSocial, getSocial).disponible === true

export const datosAmistad = (e: EstadoSocial): DatosAmistad => ({
  amigos: e.amigos, enviadas: e.enviadas.map((s) => s.para), recibidas: e.recibidas.map((s) => s.de), bloqueados: e.bloqueados,
})

/** Cosas sociales que esperan respuesta: solicitudes de amistad, invitaciones a partidos y a peñas, y retos recibidos. */
/** Retos recibidos que esperan mi respuesta (aceptar, hora propuesta o plaza de compañero) */
export const retosPendientesRespuesta = (e: EstadoSocial): number => (e.yo ? retosPendientesDeMi(e.retos, e.yo).length : 0)

export const totalPendientesSociales = (e: EstadoSocial): number => e.recibidas.length + e.invitacionesPartido.length + e.invitacionesPena.length + (e.retosDisponible ? retosPendientesRespuesta(e) : 0)
