/**
 * Estado compartido de lo social (amigos, invitaciones, conversaciones directas y peñas). Solo el contenedor y los hooks:
 * las acciones, el modo demo y la capa de servidor viven en social.ts. Está aparte para que chat.ts pueda leerlo sin ciclos.
 */
import { useSyncExternalStore } from 'react'
import type { DatosAmistad, InvitacionPartido, SolicitudAmistad } from '../lib/amistad'
import type { Conversacion } from '../lib/conversaciones'
import type { InvitacionPena, Pena } from '../lib/penas'
import { modoRemoto } from '../lib/supabase'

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
}

const CLAVE_OK = 'palazo-social-ok'

export const socialVacio = (): EstadoSocial => ({
  disponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_OK) === '1' ? true : null } catch { return null } })() : true,
  cargado: false,
  amigos: [], recibidas: [], enviadas: [], bloqueados: [], invitacionesPartido: [], conversaciones: [], penas: [], invitacionesPena: [],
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
export const useSocialDisponible = (): boolean => useSyncExternalStore(suscribirSocial, getSocial, getSocial).disponible === true

export const datosAmistad = (e: EstadoSocial): DatosAmistad => ({
  amigos: e.amigos, enviadas: e.enviadas.map((s) => s.para), recibidas: e.recibidas.map((s) => s.de), bloqueados: e.bloqueados,
})

/** Cosas sociales que esperan respuesta: solicitudes de amistad, invitaciones a partidos y a peñas. */
export const totalPendientesSociales = (e: EstadoSocial): number => e.recibidas.length + e.invitacionesPartido.length + e.invitacionesPena.length
