/**
 * Catálogo de clubes: estado, lectura y acciones. Con Supabase usa las tablas y funciones de 0008_clubes.sql; sin él (modo local/demo)
 * los clubes de ejemplo de clubesDemo.ts más los propuestos en el dispositivo viven en localStorage. Si el servidor aún no tiene la
 * migración, `disponible` queda en false y las pantallas de clubes se ocultan (los selectores caen a texto libre) sin errores.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { esErrorNoDisponible } from '../lib/push'
import { modoRemoto, supabase } from '../lib/supabase'
import {
  limpiarDatosClub, MAX_CLUBES_POR_DIA, MAX_CLUBES_SEGUIDOS, puedeEditarClub, rankingDelClub, esDuplicadoExacto, traducirErrorClub, validarClub,
  type Club, type DatosClub, type FilaRankingClub,
} from '../lib/clubes'
import { normalizarPatrocinadores, type Patrocinador } from '../lib/patrocinadores'
import { finPruebaClub, puedeProbarClub, traducirErrorPruebaClub } from '../lib/pruebaClub'
import type { OrigenPlan, PlanClub } from '../lib/planes'
import { CLUBES_DEMO } from './clubesDemo'
import { getState } from './store'
import { DEMO_ID } from './types'
import { clave } from '../lib/entorno'

export type Res<T = void> = { ok: true; valor: T } | { ok: false; error: string }
const bien = <T,>(valor: T): Res<T> => ({ ok: true, valor })
const mal = (error: string): Res<never> => ({ ok: false, error })

export interface EstadoClubes {
  /** null = aún sin saber (con servidor). false = la migración 0008 no está aplicada: Clubes se oculta. */
  disponible: boolean | null
  cargado: boolean
  clubes: Club[]
  /** Ids de los clubes que sigo */
  seguidos: string[]
  yo: string | null
  /** Ya usé mi prueba gratis de club (una por usuario, 0014) */
  pruebaClubUsada: boolean
}

const CLAVE_OK = clave('palazo-clubes-ok')
const CLAVE_DEMO = clave('palazo-clubes-demo-v1')

const vacio = (): EstadoClubes => ({
  disponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_OK) === '1' ? true : null } catch { return null } })() : true,
  cargado: false, clubes: modoRemoto ? [] : CLUBES_DEMO, seguidos: [], yo: null, pruebaClubUsada: false,
})

let estado: EstadoClubes = vacio()
const oyentes = new Set<() => void>()
export const getClubes = () => estado
function poner(f: (e: EstadoClubes) => EstadoClubes) { estado = f(estado); oyentes.forEach((o) => o()) }
export const useClubes = (): EstadoClubes => useSyncExternalStore((o) => { oyentes.add(o); return () => { oyentes.delete(o) } }, getClubes, getClubes)
/** ¿Se pueden mostrar los clubes? (con servidor, solo si la migración 0008 está aplicada) */
export const useClubesDisponible = () => useClubes().disponible === true

const recordar = (v: boolean) => { try { if (v) localStorage.setItem(CLAVE_OK, '1'); else localStorage.removeItem(CLAVE_OK) } catch { /* sin almacenamiento */ } }

/* ---------------------------- Modo demo ---------------------------- */

interface PlanDemo { clubPlan?: PlanClub; planDesde?: string; planHasta?: string; planOrigen?: OrigenPlan; pruebaUsada?: boolean }
interface DatosDemo {
  creados: Club[]; seguidos: Record<string, string[]>; propuestos: Record<string, number[]>; patro?: Record<string, Patrocinador[]>
  /** Plan de club simulado (v0.23) por club, y quién ya gastó su prueba de club */
  planes?: Record<string, PlanDemo>; pruebaUsuarios?: Record<string, string>
}
let demo: DatosDemo | null = null

function leerDemo(): DatosDemo {
  if (demo) return demo
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? 'null') as Partial<DatosDemo> | null
    if (raw && typeof raw === 'object') demo = { creados: raw.creados ?? [], seguidos: raw.seguidos ?? {}, propuestos: raw.propuestos ?? {}, patro: raw.patro ?? {}, planes: raw.planes ?? {}, pruebaUsuarios: raw.pruebaUsuarios ?? {} }
  } catch { /* se siembra de nuevo */ }
  return (demo ??= { creados: [], seguidos: {}, propuestos: {}, planes: {}, pruebaUsuarios: {} })
}
const guardarDemo = () => { try { localStorage.setItem(CLAVE_DEMO, JSON.stringify(demo)) } catch { /* sin almacenamiento */ } }

/** Clubes que sigue por defecto la cuenta demo (para ver los favoritos desde el principio). */
const SEGUIDOS_DEMO = ['club-1', 'club-2']

function publicarDemo() {
  const d = leerDemo()
  const yo = estado.yo ?? ''
  const patro = d.patro ?? {}
  const planes = d.planes ?? {}
  const conLogos = (c: Club): Club => {
    const k = patro[c.id] ? { ...c, patrocinadores: normalizarPatrocinadores(patro[c.id]) } : c
    return planes[c.id] ? { ...k, ...planes[c.id] } : k
  }
  poner((e) => ({ ...e, pruebaClubUsada: !!d.pruebaUsuarios?.[yo], clubes: [...CLUBES_DEMO, ...d.creados].map(conLogos), seguidos: d.seguidos[yo] ?? (yo === DEMO_ID ? SEGUIDOS_DEMO : []), disponible: true, cargado: true }))
}

/* ---------------------------- Servidor ---------------------------- */

interface FilaClub {
  id: string; nombre: string; direccion: string; municipio: string; lat: number | string; lon: number | string; pistas: number; tipo: Club['tipo']
  superficie: string | null; servicios: string[] | null; web: string | null; telefono: string | null; creado_por: string | null; verificado: boolean
}

export function clubDesdeFila(f: FilaClub): Club {
  return {
    id: f.id, nombre: f.nombre, direccion: f.direccion, municipio: f.municipio, lat: Number(f.lat), lng: Number(f.lon), pistas: f.pistas, tipo: f.tipo,
    servicios: f.servicios ?? [], creadoPor: f.creado_por, verificado: f.verificado,
    ...(f.superficie ? { superficie: f.superficie } : {}), ...(f.web ? { web: f.web } : {}), ...(f.telefono ? { telefono: f.telefono } : {}),
  }
}

const parametros = (d: DatosClub) => ({
  p_nombre: d.nombre, p_direccion: d.direccion, p_municipio: d.municipio, p_lat: d.lat, p_lon: d.lng, p_pistas: d.pistas, p_tipo: d.tipo,
  p_superficie: d.superficie ?? null, p_servicios: d.servicios, p_web: d.web ?? null, p_telefono: d.telefono ?? null,
})

let usuario: string | null = null
let cargando: Promise<void> | null = null

/** Llamar al cambiar de sesión (App.tsx). */
export function fijarUsuarioClubes(id: string | null) {
  if (usuario === id) return
  usuario = id
  poner((e) => ({ ...vacio(), yo: id, disponible: modoRemoto ? e.disponible : true }))
  if (!id) return
  if (modoRemoto) void refrescarClubes()
  else publicarDemo()
}

/** Vuelve a leer el catálogo y mis seguidos. Si falta la migración, los clubes se ocultan sin errores. */
export async function refrescarClubes(): Promise<void> {
  if (!modoRemoto || !supabase || !usuario) return
  if (cargando) return cargando
  const yo = usuario
  const sb = supabase
  cargando = (async () => {
    try {
      const [c, s] = await Promise.all([
        sb.from('clubes').select('id, nombre, direccion, municipio, lat, lon, pistas, tipo, superficie, servicios, web, telefono, creado_por, verificado').order('nombre').limit(3000),
        sb.from('clubes_seguidos').select('club_id'),
      ])
      if (c.error) throw c.error
      if (s.error) throw s.error
      // Planes de club (0009) y su caducidad (0014): consulta aparte para no romper servidores sin esas migraciones
      interface FilaPlan { id: string; club_plan: PlanClub; club_plan_desde?: string | null; club_plan_hasta?: string | null; club_plan_origen?: OrigenPlan | null; club_prueba_usada_en?: string | null }
      const planes = new Map<string, FilaPlan>()
      try {
        const pl = await sb.from('clubes').select('id, club_plan, club_plan_desde, club_plan_hasta, club_plan_origen, club_prueba_usada_en').or('club_plan.not.is.null,club_prueba_usada_en.not.is.null')
        const filas = !pl.error ? pl.data : (await sb.from('clubes').select('id, club_plan').not('club_plan', 'is', null)).data
        for (const f of (filas ?? []) as unknown as FilaPlan[]) planes.set(f.id, f)
      } catch { /* sin migración 0009 */ }
      // Mi prueba de club (0014): una por usuario
      let pruebaClubUsada = false
      try {
        const pf = await sb.from('profiles').select('prueba_club_usada_en').eq('id', yo).maybeSingle()
        pruebaClubUsada = !pf.error && !!(pf.data as { prueba_club_usada_en?: string | null } | null)?.prueba_club_usada_en
      } catch { /* sin migración 0014 */ }
      // Patrocinadores (0012): consulta aparte, igual que los planes
      const logos = new Map<string, Patrocinador[]>()
      try {
        const pt = await sb.from('clubes').select('id, patrocinadores').limit(3000)
        if (!pt.error) for (const f of (pt.data ?? []) as { id: string; patrocinadores: unknown }[]) { const l = normalizarPatrocinadores(f.patrocinadores, false); if (l.length) logos.set(f.id, l) }
      } catch { /* sin migración 0012 */ }
      if (usuario !== yo) return
      recordar(true)
      poner((e) => ({
        ...e, disponible: true, cargado: true, pruebaClubUsada,
        clubes: ((c.data ?? []) as FilaClub[]).map((f) => {
          const k = clubDesdeFila(f); const pl = planes.get(k.id); const lg = logos.get(k.id)
          return {
            ...k,
            ...(pl?.club_plan ? { clubPlan: pl.club_plan, planDesde: pl.club_plan_desde ?? null, planHasta: pl.club_plan_hasta ?? null, planOrigen: pl.club_plan_origen ?? 'pago' } : {}),
            ...(pl?.club_prueba_usada_en ? { pruebaUsada: true } : {}),
            ...(lg ? { patrocinadores: lg } : {}),
          }
        }),
        seguidos: ((s.data ?? []) as { club_id: string }[]).map((x) => x.club_id),
      }))
    } catch (e) {
      if (esErrorNoDisponible(e)) { recordar(false); poner((x) => ({ ...x, disponible: false, cargado: true })) }
    } finally {
      cargando = null
    }
  })()
  return cargando
}

/* ---------------------------- Acciones ---------------------------- */

const idLocal = () => `club-${(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)).slice(0, 8)}`

/** Propone un club nuevo (valida igual que el servidor). Devuelve el club creado. */
export async function crearClub(datos: DatosClub): Promise<Res<Club>> {
  const d = limpiarDatosClub(datos)
  if (Object.keys(validarClub(d)).length) return mal('Revisa los datos del club.')
  if (esDuplicadoExacto(estado.clubes, d)) return mal(traducirErrorClub('club_duplicado'))
  if (!modoRemoto || !supabase) {
    const dm = leerDemo()
    const yo = usuario ?? DEMO_ID
    const hoy = Date.now() - 86400000
    const recientes = (dm.propuestos[yo] ?? []).filter((t) => t > hoy)
    if (recientes.length >= MAX_CLUBES_POR_DIA) return mal(traducirErrorClub('club_limite'))
    const club: Club = { ...d, id: idLocal(), creadoPor: yo, verificado: false }
    dm.creados = [...dm.creados, club]
    dm.propuestos[yo] = [...recientes, Date.now()]
    dm.seguidos[yo] = [...new Set([...(dm.seguidos[yo] ?? (yo === DEMO_ID ? SEGUIDOS_DEMO : [])), club.id])]
    guardarDemo(); publicarDemo()
    return bien(club)
  }
  const r = await supabase.rpc('crear_club', parametros(d))
  if (r.error) return mal(traducirErrorClub(`${r.error.message} ${r.error.code ?? ''}`))
  await refrescarClubes()
  const club = estado.clubes.find((c) => c.id === r.data) ?? { ...d, id: String(r.data), creadoPor: usuario, verificado: false }
  return bien(club)
}

/** Edita un club propio (mientras no esté verificado). */
export async function editarClub(id: string, datos: DatosClub): Promise<Res> {
  const club = estado.clubes.find((c) => c.id === id)
  if (!club || !usuario || !puedeEditarClub(club, usuario)) return mal(traducirErrorClub('club_no_editable'))
  const d = limpiarDatosClub(datos)
  if (Object.keys(validarClub(d)).length) return mal('Revisa los datos del club.')
  if (esDuplicadoExacto(estado.clubes, d, id)) return mal(traducirErrorClub('club_duplicado'))
  if (!modoRemoto || !supabase) {
    const dm = leerDemo()
    dm.creados = dm.creados.map((c) => (c.id === id ? { ...c, ...d, superficie: d.superficie, web: d.web, telefono: d.telefono } : c))
    guardarDemo(); publicarDemo()
    return bien(undefined)
  }
  const r = await supabase.rpc('editar_club', { p_id: id, ...parametros(d) })
  if (r.error) return mal(traducirErrorClub(`${r.error.message} ${r.error.code ?? ''}`))
  await refrescarClubes()
  return bien(undefined)
}

/**
 * Guarda los patrocinadores de un club (solo su gestor; el servidor lo comprueba en `club_fijar_patrocinadores` y exige
 * Pro o plan Club/Club Pro). Sin servidor se guardan en el dispositivo.
 */
export async function fijarPatrocinadoresClub(id: string, lista: Patrocinador[]): Promise<Res> {
  const club = estado.clubes.find((c) => c.id === id)
  if (!club || !usuario || club.creadoPor !== usuario) return mal('Solo el gestor del club puede cambiar sus patrocinadores.')
  const limpia = normalizarPatrocinadores(lista, !modoRemoto)
  if (!modoRemoto || !supabase) {
    const dm = leerDemo()
    dm.patro = { ...(dm.patro ?? {}), [id]: limpia }
    guardarDemo(); publicarDemo()
    return bien(undefined)
  }
  const r = await supabase.rpc('club_fijar_patrocinadores', { p_club: id, p_lista: limpia })
  if (r.error) {
    const m = `${r.error.message} ${r.error.code ?? ''}`
    if (m.includes('plan_patrocinadores')) return mal('Los patrocinadores son de Pro y de los clubes con plan Club o Club Pro.')
    if (/could not find the function|does not exist|PGRST202|42883/i.test(m)) return mal('Los patrocinadores aún no están activos en el servidor.')
    return mal('No se pudieron guardar los patrocinadores.')
  }
  poner((e) => ({ ...e, clubes: e.clubes.map((c) => (c.id === id ? { ...c, patrocinadores: limpia } : c)) }))
  return bien(undefined)
}

/**
 * Empieza la prueba gratis de 14 días de un plan de club (solo su gestor; el servidor lo comprueba en `empezar_prueba_club`).
 * Una por club y una por usuario. Sin servidor se simula en el dispositivo. Devuelve la fecha de fin.
 */
export async function empezarPruebaClub(id: string, plan: PlanClub): Promise<Res<string>> {
  const club = estado.clubes.find((c) => c.id === id)
  if (!club || !usuario) return mal(traducirErrorClub('club_no_existe'))
  const p = puedeProbarClub(club, usuario, estado.pruebaClubUsada)
  if (!p.ok) return mal(p.motivo ?? 'No se puede empezar la prueba.')
  const ahora = Date.now()
  let hasta = finPruebaClub(ahora)
  if (!modoRemoto || !supabase) {
    const dm = leerDemo()
    dm.planes = { ...(dm.planes ?? {}), [id]: { clubPlan: plan, planDesde: new Date(ahora).toISOString(), planHasta: hasta, planOrigen: 'prueba', pruebaUsada: true } }
    dm.pruebaUsuarios = { ...(dm.pruebaUsuarios ?? {}), [usuario]: new Date(ahora).toISOString() }
    guardarDemo(); publicarDemo()
    return bien(hasta)
  }
  const r = await supabase.rpc('empezar_prueba_club', { p_club: id, p_plan: plan })
  if (r.error) return mal(traducirErrorPruebaClub(r.error.message ?? '', r.error.code))
  if (typeof r.data === 'string') hasta = r.data
  poner((e) => ({
    ...e, pruebaClubUsada: true,
    clubes: e.clubes.map((c) => (c.id === id ? { ...c, clubPlan: plan, planDesde: new Date(ahora).toISOString(), planHasta: hasta, planOrigen: 'prueba', pruebaUsada: true } : c)),
  }))
  void refrescarClubes()
  return bien(hasta)
}

/** Solo demo: borra los planes y pruebas de club simulados (la tarjeta «Modo demostración» de Planes). */
export function reiniciarPruebaClubDemo() {
  if (modoRemoto) return
  const dm = leerDemo()
  dm.planes = {}; dm.pruebaUsuarios = {}
  guardarDemo(); publicarDemo()
}

/** Sigue o deja de seguir un club (con servidor, el cambio es inmediato en pantalla y luego se confirma). */
export async function alternarSeguir(id: string): Promise<Res<boolean>> {
  const sigue = estado.seguidos.includes(id)
  if (!sigue && estado.seguidos.length >= MAX_CLUBES_SEGUIDOS) return mal(traducirErrorClub('club_seguidos_limite'))
  const nuevos = sigue ? estado.seguidos.filter((x) => x !== id) : [...estado.seguidos, id]
  const anterior = estado.seguidos
  poner((e) => ({ ...e, seguidos: nuevos }))
  if (!modoRemoto || !supabase) {
    const dm = leerDemo()
    dm.seguidos[usuario ?? DEMO_ID] = nuevos
    guardarDemo()
    return bien(!sigue)
  }
  const r = await supabase.rpc(sigue ? 'club_dejar' : 'club_seguir', { p_club: id })
  if (r.error) { poner((e) => ({ ...e, seguidos: anterior })); return mal(traducirErrorClub(`${r.error.message} ${r.error.code ?? ''}`)) }
  return bien(!sigue)
}

/** Restablece los clubes propuestos y seguidos de la demo (con «Restablecer datos de prueba»). */
export function restablecerClubesDemo() {
  if (modoRemoto) return
  demo = { creados: [], seguidos: {}, propuestos: {}, planes: {}, pruebaUsuarios: {} }
  guardarDemo(); publicarDemo()
}

/* ---------------------------- Ranking del club ---------------------------- */

interface FilaRanking { jugador: string; partidos: number; victorias: number; nivel: number | string }
export interface ResumenClub { ranking: FilaRankingClub[]; partidosMes: number | null; jugadores90: number | null; cargando: boolean }

/**
 * Ranking del club. Con servidor lo pide a club_ranking / club_resumen (partidos confirmados de 90 días, sin datos privados);
 * si falla o no hay servidor, se calcula en local con los partidos cargados.
 */
export function useRankingClub(clubId: string, local: FilaRankingClub[]): ResumenClub {
  const [remoto, setRemoto] = useState<{ id: string; ranking: FilaRankingClub[]; mes: number; j90: number } | null>(null)
  const { disponible } = useClubes()
  useEffect(() => {
    if (!modoRemoto || !supabase || disponible !== true) return
    let vivo = true
    const sb = supabase
    void (async () => {
      try {
        const [r, s] = await Promise.all([sb.rpc('club_ranking', { p_club: clubId }), sb.rpc('club_resumen', { p_club: clubId })])
        if (r.error || s.error || !vivo) return
        const fila = ((s.data ?? []) as { partidos_mes: number; jugadores_90: number }[])[0]
        setRemoto({
          id: clubId, mes: fila?.partidos_mes ?? 0, j90: fila?.jugadores_90 ?? 0,
          ranking: ((r.data ?? []) as FilaRanking[]).map((x) => ({ jugador: x.jugador, partidos: x.partidos, victorias: x.victorias, nivel: Number(x.nivel) })),
        })
      } catch { /* se queda con el cálculo local */ }
    })()
    return () => { vivo = false }
  }, [clubId, disponible])
  if (remoto && remoto.id === clubId) return { ranking: remoto.ranking, partidosMes: remoto.mes, jugadores90: remoto.j90, cargando: false }
  return { ranking: local, partidosMes: null, jugadores90: null, cargando: modoRemoto }
}

/** Ranking local (con los partidos ya cargados) para un club. */
export function rankingLocal(clubId: string): FilaRankingClub[] {
  const { matches, players } = getState()
  const nivel = new Map(players.map((p) => [p.id, p.nivel]))
  return rankingDelClub(matches, clubId, estado.clubes, (id) => nivel.get(id) ?? 0)
}
