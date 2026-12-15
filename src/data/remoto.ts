/**
 * Capa remota (Supabase): mapeos filas ⇄ tipos de la app y funciones tipadas de lectura/escritura.
 * Los mapeos son puros (se testean sin red). Las funciones async usan el cliente de lib/supabase.
 */
import { supabase } from '../lib/supabase'
import type { OrigenPlan, Periodo } from '../lib/planes'
import { normalizarPatrocinadores, type Patrocinador } from '../lib/patrocinadores'
import type {
  Match, EstadoConfirmacion, OpenMatch, Pareja, PartidoTorneo, Player, Posicion, Mano, RondaSocial, SetScore, Tournament, TipoPartido,
  ConfigSocial, ConfigAbierto, OpcionesTorneo, FormatoTorneo, EstadoTorneo, Lado, Avatar, CategoriaTorneo, HorarioTorneo,
} from './types'
import { ELIMINADO_ID, JUGADOR_ELIMINADO } from './types'

/* ---------- Filas de la base de datos ---------- */

type Num = number | string

export interface PerfilFila {
  id: string
  nombre: string
  apellidos: string
  ciudad: string
  lat: Num
  lon: Num
  nivel: Num
  fiabilidad: number
  partidos_competitivos?: number
  posicion: string
  mano: string
  disponibilidad: { franjas?: string[]; nota?: string } | null
  avatar_color: string
  historial_nivel: { fecha: string; nivel: number }[] | null
  /** Plan (0009_planes.sql); ausentes en servidores sin esa migración */
  plan?: string
  pro_hasta?: string | null
  plan_origen?: string | null
  prueba_usada_en?: string | null
  /** 0013_admin.sql */
  pro_desde?: string | null
  plan_periodo?: string | null
}

export interface AbiertoFila {
  id: string
  creador: string
  fecha: string
  club: string
  lat: Num
  lon: Num
  nivel_min: Num
  nivel_max: Num
  tipo: string
  precio: Num | null
  duracion_min: number | null
  /** Partido «solo peña» (0006_social.sql); ausente en servidores sin esa migración */
  pena_id?: string | null
  /** Club del catálogo (0008_clubes.sql); ausente en servidores sin esa migración */
  club_id?: string | null
}

export interface JugadorAbiertoFila {
  partido_id: string
  jugador_id: string
  estado: 'jugador' | 'solicitud'
  creado?: string
}

export interface PartidoFila {
  id: string
  fecha: string
  /** null = jugador cuya cuenta se borró */
  a1: string | null
  a2: string | null
  b1: string | null
  b2: string | null
  sets: SetScore[] | null
  ganador: string | null
  tipo: string
  club: string | null
  pista: string | null
  competicion_id: string | null
  duracion_min: number | null
  cambio_nivel: Record<string, number> | null
  golpes: Match['directo'] | null
  votos_mvp: Record<string, string> | null
  /** Club del catálogo (0008_clubes.sql) */
  club_id?: string | null
  /** Confirmación del resultado (0003_confirmacion.sql); ausente en servidores sin esa migración = confirmado */
  estado?: string | null
  registrado_por?: string | null
  confirmado_por?: string | null
  confirmado_en?: string | null
  disputa_motivo?: string | null
  disputado_por?: string | null
  version_resultado?: number | null
  pendiente_desde?: string | null
}

const ESTADOS: EstadoConfirmacion[] = ['pendiente', 'confirmado', 'disputado', 'anulado']

export interface TorneoFila {
  id: string
  creador: string
  nombre: string
  formato: string
  fecha: string
  club: string
  nivel_min: Num
  nivel_max: Num
  estado: string
  config: TorneoConfig | null
  cuadro: TorneoCuadro | null
  /** Club del catálogo (0008_clubes.sql) */
  club_id?: string | null
}

export interface InscripcionFila {
  torneo_id: string
  jugador_id: string
  companero_id: string | null
  creado?: string
  /** Categoría (0010_categorias.sql); '' o ausente = torneo sin categorías */
  categoria?: string | null
}

export interface RondaFila {
  torneo_id: string
  numero: number
  datos: { partidos?: RondaSocial['partidos']; descansan?: string[] } | null
}

interface TorneoConfig {
  configSocial?: ConfigSocial
  semillaSocial?: number
  participantesSociales?: string[]
  /** Opciones comunes de parejas fijas y ajustes de los formatos con grupos */
  opciones?: OpcionesTorneo
  configAbierto?: ConfigAbierto
  /** Categorías (v0.18): lo que no son partidos de cada una; sus parejas y cuadros van en `cuadro.categorias` */
  categorias?: ConfigCategoria[]
  horario?: HorarioTorneo
  /** Patrocinadores del torneo (v0.21): ausente = hereda del club */
  patrocinadores?: Patrocinador[]
}
export interface ConfigCategoria {
  id: string
  nombre: string
  plazas?: number
  formato: FormatoTorneo
  estado: EstadoTorneo
  configSocial?: ConfigSocial
  semillaSocial?: number
  participantesSociales?: string[]
  opciones?: OpcionesTorneo
  configAbierto?: ConfigAbierto
}
interface CuadroCategoria {
  parejas?: Pareja[]
  sueltos?: string[]
  partidos?: PartidoTorneo[]
  rondasSociales?: RondaSocial[]
  grupos?: string[][]
  cuadroFinal?: PartidoTorneo[]
  semillasFinal?: Record<string, number>
  consolacion?: PartidoTorneo[]
}
interface TorneoCuadro {
  /** Con categorías, los datos de cada una por id */
  categorias?: Record<string, CuadroCategoria>
  parejas?: Pareja[]
  sueltos?: string[]
  partidos?: PartidoTorneo[]
  /** Formatos con grupos */
  grupos?: string[][]
  cuadroFinal?: PartidoTorneo[]
  semillasFinal?: Record<string, number>
  /** Eliminatoria con consolación */
  consolacion?: PartidoTorneo[]
}

/* ---------- Utilidades ---------- */

export const redondear2 = (n: number) => Math.round(n * 100) / 100

/** Separa "Nombre Apellidos" en [nombre, apellidos] (primera palabra / resto). */
export function partirNombre(completo: string): [string, string] {
  const t = completo.trim().replace(/\s+/g, ' ')
  const i = t.indexOf(' ')
  return i < 0 ? [t, ''] : [t.slice(0, i), t.slice(i + 1)]
}

export function iniciales(nombre: string, apellidos: string): string {
  return [nombre.trim()[0], apellidos.trim()[0]].filter(Boolean).join('').toUpperCase() || '?'
}

/* ---------- Perfiles ⇄ Player ---------- */

export function perfilAPlayer(f: PerfilFila): Player {
  const avatar: Avatar = { iniciales: iniciales(f.nombre, f.apellidos), color: f.avatar_color }
  return {
    id: f.id,
    nombre: [f.nombre, f.apellidos].filter(Boolean).join(' '),
    avatar,
    nivel: Number(f.nivel),
    posicion: f.posicion as Posicion,
    mano: f.mano as Mano,
    ciudad: f.ciudad,
    lat: Number(f.lat),
    lng: Number(f.lon),
    disponibilidad: f.disponibilidad?.nota ?? '',
    franjas: Array.isArray(f.disponibilidad?.franjas) ? f.disponibilidad!.franjas! : [],
    fiabilidad: f.fiabilidad,
    historialNivel: Array.isArray(f.historial_nivel) ? f.historial_nivel.map((h) => ({ fecha: h.fecha, nivel: Number(h.nivel) })) : [],
    ...(f.plan !== undefined ? { plan: { proHasta: f.pro_hasta ?? null, origen: (f.plan_origen as OrigenPlan | null) ?? null, pruebaUsada: !!f.prueba_usada_en, proDesde: f.pro_desde ?? null, periodo: (f.plan_periodo as Periodo | null | undefined) ?? null } } : {}),
  }
}

/** Cambios de perfil (solo columnas editables por el usuario). `actual` completa la disponibilidad. */
export function playerAParche(patch: Partial<Player>, actual: Player): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (patch.nombre !== undefined) {
    const [n, a] = partirNombre(patch.nombre)
    out.nombre = n || actual.nombre.split(' ')[0] || '?'
    out.apellidos = a
  }
  if (patch.ciudad !== undefined) out.ciudad = patch.ciudad.trim()
  if (patch.lat !== undefined) out.lat = redondear2(patch.lat)
  if (patch.lng !== undefined) out.lon = redondear2(patch.lng)
  if (patch.posicion !== undefined) out.posicion = patch.posicion
  if (patch.mano !== undefined) out.mano = patch.mano
  if (patch.avatar?.color) out.avatar_color = patch.avatar.color
  if (patch.franjas !== undefined || patch.disponibilidad !== undefined) {
    out.disponibilidad = { franjas: patch.franjas ?? actual.franjas, nota: patch.disponibilidad ?? actual.disponibilidad }
  }
  return out
}

/* ---------- Partidos abiertos ---------- */

export function abiertoDesdeFilas(f: AbiertoFila, jugadores: JugadorAbiertoFila[]): OpenMatch {
  const propios = jugadores.filter((j) => j.partido_id === f.id)
  const orden = (a: JugadorAbiertoFila, b: JugadorAbiertoFila) => (a.creado ?? '').localeCompare(b.creado ?? '')
  const jug = propios.filter((j) => j.estado === 'jugador').sort(orden).map((j) => j.jugador_id)
  const sol = propios.filter((j) => j.estado === 'solicitud').sort(orden).map((j) => j.jugador_id)
  return {
    id: f.id,
    creador: f.creador,
    fecha: f.fecha,
    club: f.club,
    lat: Number(f.lat),
    lng: Number(f.lon),
    nivelMin: Number(f.nivel_min),
    nivelMax: Number(f.nivel_max),
    jugadores: jug,
    tipo: f.tipo as TipoPartido,
    ...(f.precio !== null && f.precio !== undefined ? { precio: Number(f.precio) } : {}),
    ...(f.duracion_min ? { duracionMin: f.duracion_min } : {}),
    solicitudes: sol,
    ...(f.pena_id ? { penaId: f.pena_id } : {}),
    ...(f.club_id ? { clubId: f.club_id } : {}),
  }
}

export function abiertoAFila(o: OpenMatch): Record<string, unknown> {
  return {
    id: o.id,
    creador: o.creador,
    fecha: o.fecha,
    club: o.club,
    lat: o.lat,
    lon: o.lng,
    nivel_min: o.nivelMin,
    nivel_max: o.nivelMax,
    tipo: o.tipo ?? 'competitivo',
    precio: o.precio ?? null,
    duracion_min: o.duracionMin ?? null,
    // Solo se envía si hay peña: así el alta de partidos normales sigue funcionando sin la migración 0006
    ...(o.penaId ? { pena_id: o.penaId } : {}),
    // Solo con club del catálogo: sin la migración 0008 no hay catálogo y esta columna no existe
    ...(o.clubId ? { club_id: o.clubId } : {}),
  }
}

/* ---------- Partidos ---------- */

export function partidoDesdeFila(f: PartidoFila): Match {
  const sets = Array.isArray(f.sets) ? f.sets : []
  return {
    id: f.id,
    fecha: f.fecha,
    parejaA: [f.a1 ?? ELIMINADO_ID, f.a2 ?? ELIMINADO_ID],
    parejaB: [f.b1 ?? ELIMINADO_ID, f.b2 ?? ELIMINADO_ID],
    sets,
    ganador: (f.ganador as Lado | null) ?? null,
    estado: 'finalizado',
    tipo: f.tipo as TipoPartido,
    ...(f.competicion_id ? { competitionId: f.competicion_id } : {}),
    ...(f.club ? { club: f.club } : {}),
    ...(f.club_id ? { clubId: f.club_id } : {}),
    ...(f.pista ? { pista: f.pista } : {}),
    ...(f.golpes ? { directo: f.golpes } : {}),
    ...(f.duracion_min ? { duracionMin: f.duracion_min } : {}),
    cambioNivel: f.cambio_nivel ?? {},
    ...(f.votos_mvp && Object.keys(f.votos_mvp).length ? { votosMvp: f.votos_mvp } : {}),
    confirmacion: ESTADOS.find((e) => e === f.estado) ?? 'confirmado',
    ...(f.registrado_por ? { registradoPor: f.registrado_por } : {}),
    ...(f.confirmado_por ? { confirmadoPor: f.confirmado_por } : {}),
    ...(f.confirmado_en ? { confirmadoEn: f.confirmado_en } : {}),
    ...(f.disputa_motivo ? { disputaMotivo: f.disputa_motivo } : {}),
    ...(f.disputado_por ? { disputadoPor: f.disputado_por } : {}),
    ...(f.version_resultado ? { versionResultado: f.version_resultado } : {}),
    ...(f.pendiente_desde ? { pendienteDesde: f.pendiente_desde } : {}),
  }
}

/** Parámetros de la función SQL registrar_partido. */
export function partidoARpc(m: Match): Record<string, unknown> {
  return {
    p_id: m.id,
    p_fecha: m.fecha,
    p_a1: m.parejaA[0],
    p_a2: m.parejaA[1],
    p_b1: m.parejaB[0],
    p_b2: m.parejaB[1],
    p_sets: m.sets,
    p_ganador: m.ganador,
    p_tipo: m.tipo ?? 'competitivo',
    p_club: m.club ?? null,
    p_pista: m.pista ?? null,
    p_golpes: m.directo ? { puntoOro: m.directo.puntoOro, puntos: m.directo.puntos, ...(m.directo.detalles ? { detalles: m.directo.detalles } : {}) } : null,
    p_duracion_min: m.duracionMin ?? null,
    p_competicion_id: m.competitionId ?? null,
  }
}

/* ---------- Torneos ---------- */

/** Parejas y sueltos de un torneo (o de una categoría): en inscripción salen de las inscripciones; después, del cuadro guardado. */
function participantesDesdeFilas(
  torneoId: string,
  estado: EstadoTorneo,
  cuadro: { parejas?: Pareja[]; sueltos?: string[] },
  inscripciones: InscripcionFila[],
  nivelDe: (id: string) => number,
): { parejas: Pareja[]; sueltos: string[] } {
  let parejas: Pareja[]
  let sueltos: string[]
  if (estado === 'inscripcion') {
    const mias = inscripciones.filter((i) => i.torneo_id === torneoId)
    parejas = mias
      .filter((i) => i.companero_id)
      .map((i) => ({
        id: `t-${i.jugador_id}-${i.companero_id}`,
        jugadores: [i.jugador_id, i.companero_id!] as [string, string],
        nivel: (nivelDe(i.jugador_id) + nivelDe(i.companero_id!)) / 2,
      }))
    const enPareja = new Set(parejas.flatMap((p) => p.jugadores))
    sueltos = mias.filter((i) => !i.companero_id && !enPareja.has(i.jugador_id)).map((i) => i.jugador_id)
  } else {
    parejas = cuadro.parejas ?? []
    sueltos = cuadro.sueltos ?? []
  }
  // Formatos con grupos: las parejas que el organizador formó antes de empezar viven en el cuadro (no en las inscripciones)
  if (estado === 'inscripcion' && cuadro.parejas?.length) {
    const inscritos = new Set(inscripciones.filter((i) => i.torneo_id === torneoId).map((i) => i.jugador_id))
    const propias = new Set(parejas.map((p) => p.id))
    const formadas = cuadro.parejas.filter((p) => p.auto && !propias.has(p.id) && p.jugadores.every((j) => inscritos.has(j)))
    const usados = new Set(formadas.flatMap((p) => p.jugadores))
    parejas = [...parejas, ...formadas]
    sueltos = sueltos.filter((id) => !usados.has(id))
  }
  return { parejas, sueltos }
}

export function torneoDesdeFilas(
  f: TorneoFila,
  inscripciones: InscripcionFila[],
  rondas: RondaFila[],
  nivelDe: (id: string) => number,
): Tournament {
  const config = f.config ?? {}
  const cuadro = f.cuadro ?? {}
  const estado = f.estado as EstadoTorneo
  const comunes = {
    id: f.id,
    nombre: f.nombre,
    fecha: f.fecha,
    club: f.club,
    ...(f.club_id ? { clubId: f.club_id } : {}),
    nivelMin: Number(f.nivel_min),
    nivelMax: Number(f.nivel_max),
    estado,
    creador: f.creador,
    ...(Array.isArray(config.patrocinadores) ? { patrocinadores: normalizarPatrocinadores(config.patrocinadores, false) } : {}),
  }
  // Torneo con categorías (v0.18): cada una guarda su formato, estado y datos
  if (config.categorias?.length) {
    const categorias: CategoriaTorneo[] = config.categorias.map((c) => {
      const cc = cuadro.categorias?.[c.id] ?? {}
      const mias = inscripciones.filter((i) => (i.categoria ?? '') === c.id)
      const { parejas, sueltos } = participantesDesdeFilas(f.id, c.estado, cc, mias, nivelDe)
      return {
        id: c.id,
        nombre: c.nombre,
        ...(c.plazas !== undefined ? { plazas: c.plazas } : {}),
        formato: c.formato,
        estado: c.estado,
        parejas,
        sueltos,
        partidos: cc.partidos ?? [],
        ...(c.configSocial ? { configSocial: c.configSocial, rondasSociales: cc.rondasSociales ?? [] } : {}),
        ...(c.participantesSociales ? { participantesSociales: c.participantesSociales } : {}),
        ...(c.semillaSocial !== undefined ? { semillaSocial: c.semillaSocial } : {}),
        ...(c.opciones ? { opciones: c.opciones } : {}),
        ...(c.configAbierto ? { configAbierto: c.configAbierto } : {}),
        ...(cc.grupos ? { grupos: cc.grupos } : {}),
        ...(cc.cuadroFinal ? { cuadroFinal: cc.cuadroFinal } : {}),
        ...(cc.semillasFinal ? { semillasFinal: cc.semillasFinal } : {}),
        ...(cc.consolacion ? { consolacion: cc.consolacion } : {}),
      }
    })
    return {
      ...comunes,
      formato: f.formato as FormatoTorneo,
      parejas: [],
      sueltos: [],
      partidos: [],
      categorias,
      ...(config.horario ? { horario: config.horario } : {}),
    }
  }
  const { parejas, sueltos } = participantesDesdeFilas(f.id, estado, cuadro, inscripciones.filter((i) => i.torneo_id === f.id), nivelDe)
  const rondasSociales = rondas
    .filter((r) => r.torneo_id === f.id)
    .sort((a, b) => a.numero - b.numero)
    .map((r) => ({ numero: r.numero, partidos: r.datos?.partidos ?? [], descansan: r.datos?.descansan ?? [] }))
  return {
    ...comunes,
    formato: f.formato as FormatoTorneo,
    parejas,
    sueltos,
    partidos: cuadro.partidos ?? [],
    ...(config.configSocial ? { configSocial: config.configSocial } : {}),
    ...(config.configSocial ? { rondasSociales } : {}),
    ...(config.participantesSociales ? { participantesSociales: config.participantesSociales } : {}),
    ...(config.semillaSocial !== undefined ? { semillaSocial: config.semillaSocial } : {}),
    ...(config.opciones ? { opciones: config.opciones } : {}),
    ...(config.configAbierto ? { configAbierto: config.configAbierto } : {}),
    ...(cuadro.grupos ? { grupos: cuadro.grupos } : {}),
    ...(cuadro.cuadroFinal ? { cuadroFinal: cuadro.cuadroFinal } : {}),
    ...(cuadro.semillasFinal ? { semillasFinal: cuadro.semillasFinal } : {}),
    ...(cuadro.consolacion ? { consolacion: cuadro.consolacion } : {}),
  }
}

export function torneoAConfig(t: Tournament): TorneoConfig {
  if (t.categorias?.length) {
    return {
      categorias: t.categorias.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        ...(c.plazas !== undefined ? { plazas: c.plazas } : {}),
        formato: c.formato,
        estado: c.estado,
        ...(c.configSocial ? { configSocial: c.configSocial } : {}),
        ...(c.semillaSocial !== undefined ? { semillaSocial: c.semillaSocial } : {}),
        ...(c.participantesSociales ? { participantesSociales: c.participantesSociales } : {}),
        ...(c.opciones ? { opciones: c.opciones } : {}),
        ...(c.configAbierto ? { configAbierto: c.configAbierto } : {}),
      })),
      ...(t.horario ? { horario: t.horario } : {}),
      ...(t.patrocinadores ? { patrocinadores: t.patrocinadores } : {}),
    }
  }
  return {
    ...(t.patrocinadores ? { patrocinadores: t.patrocinadores } : {}),
    ...(t.configSocial ? { configSocial: t.configSocial } : {}),
    ...(t.semillaSocial !== undefined ? { semillaSocial: t.semillaSocial } : {}),
    ...(t.participantesSociales ? { participantesSociales: t.participantesSociales } : {}),
    ...(t.opciones ? { opciones: t.opciones } : {}),
    ...(t.configAbierto ? { configAbierto: t.configAbierto } : {}),
  }
}

export function torneoACuadro(t: Tournament): TorneoCuadro {
  if (t.categorias?.length) {
    return {
      parejas: [],
      sueltos: [],
      partidos: [],
      categorias: Object.fromEntries(t.categorias.map((c) => [c.id, {
        parejas: c.parejas,
        sueltos: c.sueltos,
        partidos: c.partidos,
        ...(c.rondasSociales ? { rondasSociales: c.rondasSociales } : {}),
        ...(c.grupos ? { grupos: c.grupos } : {}),
        ...(c.cuadroFinal ? { cuadroFinal: c.cuadroFinal } : {}),
        ...(c.semillasFinal ? { semillasFinal: c.semillasFinal } : {}),
        ...(c.consolacion ? { consolacion: c.consolacion } : {}),
      } satisfies CuadroCategoria])),
    }
  }
  return {
    parejas: t.parejas,
    sueltos: t.sueltos,
    partidos: t.partidos,
    ...(t.grupos ? { grupos: t.grupos } : {}),
    ...(t.cuadroFinal ? { cuadroFinal: t.cuadroFinal } : {}),
    ...(t.semillasFinal ? { semillasFinal: t.semillasFinal } : {}),
    ...(t.consolacion ? { consolacion: t.consolacion } : {}),
  }
}

export function torneoAFilaInsert(t: Tournament): Record<string, unknown> {
  return {
    id: t.id,
    creador: t.creador,
    nombre: t.nombre,
    formato: t.formato,
    fecha: t.fecha,
    club: t.club,
    nivel_min: t.nivelMin,
    nivel_max: t.nivelMax,
    estado: 'inscripcion',
    config: torneoAConfig(t),
    ...(t.clubId ? { club_id: t.clubId } : {}),
  }
}

export function rondaAFila(torneoId: string, r: RondaSocial): Record<string, unknown> {
  return { torneo_id: torneoId, numero: r.numero, datos: { partidos: r.partidos, descansan: r.descansan }, actualizado: new Date().toISOString() }
}

/**
 * Sustituye por el jugador fantasma («Jugador eliminado») los ids de jugadores que ya no existen
 * (cuentas borradas) en partidos abiertos y torneos, para que la interfaz nunca busque un perfil inexistente.
 */
export function sanearReferencias(abiertos: OpenMatch[], torneos: Tournament[], conocidos: Set<string>) {
  const fix = (id: string) => (conocidos.has(id) ? id : ELIMINADO_ID)
  const fixList = (ids: string[]) => [...new Set(ids.map(fix))]
  return {
    abiertos: abiertos.map((o) => ({ ...o, jugadores: fixList(o.jugadores), solicitudes: fixList(o.solicitudes ?? []).filter((x) => x !== ELIMINADO_ID) })),
    torneos: torneos.map((t) => {
      const sanear = <T extends { formato: FormatoTorneo; parejas: Pareja[]; sueltos: string[]; participantesSociales?: string[]; rondasSociales?: RondaSocial[] }>(x: T): T => {
        const rey = x.formato === 'rey' // en rey los participantes son ids de pareja
        return {
          ...x,
          parejas: x.parejas.map((p) => ({ ...p, jugadores: p.jugadores.map(fix) as [string, string] })),
          sueltos: x.sueltos.map(fix),
          participantesSociales: x.participantesSociales && !rey ? x.participantesSociales.map(fix) : x.participantesSociales,
          rondasSociales: x.rondasSociales?.map((r) => rey ? r : {
            ...r,
            descansan: r.descansan.map(fix),
            partidos: r.partidos.map((m) => ({ ...m, a: m.a.map(fix), b: m.b.map(fix) })),
          }),
        }
      }
      return { ...sanear(t), ...(t.categorias ? { categorias: t.categorias.map(sanear) } : {}) }
    }),
  }
}

/* ---------- Acceso a Supabase ---------- */

function cliente() {
  if (!supabase) throw new Error('Supabase no está configurado')
  return supabase
}

function ok<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error
  return r.data as T
}

export interface DatosRemotos {
  players: Player[]
  matches: Match[]
  abiertos: OpenMatch[]
  torneos: Tournament[]
}

/** Lee todo lo visible para el usuario (RLS filtra lo demás). */
export async function cargarTodo(): Promise<DatosRemotos> {
  const sb = cliente()
  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const [perfiles, abiertos, jugadores, partidos, torneos, inscripciones, rondas] = await Promise.all([
    sb.from('profiles').select('*').limit(5000),
    sb.from('open_matches').select('*').is('eliminado_en', null).gte('fecha', desde).order('fecha').limit(500),
    sb.from('open_match_players').select('*').limit(5000),
    sb.from('matches').select('*').is('eliminado_en', null).order('fecha', { ascending: false }).limit(1000),
    sb.from('tournaments').select('*').is('eliminado_en', null).order('fecha', { ascending: false }).limit(200),
    sb.from('tournament_entries').select('*').limit(5000),
    sb.from('tournament_rounds').select('*').limit(5000),
  ])
  const players = ok<PerfilFila[]>(perfiles).map(perfilAPlayer)
  const nivel = new Map(players.map((p) => [p.id, p.nivel]))
  const jug = ok<JugadorAbiertoFila[]>(jugadores)
  const insc = ok<InscripcionFila[]>(inscripciones)
  const rond = ok<RondaFila[]>(rondas)
  const conocidos = new Set(players.map((p) => p.id))
  const saneado = sanearReferencias(
    ok<AbiertoFila[]>(abiertos).map((f) => abiertoDesdeFilas(f, jug)),
    ok<TorneoFila[]>(torneos).map((f) => torneoDesdeFilas(f, insc, rond, (id) => nivel.get(id) ?? 0)),
    conocidos,
  )
  return {
    // El fantasma permite mostrar «Jugador eliminado» en lo que se conserva de cuentas borradas.
    players: [...players, JUGADOR_ELIMINADO],
    matches: ok<PartidoFila[]>(partidos).map(partidoDesdeFila),
    ...saneado,
  }
}

/** Actualiza una fila y comprueba que la política RLS la dejó modificar (si no, 0 filas sin error). */
async function actualizarUna(tabla: string, valores: Record<string, unknown>, clave: Record<string, string>) {
  let q = cliente().from(tabla).update(valores)
  for (const [k, v] of Object.entries(clave)) q = q.eq(k, v)
  const filas = ok<unknown[]>(await q.select())
  if (!filas.length) throw { message: 'no_creador', code: '42501' }
}

export async function guardarPerfil(id: string, parche: Record<string, unknown>) {
  if (Object.keys(parche).length) await actualizarUna('profiles', parche, { id })
}

export async function fijarNivelInicial(nivel: number) {
  ok(await cliente().rpc('fijar_nivel_inicial', { p_nivel: nivel }))
}

export async function crearAbiertoRemoto(o: OpenMatch) {
  const r = await cliente().from('open_matches').upsert(abiertoAFila(o), { onConflict: 'id', ignoreDuplicates: true })
  ok(r)
}

export async function apuntarseRemoto(id: string) {
  ok(await cliente().rpc('apuntarse_partido', { p_partido: id }))
}

export async function salirRemoto(id: string) {
  ok(await cliente().rpc('salir_partido', { p_partido: id }))
}

export async function solicitarRemoto(id: string, jugadorId: string) {
  ok(await cliente().from('open_match_players').upsert({ partido_id: id, jugador_id: jugadorId, estado: 'solicitud' }, { onConflict: 'partido_id,jugador_id', ignoreDuplicates: true }))
}

export async function cancelarSolicitudRemoto(id: string, jugadorId: string) {
  ok(await cliente().from('open_match_players').delete().eq('partido_id', id).eq('jugador_id', jugadorId).eq('estado', 'solicitud'))
}

export async function resolverRemoto(id: string, jugadorId: string, aceptar: boolean) {
  ok(await cliente().rpc('resolver_solicitud', { p_partido: id, p_jugador: jugadorId, p_aceptar: aceptar }))
}

export async function marcarEliminado(tabla: 'open_matches' | 'matches' | 'tournaments', id: string, eliminado: boolean) {
  await actualizarUna(tabla, { eliminado_en: eliminado ? new Date().toISOString() : null }, { id })
}

export async function registrarPartidoRemoto(m: Match) {
  ok(await cliente().rpc('registrar_partido', partidoARpc(m)))
}

export async function confirmarPartidoRemoto(id: string) {
  ok(await cliente().rpc('confirmar_partido', { p_partido: id }))
}

export async function disputarPartidoRemoto(id: string, motivo: string) {
  ok(await cliente().rpc('disputar_partido', { p_partido: id, p_motivo: motivo || null }))
}

export async function corregirPartidoRemoto(id: string, sets: SetScore[], ganador: Lado) {
  ok(await cliente().rpc('corregir_partido', { p_partido: id, p_sets: sets, p_ganador: ganador }))
}

export async function anularPartidoRemoto(id: string) {
  ok(await cliente().rpc('anular_partido', { p_partido: id }))
}

/** Confirma en el servidor los pendientes con más de 72 h en los que juega el usuario. Devuelve cuántos. */
export async function confirmarVencidosRemoto(): Promise<number> {
  const n = ok<number | null>(await cliente().rpc('confirmar_vencidos'))
  return n ?? 0
}

export async function votarMvpRemoto(partidoId: string, jugadorId: string) {
  ok(await cliente().rpc('votar_mvp', { p_partido: partidoId, p_jugador: jugadorId }))
}

export async function crearTorneoRemoto(t: Tournament) {
  ok(await cliente().from('tournaments').upsert(torneoAFilaInsert(t), { onConflict: 'id', ignoreDuplicates: true }))
}

/** Un jugador ya inscrito (clave duplicada) no es un error: la inscripción es idempotente. */
const esDuplicado = (e: unknown) => typeof e === 'object' && e !== null && (e as { code?: unknown }).code === '23505'

/** Inscribe en el torneo (y en una categoría si la hay: requiere 0010_categorias.sql; sin categorías funciona con o sin ella). */
export async function inscribirRemoto(torneoId: string, jugadorId: string, companeroId: string | null, categoria = '') {
  const r = await cliente().from('tournament_entries').insert(
    { torneo_id: torneoId, jugador_id: jugadorId, companero_id: companeroId, ...(categoria ? { categoria } : {}) },
  )
  if (r.error && !esDuplicado(r.error)) throw r.error
}

export async function quitarInscritoRemoto(torneoId: string, jugadorId: string, categoria = '') {
  const sb = cliente()
  const filtro = <T extends { eq: (c: string, v: string) => T }>(q: T) => (categoria ? q.eq('categoria', categoria) : q)
  ok(await filtro(sb.from('tournament_entries').delete().eq('torneo_id', torneoId).eq('jugador_id', jugadorId)))
  ok(await filtro(sb.from('tournament_entries').delete().eq('torneo_id', torneoId).eq('companero_id', jugadorId)))
}

/** Mueve inscripciones de categoría (organizador, antes de empezar): inscribe en la destino y después borra la origen. */
export async function moverInscritoRemoto(torneoId: string, jugadores: string[], desde: string, hasta: string) {
  const sb = cliente()
  const lista = jugadores.join(',')
  const filas = ok<InscripcionFila[]>(await sb.from('tournament_entries').select('*').eq('torneo_id', torneoId).eq('categoria', desde)
    .or(`jugador_id.in.(${lista}),companero_id.in.(${lista})`))
  for (const f of filas) {
    // Primero se inscribe en la destino (si está completa, el servidor lo rechaza y la origen queda intacta); luego se borra la origen.
    await inscribirRemoto(torneoId, f.jugador_id, f.companero_id, hasta)
    ok(await sb.from('tournament_entries').delete().eq('torneo_id', torneoId).eq('jugador_id', f.jugador_id).eq('categoria', desde))
  }
}

/** Sube el estado actual de un torneo (organizador): estado, cuadro, ajustes y rondas sociales. */
export async function empujarTorneoRemoto(t: Tournament) {
  await actualizarUna('tournaments', { estado: t.estado, cuadro: torneoACuadro(t), config: torneoAConfig(t) }, { id: t.id })
  const rondas = (t.rondasSociales ?? []).map((r) => rondaAFila(t.id, r))
  if (rondas.length) ok(await cliente().from('tournament_rounds').upsert(rondas, { onConflict: 'torneo_id,numero' }))
}

/** Borra de forma definitiva lo propio que lleva más de 24 h en la papelera. */
export async function purgarPapeleraRemota() {
  ok(await cliente().rpc('purgar_papelera'))
}

export async function borrarCuentaRemoto() {
  ok(await cliente().rpc('borrar_mi_cuenta'))
}
