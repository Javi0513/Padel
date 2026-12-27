import { useEffect, useState } from 'react'
import { cuentaActual, DEMO_EMAIL, useAuth } from './authStore'
import { modoRemoto, supabase } from '../lib/supabase'
import { DEMO_PUBLICA } from '../lib/entorno'
import {
  clubesAdminDemo, coachesAdminDemo, conPlanClubDado, conPlanCoachDado, filtrarCoaches, sinPlanCoach, conPlanDado, filtrarClubes, filtrarUsuarios, resumenDe, semanasDe, sinPlan, sinPlanClub, usuariosDemo,
  type ClubAdmin, type CoachAdmin, type FiltroCoachAdmin, type FiltroAdmin, type FiltroClubAdmin, type ResumenAdmin, type SemanaAdmin, type UsuarioAdmin,
} from '../lib/admin'
import type { IdPlan, OrigenPlan, Periodo, PlanClub } from '../lib/planes'

/**
 * Datos del panel de administración. Con servidor llama a las RPC de 0013_admin.sql (que exigen ser administrador);
 * sin servidor (demo) trabaja con usuarios inventados en memoria: la cuenta demo es administradora.
 */

export type ResAdmin<T = void> = { ok: true; datos: T } | { ok: false; error: string }

let demo: UsuarioAdmin[] | null = null
const listaDemo = () => (demo ??= usuariosDemo())
let demoClubes: ClubAdmin[] | null = null
const clubesDemoLista = () => (demoClubes ??= clubesAdminDemo())
let demoCoaches: CoachAdmin[] | null = null
const coachesDemoLista = () => (demoCoaches ??= coachesAdminDemo())

const mensajeError = (e: { message?: string; code?: string } | null, migracion = '0013_admin.sql'): string => {
  const m = e?.message ?? ''
  if (m.includes('no_admin') || e?.code === '42501') return 'No tienes permiso de administrador.'
  if (/could not find the function|does not exist/i.test(m) || e?.code === 'PGRST202' || e?.code === '42883') return 'La administración aún no está activa en el servidor (falta ejecutar ' + migracion + ').'
  return 'No se pudo completar. Inténtalo de nuevo.'
}

/* ---------- ¿Es administrador? ---------- */

const cacheAdmin = new Map<string, boolean>()

/** Solo es true para administradores: la entrada «Administración» de Perfil y la ruta /admin dependen de esto. */
export function useEsAdmin(): boolean {
  const auth = useAuth()
  const cuenta = cuentaActual(auth)
  const id = cuenta?.id ?? null
  const [v, setV] = useState<boolean>(() => (id ? cacheAdmin.get(id) ?? false : false))
  useEffect(() => {
    if (!id || !cuenta || DEMO_PUBLICA) { setV(false); return } // la demo pública nunca muestra la administración
    if (!modoRemoto || !supabase) { setV(cuenta.email === DEMO_EMAIL); return }
    if (cacheAdmin.has(id)) { setV(cacheAdmin.get(id)!); return }
    let vivo = true
    void (async () => {
      const { data, error } = await supabase!.rpc('es_admin')
      const r = !error && data === true
      cacheAdmin.set(id, r)
      if (vivo) setV(r)
    })()
    return () => { vivo = false }
  }, [id, cuenta?.email]) // eslint-disable-line react-hooks/exhaustive-deps
  return v
}

/* ---------- Lectura ---------- */

interface FilaUsuario {
  id: string; correo: string | null; nombre: string | null; alta: string; ultimo_acceso: string | null; correo_confirmado: boolean
  plan: string; plan_origen: string | null; plan_periodo: string | null; pro_desde: string | null; pro_hasta: string | null
  dias_restantes: number; dispositivos: number; total: number | string
}

export const filaAUsuario = (f: FilaUsuario): UsuarioAdmin => ({
  id: f.id, correo: f.correo ?? '', nombre: f.nombre ?? '', alta: f.alta, ultimoAcceso: f.ultimo_acceso, confirmado: !!f.correo_confirmado,
  plan: (f.plan === 'pro' ? 'pro' : 'gratis') as IdPlan, origen: (f.plan_origen as OrigenPlan | null) ?? null, periodo: (f.plan_periodo as Periodo | null) ?? null,
  proDesde: f.pro_desde, proHasta: f.pro_hasta, diasRestantes: Number(f.dias_restantes) || 0, dispositivos: Number(f.dispositivos) || 0,
})

export async function cargarUsuarios(o: { busqueda: string; filtro: FiltroAdmin; limite: number; offset: number }): Promise<ResAdmin<{ filas: UsuarioAdmin[]; total: number }>> {
  if (!modoRemoto || !supabase) {
    const todos = filtrarUsuarios(listaDemo(), o.busqueda, o.filtro)
    return { ok: true, datos: { filas: todos.slice(o.offset, o.offset + o.limite), total: todos.length } }
  }
  const { data, error } = await supabase.rpc('admin_usuarios', { p_busqueda: o.busqueda, p_filtro: o.filtro, p_limite: o.limite, p_offset: o.offset })
  if (error) return { ok: false, error: mensajeError(error) }
  const filas = (data ?? []) as FilaUsuario[]
  return { ok: true, datos: { filas: filas.map(filaAUsuario), total: filas.length ? Number(filas[0].total) : 0 } }
}

/** Toda la lista filtrada (para el CSV), por páginas de 500. */
export async function cargarTodos(busqueda: string, filtro: FiltroAdmin): Promise<ResAdmin<UsuarioAdmin[]>> {
  const out: UsuarioAdmin[] = []
  for (let offset = 0; offset < 20000; offset += 500) {
    const r = await cargarUsuarios({ busqueda, filtro, limite: 500, offset })
    if (!r.ok) return r
    out.push(...r.datos.filas)
    if (out.length >= r.datos.total || r.datos.filas.length === 0) break
  }
  return { ok: true, datos: out }
}

export async function cargarResumen(): Promise<ResAdmin<ResumenAdmin>> {
  if (!modoRemoto || !supabase) return { ok: true, datos: resumenDe(listaDemo(), Date.now(), clubesDemoLista(), coachesDemoLista()) }
  const { data, error } = await supabase.rpc('admin_resumen')
  if (error) return { ok: false, error: mensajeError(error) }
  const d = (data ?? {}) as Record<string, number>
  return { ok: true, datos: {
    usuarios: d.usuarios ?? 0, confirmados: d.confirmados ?? 0, nuevosHoy: d.nuevos_hoy ?? 0, nuevos7: d.nuevos_7_dias ?? 0, nuevos30: d.nuevos_30_dias ?? 0,
    gratis: d.gratis ?? 0, proPago: d.pro_pago ?? 0, enPrueba: d.en_prueba ?? 0, regalo: d.regalo ?? 0, caducan7: d.caducan_7_dias ?? 0, ingresosMes: Number(d.ingresos_mes ?? 0),
    clubesEnPrueba: d.clubes_en_prueba ?? 0, clubesPago: d.clubes_pago ?? 0, clubesRegalo: d.clubes_regalo ?? 0, clubesCaducan7: d.clubes_caducan_7_dias ?? 0,
    coachesEnPrueba: d.coaches_en_prueba ?? 0, coachesPago: d.coaches_pago ?? 0, coachesRegalo: d.coaches_regalo ?? 0, coachesCaducan7: d.coaches_caducan_7_dias ?? 0,
  } }
}

export async function cargarSemanas(n = 12): Promise<ResAdmin<SemanaAdmin[]>> {
  if (!modoRemoto || !supabase) return { ok: true, datos: semanasDe(listaDemo(), n) }
  const { data, error } = await supabase.rpc('admin_registros_semanales', { p_semanas: n })
  if (error) return { ok: false, error: mensajeError(error) }
  const filas = (data ?? []) as { semana: string; registros: number; confirmados: number; pasan_a_pro: number }[]
  return { ok: true, datos: filas.map((f) => ({ semana: String(f.semana).slice(0, 10), registros: f.registros, confirmados: f.confirmados, pasanAPro: f.pasan_a_pro })) }
}

/* ---------- Acciones ---------- */

export async function darPlan(usuario: string, dias: number, origen: 'prueba' | 'regalo'): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demo = listaDemo().map((u) => (u.id === usuario ? conPlanDado(u, dias, origen) : u))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_dar_plan', { p_usuario: usuario, p_dias: dias, p_origen: origen })
  return error ? { ok: false, error: mensajeError(error) } : { ok: true, datos: undefined }
}

export async function quitarPlan(usuario: string): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demo = listaDemo().map((u) => (u.id === usuario ? sinPlan(u) : u))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_quitar_plan', { p_usuario: usuario })
  return error ? { ok: false, error: mensajeError(error) } : { ok: true, datos: undefined }
}

/* ---------- Clubes (0014) ---------- */

interface FilaClubAdmin {
  id: string; nombre: string; municipio: string | null; verificado: boolean; gestor: string | null; gestor_correo: string | null; gestor_nombre: string | null
  club_plan: string | null; plan_origen: string | null; plan_desde: string | null; plan_hasta: string | null; dias_restantes: number
  vigente: boolean; prueba_usada: boolean; total: number | string; pistas_extra?: number | null
}

export const filaAClub = (f: FilaClubAdmin): ClubAdmin => ({
  id: f.id, nombre: f.nombre, municipio: f.municipio ?? '', verificado: !!f.verificado, gestorId: f.gestor, gestorCorreo: f.gestor_correo ?? '', gestorNombre: f.gestor_nombre ?? '',
  plan: (f.club_plan as PlanClub | null) ?? null, origen: (f.plan_origen as OrigenPlan | null) ?? null, desde: f.plan_desde, hasta: f.plan_hasta,
  diasRestantes: Number(f.dias_restantes) || 0, vigente: !!f.vigente, pruebaUsada: !!f.prueba_usada, pistasExtra: Number(f.pistas_extra) || 0,
})

export async function cargarClubes(o: { busqueda: string; filtro: FiltroClubAdmin; limite: number; offset: number }): Promise<ResAdmin<{ filas: ClubAdmin[]; total: number }>> {
  if (!modoRemoto || !supabase) {
    const todos = filtrarClubes(clubesDemoLista(), o.busqueda, o.filtro)
    return { ok: true, datos: { filas: todos.slice(o.offset, o.offset + o.limite), total: todos.length } }
  }
  const { data, error } = await supabase.rpc('admin_clubes', { p_filtro: o.filtro, p_busqueda: o.busqueda, p_limite: o.limite, p_offset: o.offset })
  if (error) return { ok: false, error: mensajeError(error, '0014_prueba_club.sql') }
  const filas = (data ?? []) as FilaClubAdmin[]
  return { ok: true, datos: { filas: filas.map(filaAClub), total: filas.length ? Number(filas[0].total) : 0 } }
}

/** Da o alarga un plan de club N días (prueba, pago o regalo). */
export async function darPlanClub(club: string, plan: PlanClub, dias: number, origen: OrigenPlan): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demoClubes = clubesDemoLista().map((c) => (c.id === club ? conPlanClubDado(c, plan, dias, origen) : c))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_plan_club', { p_club: club, p_plan: plan, p_dias: dias, p_origen: origen })
  return error ? { ok: false, error: mensajeError(error, '0014_prueba_club.sql') } : { ok: true, datos: undefined }
}

export async function quitarPlanClub(club: string): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demoClubes = clubesDemoLista().map((c) => (c.id === club ? sinPlanClub(c) : c))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_quitar_plan_club', { p_club: club })
  return error ? { ok: false, error: mensajeError(error, '0014_prueba_club.sql') } : { ok: true, datos: undefined }
}

/** Fija las pistas reservables extra contratadas por un club (0019). */
export async function fijarPistasExtra(club: string, extra: number): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demoClubes = clubesDemoLista().map((c) => (c.id === club ? { ...c, pistasExtra: extra } : c))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_pistas_extra_club', { p_club: club, p_extra: extra })
  return error ? { ok: false, error: mensajeError(error, '0019_pistas_extra.sql') } : { ok: true, datos: undefined }
}

/* ---------- Coaches (0015) ---------- */

interface FilaCoachAdmin {
  id: string; correo: string | null; nombre: string | null; plan_vigente: string | null; plan_origen: string | null; plan_desde: string | null; plan_hasta: string | null
  dias_restantes: number; alumnos: number | string; prueba_usada: boolean; total: number | string
}

export const filaACoach = (f: FilaCoachAdmin): CoachAdmin => ({
  id: f.id, correo: f.correo ?? '', nombre: f.nombre ?? '', plan: f.plan_vigente === 'coach', origen: f.plan_vigente === 'coach' ? ((f.plan_origen as OrigenPlan | null) ?? null) : null,
  desde: f.plan_desde, hasta: f.plan_hasta, diasRestantes: Number(f.dias_restantes) || 0, alumnos: Number(f.alumnos) || 0, pruebaUsada: !!f.prueba_usada, porClub: f.plan_vigente === 'club',
})

export async function cargarCoaches(o: { busqueda: string; filtro: FiltroCoachAdmin; limite: number; offset: number }): Promise<ResAdmin<{ filas: CoachAdmin[]; total: number }>> {
  if (!modoRemoto || !supabase) {
    const todos = filtrarCoaches(coachesDemoLista(), o.busqueda, o.filtro)
    return { ok: true, datos: { filas: todos.slice(o.offset, o.offset + o.limite), total: todos.length } }
  }
  const { data, error } = await supabase.rpc('admin_coaches', { p_filtro: o.filtro, p_busqueda: o.busqueda, p_limite: o.limite, p_offset: o.offset })
  if (error) return { ok: false, error: mensajeError(error, '0015_coach.sql') }
  const filas = (data ?? []) as FilaCoachAdmin[]
  return { ok: true, datos: { filas: filas.map(filaACoach), total: filas.length ? Number(filas[0].total) : 0 } }
}

/** Da o alarga el plan Coach N días (prueba, pago o regalo). */
export async function darPlanCoach(coach: string, dias: number, origen: OrigenPlan): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demoCoaches = coachesDemoLista().map((c) => (c.id === coach ? conPlanCoachDado(c, dias, origen) : c))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_plan_coach', { p_usuario: coach, p_dias: dias, p_origen: origen })
  return error ? { ok: false, error: mensajeError(error, '0015_coach.sql') } : { ok: true, datos: undefined }
}

export async function quitarPlanCoach(coach: string): Promise<ResAdmin> {
  if (!modoRemoto || !supabase) {
    demoCoaches = coachesDemoLista().map((c) => (c.id === coach ? sinPlanCoach(c) : c))
    return { ok: true, datos: undefined }
  }
  const { error } = await supabase.rpc('admin_quitar_plan_coach', { p_usuario: coach })
  return error ? { ok: false, error: mensajeError(error, '0015_coach.sql') } : { ok: true, datos: undefined }
}

/** «Enviarme el informe ahora»: la Edge Function `informe` comprueba en el servidor que quien llama es administrador. */
export async function enviarmeInforme(): Promise<ResAdmin<string>> {
  if (!modoRemoto || !supabase) return { ok: true, datos: 'Modo demostración: no se envía ningún correo.' }
  const { data, error } = await supabase.functions.invoke('informe', { body: { accion: 'enviar_a_mi' } })
  if (error) {
    let cuerpo: { codigo?: string } | null = null
    try { cuerpo = await (error as { context?: Response }).context?.json() } catch { /* sin cuerpo */ }
    const c = cuerpo?.codigo
    if (c === 'sin_clave_resend') return { ok: false, error: 'Falta el secreto RESEND_API_KEY en Supabase (Edge Functions → Secrets).' }
    if (c === 'no_admin' || c === 'no_autorizado') return { ok: false, error: 'No tienes permiso de administrador.' }
    return { ok: false, error: 'No se pudo enviar el informe. ¿Está creada la función «informe»?' }
  }
  const n = (data as { enviados?: number } | null)?.enviados ?? 1
  return { ok: true, datos: n === 1 ? 'Informe enviado a tu correo.' : `Informe enviado a ${n} correos.` }
}

/** Solo pruebas: vuelve a los usuarios de ejemplo iniciales. */
export const reiniciarDemoAdmin = () => { demo = null; demoClubes = null; demoCoaches = null }
