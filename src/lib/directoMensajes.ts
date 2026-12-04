/**
 * Mensajes del directo entre móviles (WebRTC/PeerJS). Funciones puras.
 * Nada de lo que llega del otro extremo es de fiar: se validan tipos y longitudes
 * y se construye siempre un objeto nuevo con los campos conocidos.
 */
import type { Lado } from '../data/types'

export const PREFIJO_EMISION = 'palazo-'
export const MAX_NOMBRE = 60
export const MAX_PUNTOS = 500

export interface EstadoDirecto {
  nombreA: string
  nombreB: string
  puntoOro: boolean
  puntos: Lado[]
}

export type MensajeDirecto = ({ t: 'estado' } & EstadoDirecto) | { t: 'fin' }

/** Quita caracteres de control y espacios sobrantes. Devuelve null si el nombre no es válido. */
export function limpiarNombre(valor: unknown): string | null {
  if (typeof valor !== 'string' || valor.length > MAX_NOMBRE * 2) return null
  // eslint-disable-next-line no-control-regex
  const n = valor.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '').trim()
  return n.length >= 1 && n.length <= MAX_NOMBRE ? n : null
}

export function crearMensajeEstado(e: EstadoDirecto): MensajeDirecto {
  return { t: 'estado', nombreA: e.nombreA, nombreB: e.nombreB, puntoOro: e.puntoOro, puntos: [...e.puntos] }
}

export const MENSAJE_FIN: MensajeDirecto = { t: 'fin' }

/** Valida un mensaje recibido. Devuelve null si es inválido (se descarta). */
export function validarMensaje(x: unknown): MensajeDirecto | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  if (o.t === 'fin') return { t: 'fin' }
  if (o.t !== 'estado') return null
  const nombreA = limpiarNombre(o.nombreA)
  const nombreB = limpiarNombre(o.nombreB)
  if (nombreA === null || nombreB === null) return null
  if (typeof o.puntoOro !== 'boolean') return null
  if (!Array.isArray(o.puntos) || o.puntos.length > MAX_PUNTOS) return null
  const puntos: Lado[] = []
  for (const p of o.puntos) {
    if (p !== 'A' && p !== 'B') return null
    puntos.push(p)
  }
  return { t: 'estado', nombreA, nombreB, puntoOro: o.puntoOro, puntos }
}

const ALFABETO = 'abcdefghijkmnpqrstuvwxyz23456789'

/** Id de emisión legible: palazo-x7k2m9. `aleatorio` devuelve enteros en [0, n). */
export function generarIdEmision(aleatorio: (n: number) => number): string {
  let s = ''
  for (let i = 0; i < 6; i++) s += ALFABETO[aleatorio(ALFABETO.length)]
  return PREFIJO_EMISION + s
}

const RE_ID = /palazo-[a-z0-9]{4,16}/i

export function esIdEmision(id: string | undefined): id is string {
  return !!id && new RegExp(`^${RE_ID.source}$`, 'i').test(id)
}

/** Extrae el código palazo-xxxx de un enlace completo o de un código pegado. */
export function extraerCodigoDirecto(texto: string): string | null {
  const m = texto.trim().match(RE_ID)
  return m ? m[0].toLowerCase() : null
}

export function enlaceDirecto(origen: string, ruta: string, id: string): string {
  return `${origen}${ruta}#/directo/ver/${id}`
}

export interface EntornoPeer {
  VITE_PEER_HOST?: string
  VITE_PEER_PORT?: string
  VITE_PEER_PATH?: string
  VITE_PEER_SECURE?: string
}

export interface ServidorPeer {
  host?: string
  port?: number
  path?: string
  secure?: boolean
}

/** Servidor de señalización: el de las variables de entorno o, si no hay, el público de PeerJS (objeto vacío). */
export function servidorDesdeEntorno(env: EntornoPeer): ServidorPeer {
  const host = env.VITE_PEER_HOST?.trim()
  if (!host) return {}
  const out: ServidorPeer = { host }
  const port = Number(env.VITE_PEER_PORT)
  if (env.VITE_PEER_PORT && Number.isInteger(port) && port > 0 && port < 65536) out.port = port
  if (env.VITE_PEER_PATH?.trim()) out.path = env.VITE_PEER_PATH.trim()
  if (env.VITE_PEER_SECURE !== undefined && env.VITE_PEER_SECURE !== '') out.secure = env.VITE_PEER_SECURE.toLowerCase() === 'true'
  return out
}
