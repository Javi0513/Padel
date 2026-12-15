/**
 * Mensajes del directo entre móviles (WebRTC/PeerJS). Funciones puras.
 * Nada de lo que llega del otro extremo es de fiar: se validan tipos y longitudes
 * y se construye siempre un objeto nuevo con los campos conocidos.
 */
import type { DetallePunto, Golpe, Lado, TipoPunto } from '../data/types'
import { esGolpe, esTipoPunto } from './golpes'
import { validarMensajePatro, type MensajePatro } from './patrocinadores'

export const PREFIJO_EMISION = 'palazo-'
export const MAX_NOMBRE = 60
export const MAX_PUNTOS = 500

/** Detalle de un punto por la red: el jugador va como índice 0-3 (A1, A2, B1, B2) dentro de `jugadores`. */
export interface DetalleRed {
  tipo: TipoPunto
  j: 0 | 1 | 2 | 3
  golpe: Golpe
}

/** Versión máxima del contador de estado (entero); evita valores absurdos de un cliente hostil. */
export const MAX_VERSION = 1_000_000_000
export const MAX_REC_MS = 24 * 60 * 60 * 1000

export interface EstadoDirecto {
  /** Contador de versión del marcador (cada cambio lo incrementa); opcional por compatibilidad */
  v?: number
  /** El partido está terminado (resultado final) */
  terminado?: boolean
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
export const coherenteRed = (d: DetalleRed, lado: Lado) => {
  const ladoJ: Lado = d.j < 2 ? 'A' : 'B'
  return d.tipo === 'ganador' ? ladoJ === lado : ladoJ !== lado
}

/** Rol de un cliente del directo. Lo concede SIEMPRE el host al validar el token del hello; nunca se confía en el cliente. */
export type RolDirecto = 'espectador' | 'equipo' | 'anotador'
export type RolConcedido = RolDirecto | 'rechazado'
export type AccionRec = 'grabar' | 'pausar' | 'reanudar' | 'parar' | 'guardar' | 'jugada'
export type EstadoRec = 'inactivo' | 'grabando' | 'pausado'

/** Órdenes que un anotador remoto («mando») envía al host. */
export type OrdenDirecto =
  | { o: 'punto'; lado: Lado; detalle?: DetalleRed | null }
  | { o: 'deshacer' }
  | { o: 'terminar' }
  | { o: 'rec'; a: AccionRec }

export type MensajeDirecto =
  | ({ t: 'estado' } & EstadoDirecto)
  | { t: 'fin' }
  /** Host -> espectadores: logos de patrocinadores (se manda al entrar y cuando cambian, no con cada punto) */
  | MensajePatro
  /** Cliente -> host: rol que pide y, para equipo/anotador, el token del enlace */
  | { t: 'hello'; rol: RolDirecto; token?: string }
  /** Host -> cliente: rol concedido (o rechazado) */
  | { t: 'rol'; rol: RolConcedido }
  /** Mando -> host (solo con rol anotador) */
  | { t: 'orden'; orden: OrdenDirecto }
  /** Host -> anotadores: estado de la grabación del host */
  | { t: 'rec'; estado: EstadoRec; ms: number }

export const ACCIONES_REC: readonly AccionRec[] = ['grabar', 'pausar', 'reanudar', 'parar', 'guardar', 'jugada']
export const RE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/

/** Quita caracteres de control y espacios sobrantes. Devuelve null si el nombre no es válido. */
export function limpiarNombre(valor: unknown): string | null {
  if (typeof valor !== 'string' || valor.length > MAX_NOMBRE * 2) return null
  // eslint-disable-next-line no-control-regex
  const n = valor.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '').trim()
  return n.length >= 1 && n.length <= MAX_NOMBRE ? n : null
}

export function crearMensajeEstado(e: EstadoDirecto): MensajeDirecto {
  const m: MensajeDirecto = { t: 'estado', nombreA: e.nombreA, nombreB: e.nombreB, puntoOro: e.puntoOro, puntos: [...e.puntos] }
  if (e.v !== undefined) m.v = e.v
  if (e.terminado !== undefined) m.terminado = e.terminado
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
  if (o.t === 'patro') return validarMensajePatro(o)
  if (o.t === 'hello') {
    if (o.rol !== 'espectador' && o.rol !== 'equipo' && o.rol !== 'anotador') return null
    if (o.token === undefined) return { t: 'hello', rol: o.rol }
    // El espectador no lleva token; los otros roles, sí y con formato estricto
    if (o.rol === 'espectador' || typeof o.token !== 'string' || !RE_TOKEN.test(o.token)) return null
    return { t: 'hello', rol: o.rol, token: o.token }
  }
  if (o.t === 'rol') {
    return o.rol === 'espectador' || o.rol === 'equipo' || o.rol === 'anotador' || o.rol === 'rechazado' ? { t: 'rol', rol: o.rol } : null
  }
  if (o.t === 'orden') {
    const orden = validarOrden(o.orden)
    return orden ? { t: 'orden', orden } : null
  }
  if (o.t === 'rec') {
    if (o.estado !== 'inactivo' && o.estado !== 'grabando' && o.estado !== 'pausado') return null
    if (typeof o.ms !== 'number' || !Number.isInteger(o.ms) || o.ms < 0 || o.ms > MAX_REC_MS) return null
    return { t: 'rec', estado: o.estado, ms: o.ms }
  }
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
  if (o.v !== undefined) {
    if (typeof o.v !== 'number' || !Number.isInteger(o.v) || o.v < 0 || o.v > MAX_VERSION) return null
    out.v = o.v
  }
  if (o.terminado !== undefined) {
    if (typeof o.terminado !== 'boolean') return null
    out.terminado = o.terminado
  }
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
    const d = leerDetalle(o.detalles[i], puntos[i])
    if (d === undefined) return null
    detalles.push(d)
  }
  return { ...out, jugadores, detalles }
}

/** Lee un detalle de red: null = sin detalle, undefined = inválido (o incoherente con el lado que ganó el punto). */
function leerDetalle(raw: unknown, lado: Lado): DetalleRed | null | undefined {
  if (raw === null) return null
  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  if (!esTipoPunto(r.tipo) || !esGolpe(r.golpe)) return undefined
  if (r.j !== 0 && r.j !== 1 && r.j !== 2 && r.j !== 3) return undefined
  const d: DetalleRed = { tipo: r.tipo, j: r.j, golpe: r.golpe }
  return coherenteRed(d, lado) ? d : undefined
}

function validarOrden(raw: unknown): OrdenDirecto | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  switch (r.o) {
    case 'deshacer': return { o: 'deshacer' }
    case 'terminar': return { o: 'terminar' }
    case 'rec':
      return typeof r.a === 'string' && (ACCIONES_REC as readonly string[]).includes(r.a) ? { o: 'rec', a: r.a as AccionRec } : null
    case 'punto': {
      if (r.lado !== 'A' && r.lado !== 'B') return null
      if (r.detalle === undefined || r.detalle === null) return { o: 'punto', lado: r.lado }
      const d = leerDetalle(r.detalle, r.lado)
      return d ? { o: 'punto', lado: r.lado, detalle: d } : null
    }
    default: return null
  }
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

/** Id de partido programado: palazo- + 10 caracteres (el peer id fijo del host). */
export function generarIdPartido(aleatorio: (n: number) => number): string {
  let s = ''
  for (let i = 0; i < 10; i++) s += ALFABETO[aleatorio(ALFABETO.length)]
  return PREFIJO_EMISION + s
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
