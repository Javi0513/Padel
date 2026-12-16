import { useSyncExternalStore } from 'react'
import { getState, setState } from './store'
import { idActual } from './authStore'
import { modoRemoto, supabase } from '../lib/supabase'
import { programarRefresco } from './sync'
import type { Player } from './types'
import {
  LIMITES, SIN_PLAN, conPrueba, diasRestantes, esProAhora, planDe, puedeEmpezarPrueba, textoPlanActual,
  type IdPlan, type InfoPlan, type LimitesPlan,
} from '../lib/planes'
import { clave } from '../lib/entorno'

/**
 * Plan del usuario actual. Con servidor viene del perfil (columnas de 0009_planes.sql, que el cliente no puede escribir);
 * sin servidor o sin la migración todos son Gratis y la demo guarda aquí (localStorage) la prueba y el «Pro simulado».
 */

const CLAVE = clave('palazo-plan-v1')

interface Guardado { info: InfoPlan; avisoPago: boolean }
type Mapa = Record<string, Guardado>

const leerMapa = (): Mapa => { try { const r = JSON.parse(localStorage.getItem(CLAVE) ?? '{}'); return r && typeof r === 'object' ? (r as Mapa) : {} } catch { return {} } }
let mapa: Mapa = leerMapa()
let version = 0
const oyentes = new Set<() => void>()
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
const emitir = () => { version++; oyentes.forEach((o) => o()) }
function guardar(id: string, f: (g: Guardado) => Guardado) {
  mapa = { ...mapa, [id]: f(mapa[id] ?? { info: SIN_PLAN, avisoPago: false }) }
  try { localStorage.setItem(CLAVE, JSON.stringify(mapa)) } catch { /* sin almacenamiento */ }
  emitir()
}

/** Plan de un jugador (para comprobaciones fuera de React). */
export function infoPlanDe(id: string | null | undefined): InfoPlan {
  if (!id) return SIN_PLAN
  if (modoRemoto) return getState().players.find((p) => p.id === id)?.plan ?? SIN_PLAN
  return mapa[id]?.info ?? SIN_PLAN
}
export const planActual = (): IdPlan => planDe(infoPlanDe(idActual()))
export const limitesActuales = (): LimitesPlan => LIMITES[planActual()]

/** ¿Tiene este jugador Pro? (para la insignia PRO junto a su nombre) */
export function jugadorEsPro(id: string): boolean {
  if (id === idActual()) return planActual() === 'pro'
  return modoRemoto ? esProAhora(getState().players.find((p) => p.id === id)?.plan) : false
}

/** ¿El servidor tiene la migración de planes? (sin servidor la demo funciona en local) */
const servidorConPlanes = (info: InfoPlan | undefined) => !modoRemoto || info !== undefined

/** Plan, límites y estado de un jugador (el de la sesión: usa `usePlan()` de hooks.ts). */
export function usePlanDe(yo: Player | undefined) {
  useSyncExternalStore(suscribir, () => version, () => version)
  const info = !yo ? SIN_PLAN : modoRemoto ? (yo.plan ?? SIN_PLAN) : (mapa[yo.id]?.info ?? SIN_PLAN)
  const plan = planDe(info)
  return {
    plan,
    pro: plan === 'pro',
    info,
    limites: LIMITES[plan],
    texto: textoPlanActual(info),
    diasRestantes: diasRestantes(info),
    puedePrueba: puedeEmpezarPrueba(info),
    /** false = el servidor aún no tiene 0009: todos Gratis, la prueba no se puede empezar */
    disponible: servidorConPlanes(modoRemoto ? yo?.plan : SIN_PLAN),
    avisoPago: (yo && mapa[yo.id]?.avisoPago) ?? false,
  }
}
export type PlanUsuario = ReturnType<typeof usePlanDe>

export type ResPlan = { ok: true } | { ok: false; error: string }

/** Empieza la prueba de 7 días (una sola vez). */
export async function empezarPrueba(): Promise<ResPlan> {
  const yo = idActual()
  if (!yo) return { ok: false, error: 'No hay sesión.' }
  if (!modoRemoto || !supabase) {
    if (!puedeEmpezarPrueba(infoPlanDe(yo))) return { ok: false, error: 'Ya has usado la prueba gratuita.' }
    guardar(yo, (g) => ({ ...g, info: conPrueba(Date.now()) }))
    return { ok: true }
  }
  const { data, error } = await supabase.rpc('empezar_prueba')
  if (error) {
    const m = error.message ?? ''
    if (m.includes('prueba_ya_usada')) return { ok: false, error: 'Ya has usado la prueba gratuita.' }
    if (m.includes('ya_es_pro')) return { ok: false, error: 'Ya tienes Pro.' }
    if (/could not find the function|does not exist/i.test(m) || error.code === 'PGRST202' || error.code === '42883') return { ok: false, error: 'Los planes aún no están activos en el servidor.' }
    return { ok: false, error: 'No se pudo empezar la prueba. Inténtalo de nuevo.' }
  }
  const hasta = typeof data === 'string' ? data : new Date(Date.now() + 7 * 86400000).toISOString()
  setState((s) => ({ ...s, players: s.players.map((p) => (p.id === yo ? { ...p, plan: { proHasta: hasta, origen: 'prueba', pruebaUsada: true, proDesde: new Date().toISOString(), periodo: null } } : p)) }))
  programarRefresco(300)
  return { ok: true }
}

/** Guarda el «avísame cuando llegue el pago con tarjeta» (solo un flag local, sin datos de pago). */
export function fijarAvisoPago(v: boolean) {
  const yo = idActual()
  if (yo) guardar(yo, (g) => ({ ...g, avisoPago: v }))
}

/** Solo demo (sin servidor): simula Pro o vuelve a Gratis, para capturas. */
export function simularPro(activo: boolean) {
  const yo = idActual()
  if (!yo || modoRemoto) return
  guardar(yo, (g) => ({ ...g, info: activo ? { proHasta: new Date(Date.now() + 30 * 86400000).toISOString(), origen: 'regalo', pruebaUsada: g.info.pruebaUsada, proDesde: new Date().toISOString() } : { ...SIN_PLAN, pruebaUsada: g.info.pruebaUsada } }))
}

/** Solo demo: vuelve a empezar de cero (prueba disponible otra vez). */
export function reiniciarPlanDemo() {
  const yo = idActual()
  if (yo && !modoRemoto) guardar(yo, () => ({ info: SIN_PLAN, avisoPago: false }))
}

/** Para componentes que dependen del plan sin usar `usePlan` (p. ej. la insignia). */
export const useVersionPlan = (): number => useSyncExternalStore(suscribir, () => version, () => version)
