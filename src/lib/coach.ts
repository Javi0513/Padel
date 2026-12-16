/**
 * Coach (v0.24): tipos, reglas y cálculos puros (se prueban en coach.test.ts). Sin red ni React.
 * El servidor repite las reglas en supabase/migrations/0015_coach.sql (límite de 5 alumnos, pase de lista, plazas...).
 * Los precios, el límite y la prueba están en lib/planes.ts (fuente de verdad).
 */
import type { Match, Player } from '../data/types'
import { MAX_ALUMNOS_GRATIS, type OrigenPlan } from './planes'
import { resultadosDeJugador } from './estadisticas'

const DIA = 86400000
const HORA = 3600000

export interface PerfilCoach {
  usuario: string
  bio: string
  nivelMin: number
  nivelMax: number
  zona: string
  precioIndividual: number | null
  precioGrupal: number | null
  /** Permite que un alumno o jugador le escriba dentro de la app */
  contacto: boolean
  activo: boolean
  /** Clubes donde da clase (los ha elegido él) */
  clubes: string[]
  /** Clubes que lo han incluido en su plan Club / Club Pro (gestor del club) */
  clubesGestor: string[]
}

export type EstadoRelacion = 'solicitud' | 'activo'
export interface RelacionAlumno { id: string; coach: string; alumno: string; estado: EstadoRelacion; desde: string | null }

export interface GrupoClase { id: string; coach: string; nombre: string; descripcion: string; miembros: string[] }

export type Confirmacion = 'pendiente' | 'voy' | 'no_voy'
export type Asistencia = 'asistio' | 'falto'
export interface AsistenteClase { alumno: string; confirmacion: Confirmacion; asistencia: Asistencia | null }
export type EstadoClase = 'programada' | 'cancelada' | 'realizada'

export interface ClaseCoach {
  id: string
  coach: string
  tipo: 'individual' | 'grupo'
  grupoId: string | null
  alumnoId: string | null
  titulo: string
  /** ISO */
  inicio: string
  duracionMin: number
  clubId: string | null
  lugar: string
  plazas: number | null
  estado: EstadoClase
  serie: string | null
  asistentes: AsistenteClase[]
}

export interface NotaCoach { id: string; coach: string; alumno: string; tipo: 'nota' | 'mejora'; visibilidad: 'privada' | 'alumno'; texto: string; creado: string }
export interface EjercicioCoach { id: string; coach: string; alumno: string; titulo: string; descripcion: string; estado: 'pendiente' | 'hecho'; hechoEn: string | null; creado: string }
export interface ComentarioJugada { id: string; autor: string; texto: string; segundo: number | null; creado: string }
export interface JugadaCompartida {
  id: string
  alumno: string
  coach: string
  titulo: string
  /** Enlace al vídeo que el alumno ha subido donde quiera (https). null en las jugadas antiguas (0015). */
  enlace: string | null
  /** Jugadas antiguas: ruta en el bucket privado jugadas-coach (<alumno>/<coach>/<archivo>). La app ya no sube vídeos. */
  ruta: string | null
  tamano: number | null
  creado: string
  comentarios: ComentarioJugada[]
}

/* ---------- Límites ---------- */

export const MAX_GRUPOS = 30
export const MAX_SEMANAS = 26
export const MAX_ENLACE_JUGADA = 500
export const DURACIONES_CLASE = [45, 60, 90, 120]

/* ---------- Ficha del coach ---------- */

export interface DatosPerfilCoach {
  bio: string
  nivelMin: number
  nivelMax: number
  zona: string
  precioIndividual: string
  precioGrupal: string
  contacto: boolean
  clubes: string[]
}

export const PERFIL_VACIO: DatosPerfilCoach = { bio: '', nivelMin: 1, nivelMax: 7, zona: '', precioIndividual: '', precioGrupal: '', contacto: false, clubes: [] }

const numeroOpcional = (s: string): number | null => {
  const t = s.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}

/** Errores por campo (vacío = válido). */
export function validarPerfilCoach(d: DatosPerfilCoach): Partial<Record<keyof DatosPerfilCoach, string>> {
  const e: Partial<Record<keyof DatosPerfilCoach, string>> = {}
  if (d.bio.trim().length > 300) e.bio = 'La presentación admite hasta 300 caracteres.'
  if (d.zona.trim().length > 80) e.zona = 'La zona admite hasta 80 caracteres.'
  if (!(d.nivelMin >= 1 && d.nivelMax <= 7 && d.nivelMin <= d.nivelMax)) e.nivelMax = 'El nivel máximo no puede ser menor que el mínimo.'
  for (const k of ['precioIndividual', 'precioGrupal'] as const) {
    const n = numeroOpcional(d[k])
    if (n !== null && (Number.isNaN(n) || n < 0 || n > 999)) e[k] = 'Pon un precio entre 0 y 999 €.'
  }
  if (d.clubes.length > 5) e.clubes = 'Puedes indicar hasta 5 clubes.'
  return e
}

/** Convierte el formulario en la ficha que se guarda (precios como número o null). */
export function perfilDesdeDatos(usuario: string, d: DatosPerfilCoach, previo?: Pick<PerfilCoach, 'clubesGestor' | 'activo'>): PerfilCoach {
  const num = (s: string) => { const n = numeroOpcional(s); return n === null || Number.isNaN(n) ? null : Math.round(n * 100) / 100 }
  return {
    usuario, bio: d.bio.trim(), nivelMin: d.nivelMin, nivelMax: d.nivelMax, zona: d.zona.trim(), precioIndividual: num(d.precioIndividual),
    precioGrupal: num(d.precioGrupal), contacto: d.contacto, activo: previo?.activo ?? true, clubes: [...new Set(d.clubes)], clubesGestor: previo?.clubesGestor ?? [],
  }
}

export const datosDePerfil = (p: PerfilCoach): DatosPerfilCoach => ({
  bio: p.bio, nivelMin: p.nivelMin, nivelMax: p.nivelMax, zona: p.zona, precioIndividual: p.precioIndividual === null ? '' : String(p.precioIndividual),
  precioGrupal: p.precioGrupal === null ? '' : String(p.precioGrupal), contacto: p.contacto, clubes: p.clubes,
})

/** «25 € / clase individual · 12 € / clase grupal» o «Precio a consultar». */
export function textoPrecios(p: Pick<PerfilCoach, 'precioIndividual' | 'precioGrupal'>): string {
  const eur = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')} €`
  const partes: string[] = []
  if (p.precioIndividual !== null) partes.push(`${eur(p.precioIndividual)} la clase individual`)
  if (p.precioGrupal !== null) partes.push(`${eur(p.precioGrupal)} la clase grupal`)
  return partes.length ? partes.join(' · ') : 'Precio a consultar'
}

/** «Niveles 2,0 a 5,0» o «Todos los niveles». */
export function textoNiveles(p: Pick<PerfilCoach, 'nivelMin' | 'nivelMax'>): string {
  if (p.nivelMin <= 1 && p.nivelMax >= 7) return 'Todos los niveles'
  const f = (n: number) => n.toFixed(1).replace('.', ',')
  return `Niveles ${f(p.nivelMin)} a ${f(p.nivelMax)}`
}

/* ---------- Alumnos y plan ---------- */

export const alumnosActivos = (rel: readonly RelacionAlumno[], coach: string): RelacionAlumno[] => rel.filter((r) => r.coach === coach && r.estado === 'activo')
export const solicitudesDe = (rel: readonly RelacionAlumno[], coach: string): RelacionAlumno[] => rel.filter((r) => r.coach === coach && r.estado === 'solicitud')
/** Coaches de los que soy alumno (activo). Puede haber varios. */
export const misCoaches = (rel: readonly RelacionAlumno[], yo: string): string[] => rel.filter((r) => r.alumno === yo && r.estado === 'activo').map((r) => r.coach)
export const esAlumnoDe = (rel: readonly RelacionAlumno[], coach: string, alumno: string) => rel.some((r) => r.coach === coach && r.alumno === alumno && r.estado === 'activo')

export interface InfoPlanCoach { desde: string | null; hasta: string | null; origen: OrigenPlan | null; pruebaUsada: boolean }
export const SIN_PLAN_COACH: InfoPlanCoach = { desde: null, hasta: null, origen: null, pruebaUsada: false }

export type PlanCoachVigente = 'coach' | 'club' | null

/** ¿Tiene plan Coach propio sin caducar? */
export function planCoachPropio(info: InfoPlanCoach | null | undefined, ahora: number = Date.now()): boolean {
  if (!info?.hasta) return false
  const t = Date.parse(info.hasta)
  return Number.isFinite(t) && t > ahora
}

/** Plan que vale ahora (igual que `coach_plan_vigente` del servidor): propio, o incluido por el gestor de un club con plan vigente. */
export function planCoachVigente(info: InfoPlanCoach | null | undefined, incluidoPorClub: boolean, ahora: number = Date.now()): PlanCoachVigente {
  if (planCoachPropio(info, ahora)) return 'coach'
  return incluidoPorClub ? 'club' : null
}

/** ¿Puede aceptar otro alumno? Gratis: hasta 5 activos; con plan, sin límite. */
export const puedeAceptarAlumno = (activos: number, vigente: PlanCoachVigente): boolean => vigente !== null || activos < MAX_ALUMNOS_GRATIS

/** Una prueba por usuario y solo si no tiene ya un plan propio. */
export const puedeEmpezarPruebaCoach = (info: InfoPlanCoach | null | undefined, ahora: number = Date.now()): boolean => !info?.pruebaUsada && !planCoachPropio(info, ahora)

export function fechaFinPruebaCoach(ahora: number, dias: number): string { return new Date(ahora + dias * DIA).toISOString() }

/** Texto del plan: «Plan Coach de prueba hasta el 29 dic · quedan 14 días», «Incluido por tu club», «Gratis: 3 de 5 alumnos». */
export function textoPlanCoach(info: InfoPlanCoach | null | undefined, vigente: PlanCoachVigente, activos: number, ahora: number = Date.now()): string {
  if (vigente === 'coach' && info?.hasta) {
    const dias = Math.max(0, Math.ceil((Date.parse(info.hasta) - ahora) / DIA))
    const quedan = dias === 1 ? 'queda 1 día' : `quedan ${dias} días`
    const base = info.origen === 'prueba' ? 'Plan Coach de prueba' : info.origen === 'regalo' ? 'Plan Coach regalado' : 'Plan Coach'
    return `${base} · ${quedan} · alumnos sin límite`
  }
  if (vigente === 'club') return 'Plan Coach incluido por tu club · alumnos sin límite'
  return `Plan Gratis: ${activos} de ${MAX_ALUMNOS_GRATIS} alumnos`
}

/* ---------- Clases ---------- */

export const asistente = (c: ClaseCoach, alumno: string): AsistenteClase | undefined => c.asistentes.find((a) => a.alumno === alumno)
export const esFutura = (c: ClaseCoach, ahora: number) => Date.parse(c.inicio) + c.duracionMin * 60000 > ahora

/** Pase de lista: desde 1 hora antes de empezar y si la clase no está cancelada (igual que el servidor). */
export const puedePasarLista = (c: ClaseCoach, ahora: number): boolean => c.estado !== 'cancelada' && Date.parse(c.inicio) <= ahora + HORA

/** El alumno puede confirmar mientras la clase esté programada y no haya acabado. */
export const puedeConfirmar = (c: ClaseCoach, ahora: number): boolean => c.estado === 'programada' && esFutura(c, ahora)

export const plazasOcupadas = (c: ClaseCoach): number => c.asistentes.filter((a) => a.confirmacion === 'voy').length
export const claseCompleta = (c: ClaseCoach): boolean => c.plazas !== null && plazasOcupadas(c) >= c.plazas

/** Próximas clases (no canceladas, aún no terminadas) en las que participo como alumno o coach, de la más cercana a la más lejana. */
export function proximasClases(clases: readonly ClaseCoach[], yo: string, ahora: number, max = 5): ClaseCoach[] {
  return clases
    .filter((c) => c.estado === 'programada' && esFutura(c, ahora) && (c.coach === yo || c.asistentes.some((a) => a.alumno === yo)))
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .slice(0, max)
}

/** Lunes (00:00 local) de la semana de una fecha. */
export function inicioSemana(t: number): Date {
  const d = new Date(t)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7))
}

/** Las clases de la semana que contiene `t` (lunes a domingo), agrupadas por día (0 = lunes). */
export function clasesDeSemana(clases: readonly ClaseCoach[], t: number): ClaseCoach[][] {
  const lunes = inicioSemana(t)
  const dias: ClaseCoach[][] = Array.from({ length: 7 }, () => [])
  for (const c of clases) {
    const f = new Date(c.inicio)
    const dif = Math.floor((new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime() - lunes.getTime()) / DIA + 0.5)
    if (dif >= 0 && dif < 7) dias[dif].push(c)
  }
  for (const d of dias) d.sort((a, b) => a.inicio.localeCompare(b.inicio))
  return dias
}

export const sumarSemanas = (iso: string, n: number): string => { const d = new Date(iso); d.setDate(d.getDate() + 7 * n); return d.toISOString() }

/** Fechas de una clase que se repite cada semana a la misma hora (n entre 1 y 26). */
export function fechasSemanales(inicioIso: string, semanas: number): string[] {
  const n = Math.min(Math.max(Math.floor(semanas) || 1, 1), MAX_SEMANAS)
  return Array.from({ length: n }, (_, i) => sumarSemanas(inicioIso, i))
}

export interface DatosClase {
  tipo: 'individual' | 'grupo'
  grupoId: string | null
  alumnoId: string | null
  titulo: string
  inicio: string
  duracionMin: number
  clubId: string | null
  lugar: string
  plazas: number | null
  semanas: number
}

export function validarClase(d: DatosClase): string | null {
  if (d.tipo === 'grupo' && !d.grupoId) return 'Elige el grupo de la clase.'
  if (d.tipo === 'individual' && !d.alumnoId) return 'Elige el alumno de la clase.'
  if (!Number.isFinite(Date.parse(d.inicio))) return 'Indica la fecha y la hora.'
  if (!(d.duracionMin >= 15 && d.duracionMin <= 240)) return 'La duración debe estar entre 15 y 240 minutos.'
  if (d.plazas !== null && !(d.plazas >= 1 && d.plazas <= 40)) return 'Las plazas deben estar entre 1 y 40.'
  if (!(d.semanas >= 1 && d.semanas <= MAX_SEMANAS)) return `Puedes repetirla de 1 a ${MAX_SEMANAS} semanas.`
  if (d.titulo.trim().length > 60) return 'El título admite hasta 60 caracteres.'
  return null
}

/* ---------- Estadísticas de un alumno ---------- */

export interface ResumenAlumno {
  nivel: number
  fiabilidad: number
  partidos30: number
  /** ISO de la última clase realizada con asistencia, o null */
  ultimaClase: string | null
  clasesRealizadas: number
  asistidas: number
  /** 0–100, o null si aún no hay clases con lista pasada */
  asistenciaPct: number | null
  /** Evolución de nivel (para el mini gráfico) */
  evolucion: { fecha: string; nivel: number }[]
  /** Cambio de nivel entre el primer y el último punto */
  difNivel: number
}

export function resumenAlumno(alumno: Player, coach: string, matches: readonly Match[], clases: readonly ClaseCoach[], ahora: number): ResumenAlumno {
  const partidos30 = resultadosDeJugador(alumno.id, matches as Match[]).filter((r) => Date.parse(r.match.fecha) >= ahora - 30 * DIA && Date.parse(r.match.fecha) <= ahora).length
  const suyas = clases.filter((c) => c.coach === coach && c.estado === 'realizada')
  let asistidas = 0
  let faltas = 0
  let ultima: string | null = null
  for (const c of suyas) {
    const a = asistente(c, alumno.id)
    if (!a?.asistencia) continue
    if (a.asistencia === 'asistio') { asistidas++; if (!ultima || c.inicio > ultima) ultima = c.inicio } else faltas++
  }
  const evolucion = alumno.historialNivel.slice(-8)
  return {
    nivel: alumno.nivel, fiabilidad: alumno.fiabilidad, partidos30, ultimaClase: ultima, clasesRealizadas: asistidas + faltas, asistidas,
    asistenciaPct: asistidas + faltas ? Math.round((asistidas / (asistidas + faltas)) * 100) : null,
    evolucion, difNivel: evolucion.length > 1 ? Math.round((evolucion[evolucion.length - 1].nivel - evolucion[0].nivel) * 100) / 100 : 0,
  }
}

/** Puntos de un mini gráfico (polilínea SVG «x,y x,y…») en un cuadro w × h. */
export function puntosMiniGrafico(datos: readonly { nivel: number }[], w: number, h: number, margen = 3): string {
  if (datos.length < 2) return ''
  const niv = datos.map((d) => d.nivel)
  const min = Math.min(...niv)
  const max = Math.max(...niv)
  const rango = max - min || 1
  return datos.map((d, i) => `${(margen + (i / (datos.length - 1)) * (w - 2 * margen)).toFixed(1)},${(margen + (1 - (d.nivel - min) / rango) * (h - 2 * margen)).toFixed(1)}`).join(' ')
}

/* ---------- Notas, ejercicios y jugadas ---------- */

export const notasVisiblesPara = (notas: readonly NotaCoach[], yo: string): NotaCoach[] => notas.filter((n) => n.coach === yo || (n.alumno === yo && n.visibilidad === 'alumno'))
export const ejerciciosPendientes = (e: readonly EjercicioCoach[]) => e.filter((x) => x.estado === 'pendiente').length

/** Valida el enlace al vídeo de una jugada: https, ≤ 500 caracteres y sin espacios. Devuelve el texto de error o null. */
export function validarEnlaceJugada(enlace: string): string | null {
  const t = enlace.trim()
  if (!t) return 'Pega el enlace de tu vídeo.'
  if (/\s/.test(t)) return 'El enlace no puede tener espacios.'
  if (!/^https:\/\//i.test(t)) return 'El enlace debe empezar por https://'
  if (t.length > MAX_ENLACE_JUGADA) return `El enlace es demasiado largo (máx. ${MAX_ENLACE_JUGADA} caracteres).`
  try { if (!new URL(t).hostname.includes('.')) return 'El enlace no parece válido.' } catch { return 'El enlace no parece válido.' }
  return null
}

/** Identificador de un vídeo de YouTube (watch, youtu.be, shorts, embed, live) o null si el enlace es de otro sitio. */
export function idYoutube(enlace: string): string | null {
  let u: URL
  try { u = new URL(enlace.trim()) } catch { return null }
  const h = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '')
  let id: string | null = null
  if (h === 'youtu.be') id = u.pathname.split('/')[1] ?? null
  else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
    const m = /^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(u.pathname)
    id = m ? m[1] : u.pathname === '/watch' ? u.searchParams.get('v') : null
  }
  return id && /^[A-Za-z0-9_-]{6,15}$/.test(id) ? id : null
}

/** Miniatura de un vídeo de YouTube (i.ytimg.com) o null. */
export const miniaturaYoutube = (enlace: string): string | null => {
  const id = idYoutube(enlace)
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null
}

/** Nombre corto del sitio donde está el vídeo, para el texto del botón. */
export function nombreSitioVideo(enlace: string): string {
  let h = ''
  try { h = new URL(enlace.trim()).hostname.toLowerCase().replace(/^www\./, '') } catch { return 'enlace' }
  if (idYoutube(enlace) || h.endsWith('youtube.com') || h === 'youtu.be') return 'YouTube'
  if (h.endsWith('drive.google.com') || h.endsWith('docs.google.com')) return 'Google Drive'
  if (h.endsWith('icloud.com')) return 'iCloud'
  if (h.endsWith('dropbox.com')) return 'Dropbox'
  if (h.endsWith('instagram.com')) return 'Instagram'
  if (h.endsWith('tiktok.com')) return 'TikTok'
  if (h.endsWith('vimeo.com')) return 'Vimeo'
  if (h.endsWith('onedrive.live.com') || h === '1drv.ms') return 'OneDrive'
  return h
}

/** «1:05» a partir de segundos. */
export const textoSegundo = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
/** Lee «1:05», «65» o «0:12» → segundos (null si no es válido o está vacío). */
export function leerSegundo(t: string): number | null {
  const x = t.trim()
  if (!x) return null
  const m = /^(\d{1,3}):([0-5]?\d)$/.exec(x)
  if (m) return Math.min(Number(m[1]) * 60 + Number(m[2]), 3600)
  return /^\d{1,4}$/.test(x) ? Math.min(Number(x), 3600) : null
}

/* ---------- Americano / torneo / liga con un grupo ---------- */

export type TipoCompeticionGrupo = 'americano' | 'torneo' | 'liga'
export const NOMBRE_COMPETICION_GRUPO: Record<TipoCompeticionGrupo, string> = { americano: 'Americano', torneo: 'Torneo (eliminatoria)', liga: 'Liga (todos contra todos)' }
export const FORMATO_COMPETICION_GRUPO = { americano: 'americano', torneo: 'eliminatoria', liga: 'liguilla' } as const

/* ---------- Enlaces ---------- */

export const enlaceCoachPerfil = (id: string, base: string) => `${base.replace(/#.*$/, '')}#/coach/${encodeURIComponent(id)}`
export const enlaceCoachCodigo = (codigo: string, base: string) => `${base.replace(/#.*$/, '')}#/coach/unirse/${codigo.trim().toUpperCase()}`

/* ---------- Errores ---------- */

/** Mensaje claro para los errores del servidor (0015_coach.sql). */
export function traducirErrorCoach(msg: string, code?: string): string {
  const m = `${msg} ${code ?? ''}`.toLowerCase()
  if (/plan_limite_alumnos|pl021/.test(m)) return `Con el plan Gratis puedes tener hasta ${MAX_ALUMNOS_GRATIS} alumnos.`
  if (/coach_completo|pl022/.test(m)) return 'Este coach no puede aceptar más alumnos por ahora.'
  if (/clase_completa|pl023/.test(m)) return 'La clase está completa.'
  if (/prueba_coach_ya_usada|pl024/.test(m)) return 'Ya has usado tu prueba de coach.'
  if (/coach_con_plan|pl025/.test(m)) return 'Ya tienes el plan Coach.'
  if (/no_es_coach|pl026/.test(m)) return 'Esa persona no es coach.'
  if (/codigo_invalido|p0002/.test(m)) return 'El código no existe o ha caducado.'
  if (/sin_permiso|42501/.test(m)) return 'No tienes permiso para hacer esto.'
  if (/datos_invalidos|22023/.test(m)) return 'Revisa los datos: no se pudo completar.'
  if (/could not find the function|does not exist|pgrst202|42883|42p01/.test(m)) return 'Coach aún no está activo en el servidor.'
  return 'No se pudo completar. Inténtalo de nuevo.'
}
