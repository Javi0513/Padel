import { useSyncExternalStore } from 'react'
import { supabase, modoRemoto } from '../lib/supabase'
import { leerRegistro, nombreDispositivo, nuevoIdDispositivo, type Dispositivo, type EstadoRegistro } from '../lib/dispositivos'
import { clave } from '../lib/entorno'

/**
 * Dispositivos por cuenta (Gratis 2, Pro 5). Con servidor, `registrar_dispositivo` y `revocar_dispositivo` (0009_planes.sql)
 * deciden; sin servidor (demo) se simula con localStorage para poder enseñar la pantalla de límite sin bloquear nada.
 */

const CLAVE_ID = clave('palazo-dispositivo-v1')
const CLAVE_DEMO = clave('palazo-dispositivos-demo-v1')

export interface EstadoDispositivos {
  /** desconocido = aún sin comprobar o sin servidor con 0009: no se bloquea nunca */
  estado: EstadoRegistro | 'desconocido'
  limite: number
  /** Dispositivos activos de la cuenta (con `limite`, los que ocupan plaza) */
  lista: Dispositivo[]
  miId: string
}

const leer = (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } }
const escribir = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } }

/** Id de este dispositivo (se crea la primera vez). */
export function idDispositivo(): string {
  let id = leer(CLAVE_ID)
  if (!id) {
    const b = new Uint32Array(1)
    id = nuevoIdDispositivo((n) => { crypto.getRandomValues(b); return b[0] % n })
    escribir(CLAVE_ID, id)
  }
  return id
}
/** Tras cerrar sesión o ser revocado: la próxima sesión será un dispositivo nuevo. */
export const olvidarDispositivo = () => escribir(CLAVE_ID, null)

const nombreActual = () => nombreDispositivo(typeof navigator === 'undefined' ? '' : navigator.userAgent)

let estado: EstadoDispositivos = { estado: 'desconocido', limite: 2, lista: [], miId: '' }
const oyentes = new Set<() => void>()
const poner = (p: Partial<EstadoDispositivos>) => { estado = { ...estado, ...p }; oyentes.forEach((o) => o()) }
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
export const useDispositivos = (): EstadoDispositivos => useSyncExternalStore(suscribir, () => estado, () => estado)
export const estadoDispositivos = () => estado

/** ¿Falta la migración 0009 (función inexistente)? Entonces no se bloquea. */
const faltaFuncion = (e: unknown) => {
  const o = e as { code?: string; message?: string } | null
  return !!o && (o.code === 'PGRST202' || o.code === '42883' || /could not find the function|does not exist/i.test(o.message ?? ''))
}

/* ---------- Demo (sin servidor) ---------- */

const ahora = () => Date.now()
function otrosDemo(): Dispositivo[] {
  try { const r = JSON.parse(leer(CLAVE_DEMO) ?? '[]'); return Array.isArray(r) ? (r as Dispositivo[]) : [] } catch { return [] }
}
const guardarOtrosDemo = (l: Dispositivo[]) => escribir(CLAVE_DEMO, JSON.stringify(l))

/** Demo: simula que la cuenta ya está abierta en `limite` dispositivos más (para enseñar la pantalla de límite). */
export function simularLimiteDemo(limite: number) {
  const base: Dispositivo[] = [
    { id: 'demo-iphone', nombre: 'iPhone · Safari', ultimaVez: new Date(ahora() - 2 * 3600000).toISOString() },
    { id: 'demo-windows', nombre: 'Windows · Chrome', ultimaVez: new Date(ahora() - 26 * 3600000).toISOString() },
    { id: 'demo-ipad', nombre: 'iPad · Safari', ultimaVez: new Date(ahora() - 4 * 86400000).toISOString() },
    { id: 'demo-android', nombre: 'Android · Chrome', ultimaVez: new Date(ahora() - 9 * 86400000).toISOString() },
    { id: 'demo-mac', nombre: 'Mac · Firefox', ultimaVez: new Date(ahora() - 12 * 86400000).toISOString() },
  ]
  guardarOtrosDemo(base.slice(0, limite))
  poner({ estado: 'limite', limite, lista: base.slice(0, limite), miId: idDispositivo() })
}

/* ---------- Registro y revocación ---------- */

/** Registra o actualiza este dispositivo. `limitePlan` solo se usa en la demo. */
export async function registrarDispositivo(limitePlan: number): Promise<void> {
  const miId = idDispositivo()
  if (!modoRemoto || !supabase) {
    const otros = otrosDemo()
    if (estado.estado === 'limite' && otros.length >= limitePlan) { poner({ limite: limitePlan, lista: otros, miId }); return }
    const yo: Dispositivo = { id: miId, nombre: nombreActual(), ultimaVez: new Date(ahora()).toISOString() }
    poner({ estado: 'ok', limite: limitePlan, lista: [yo, ...otros], miId })
    return
  }
  try {
    const { data, error } = await supabase.rpc('registrar_dispositivo', { p_id: miId, p_nombre: nombreActual() })
    if (error) throw error
    const r = leerRegistro(data)
    if (r) poner({ estado: r.estado, limite: r.limite, lista: r.dispositivos, miId })
  } catch (e) {
    // Sin conexión se mantiene lo último que se sabía; sin la migración 0009 no se bloquea.
    if (faltaFuncion(e)) poner({ estado: 'desconocido', lista: [], miId })
  }
}

/** Cierra la sesión de otro dispositivo (o libera plaza) y vuelve a comprobar este. */
export async function revocarDispositivo(id: string, limitePlan: number): Promise<void> {
  if (!modoRemoto || !supabase) {
    guardarOtrosDemo(otrosDemo().filter((d) => d.id !== id))
    estado = { ...estado, estado: 'ok' }
    return registrarDispositivo(limitePlan)
  }
  try { await supabase.rpc('revocar_dispositivo', { p_id: id }) } catch { /* se reintenta al comprobar */ }
  return registrarDispositivo(limitePlan)
}

/** Al cerrar sesión: libera la plaza de este dispositivo (sin esperar más de 1,5 s) y olvida su id. */
export async function liberarEsteDispositivo(): Promise<void> {
  const id = leer(CLAVE_ID)
  olvidarDispositivo()
  poner({ estado: 'desconocido', lista: [], miId: '' })
  if (!id || !modoRemoto || !supabase) return
  await Promise.race([
    Promise.resolve(supabase.rpc('revocar_dispositivo', { p_id: id })).then(() => undefined, () => undefined),
    new Promise<void>((r) => setTimeout(r, 1500)),
  ])
}
