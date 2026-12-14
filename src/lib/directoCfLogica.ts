/**
 * Directo Club Pro (Cloudflare Realtime SFU): lógica pura (sin red ni React) para poder probarla.
 * El cliente de red está en directoCf.ts; el servidor, en supabase/functions/directo y supabase/migrations/0011_directo_cf.sql.
 */
import { CUPOS_DIRECTO_CF } from './planes'

export type CodigoCf = 'sin_configurar' | 'no_autenticado' | 'no_elegible' | 'lleno' | 'cupo_mes' | 'no_activo' | 'peticion_invalida' | 'cf_error'
const CODIGOS: readonly CodigoCf[] = ['sin_configurar', 'no_autenticado', 'no_elegible', 'lleno', 'cupo_mes', 'no_activo', 'peticion_invalida', 'cf_error']

export type RespuestaFuncion = { ok: true; datos: Record<string, unknown> } | { ok: false; codigo: CodigoCf; mensaje: string }

/** Valida lo que devuelve la Edge Function `directo` (cualquier cosa rara se trata como `cf_error`). */
export function leerRespuestaFuncion(raw: unknown): RespuestaFuncion {
  if (typeof raw !== 'object' || raw === null) return { ok: false, codigo: 'cf_error', mensaje: 'Respuesta no válida' }
  const o = raw as Record<string, unknown>
  if (o.ok === true) return { ok: true, datos: o }
  const codigo = CODIGOS.find((c) => c === o.codigo) ?? 'cf_error'
  return { ok: false, codigo, mensaje: typeof o.mensaje === 'string' ? o.mensaje.slice(0, 200) : '' }
}

/** Textos para el espectador cuando no puede entrar. */
export function mensajeBloqueoCf(codigo: CodigoCf | 'red'): string | null {
  if (codigo === 'lleno') return 'Este directo está lleno'
  if (codigo === 'cupo_mes') return 'Cupo mensual del club agotado'
  return null
}

/** ¿Es un motivo por el que el espectador NO debe caer a PeerJS (el directo existe pero no cabe)? */
export const esBloqueoCf = (codigo: CodigoCf | 'red') => codigo === 'lleno' || codigo === 'cupo_mes'

/* ---------- Cupos (el servidor los aplica; esto es el espejo para mostrar y probar) ---------- */

export const SEGUNDOS_CUPO_MES = CUPOS_DIRECTO_CF.horasMes * 3600
/** Un espectador cuenta como simultáneo si su último latido tiene menos de 60 s. */
export const VENTANA_LATIDO_S = 60
/** Máximo de segundos que suma un latido (el cliente late cada 30 s). */
export const MAX_SEGUNDOS_POR_LATIDO = 60
export const LATIDO_ESPECTADOR_MS = 30_000

export type ResultadoCupo = 'ok' | 'lleno' | 'cupo_mes'

/** Decide si entra un espectador nuevo: primero el cupo mensual del club, luego el aforo del directo. */
export function evaluarCupo(activos: number, segundosMes: number): ResultadoCupo {
  if (segundosMes >= SEGUNDOS_CUPO_MES) return 'cupo_mes'
  if (activos >= CUPOS_DIRECTO_CF.espectadoresPorDirecto) return 'lleno'
  return 'ok'
}

/** Segundos que suma un latido a un espectador: el tiempo desde el anterior, con tope. */
export const segundosDeLatido = (segundosDesdeAnterior: number) =>
  Math.min(MAX_SEGUNDOS_POR_LATIDO, Math.max(0, Math.floor(segundosDesdeAnterior)))

export const esActivo = (segundosDesdeLatido: number) => segundosDesdeLatido < VENTANA_LATIDO_S

/** «12 h de 600 h» (con un decimal si hay menos de 10 h). */
export function textoUsoMes(segundos: number): string {
  const h = Math.max(0, segundos) / 3600
  const t = h < 10 ? String(Math.round(h * 10) / 10).replace('.', ',') : String(Math.round(h))
  return `${t} h de ${CUPOS_DIRECTO_CF.horasMes} h`
}

/* ---------- Modo de emisión / visión ---------- */

export type ModoDirecto = 'cf' | 'peerjs'

export interface EntornoModo {
  /** Hay servidor (Supabase) configurado. */
  servidor: boolean
  /** El usuario gestiona un club Club Pro verificado (directo_cf_elegible()). */
  elegible: boolean
  /** Hay cámara: sin vídeo no tiene sentido pasar por el SFU. */
  conVideo: boolean
  /** Partido programado con anotador/equipo remotos: esos mandos viajan por PeerJS. */
  conRoles: boolean
}

/** Cloudflare solo con servidor, club elegible, vídeo y sin mandos remotos; si no, PeerJS (P2P) como siempre. */
export const modoEmision = (e: EntornoModo): ModoDirecto => (e.servidor && e.elegible && e.conVideo && !e.conRoles ? 'cf' : 'peerjs')

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const esUuidCf = (v: unknown): v is string => typeof v === 'string' && RE_UUID.test(v)

/** El enlace de un directo Club Pro lleva `?cf=<uuid>` (detrás del hash). Devuelve el uuid o null (= PeerJS). */
export function cfDeBusqueda(busqueda: string): string | null {
  const v = new URLSearchParams(busqueda).get('cf')
  return esUuidCf(v) ? v.toLowerCase() : null
}

/** Enlace para espectadores: igual que el P2P pero con el modo. */
export const enlaceDirectoCf = (origen: string, ruta: string, idPalazo: string, cfId: string) => `${origen}${ruta}#/directo/ver/${idPalazo}?cf=${cfId}`

/** Canal de Supabase Realtime (broadcast) por el que viaja el marcador en modo Cloudflare. */
export const canalDirectoCf = (idPalazo: string) => `directo-cf:${idPalazo}`

/** El modo del espectador: con `?cf=` y servidor, Cloudflare; si no, PeerJS. */
export const modoVision = (cf: string | null, servidor: boolean): ModoDirecto => (cf && servidor ? 'cf' : 'peerjs')

/** Aviso al emisor cuando cae a PeerJS. `no_elegible` no avisa (simplemente no es Club Pro). */
export function avisoFallbackEmisor(codigo: CodigoCf | 'red'): string | null {
  if (codigo === 'no_elegible' || codigo === 'no_autenticado') return null
  if (codigo === 'sin_configurar') return 'El directo Club Pro aún no está configurado en el servidor. Emitimos con el modo normal (hasta 8 espectadores).'
  return 'No se pudo conectar con el directo Club Pro. Emitimos con el modo normal (hasta 8 espectadores).'
}

/* ---------- Calidad del emisor (control de coste) ---------- */

export const BITRATE_MAX_BPS = 1_200_000
export const ALTO_MAX = 720
export const ANCHO_MAX = 1280
export const FPS_MAX = 30

/** Espera (ms) antes del intento n de reconexión del espectador: 2 s, 4 s, 6 s… con tope 10 s. */
export const esperaReconexionMs = (intento: number) => Math.min(10_000, 2000 * Math.max(1, intento))
export const REINTENTOS_CF_MAX = 5
