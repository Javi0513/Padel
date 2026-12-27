/**
 * Avisos push (Web Push con VAPID). La parte pura (soporte, conversión de la clave, errores, preferencias) se prueba en
 * push.test.ts; el resto habla con el navegador y con Supabase. Sin Supabase (modo local/demo) los avisos se simulan.
 * Si el servidor aún no tiene la función `push` o las tablas de 0004, todo queda «no disponible» sin errores.
 */
import { modoRemoto, supabase } from './supabase'
import { clave } from './entorno'

/* ---------- Lógica pura ---------- */

export interface PreferenciasAvisos {
  confirmaciones: boolean
  partidos: boolean
  torneos: boolean
  /** Mensajes del chat (migración 0005) */
  mensajes: boolean
  /** Amigos y peñas (migración 0006) */
  amigos: boolean
  /** Retos y logros (migración 0007) */
  retos_logros: boolean
  /** Mis clubes: partidos y torneos nuevos en clubes que sigo (migración 0008) */
  clubes: boolean
  /** Avisos de mi coach: clases, ejercicios, comentarios, solicitudes (migración 0015) */
  coach: boolean
  /** Reservas de pista: cancelaciones, pagos marcados y reservas nuevas de tu club (migración 0018) */
  reservas: boolean
}
export const PREFERENCIAS_POR_DEFECTO: PreferenciasAvisos = { confirmaciones: true, partidos: true, torneos: true, mensajes: true, amigos: true, retos_logros: true, clubes: true, coach: true, reservas: true }

/** Normaliza una fila de la base de datos (o nada): lo que falta o no es booleano queda activado. */
export function normalizarPreferencias(raw: unknown): PreferenciasAvisos {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const b = (k: keyof PreferenciasAvisos) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : true)
  return { confirmaciones: b('confirmaciones'), partidos: b('partidos'), torneos: b('torneos'), mensajes: b('mensajes'), amigos: b('amigos'), retos_logros: b('retos_logros'), clubes: b('clubes'), coach: b('coach'), reservas: b('reservas') }
}

export interface EntornoPush {
  secure: boolean
  tienePushManager: boolean
  tieneNotification: boolean
  tieneServiceWorker: boolean
  userAgent: string
  platform: string
  maxTouchPoints: number
  standalone: boolean
}

export const esIOS = (e: Pick<EntornoPush, 'userAgent' | 'platform' | 'maxTouchPoints'>) =>
  /iPhone|iPad|iPod/i.test(e.userAgent) || (e.platform === 'MacIntel' && e.maxTouchPoints > 1)

export type SoporteAvisos = 'ok' | 'ios-sin-instalar' | 'no-soportado'

/** En iPhone/iPad el push solo existe con la app añadida a la pantalla de inicio (iOS 16.4+). */
export function evaluarSoporte(e: EntornoPush): SoporteAvisos {
  if (esIOS(e) && !e.standalone) return 'ios-sin-instalar'
  if (!e.secure || !e.tienePushManager || !e.tieneNotification || !e.tieneServiceWorker) return 'no-soportado'
  return 'ok'
}

/** Convierte la clave pública VAPID (base64url) en los bytes que pide `applicationServerKey`. */
export function base64UrlAUint8Array(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')
  const bin = atob(b64)
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** ¿El error significa «esto aún no está desplegado en el servidor»? (función o tablas inexistentes, 404…) */
export function esErrorNoDisponible(e: unknown): boolean {
  if (typeof e !== 'object' || e === null) return false
  const o = e as { code?: string | number; status?: number; message?: string }
  const code = String(o.code ?? '')
  if (o.status === 404 || code === '404') return true
  if (code === '42P01' || code === '42883' || /^PGRST(202|205)$/.test(code)) return true
  return /schema cache|does not exist|could not find the (table|function)/i.test(o.message ?? '')
}

export const urlFuncionPush = (base: string | undefined) => (base ? `${base.replace(/\/+$/, '')}/functions/v1/push` : null)

/* ---------- Entorno del navegador ---------- */

export function entornoActual(): EntornoPush {
  const w = typeof window === 'undefined' ? undefined : window
  const n = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { standalone?: boolean })
  return {
    secure: !!w?.isSecureContext,
    tienePushManager: !!w && 'PushManager' in w,
    tieneNotification: !!w && 'Notification' in w,
    tieneServiceWorker: !!n && 'serviceWorker' in n,
    userAgent: n?.userAgent ?? '',
    platform: n?.platform ?? '',
    maxTouchPoints: n?.maxTouchPoints ?? 0,
    standalone: !!w?.matchMedia?.('(display-mode: standalone)').matches || n?.standalone === true,
  }
}

export const soporteActual = () => evaluarSoporte(entornoActual())
export const esIOSActual = () => esIOS(entornoActual())

/* ---------- Modo demo (sin servidor): todo simulado en localStorage ---------- */

const CLAVE_DEMO = clave('palazo-avisos-demo')
interface EstadoDemo { activo: boolean; prefs: PreferenciasAvisos }

function leerDemo(): EstadoDemo {
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? '{}') as { activo?: unknown; prefs?: unknown }
    return { activo: raw.activo === true, prefs: normalizarPreferencias(raw.prefs) }
  } catch {
    return { activo: false, prefs: { ...PREFERENCIAS_POR_DEFECTO } }
  }
}
const guardarDemo = (d: EstadoDemo) => { try { localStorage.setItem(CLAVE_DEMO, JSON.stringify(d)) } catch { /* sin almacenamiento */ } }

/** Notificación local de ejemplo (solo demo y solo si el navegador ya dio permiso). */
async function notificacionDeEjemplo() {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const reg = await navigator.serviceWorker?.getRegistration()
    await reg?.showNotification('Palazo', { body: 'Avisos activados: así verás cuando te pidan confirmar un resultado.', icon: 'brand/icon-192.png', tag: 'demo' })
  } catch { /* es solo un ejemplo */ }
}

/* ---------- Servidor ---------- */

const CLAVE_CACHE_VAPID = clave('palazo-push-vapid')
const CLAVE_NO_DISPONIBLE = clave('palazo-push-no-disponible')
const urlFuncion = () => urlFuncionPush(import.meta.env.VITE_SUPABASE_URL as string | undefined)

/** Clave pública VAPID de la función `push` (se cachea). Devuelve null si la función aún no está desplegada. */
export async function obtenerClavePublica(): Promise<string | null> {
  const url = urlFuncion()
  if (!url) return null
  try {
    const cache = localStorage.getItem(CLAVE_CACHE_VAPID)
    if (cache) return cache
  } catch { /* sin almacenamiento */ }
  try {
    const r = await fetch(`${url}?accion=clave`)
    if (!r.ok) throw { status: r.status }
    const { clave } = (await r.json()) as { clave?: unknown }
    if (typeof clave !== 'string' || !clave) return null
    try { localStorage.setItem(CLAVE_CACHE_VAPID, clave); sessionStorage.removeItem(CLAVE_NO_DISPONIBLE) } catch { /* idem */ }
    return clave
  } catch {
    // 404, sin CORS (función inexistente) o sin red: se trata como «no disponible» por ahora
    return null
  }
}

/** Aviso al servidor para que envíe los avisos recién encolados sin esperar al cron. Nunca falla ni bloquea. */
export function dispararEnvio(): void {
  const url = urlFuncion()
  if (!modoRemoto || !url) return
  try { if (sessionStorage.getItem(CLAVE_NO_DISPONIBLE)) return } catch { /* idem */ }
  // text/plain evita la petición previa de CORS; la función interpreta el cuerpo como JSON igualmente.
  void fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"accion":"enviar"}', keepalive: true })
    .then((r) => { if (r.status === 404) { try { sessionStorage.setItem(CLAVE_NO_DISPONIBLE, '1') } catch { /* idem */ } } })
    .catch(() => { /* sin red: lo enviará el cron */ })
}

export type EstadoAvisos =
  | { tipo: 'cargando' }
  | { tipo: 'no-disponible' }
  | { tipo: 'no-soportado' }
  | { tipo: 'ios-sin-instalar' }
  | { tipo: 'bloqueado' }
  | { tipo: 'listo'; activo: boolean; prefs: PreferenciasAvisos; simulado: boolean }

async function suscripcionActual(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/** Estado actual de los avisos para la interfaz. */
export async function cargarEstadoAvisos(): Promise<EstadoAvisos> {
  const soporte = soporteActual()
  if (!modoRemoto) {
    // Demo: la interfaz se puede enseñar siempre (en iPhone sin instalar se explica igualmente cómo instalarla).
    if (soporte === 'ios-sin-instalar') return { tipo: 'ios-sin-instalar' }
    const d = leerDemo()
    return { tipo: 'listo', activo: d.activo, prefs: d.prefs, simulado: true }
  }
  if (soporte !== 'ok') return { tipo: soporte }
  if (!(await obtenerClavePublica())) return { tipo: 'no-disponible' }
  try {
    const { data, error } = await supabase!.from('push_preferencias').select('*').maybeSingle()
    if (error) throw error
    const sub = await suscripcionActual()
    if (!sub && Notification.permission === 'denied') return { tipo: 'bloqueado' }
    return { tipo: 'listo', activo: !!sub && Notification.permission === 'granted', prefs: normalizarPreferencias(data), simulado: false }
  } catch {
    // Tablas de 0004 sin crear (42P01/PGRST205) o error temporal: la opción se muestra como «no disponible»
    return { tipo: 'no-disponible' }
  }
}

export type ResultadoActivar = { ok: true } | { ok: false; motivo: 'permiso' | 'no-disponible' | 'error' }

/** Activa los avisos. LLAMAR SOLO tras un gesto del usuario (pide el permiso del navegador). */
export async function activarAvisos(): Promise<ResultadoActivar> {
  try {
    if (!modoRemoto) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission()
      guardarDemo({ ...leerDemo(), activo: true })
      void notificacionDeEjemplo()
      return { ok: true }
    }
    if (soporteActual() !== 'ok') return { ok: false, motivo: 'error' }
    const clave = await obtenerClavePublica()
    if (!clave) return { ok: false, motivo: 'no-disponible' }
    const permiso = await Notification.requestPermission()
    if (permiso !== 'granted') return { ok: false, motivo: 'permiso' }
    const reg = await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlAUint8Array(clave) }))
    const j = sub.toJSON()
    const { error } = await supabase!.rpc('push_suscribir', {
      p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh ?? '', p_auth: j.keys?.auth ?? '', p_user_agent: navigator.userAgent.slice(0, 120),
    })
    if (error) {
      await sub.unsubscribe().catch(() => false)
      return { ok: false, motivo: esErrorNoDisponible(error) ? 'no-disponible' : 'error' }
    }
    return { ok: true }
  } catch {
    return { ok: false, motivo: 'error' }
  }
}

/** Desactiva los avisos en este dispositivo (baja del navegador y borra la fila). */
export async function desactivarAvisos(): Promise<boolean> {
  try {
    if (!modoRemoto) { guardarDemo({ ...leerDemo(), activo: false }); return true }
    const sub = await suscripcionActual()
    if (sub) {
      await supabase!.rpc('push_desuscribir', { p_endpoint: sub.endpoint })
      await sub.unsubscribe()
    }
    return true
  } catch {
    return false
  }
}

/** Guarda las preferencias (upsert de mi fila). Devuelve false si falla. */
export async function guardarPreferencias(prefs: PreferenciasAvisos, usuarioId: string): Promise<boolean> {
  if (!modoRemoto) { guardarDemo({ ...leerDemo(), prefs }); return true }
  try {
    const fila = { usuario: usuarioId, ...prefs, actualizado_en: new Date().toISOString() }
    const { error } = await supabase!.from('push_preferencias').upsert(fila, { onConflict: 'usuario' })
    if (!error) return true
    // Sin la migración 0006 falta la columna `amigos`; sin la 0005, también `mensajes`: se reintenta con lo que haya.
    const { reservas: _re, ...sinReservas } = fila
    void _re
    if (!(await supabase!.from('push_preferencias').upsert(sinReservas, { onConflict: 'usuario' })).error) return true
    const { coach: _co, ...sinCoach } = sinReservas
    void _co
    if (!(await supabase!.from('push_preferencias').upsert(sinCoach, { onConflict: 'usuario' })).error) return true
    const { clubes: _c, ...sinClubes } = sinCoach
    void _c
    if (!(await supabase!.from('push_preferencias').upsert(sinClubes, { onConflict: 'usuario' })).error) return true
    const { retos_logros: _r, ...sinRetos } = sinClubes
    void _r
    if (!(await supabase!.from('push_preferencias').upsert(sinRetos, { onConflict: 'usuario' })).error) return true
    const { amigos: _a, ...sinAmigos } = sinRetos
    void _a
    if (!(await supabase!.from('push_preferencias').upsert(sinAmigos, { onConflict: 'usuario' })).error) return true
    const { mensajes: _m, ...sinMensajes } = sinAmigos
    void _m
    return !(await supabase!.from('push_preferencias').upsert(sinMensajes, { onConflict: 'usuario' })).error
  } catch {
    return false
  }
}
