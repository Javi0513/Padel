/**
 * Estado y acciones de Coach (v0.24). Con Supabase usa las tablas y funciones de 0015_coach.sql; sin él (modo local/demo) todo vive
 * en localStorage, con un coach de ejemplo («Mi coach») y, a petición, un coach demo con 8 alumnos, grupos, clases y ejercicios.
 * Si el servidor aún no tiene la migración, `disponible` queda en false y Coach se oculta sin errores.
 */
import { useSyncExternalStore } from 'react'
import { esErrorNoDisponible } from '../lib/push'
import { modoRemoto, supabase } from '../lib/supabase'
import { clubPlanVigente, limiteDeError, PRUEBA_COACH_DIAS } from '../lib/planes'
import {
  alumnosActivos, esAlumnoDe, fechaFinPruebaCoach, fechasSemanales, perfilDesdeDatos, planCoachPropio, planCoachVigente, puedeAceptarAlumno,
  puedeEmpezarPruebaCoach, rutaJugada, SIN_PLAN_COACH, traducirErrorCoach, validarArchivoJugada, validarClase, validarPerfilCoach,
  type AsistenteClase, type ClaseCoach, type DatosClase, type DatosPerfilCoach, type EjercicioCoach, type GrupoClase, type InfoPlanCoach,
  type JugadaCompartida, type NotaCoach, type PerfilCoach, type PlanCoachVigente, type RelacionAlumno,
} from '../lib/coach'
import { getClubes, type Res } from './clubes'
import { mostrarLimite } from './limites'
import { DEMO_ID } from './types'
import { sembrarCoachDemo, sembrarEjemploCoach, type DatosCoach } from './coachDemo'
import { clave } from '../lib/entorno'

export type { Res }
const bien = <T,>(valor: T): Res<T> => ({ ok: true, valor })
const mal = (error: string): Res<never> => ({ ok: false, error })

export type VistaCoach = 'coach' | 'alumno'

export interface EstadoCoach {
  /** null = aún sin saber (con servidor). false = la migración 0015 no está aplicada: Coach se oculta. */
  disponible: boolean | null
  cargado: boolean
  yo: string | null
  perfiles: Record<string, PerfilCoach>
  relaciones: RelacionAlumno[]
  grupos: GrupoClase[]
  clases: ClaseCoach[]
  notas: NotaCoach[]
  ejercicios: EjercicioCoach[]
  jugadas: JugadaCompartida[]
  /** Mi plan Coach (columnas de profiles, 0015) */
  plan: InfoPlanCoach
  /** Plan que vale ahora: propio, incluido por un club con plan, o ninguno */
  vigente: PlanCoachVigente
  /** Código de invitación vigente del coach (enlace y QR) */
  codigo: string | null
  /** Vista elegida (solo importa para quien es coach y alumno a la vez) */
  vista: VistaCoach
}

const CLAVE_OK = clave('palazo-coach-ok')
const CLAVE_DEMO = clave('palazo-coach-demo-v1')

const vacio = (): EstadoCoach => ({
  disponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_OK) === '1' ? true : null } catch { return null } })() : true,
  cargado: false, yo: null, perfiles: {}, relaciones: [], grupos: [], clases: [], notas: [], ejercicios: [], jugadas: [],
  plan: SIN_PLAN_COACH, vigente: null, codigo: null, vista: 'coach',
})

let estado: EstadoCoach = vacio()
const oyentes = new Set<() => void>()
export const getCoach = () => estado
function poner(f: (e: EstadoCoach) => EstadoCoach) { estado = f(estado); oyentes.forEach((o) => o()) }
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
export const suscribirCoach = suscribir
export const useCoach = (): EstadoCoach => useSyncExternalStore(suscribir, getCoach, getCoach)
/** ¿Se puede mostrar Coach? (con servidor, solo si la migración 0015 está aplicada) */
export const useCoachDisponible = () => useCoach().disponible === true

const recordar = (v: boolean) => { try { if (v) localStorage.setItem(CLAVE_OK, '1'); else localStorage.removeItem(CLAVE_OK) } catch { /* sin almacenamiento */ } }

/** ¿Es coach el usuario? (tiene ficha activa) */
export const esCoach = (e: EstadoCoach): boolean => !!e.yo && !!e.perfiles[e.yo]?.activo
export const miPerfilCoach = (e: EstadoCoach): PerfilCoach | undefined => (e.yo ? e.perfiles[e.yo] : undefined)
export const idUnico = (p: string) => `${p}-${(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)).slice(0, 8)}`

/* ---------------------------- Modo demo ---------------------------- */

interface DatosDemo extends DatosCoach {
  planes: Record<string, InfoPlanCoach>
  codigos: Record<string, string>
  vistas: Record<string, VistaCoach>
  ejemplo: Record<string, boolean>
  sembrado: Record<string, boolean>
}

let demo: DatosDemo | null = null

function leerDemo(): DatosDemo {
  if (demo) return demo
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? 'null') as Partial<DatosDemo> | null
    if (raw && typeof raw === 'object' && raw.perfiles) {
      demo = {
        perfiles: raw.perfiles ?? {}, relaciones: raw.relaciones ?? [], grupos: raw.grupos ?? [], clases: raw.clases ?? [], notas: raw.notas ?? [],
        ejercicios: raw.ejercicios ?? [], jugadas: raw.jugadas ?? [], planes: raw.planes ?? {}, codigos: raw.codigos ?? {}, vistas: raw.vistas ?? {},
        ejemplo: raw.ejemplo ?? {}, sembrado: raw.sembrado ?? {},
      }
    }
  } catch { /* se siembra de nuevo */ }
  return (demo ??= vacioDemo())
}
const vacioDemo = (): DatosDemo => ({ perfiles: {}, relaciones: [], grupos: [], clases: [], notas: [], ejercicios: [], jugadas: [], planes: {}, codigos: {}, vistas: {}, ejemplo: {}, sembrado: {} })
const guardarDemo = () => { try { localStorage.setItem(CLAVE_DEMO, JSON.stringify(demo)) } catch { /* sin almacenamiento */ } }
const urlsDemo = new Map<string, string>()

/** Publica en el estado lo que me afecta (como coach o como alumno). */
function publicarDemo() {
  const d = leerDemo()
  const yo = estado.yo ?? ''
  const mios = new Set<string>([yo])
  for (const r of d.relaciones) if (r.alumno === yo || r.coach === yo) { mios.add(r.coach); mios.add(r.alumno) }
  const grupos = d.grupos.filter((g) => g.coach === yo || g.miembros.includes(yo))
  const gids = new Set(grupos.map((g) => g.id))
  const plan = d.planes[yo] ?? SIN_PLAN_COACH
  const p = d.perfiles[yo]
  const clubes = getClubes().clubes
  const incluido = !!p?.clubesGestor.some((id) => clubPlanVigente(clubes.find((c) => c.id === id)) !== null)
  poner((e) => ({
    ...e, disponible: true, cargado: true,
    perfiles: d.perfiles, relaciones: d.relaciones.filter((r) => r.coach === yo || r.alumno === yo),
    grupos, clases: d.clases.filter((c) => c.coach === yo || c.asistentes.some((a) => a.alumno === yo) || (c.grupoId && gids.has(c.grupoId))),
    notas: d.notas.filter((n) => n.coach === yo || (n.alumno === yo && n.visibilidad === 'alumno')),
    ejercicios: d.ejercicios.filter((x) => x.coach === yo || x.alumno === yo), jugadas: d.jugadas.filter((j) => j.coach === yo || j.alumno === yo),
    plan, vigente: planCoachVigente(plan, incluido),
    codigo: Object.entries(d.codigos).find(([, c]) => c === yo)?.[0] ?? null, vista: d.vistas[yo] ?? 'coach',
  }))
}

const mutarDemo = (f: (d: DatosDemo) => void) => { const d = leerDemo(); f(d); guardarDemo(); publicarDemo() }

/* ---------------------------- Servidor ---------------------------- */

let usuario: string | null = null
let cargando: Promise<void> | null = null

/** Llamar al cambiar de sesión (App.tsx). */
export function fijarUsuarioCoach(id: string | null) {
  if (usuario === id) return
  usuario = id
  poner((e) => ({ ...vacio(), yo: id, disponible: modoRemoto ? e.disponible : true }))
  if (!id) return
  if (modoRemoto) void refrescarCoach()
  else {
    const d = leerDemo()
    if (id === DEMO_ID && !d.sembrado[id]) { sembrarCoachDemo(d); d.sembrado[id] = true; guardarDemo() }
    publicarDemo()
  }
}

interface FilaCoach { usuario: string; bio: string; nivel_min: number | string; nivel_max: number | string; zona: string; precio_individual: number | string | null; precio_grupal: number | string | null; contacto: boolean; activo: boolean }
interface FilaClubCoach { coach: string; club: string; declarado: boolean; por_gestor: boolean }

const num = (v: number | string | null): number | null => (v === null || v === undefined ? null : Number(v))
const perfilDeFila = (f: FilaCoach, cc: FilaClubCoach[]): PerfilCoach => ({
  usuario: f.usuario, bio: f.bio ?? '', nivelMin: Number(f.nivel_min), nivelMax: Number(f.nivel_max), zona: f.zona ?? '', precioIndividual: num(f.precio_individual),
  precioGrupal: num(f.precio_grupal), contacto: !!f.contacto, activo: f.activo !== false,
  clubes: cc.filter((x) => x.coach === f.usuario && x.declarado).map((x) => x.club), clubesGestor: cc.filter((x) => x.coach === f.usuario && x.por_gestor).map((x) => x.club),
})

/** Vuelve a leer todo lo mío. Si falta la migración 0015, Coach se oculta sin errores. */
export async function refrescarCoach(): Promise<void> {
  if (!modoRemoto || !supabase || !usuario) return
  if (cargando) return cargando
  const yo = usuario
  const sb = supabase
  cargando = (async () => {
    try {
      const rel = await sb.from('coach_alumnos').select('id, coach, alumno, estado, desde')
      if (rel.error) throw rel.error
      const relaciones: RelacionAlumno[] = ((rel.data ?? []) as { id: string; coach: string; alumno: string; estado: 'solicitud' | 'activo'; desde: string | null }[])
        .map((r) => ({ id: r.id, coach: r.coach, alumno: r.alumno, estado: r.estado, desde: r.desde }))
      const ids = [...new Set([yo, ...relaciones.map((r) => r.coach)])]
      const [co, cc, gr, gm, cl, asi, no, ej, ju, co2, pr, vg, inv] = await Promise.all([
        sb.from('coaches').select('*').in('usuario', ids),
        sb.from('coaches_club').select('coach, club, declarado, por_gestor').in('coach', ids),
        sb.from('coach_grupos').select('id, coach, nombre, descripcion'),
        sb.from('coach_grupo_miembros').select('grupo, alumno'),
        sb.from('coach_clases').select('id, coach, tipo, grupo, alumno, titulo, inicio, duracion_min, club, lugar, plazas, estado, serie').order('inicio'),
        sb.from('coach_clase_asistentes').select('clase, alumno, confirmacion, asistencia'),
        sb.from('coach_notas').select('id, coach, alumno, tipo, visibilidad, texto, creado').order('creado', { ascending: false }),
        sb.from('coach_ejercicios').select('id, coach, alumno, titulo, descripcion, estado, hecho_en, creado').order('creado', { ascending: false }),
        sb.from('coach_jugadas').select('id, alumno, coach, titulo, ruta, tamano, creado').order('creado', { ascending: false }),
        sb.from('coach_comentarios_jugada').select('id, jugada, autor, texto, segundo, creado').order('creado'),
        sb.from('profiles').select('coach_plan_desde, coach_plan_hasta, coach_plan_origen, prueba_coach_usada_en').eq('id', yo).maybeSingle(),
        sb.rpc('coach_plan_vigente', { p_usuario: yo }),
        sb.from('coach_invitaciones').select('codigo').eq('estado', 'pendiente').gt('caduca_en', new Date().toISOString()).limit(1),
      ])
      for (const r of [co, cc, gr, gm, cl, asi, no, ej, ju, co2]) if (r.error) throw r.error
      if (usuario !== yo) return
      const filasClub = (cc.data ?? []) as FilaClubCoach[]
      const perfiles: Record<string, PerfilCoach> = {}
      for (const f of (co.data ?? []) as FilaCoach[]) perfiles[f.usuario] = perfilDeFila(f, filasClub)
      const miembros = (gm.data ?? []) as { grupo: string; alumno: string }[]
      const asist = (asi.data ?? []) as { clase: string; alumno: string; confirmacion: AsistenteClase['confirmacion']; asistencia: AsistenteClase['asistencia'] }[]
      const comentarios = (co2.data ?? []) as { id: string; jugada: string; autor: string; texto: string; segundo: number | null; creado: string }[]
      const pf = (pr.data ?? null) as { coach_plan_desde: string | null; coach_plan_hasta: string | null; coach_plan_origen: InfoPlanCoach['origen']; prueba_coach_usada_en: string | null } | null
      recordar(true)
      poner((e) => ({
        ...e, disponible: true, cargado: true, perfiles: { ...e.perfiles, ...perfiles }, relaciones,
        grupos: ((gr.data ?? []) as { id: string; coach: string; nombre: string; descripcion: string }[]).map((g) => ({ ...g, miembros: miembros.filter((m) => m.grupo === g.id).map((m) => m.alumno) })),
        clases: ((cl.data ?? []) as { id: string; coach: string; tipo: 'individual' | 'grupo'; grupo: string | null; alumno: string | null; titulo: string; inicio: string; duracion_min: number; club: string | null; lugar: string; plazas: number | null; estado: ClaseCoach['estado']; serie: string | null }[])
          .map((c) => ({
            id: c.id, coach: c.coach, tipo: c.tipo, grupoId: c.grupo, alumnoId: c.alumno, titulo: c.titulo, inicio: c.inicio, duracionMin: c.duracion_min, clubId: c.club, lugar: c.lugar,
            plazas: c.plazas, estado: c.estado, serie: c.serie,
            asistentes: asist.filter((a) => a.clase === c.id).map((a) => ({ alumno: a.alumno, confirmacion: a.confirmacion, asistencia: a.asistencia })),
          })),
        notas: ((no.data ?? []) as NotaCoach[]),
        ejercicios: ((ej.data ?? []) as { id: string; coach: string; alumno: string; titulo: string; descripcion: string; estado: 'pendiente' | 'hecho'; hecho_en: string | null; creado: string }[])
          .map((x) => ({ id: x.id, coach: x.coach, alumno: x.alumno, titulo: x.titulo, descripcion: x.descripcion, estado: x.estado, hechoEn: x.hecho_en, creado: x.creado })),
        jugadas: ((ju.data ?? []) as { id: string; alumno: string; coach: string; titulo: string; ruta: string; tamano: number; creado: string }[])
          .map((j) => ({ ...j, comentarios: comentarios.filter((c) => c.jugada === j.id).map((c) => ({ id: c.id, autor: c.autor, texto: c.texto, segundo: c.segundo, creado: c.creado })) })),
        plan: { desde: pf?.coach_plan_desde ?? null, hasta: pf?.coach_plan_hasta ?? null, origen: pf?.coach_plan_origen ?? null, pruebaUsada: !!pf?.prueba_coach_usada_en },
        vigente: vg.error ? null : ((vg.data as PlanCoachVigente) ?? null),
        codigo: ((inv.data ?? []) as { codigo: string }[])[0]?.codigo ?? null,
      }))
    } catch (e) {
      if (esErrorNoDisponible(e)) { recordar(false); poner((x) => ({ ...x, disponible: false, cargado: true })) }
    } finally {
      cargando = null
    }
  })()
  return cargando
}

/** Llama a una función del servidor y vuelve a leer lo mío. */
async function rpc<T = unknown>(nombre: string, params?: Record<string, unknown>): Promise<Res<T>> {
  if (!supabase) return mal('No hay servidor.')
  const r = await supabase.rpc(nombre, params)
  if (r.error) {
    if (limiteDeError(r.error) === 'alumnos') mostrarLimite('alumnos')
    return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  }
  await refrescarCoach()
  return bien(r.data as T)
}

const requiereSesion = (): string | null => usuario

/* ---------------------------- Ficha del coach ---------------------------- */

/** Activa «Soy coach» (o guarda los cambios de la ficha). Solo clubes del catálogo. */
export async function guardarPerfilCoach(datos: DatosPerfilCoach): Promise<Res<PerfilCoach>> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  if (Object.keys(validarPerfilCoach(datos)).length) return mal('Revisa los datos de la ficha.')
  const previo = estado.perfiles[yo]
  const perfil = perfilDesdeDatos(yo, datos, previo)
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.perfiles[yo] = { ...perfil, clubesGestor: d.perfiles[yo]?.clubesGestor ?? [] } })
    return bien(estado.perfiles[yo])
  }
  const fila = { usuario: yo, bio: perfil.bio, nivel_min: perfil.nivelMin, nivel_max: perfil.nivelMax, zona: perfil.zona, precio_individual: perfil.precioIndividual, precio_grupal: perfil.precioGrupal, contacto: perfil.contacto, activo: true }
  const r = await supabase.from('coaches').upsert(fila, { onConflict: 'usuario' })
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  const c = await supabase.rpc('coach_clubes_declarar', { p_clubes: perfil.clubes })
  if (c.error) return mal(traducirErrorCoach(c.error.message ?? '', c.error.code))
  await refrescarCoach()
  return bien(estado.perfiles[yo] ?? perfil)
}

/** Deja de ser coach (la ficha se oculta; los alumnos y el historial se conservan). */
export async function desactivarCoach(): Promise<Res> {
  const yo = requiereSesion()
  if (!yo || !estado.perfiles[yo]) return mal('No eres coach.')
  if (!modoRemoto || !supabase) { mutarDemo((d) => { d.perfiles[yo] = { ...d.perfiles[yo], activo: false } }); return bien(undefined) }
  const r = await supabase.from('coaches').update({ activo: false }).eq('usuario', yo)
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await refrescarCoach()
  return bien(undefined)
}

/** Ficha de un coach (la tengo ya o la pido al servidor). */
export async function cargarPerfilCoach(id: string): Promise<PerfilCoach | null> {
  if (estado.perfiles[id]) return estado.perfiles[id]
  if (!modoRemoto || !supabase) return null
  try {
    const [c, cc] = await Promise.all([supabase.from('coaches').select('*').eq('usuario', id).maybeSingle(), supabase.from('coaches_club').select('coach, club, declarado, por_gestor').eq('coach', id)])
    if (c.error || !c.data) return null
    const p = perfilDeFila(c.data as FilaCoach, (cc.data ?? []) as FilaClubCoach[])
    poner((e) => ({ ...e, perfiles: { ...e.perfiles, [id]: p } }))
    return p
  } catch { return null }
}

/** Coaches que dan clase en un club (los que lo han indicado y los incluidos por el gestor). */
export async function coachesDeClub(clubId: string): Promise<PerfilCoach[]> {
  if (!modoRemoto || !supabase) return Object.values(leerDemo().perfiles).filter((p) => p.activo && (p.clubes.includes(clubId) || p.clubesGestor.includes(clubId)))
  try {
    const cc = await supabase.from('coaches_club').select('coach, club, declarado, por_gestor').eq('club', clubId)
    const ids = ((cc.data ?? []) as FilaClubCoach[]).map((x) => x.coach)
    if (!ids.length) return []
    const [c, todos] = await Promise.all([supabase.from('coaches').select('*').in('usuario', ids).eq('activo', true), supabase.from('coaches_club').select('coach, club, declarado, por_gestor').in('coach', ids)])
    return ((c.data ?? []) as FilaCoach[]).map((f) => perfilDeFila(f, (todos.data ?? []) as FilaClubCoach[]))
  } catch { return [] }
}

/** Coaches activos (para que el gestor de un club añada a uno al plan del club). */
export async function listarCoaches(limite = 60): Promise<PerfilCoach[]> {
  if (!modoRemoto || !supabase) return Object.values(leerDemo().perfiles).filter((p) => p.activo).slice(0, limite)
  try {
    const c = await supabase.from('coaches').select('*').eq('activo', true).limit(limite)
    const ids = ((c.data ?? []) as FilaCoach[]).map((f) => f.usuario)
    const cc = ids.length ? await supabase.from('coaches_club').select('coach, club, declarado, por_gestor').in('coach', ids) : { data: [] }
    return ((c.data ?? []) as FilaCoach[]).map((f) => perfilDeFila(f, (cc.data ?? []) as FilaClubCoach[]))
  } catch { return [] }
}

/** El gestor del club incluye (o quita) a un coach en el plan del club. */
export async function incluirCoachEnClub(clubId: string, coachId: string, incluir: boolean): Promise<Res> {
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => {
      const p = d.perfiles[coachId]
      if (p) d.perfiles[coachId] = { ...p, clubesGestor: incluir ? [...new Set([...p.clubesGestor, clubId])] : p.clubesGestor.filter((x) => x !== clubId) }
    })
    return bien(undefined)
  }
  const r = await rpc('club_coach_incluir', { p_club: clubId, p_coach: coachId, p_incluir: incluir })
  return r.ok ? bien(undefined) : r
}

/* ---------------------------- Alumnos ---------------------------- */

export async function solicitarSerAlumno(coachId: string): Promise<Res> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  if (yo === coachId) return mal('No puedes ser tu propio alumno.')
  if (estado.relaciones.some((r) => r.coach === coachId && r.alumno === yo)) return mal('Ya has enviado la solicitud o ya eres su alumno.')
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.relaciones.push({ id: idUnico('rel'), coach: coachId, alumno: yo, estado: 'solicitud', desde: null }) })
    return bien(undefined)
  }
  const r = await rpc('coach_solicitar', { p_coach: coachId })
  return r.ok ? bien(undefined) : r
}

/** El coach acepta o rechaza una solicitud. Aceptar respeta el límite del plan Gratis. */
export async function responderSolicitud(alumnoId: string, aceptar: boolean): Promise<Res> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  if (aceptar && !puedeAceptarAlumno(alumnosActivos(estado.relaciones, yo).length, estado.vigente)) { mostrarLimite('alumnos'); return mal(traducirErrorCoach('plan_limite_alumnos')) }
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => {
      d.relaciones = aceptar
        ? d.relaciones.map((r) => (r.coach === yo && r.alumno === alumnoId && r.estado === 'solicitud' ? { ...r, estado: 'activo' as const, desde: new Date().toISOString() } : r))
        : d.relaciones.filter((r) => !(r.coach === yo && r.alumno === alumnoId && r.estado === 'solicitud'))
    })
    return bien(undefined)
  }
  const r = await rpc('coach_responder_solicitud', { p_alumno: alumnoId, p_aceptar: aceptar })
  return r.ok ? bien(undefined) : r
}

/** Código de invitación del coach (enlace y QR). Uno nuevo anula el anterior. */
export async function crearCodigoCoach(): Promise<Res<string>> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  if (!modoRemoto || !supabase) {
    const codigo = `COACH${Math.random().toString(36).slice(2, 5).toUpperCase()}`.replace(/[^A-Z0-9]/g, 'X').slice(0, 8).padEnd(8, 'X')
    mutarDemo((d) => { for (const k of Object.keys(d.codigos)) if (d.codigos[k] === yo) delete d.codigos[k]; d.codigos[codigo] = yo })
    return bien(codigo)
  }
  const r = await rpc<string>('coach_codigo_crear')
  return r
}

export interface InfoCodigoCoach { coach: string; nombre: string; yaAlumno: boolean }
export async function infoCodigoCoach(codigo: string): Promise<Res<InfoCodigoCoach>> {
  const c = codigo.trim().toUpperCase()
  if (!modoRemoto || !supabase) {
    const coach = leerDemo().codigos[c]
    if (!coach) return mal(traducirErrorCoach('codigo_invalido'))
    return bien({ coach, nombre: '', yaAlumno: esAlumnoDe(estado.relaciones, coach, usuario ?? '') })
  }
  const r = await supabase.rpc('coach_info_codigo', { p_codigo: c })
  const f = ((r.data ?? []) as { coach: string; nombre: string; ya_alumno: boolean }[])[0]
  if (r.error || !f) return mal(traducirErrorCoach(r.error?.message ?? 'codigo_invalido', r.error?.code))
  return bien({ coach: f.coach, nombre: f.nombre, yaAlumno: !!f.ya_alumno })
}

/** El alumno se une con el código o el QR del coach: entra directo. */
export async function unirseConCodigo(codigo: string): Promise<Res<string>> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  const c = codigo.trim().toUpperCase()
  if (!modoRemoto || !supabase) {
    const coach = leerDemo().codigos[c]
    if (!coach) return mal(traducirErrorCoach('codigo_invalido'))
    if (coach === yo) return mal('Es tu propio enlace.')
    if (esAlumnoDe(leerDemo().relaciones, coach, yo)) return bien(coach)
    if (!puedeAceptarAlumno(alumnosActivos(leerDemo().relaciones, coach).length, planCoachVigente(leerDemo().planes[coach], false))) return mal(traducirErrorCoach('coach_completo'))
    mutarDemo((d) => { d.relaciones = [...d.relaciones.filter((r) => !(r.coach === coach && r.alumno === yo)), { id: idUnico('rel'), coach, alumno: yo, estado: 'activo', desde: new Date().toISOString() }] })
    return bien(coach)
  }
  const r = await rpc<string>('coach_unirse_codigo', { p_codigo: c })
  return r
}

/** El coach quita a un alumno o el alumno deja a su coach. */
export async function quitarAlumno(coachId: string, alumnoId: string): Promise<Res> {
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => {
      d.relaciones = d.relaciones.filter((r) => !(r.coach === coachId && r.alumno === alumnoId))
      d.grupos = d.grupos.map((g) => (g.coach === coachId ? { ...g, miembros: g.miembros.filter((m) => m !== alumnoId) } : g))
      const ahora = Date.now()
      d.clases = d.clases.map((c) => (c.coach === coachId && Date.parse(c.inicio) > ahora ? { ...c, asistentes: c.asistentes.filter((a) => a.alumno !== alumnoId) } : c))
    })
    return bien(undefined)
  }
  const r = await rpc('coach_quitar_alumno', { p_coach: coachId, p_alumno: alumnoId })
  return r.ok ? bien(undefined) : r
}

/* ---------------------------- Grupos ---------------------------- */

export async function crearGrupo(nombre: string, descripcion = ''): Promise<Res<string>> {
  const yo = requiereSesion()
  const n = nombre.trim()
  if (!yo || !estado.perfiles[yo]) return mal('Activa «Soy coach» primero.')
  if (n.length < 2 || n.length > 40) return mal('El nombre del grupo debe tener entre 2 y 40 caracteres.')
  if (!modoRemoto || !supabase) {
    const id = idUnico('gc')
    mutarDemo((d) => { d.grupos.push({ id, coach: yo, nombre: n, descripcion: descripcion.trim(), miembros: [] }) })
    return bien(id)
  }
  return rpc<string>('coach_grupo_crear', { p_nombre: n, p_descripcion: descripcion.trim() })
}

export async function ponerMiembroGrupo(grupoId: string, alumnoId: string, anadir: boolean): Promise<Res> {
  const yo = requiereSesion()
  if (!modoRemoto || !supabase) {
    if (anadir && !esAlumnoDe(estado.relaciones, yo ?? '', alumnoId)) return mal(traducirErrorCoach('sin_permiso'))
    mutarDemo((d) => {
      d.grupos = d.grupos.map((g) => (g.id === grupoId ? { ...g, miembros: anadir ? [...new Set([...g.miembros, alumnoId])] : g.miembros.filter((m) => m !== alumnoId) } : g))
      const ahora = Date.now()
      d.clases = d.clases.map((c) => {
        if (c.grupoId !== grupoId || Date.parse(c.inicio) <= ahora) return c
        if (anadir) return c.asistentes.some((a) => a.alumno === alumnoId) ? c : { ...c, asistentes: [...c.asistentes, { alumno: alumnoId, confirmacion: 'pendiente' as const, asistencia: null }] }
        return { ...c, asistentes: c.asistentes.filter((a) => a.alumno !== alumnoId) }
      })
    })
    return bien(undefined)
  }
  const r = await rpc('coach_grupo_miembro', { p_grupo: grupoId, p_alumno: alumnoId, p_anadir: anadir })
  return r.ok ? bien(undefined) : r
}

export async function borrarGrupo(grupoId: string): Promise<Res> {
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.grupos = d.grupos.filter((g) => g.id !== grupoId); d.clases = d.clases.map((c) => (c.grupoId === grupoId ? { ...c, grupoId: null } : c)) })
    return bien(undefined)
  }
  const r = await rpc('coach_grupo_borrar', { p_grupo: grupoId })
  return r.ok ? bien(undefined) : r
}

/** Aviso del coach al grupo (push con la preferencia «Avisos de mi coach» y mensaje en el chat). Devuelve a cuántos avisó. */
export async function avisarGrupo(grupoId: string, texto: string): Promise<Res<number>> {
  const t = texto.trim()
  if (t.length < 1 || t.length > 200) return mal('El aviso debe tener entre 1 y 200 caracteres.')
  const g = estado.grupos.find((x) => x.id === grupoId)
  if (!modoRemoto || !supabase) return bien(g?.miembros.length ?? 0)
  const r = await rpc<number>('coach_aviso_grupo', { p_grupo: grupoId, p_texto: t })
  return r
}

/* ---------------------------- Clases ---------------------------- */

export async function crearClase(datos: DatosClase): Promise<Res<string>> {
  const yo = requiereSesion()
  if (!yo || !estado.perfiles[yo]) return mal('Activa «Soy coach» primero.')
  const e = validarClase(datos)
  if (e) return mal(e)
  if (datos.tipo === 'individual' && !esAlumnoDe(estado.relaciones, yo, datos.alumnoId ?? '')) return mal(traducirErrorCoach('sin_permiso'))
  if (!modoRemoto || !supabase) {
    const serie = datos.semanas > 1 ? idUnico('serie') : null
    const miembros = datos.tipo === 'grupo' ? (estado.grupos.find((g) => g.id === datos.grupoId)?.miembros ?? []) : [datos.alumnoId!]
    const titulo = datos.titulo.trim() || (datos.tipo === 'grupo' ? (estado.grupos.find((g) => g.id === datos.grupoId)?.nombre ?? 'Clase') : 'Clase individual')
    let primera = ''
    mutarDemo((d) => {
      for (const inicio of fechasSemanales(datos.inicio, datos.semanas)) {
        const id = idUnico('clase')
        primera ||= id
        d.clases.push({
          id, coach: yo, tipo: datos.tipo, grupoId: datos.tipo === 'grupo' ? datos.grupoId : null, alumnoId: datos.tipo === 'individual' ? datos.alumnoId : null, titulo, inicio,
          duracionMin: datos.duracionMin, clubId: datos.clubId, lugar: datos.lugar.trim(), plazas: datos.plazas, estado: 'programada', serie,
          asistentes: miembros.map((alumno) => ({ alumno, confirmacion: 'pendiente' as const, asistencia: null })),
        })
      }
    })
    return bien(primera)
  }
  return rpc<string>('coach_clase_crear', {
    p_tipo: datos.tipo, p_grupo: datos.grupoId, p_alumno: datos.alumnoId, p_titulo: datos.titulo.trim(), p_inicio: datos.inicio, p_duracion: datos.duracionMin,
    p_club: datos.clubId, p_lugar: datos.lugar.trim(), p_plazas: datos.plazas, p_semanas: datos.semanas,
  })
}

/** Cancela una clase (y, con `serie`, las siguientes de su serie). Los asistentes reciben un aviso. */
export async function cancelarClase(claseId: string, serie = false): Promise<Res<number>> {
  if (!modoRemoto || !supabase) {
    let n = 0
    mutarDemo((d) => {
      const c = d.clases.find((x) => x.id === claseId)
      if (!c) return
      d.clases = d.clases.map((x) => {
        const entra = x.id === claseId || (serie && c.serie && x.serie === c.serie && x.inicio >= c.inicio)
        if (entra && x.estado === 'programada') { n++; return { ...x, estado: 'cancelada' as const } }
        return x
      })
    })
    return bien(n)
  }
  return rpc<number>('coach_clase_cancelar', { p_clase: claseId, p_serie: serie })
}

/** El alumno confirma «Voy» o «No voy». */
export async function confirmarAsistencia(claseId: string, voy: boolean): Promise<Res> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  const c = estado.clases.find((x) => x.id === claseId)
  if (!c) return mal('La clase ya no existe.')
  if (!modoRemoto || !supabase) {
    if (voy && c.plazas !== null && c.asistentes.filter((a) => a.confirmacion === 'voy' && a.alumno !== yo).length >= c.plazas) return mal(traducirErrorCoach('clase_completa'))
    mutarDemo((d) => { d.clases = d.clases.map((x) => (x.id === claseId ? { ...x, asistentes: x.asistentes.map((a) => (a.alumno === yo ? { ...a, confirmacion: voy ? 'voy' as const : 'no_voy' as const } : a)) } : x)) })
    return bien(undefined)
  }
  const r = await rpc('coach_clase_confirmar', { p_clase: claseId, p_voy: voy })
  return r.ok ? bien(undefined) : r
}

/** Pase de lista del coach: `lista` = alumno → asistió (true) o faltó (false). */
export async function pasarLista(claseId: string, lista: Record<string, boolean>): Promise<Res> {
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => {
      d.clases = d.clases.map((x) => (x.id === claseId
        ? { ...x, estado: 'realizada' as const, asistentes: x.asistentes.map((a) => (a.alumno in lista ? { ...a, asistencia: lista[a.alumno] ? 'asistio' as const : 'falto' as const } : a)) }
        : x))
    })
    return bien(undefined)
  }
  const r = await rpc('coach_pasar_lista', { p_clase: claseId, p_lista: Object.entries(lista).map(([alumno, asistio]) => ({ alumno, asistio })) })
  return r.ok ? bien(undefined) : r
}

/* ---------------------------- Notas y ejercicios ---------------------------- */

export async function crearNota(alumnoId: string, texto: string, tipo: NotaCoach['tipo'], visibilidad: NotaCoach['visibilidad']): Promise<Res> {
  const yo = requiereSesion()
  const t = texto.trim()
  if (!yo) return mal('No hay sesión.')
  if (t.length < 1 || t.length > 1000) return mal('La nota debe tener entre 1 y 1000 caracteres.')
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.notas.unshift({ id: idUnico('nota'), coach: yo, alumno: alumnoId, tipo, visibilidad, texto: t, creado: new Date().toISOString() }) })
    return bien(undefined)
  }
  const r = await supabase.from('coach_notas').insert({ coach: yo, alumno: alumnoId, tipo, visibilidad, texto: t })
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await refrescarCoach()
  return bien(undefined)
}

export async function borrarNota(id: string): Promise<Res> {
  if (!modoRemoto || !supabase) { mutarDemo((d) => { d.notas = d.notas.filter((n) => n.id !== id) }); return bien(undefined) }
  const r = await supabase.from('coach_notas').delete().eq('id', id)
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await refrescarCoach()
  return bien(undefined)
}

export async function crearEjercicio(alumnoId: string, titulo: string, descripcion: string): Promise<Res> {
  const yo = requiereSesion()
  const t = titulo.trim()
  if (!yo) return mal('No hay sesión.')
  if (t.length < 1 || t.length > 80) return mal('El título debe tener entre 1 y 80 caracteres.')
  if (descripcion.trim().length > 500) return mal('La descripción admite hasta 500 caracteres.')
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.ejercicios.unshift({ id: idUnico('ej'), coach: yo, alumno: alumnoId, titulo: t, descripcion: descripcion.trim(), estado: 'pendiente', hechoEn: null, creado: new Date().toISOString() }) })
    return bien(undefined)
  }
  const r = await supabase.from('coach_ejercicios').insert({ coach: yo, alumno: alumnoId, titulo: t, descripcion: descripcion.trim() })
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await refrescarCoach()
  return bien(undefined)
}

export async function borrarEjercicio(id: string): Promise<Res> {
  if (!modoRemoto || !supabase) { mutarDemo((d) => { d.ejercicios = d.ejercicios.filter((e) => e.id !== id) }); return bien(undefined) }
  const r = await supabase.from('coach_ejercicios').delete().eq('id', id)
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await refrescarCoach()
  return bien(undefined)
}

/** El alumno marca un ejercicio como hecho (o vuelve a pendiente). */
export async function marcarEjercicio(id: string, hecho: boolean): Promise<Res> {
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.ejercicios = d.ejercicios.map((e) => (e.id === id ? { ...e, estado: hecho ? 'hecho' as const : 'pendiente' as const, hechoEn: hecho ? new Date().toISOString() : null } : e)) })
    return bien(undefined)
  }
  const r = await rpc('coach_ejercicio_estado', { p_ejercicio: id, p_hecho: hecho })
  return r.ok ? bien(undefined) : r
}

/* ---------------------------- Jugadas compartidas ---------------------------- */

/** El alumno comparte con su coach un vídeo de jugada (≤ 25 MB) en el bucket privado `jugadas-coach`. Sin servidor se queda en el dispositivo. */
export async function compartirJugada(coachId: string, titulo: string, archivo: File): Promise<Res<string>> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  const e = validarArchivoJugada(archivo)
  if (e) return mal(e)
  if (!esAlumnoDe(estado.relaciones, coachId, yo)) return mal(traducirErrorCoach('sin_permiso'))
  const id = idUnico('jug')
  if (!modoRemoto || !supabase) {
    urlsDemo.set(id, URL.createObjectURL(archivo))
    mutarDemo((d) => { d.jugadas.unshift({ id, alumno: yo, coach: coachId, titulo: titulo.trim().slice(0, 80), ruta: rutaJugada(yo, coachId, id, archivo.type), tamano: archivo.size, creado: new Date().toISOString(), comentarios: [] }) })
    return bien(id)
  }
  const uuid = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : id
  const ruta = rutaJugada(yo, coachId, uuid, archivo.type)
  const up = await supabase.storage.from('jugadas-coach').upload(ruta, archivo, { contentType: archivo.type, upsert: false })
  if (up.error) return mal('No se pudo subir el vídeo. Comprueba tu conexión e inténtalo de nuevo.')
  const ins = await supabase.from('coach_jugadas').insert({ alumno: yo, coach: coachId, titulo: titulo.trim().slice(0, 80), ruta, tamano: archivo.size })
  if (ins.error) { await supabase.storage.from('jugadas-coach').remove([ruta]); return mal(traducirErrorCoach(ins.error.message ?? '', ins.error.code)) }
  await refrescarCoach()
  return bien(uuid)
}

/** Dirección temporal para ver el vídeo (con servidor, firmada 1 hora). null si no hay vídeo en este dispositivo. */
export async function urlJugada(j: JugadaCompartida): Promise<string | null> {
  if (!modoRemoto || !supabase) return urlsDemo.get(j.id) ?? null
  const r = await supabase.storage.from('jugadas-coach').createSignedUrl(j.ruta, 3600)
  return r.error ? null : r.data.signedUrl
}

export async function borrarJugada(j: JugadaCompartida): Promise<Res> {
  if (!modoRemoto || !supabase) { mutarDemo((d) => { d.jugadas = d.jugadas.filter((x) => x.id !== j.id) }); return bien(undefined) }
  const r = await supabase.from('coach_jugadas').delete().eq('id', j.id)
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await supabase.storage.from('jugadas-coach').remove([j.ruta])
  await refrescarCoach()
  return bien(undefined)
}

/** Comentario sobre una jugada compartida (con tiempo opcional en segundos). */
export async function comentarJugada(jugadaId: string, texto: string, segundo: number | null): Promise<Res> {
  const yo = requiereSesion()
  const t = texto.trim()
  if (!yo) return mal('No hay sesión.')
  if (t.length < 1 || t.length > 500) return mal('El comentario debe tener entre 1 y 500 caracteres.')
  if (!modoRemoto || !supabase) {
    mutarDemo((d) => { d.jugadas = d.jugadas.map((j) => (j.id === jugadaId ? { ...j, comentarios: [...j.comentarios, { id: idUnico('com'), autor: yo, texto: t, segundo, creado: new Date().toISOString() }] } : j)) })
    return bien(undefined)
  }
  const r = await supabase.from('coach_comentarios_jugada').insert({ jugada: jugadaId, autor: yo, texto: t, segundo })
  if (r.error) return mal(traducirErrorCoach(r.error.message ?? '', r.error.code))
  await refrescarCoach()
  return bien(undefined)
}

/* ---------------------------- Plan Coach ---------------------------- */

/** Empieza la prueba gratis de 14 días del plan Coach (una por usuario; solo coaches). */
export async function empezarPruebaCoach(): Promise<Res<string>> {
  const yo = requiereSesion()
  if (!yo) return mal('No hay sesión.')
  if (!estado.perfiles[yo]) return mal('Activa «Soy coach» en tu Perfil para probar el plan Coach.')
  if (!puedeEmpezarPruebaCoach(estado.plan)) return mal(planCoachPropio(estado.plan) ? 'Ya tienes el plan Coach.' : 'Ya has usado tu prueba de coach.')
  const ahora = Date.now()
  if (!modoRemoto || !supabase) {
    const hasta = fechaFinPruebaCoach(ahora, PRUEBA_COACH_DIAS)
    mutarDemo((d) => { d.planes[yo] = { desde: new Date(ahora).toISOString(), hasta, origen: 'prueba', pruebaUsada: true } })
    return bien(hasta)
  }
  const r = await rpc<string>('empezar_prueba_coach')
  return r
}

/** Solo demo: simula el plan Coach (o vuelve a Gratis, conservando que la prueba ya se usó). */
export function simularPlanCoach(activo: boolean) {
  const yo = usuario
  if (modoRemoto || !yo) return
  mutarDemo((d) => {
    const antes = d.planes[yo]
    d.planes[yo] = activo
      ? { desde: new Date().toISOString(), hasta: new Date(Date.now() + 30 * 86400000).toISOString(), origen: 'regalo', pruebaUsada: !!antes?.pruebaUsada }
      : { desde: null, hasta: null, origen: null, pruebaUsada: !!antes?.pruebaUsada }
  })
}

/** Solo demo: la prueba y el plan Coach vuelven a cero (para repetir el recorrido). */
export function reiniciarPlanCoachDemo() {
  const yo = usuario
  if (modoRemoto || !yo) return
  mutarDemo((d) => { d.planes[yo] = SIN_PLAN_COACH })
}

/* ---------------------------- Solo demo ---------------------------- */

/** Vista Coach / Alumno (se recuerda por usuario). */
export function fijarVistaCoach(v: VistaCoach) {
  const yo = usuario
  if (!yo) return
  if (modoRemoto) { poner((e) => ({ ...e, vista: v })); return }
  mutarDemo((d) => { d.vistas[yo] = v })
}

/** Carga el coach de ejemplo: ficha, 8 alumnos, 2 grupos, clases de esta semana, ejercicios, notas y una jugada para comentar. */
export function cargarEjemploCoach() {
  const yo = usuario
  if (modoRemoto || !yo) return
  mutarDemo((d) => { sembrarEjemploCoach(d, yo); d.ejemplo[yo] = true; d.planes[yo] = { desde: new Date().toISOString(), hasta: new Date(Date.now() + 30 * 86400000).toISOString(), origen: 'regalo', pruebaUsada: !!d.planes[yo]?.pruebaUsada } })
}

/** Solo demo: un alumno ficticio usa el enlace del coach (entra directo, respeta el límite). */
export function simularAlumnoUnido(): Res<string> {
  const yo = usuario
  if (modoRemoto || !yo) return mal('Solo en la demostración.')
  const d = leerDemo()
  const libre = siguienteJugadorLibre(d, yo)
  if (!libre) return mal('No quedan jugadores de ejemplo.')
  if (!puedeAceptarAlumno(alumnosActivos(d.relaciones, yo).length, estado.vigente)) { mostrarLimite('alumnos'); return mal(traducirErrorCoach('plan_limite_alumnos')) }
  mutarDemo((x) => { x.relaciones.push({ id: idUnico('rel'), coach: yo, alumno: libre, estado: 'activo', desde: new Date().toISOString() }) })
  return bien(libre)
}

/** Solo demo: un alumno ficticio envía una solicitud al coach. */
export function simularSolicitud(): Res<string> {
  const yo = usuario
  if (modoRemoto || !yo) return mal('Solo en la demostración.')
  const libre = siguienteJugadorLibre(leerDemo(), yo)
  if (!libre) return mal('No quedan jugadores de ejemplo.')
  mutarDemo((x) => { x.relaciones.push({ id: idUnico('rel'), coach: yo, alumno: libre, estado: 'solicitud', desde: null }) })
  return bien(libre)
}

const JUGADORES_EJEMPLO = ['p11', 'p12', 'p13', 'p14', 'p15', 'p16', 'p17', 'p18', 'p19', 'p20', 'p21', 'p22']
const siguienteJugadorLibre = (d: DatosDemo, coach: string) => JUGADORES_EJEMPLO.find((p) => !d.relaciones.some((r) => r.coach === coach && r.alumno === p))

/** Restablece Coach en la demo (con «Restablecer datos de prueba»). */
export function restablecerCoachDemo() {
  if (modoRemoto) return
  demo = vacioDemo()
  urlsDemo.clear()
  const yo = usuario
  if (yo === DEMO_ID) { sembrarCoachDemo(demo); demo.sembrado[yo] = true }
  guardarDemo()
  publicarDemo()
}

/** ¿Hay clases que mostrar a este usuario como alumno? (para «Mis próximas clases» en Inicio) */
export const soyAlumno = (e: EstadoCoach): boolean => !!e.yo && e.relaciones.some((r) => r.alumno === e.yo && r.estado === 'activo')

/** Datos de grupos para el chat (sin depender de React). */
export const gruposDeClase = (): GrupoClase[] => estado.grupos
