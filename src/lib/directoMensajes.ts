/**
 * Mensajes del directo entre móviles (WebRTC/PeerJS). Funciones puras.
 * Nada de lo que llega del otro extremo es de fiar: se validan tipos y longitudes
 * y se construye siempre un objeto nuevo con los campos conocidos.
 */
import type { DetallePunto, Golpe, Lado, TipoPunto } from '../data/types'
import { esGolpe, esTipoPunto } from './golpes'

export const PREFIJO_EMISION = 'palazo-'
export const MAX_NOMBRE = 60
export const MAX_PUNTOS = 500

/** Detalle de un punto por la red: el jugador va como índice 0-3 (A1, A2, B1, B2) dentro de `jugadores`. */
export interface DetalleRed {
  tipo: TipoPunto
  j: 0 | 1 | 2 | 3
  golpe: Golpe
}

export interface EstadoDirecto {
  nombreA: string
  nombreB: string
  puntoOro: boolean
  puntos: Lado[]
  /** Nombres de los 4 jugadores (A1, A2, B1, B2); opcional (solo con detalle de golpes) */
  jugadores?: string[]
  /** Detalle por punto, misma longitud que `puntos`; opcional */
  detalles?: (DetalleRed | null)[]
}

/** Convierte los detalles guardados (con ids) a los de red (con índice); descarta los de jugadores desconocidos. */
export function detallesParaRed(ids: readonly string[], detalles: readonly (DetallePunto | null)[] | undefined, n: number): (DetalleRed | null)[] | undefined {
  if (!detalles?.some((d) => d)) return undefined
  return Array.from({ length: n }, (_, i) => {
    const d = detalles[i]
    const j = d ? ids.indexOf(d.jugadorId) : -1
    return d && j >= 0 && j < 4 ? { tipo: d.tipo, j: j as 0 | 1 | 2 | 3, golpe: d.golpe } : null
  })
}

/** ¿El índice de jugador es coherente con el lado que ganó el punto? (0,1 = A; 2,3 = B) */
const coherenteRed = (d: DetalleRed, lado: Lado) => {
  const ladoJ: Lado = d.j < 2 ? 'A' : 'B'
  return d.tipo === 'ganador' ? ladoJ === lado : ladoJ !== lado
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
  const m: MensajeDirecto = { t: 'estado', nombreA: e.nombreA, nombreB: e.nombreB, puntoOro: e.puntoOro, puntos: [...e.puntos] }
  if (e.jugadores && e.detalles) {
    m.jugadores = [...e.jugadores]
    m.detalles = e.detalles.map((d) => (d ? { ...d } : null))
  }
  return m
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
  const out: MensajeDirecto = { t: 'estado', nombreA, nombreB, puntoOro: o.puntoOro, puntos }
  if (o.jugadores === undefined && o.detalles === undefined) return out
  // Detalle de golpes: ambos campos o ninguno
  if (!Array.isArray(o.jugadores) || o.jugadores.length !== 4) return null
  const jugadores: string[] = []
  for (const n of o.jugadores) {
    const l = limpiarNombre(n)
    if (l === null) return null
    jugadores.push(l)
  }
  if (!Array.isArray(o.detalles) || o.detalles.length !== puntos.length) return null
  const detalles: (DetalleRed | null)[] = []
  for (let i = 0; i < o.detalles.length; i++) {
    const raw: unknown = o.detalles[i]
    if (raw === null) { detalles.push(null); continue }
    if (typeof raw !== 'object' || Array.isArray(raw)) return null
    const r = raw as Record<string, unknown>
    if (!esTipoPunto(r.tipo) || !esGolpe(r.golpe)) return null
    if (r.j !== 0 && r.j !== 1 && r.j !== 2 && r.j !== 3) return null
    const d: DetalleRed = { tipo: r.tipo, j: r.j, golpe: r.golpe }
    if (!coherenteRed(d, puntos[i])) return null
    detalles.push(d)
  }
  return { ...out, jugadores, detalles }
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
