/**
 * Partido programado con enlaces creados de antemano (sin servidor, sin cuentas).
 *
 * Roles y tokens:
 *  - Familia/espectador: enlace `#/directo/ver/<peerId>`. Sin token.
 *  - Equipo: `#/directo/equipo/<peerId>/<tokenE>`. tokenE aleatorio de 160 bits.
 *  - Anotador: `#/directo/anotar/<config>`; la config (JSON compacto en base64url) lleva los datos del partido,
 *    el tokenA (160 bits, distinto de tokenE) y los HASHES SHA-256 de tokenA y tokenE.
 *
 * El host (quien emite, con el peer id fijo `palazo-<id>`) valida el token del hello comparando su hash con
 * hA/hE y concede el rol; el rol que dice el cliente solo es una petición. Como el host solo necesita los hashes,
 * el anotador puede ser host sin conocer el token de equipo (y sin poder suplantarlo).
 */
import type { Golpe, Lado, TipoPunto } from '../data/types'
import { esGolpe } from './golpes'
import {
  esIdEmision, limpiarNombre, validarMensaje, MAX_PUNTOS, RE_TOKEN,
  type DetalleRed, type EstadoDirecto, type RolConcedido, type RolDirecto,
} from './directoMensajes'

export interface ConfigPartido {
  /** Id de partido = peer id del host (palazo-xxxxxxxxxx) */
  id: string
  jugadores: [string, string, string, string]
  oro: boolean
  club?: string
  pista?: string
  /** Fecha y hora previstas (ISO) */
  fecha: string
  /** Hash SHA-256 (base64url) del token de anotador y del de equipo */
  hA: string
  hE: string
}

export interface HashesRol { hA: string; hE: string }

const RE_HASH = /^[A-Za-z0-9_-]{43}$/
const MAX_ENLACE = 4000

/* ------------------------------ base64url ------------------------------ */

export function aBase64Url(texto: string): string {
  const bytes = new TextEncoder().encode(texto)
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function deBase64Url(b64: string): string | null {
  if (!/^[A-Za-z0-9_-]*$/.test(b64) || b64.length > MAX_ENLACE) return null
  try {
    const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

function bytesABase64Url(bytes: Uint8Array): string {
  let bin = ''
  bytes.forEach((b) => { bin += String.fromCharCode(b) })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/* ------------------------------- tokens ------------------------------- */

/** Token aleatorio de 160 bits (27 caracteres base64url). `relleno` rellena bytes aleatorios (por defecto, crypto). */
export function generarToken(relleno: (b: Uint8Array<ArrayBuffer>) => void = (b) => { crypto.getRandomValues(b) }): string {
  const b = new Uint8Array(20)
  relleno(b)
  return bytesABase64Url(b)
}

export async function hashToken(token: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return bytesABase64Url(new Uint8Array(h))
}

/** Comparación en tiempo constante (mismo largo). */
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

/**
 * Rol que concede el host. El token debe corresponder EXACTAMENTE al rol pedido:
 * el de equipo no vale para anotador ni al revés. Sin token válido, «rechazado».
 */
export async function concederRol(rol: RolDirecto, token: string | undefined, h: HashesRol): Promise<RolConcedido> {
  if (rol === 'espectador') return 'espectador'
  if (!token || !RE_TOKEN.test(token)) return 'rechazado'
  const hash = await hashToken(token)
  if (rol === 'anotador') return iguales(hash, h.hA) ? 'anotador' : 'rechazado'
  return iguales(hash, h.hE) ? 'equipo' : 'rechazado'
}

/* --------------------------- config del anotador --------------------------- */

const fechaValida = (f: unknown): f is string => typeof f === 'string' && f.length <= 40 && !Number.isNaN(Date.parse(f))

/** Codifica la config + el token de anotador en el trozo base64url del enlace del anotador. */
export function codificarConfig(c: ConfigPartido, tokenA: string): string {
  const o: Record<string, unknown> = { v: 1, i: c.id, j: c.jugadores, o: c.oro ? 1 : 0, f: c.fecha, a: c.hA, e: c.hE, k: tokenA }
  if (c.club) o.c = c.club
  if (c.pista) o.p = c.pista
  return aBase64Url(JSON.stringify(o))
}

function leerConfig(o: Record<string, unknown>): ConfigPartido | null {
  if (o.v !== 1 || typeof o.i !== 'string' || !esIdEmision(o.i)) return null
  if (!Array.isArray(o.j) || o.j.length !== 4) return null
  const jugadores: string[] = []
  for (const n of o.j) {
    const l = limpiarNombre(n)
    if (l === null) return null
    jugadores.push(l)
  }
  if (o.o !== 0 && o.o !== 1) return null
  if (!fechaValida(o.f)) return null
  if (typeof o.a !== 'string' || !RE_HASH.test(o.a) || typeof o.e !== 'string' || !RE_HASH.test(o.e)) return null
  const c: ConfigPartido = { id: o.i.toLowerCase(), jugadores: jugadores as ConfigPartido['jugadores'], oro: o.o === 1, fecha: o.f, hA: o.a, hE: o.e }
  for (const [k, campo] of [['c', 'club'], ['p', 'pista']] as const) {
    if (o[k] === undefined) continue
    const l = limpiarNombre(o[k])
    if (l === null) return null
    c[campo] = l
  }
  return c
}

/** Decodifica y valida el trozo de enlace del anotador. null si no es válido. */
export function decodificarConfig(b64: string): { config: ConfigPartido; tokenA: string } | null {
  const txt = deBase64Url(b64)
  if (txt === null) return null
  let o: unknown
  try { o = JSON.parse(txt) } catch { return null }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return null
  const r = o as Record<string, unknown>
  const config = leerConfig(r)
  if (!config || typeof r.k !== 'string' || !RE_TOKEN.test(r.k)) return null
  return { config, tokenA: r.k }
}

/* -------------------------------- enlaces -------------------------------- */

export interface EnlacesPartido { familia: string; equipo: string; anotador: string }

export function enlacesPartido(origen: string, ruta: string, c: ConfigPartido, tokenA: string, tokenE: string): EnlacesPartido {
  const base = `${origen}${ruta}#/directo`
  return {
    familia: `${base}/ver/${c.id}`,
    equipo: `${base}/equipo/${c.id}/${tokenE}`,
    anotador: `${base}/anotar/${codificarConfig(c, tokenA)}`,
  }
}

/** Enlaces que un anotador puede reenviar: solo el de familia (no conoce el token de equipo, solo su hash). */
export function enlaceFamilia(origen: string, ruta: string, id: string): string {
  return `${origen}${ruta}#/directo/ver/${id}`
}

/* --------------------------- nombres de parejas --------------------------- */

export const nombresPareja = (j: readonly string[]): [string, string] => [`${j[0]} / ${j[1]}`, `${j[2]} / ${j[3]}`]

/** «Hugo / Ana»: solo nombres de pila, para botones pequeños. */
export const parejaCorta = (a: string, b: string) => `${a.split(' ')[0]} / ${b.split(' ')[0]}`

/* ------------------------------ resultado final ------------------------------ */

export interface ResultadoCodificado {
  config: Omit<ConfigPartido, 'hA' | 'hE'>
  tokenA: string
  estado: EstadoDirecto
}

const TIPO_CORTO: Record<TipoPunto, string> = { ganador: 'g', error: 'e' }

/**
 * Resultado para el organizador: si el creador no estaba conectado al terminar el partido, el resultado queda en el
 * dispositivo del anotador, que lo envía con este enlace (`#/directo/resultado/<b64>`). Lleva el tokenA para que el
 * creador compruebe (por hash) que viene de quien anotó.
 */
export function codificarResultado(c: Pick<ConfigPartido, 'id' | 'jugadores' | 'oro' | 'club' | 'pista' | 'fecha'>, tokenA: string, puntos: readonly Lado[], detalles?: readonly (DetalleRed | null)[]): string {
  const o: Record<string, unknown> = { v: 1, i: c.id, j: c.jugadores, o: c.oro ? 1 : 0, f: c.fecha, k: tokenA, x: puntos.join('') }
  if (c.club) o.c = c.club
  if (c.pista) o.p = c.pista
  if (detalles?.some((d) => d)) o.d = detalles.map((d) => (d ? [TIPO_CORTO[d.tipo], d.j, d.golpe] : 0))
  return aBase64Url(JSON.stringify(o))
}

export function decodificarResultado(b64: string): ResultadoCodificado | null {
  const txt = deBase64Url(b64)
  if (txt === null) return null
  let o: unknown
  try { o = JSON.parse(txt) } catch { return null }
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return null
  const r = o as Record<string, unknown>
  if (r.v !== 1 || typeof r.i !== 'string' || !esIdEmision(r.i) || typeof r.k !== 'string' || !RE_TOKEN.test(r.k)) return null
  if (!Array.isArray(r.j) || r.j.length !== 4 || (r.o !== 0 && r.o !== 1) || !fechaValida(r.f)) return null
  if (typeof r.x !== 'string' || r.x.length > MAX_PUNTOS || !/^[AB]*$/.test(r.x)) return null
  const config: ResultadoCodificado['config'] = { id: r.i.toLowerCase(), jugadores: r.j as ConfigPartido['jugadores'], oro: r.o === 1, fecha: r.f }
  for (const [k, campo] of [['c', 'club'], ['p', 'pista']] as const) {
    if (r[k] === undefined) continue
    config[campo] = r[k] as string
  }
  // Se valida con el mismo validador estricto que los mensajes de red (nombres, golpes, coherencia lado-detalle)
  const puntos = r.x.split('')
  let detalles: unknown[] | undefined
  if (r.d !== undefined) {
    if (!Array.isArray(r.d) || r.d.length !== puntos.length) return null
    detalles = r.d.map((d: unknown) => {
      if (d === 0) return null
      if (!Array.isArray(d) || d.length !== 3) return undefined
      const [t, j, g] = d as [unknown, unknown, unknown]
      if (t !== 'g' && t !== 'e') return undefined
      return { tipo: t === 'g' ? 'ganador' : 'error', j, golpe: esGolpe(g) ? (g as Golpe) : g }
    })
  }
  const m = validarMensaje({
    t: 'estado', nombreA: `${r.j[0]} / ${r.j[1]}`, nombreB: `${r.j[2]} / ${r.j[3]}`, puntoOro: r.o === 1, puntos, terminado: true,
    ...(detalles ? { jugadores: r.j, detalles } : {}),
  })
  if (!m || m.t !== 'estado') return null
  config.jugadores = (m.jugadores ?? (r.j as string[]).map((n) => limpiarNombre(n))) as ConfigPartido['jugadores']
  if (config.jugadores.some((n) => typeof n !== 'string' || !n)) return null
  for (const campo of ['club', 'pista'] as const) {
    if (config[campo] === undefined) continue
    const l = limpiarNombre(config[campo])
    if (l === null) return null
    config[campo] = l
  }
  const { t: _t, ...estado } = m
  void _t
  return { config, tokenA: r.k, estado }
}
