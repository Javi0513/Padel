import type { InfoPlan } from '../lib/planes'
import type { Patrocinador } from '../lib/patrocinadores'
export type Lado = 'A' | 'B'
export type Posicion = 'drive' | 'revés' | 'indiferente'
export type Mano = 'diestro' | 'zurdo'
export type SetScore = [number, number]

export interface Avatar {
  iniciales: string
  color: string
}

export interface Player {
  id: string
  nombre: string
  avatar: Avatar
  nivel: number
  posicion: Posicion
  mano: Mano
  ciudad: string
  lat: number
  lng: number
  /** Nota libre de disponibilidad (la rejilla estructurada está en `franjas`) */
  disponibilidad: string
  /** Franjas disponibles: claves `${dia 0-6}-${man|med|tar|noc}` (ver lib/compatibilidad) */
  franjas: string[]
  /** Fiabilidad del nivel, 0–100 (crece con los partidos competitivos) */
  fiabilidad: number
  historialNivel: { fecha: string; nivel: number }[]
  /** Plan (0009_planes): ausente si el servidor no tiene la migración o en modo local */
  plan?: InfoPlan
}

/** Los amistosos no cambian el nivel ni la fiabilidad. Sin tipo = competitivo (datos antiguos). */
export type TipoPartido = 'amistoso' | 'competitivo'

export type EstadoPartido = 'programado' | 'en_directo' | 'finalizado'

/**
 * Confirmación del resultado por la pareja rival (solo partidos competitivos finalizados):
 * pendiente -> confirmado (cambia el nivel) | disputado -> (corregir: pendiente | anular: anulado).
 * Sin valor (datos antiguos), amistosos y simulados = 'confirmado'. Ver lib/confirmacion.ts.
 */
export type EstadoConfirmacion = 'pendiente' | 'confirmado' | 'disputado' | 'anulado'

export type Golpe = 'remate' | 'bandeja' | 'vibora' | 'volea' | 'globo' | 'dejada' | 'salida' | 'fondo' | 'saque'
export type TipoPunto = 'ganador' | 'error'

/** Detalle opcional de un punto: cómo terminó. En 'ganador' el jugador es de la pareja que gana el punto; en 'error', de la rival. */
export interface DetallePunto {
  tipo: TipoPunto
  jugadorId: string
  golpe: Golpe
}

export interface Match {
  id: string
  fecha: string
  parejaA: [string, string]
  parejaB: [string, string]
  sets: SetScore[]
  ganador: Lado | null
  estado: EstadoPartido
  competitionId?: string
  tipo?: TipoPartido
  club?: string
  /** Club del catálogo (v9); el texto `club` se conserva siempre */
  clubId?: string
  pista?: string
  /** Registro de puntos para partidos en directo (se reproduce con puntuacion.ts) */
  directo?: { puntoOro: boolean; puntos: Lado[]; simulado?: boolean; detalles?: (DetallePunto | null)[] }
  /** Minutos de juego, si se conocen (partidos en directo) */
  duracionMin?: number
  /** Cambio de nivel de cada jugador al cerrar el partido */
  cambioNivel?: Record<string, number>
  /** Votos de MVP: id del votante -> id del jugador votado */
  votosMvp?: Record<string, string>
  /** Estado de confirmación del resultado (ausente = confirmado) */
  confirmacion?: EstadoConfirmacion
  /** Jugador que registró el resultado: la pareja rival suya es la que confirma */
  registradoPor?: string
  /** Quien confirmó; ausente en un partido confirmado = confirmación automática a las 72 h */
  confirmadoPor?: string
  confirmadoEn?: string
  /** Motivo (opcional, máx. 140) y autor de la disputa */
  disputaMotivo?: string
  disputadoPor?: string
  /** Sube 1 cada vez que quien registró corrige el resultado (empieza en 1) */
  versionResultado?: number
  /** Desde cuándo espera confirmación (se reinicia al corregir): de aquí salen las 72 h */
  pendienteDesde?: string
}

export interface OpenMatch {
  id: string
  creador: string
  fecha: string
  club: string
  /** Club del catálogo (v9); el texto `club` se conserva siempre */
  clubId?: string
  lat: number
  lng: number
  nivelMin: number
  nivelMax: number
  jugadores: string[]
  tipo?: TipoPartido
  /** Precio total de la pista en euros (opcional) */
  precio?: number
  /** Duración prevista en minutos (60, 90 o 120) */
  duracionMin?: number
  /** Jugadores que han solicitado plaza (fuera de rango) y esperan respuesta del creador */
  solicitudes?: string[]
  /** Partido «solo para la peña»: solo lo ven los miembros de esa peña (v7) */
  penaId?: string
}

export interface Pareja {
  id: string
  jugadores: [string, string]
  nivel: number
  nombre?: string
  /** Formato Abierto: pareja formada por el organizador con «Formar parejas equilibradas» (se puede deshacer o intercambiar antes de empezar) */
  auto?: boolean
}

export interface PartidoTorneo {
  id: string
  ronda: number
  posicion: number
  a: string | null
  b: string | null
  sets: SetScore[]
  ganador: Lado | null
  bye?: boolean
  /** Formatos con grupos (Abierto, Grupos + cuadro final), fase de liguilla: índice del grupo (0 = A) */
  grupo?: number
  /** Partido por el tercer y cuarto puesto (los perdedores de las semifinales); no cuenta como ronda del cuadro */
  tercer?: boolean
}

export type FormatoTorneo = 'eliminatoria' | 'liguilla' | 'americano' | 'mexicano' | 'rey' | 'abierto' | 'grupos' | 'consolacion'
export type FormatoSocial = 'americano' | 'mexicano' | 'rey'

/** Ajustes de los formatos sociales con varias pistas. */
export interface ConfigSocial {
  /** Pistas disponibles (1..N) */
  pistas: number
  /** Puntos por partido (16, 21, 24, 32…): referencia para el resultado */
  puntos: number
  /** Rondas previstas */
  rondas: number
  /** Mexicano: la primera ronda se agrupa por nivel en vez de al azar */
  primeraPorNivel?: boolean
}

/** Partido de una ronda social. En americano/mexicano `a` y `b` son 2 jugadores; en rey, 1 pareja fija. */
export interface PartidoSocial {
  pista: number
  a: string[]
  b: string[]
  pa: number | null
  pb: number | null
}

export interface RondaSocial {
  numero: number
  partidos: PartidoSocial[]
  /** Participantes que descansan en la ronda */
  descansan: string[]
}

/** Etiqueta informativa de categoría (la app no guarda el sexo de los jugadores: no se valida). */
export type CategoriaSexo = 'libre' | 'masculino' | 'femenino' | 'mixto'

/** Formato de cada partido de sets: 1 set, mejor de 3, mejor de 3 con super tie-break en el tercero, o a X juegos. */
export interface ReglasPartido {
  formato: 'un_set' | 'mejor3' | 'mejor3_stb' | 'juegos'
  /** Solo 'juegos': juegos del partido (p. ej. 8) */
  juegos?: number
  puntoOro: boolean
}

export interface HorarioTorneo {
  pistas: number
  /** Hora de inicio orientativa, «HH:MM» (opcional) */
  inicio?: string
  /** Minutos por partido para repartir las horas */
  duracionMin: number
}

/** Opciones comunes de los formatos de parejas fijas (todas opcionales). */
export interface OpcionesTorneo {
  sexo?: CategoriaSexo
  reglas?: ReglasPartido
  /** Cuadros: partido por el tercer y cuarto puesto */
  tercerPuesto?: boolean
  horario?: HorarioTorneo
}

/** Ajustes de los formatos con grupos (Abierto y Grupos + cuadro final), elegidos al crear el torneo. */
export interface ConfigAbierto {
  /** Cómo se puede inscribir la gente */
  inscripcion: 'parejas' | 'sueltos' | 'ambas'
  /** Con más de 8 parejas: 'uno' = un solo grupo; 'dividir' = grupos equilibrados de 4–6 */
  grupos: 'uno' | 'dividir'
  /** Parejas que pasan al cuadro final (0 = solo liguilla) */
  clasifican: 0 | 2 | 4 | 8 | 16
}

export type EstadoTorneo = 'inscripcion' | 'en_curso' | 'finalizado'

export interface Tournament {
  id: string
  nombre: string
  formato: FormatoTorneo
  fecha: string
  club: string
  /** Club del catálogo (v9); el texto `club` se conserva siempre */
  clubId?: string
  nivelMin: number
  nivelMax: number
  estado: EstadoTorneo
  /** Jugador que lo creó (solo los torneos creados en la app) */
  creador?: string
  parejas: Pareja[]
  sueltos: string[]
  partidos: PartidoTorneo[]
  /** Solo formatos sociales: ajustes elegidos al crear el torneo */
  configSocial?: ConfigSocial
  /** Solo formatos sociales: rondas generadas hasta ahora */
  rondasSociales?: RondaSocial[]
  /** Solo formatos sociales: jugadores (americano/mexicano) o parejas (rey) que participan */
  participantesSociales?: string[]
  /** Semilla para que el sorteo de rondas sea reproducible */
  semillaSocial?: number
  /** Opciones comunes de los formatos de parejas fijas */
  opciones?: OpcionesTorneo
  /** Formatos con grupos (Abierto, Grupos + cuadro final): ajustes elegidos al crear el torneo */
  configAbierto?: ConfigAbierto
  /** Eliminatoria con consolación: cuadro de consolación (se genera al acabar los primeros partidos). `partidos` es el cuadro principal. */
  consolacion?: PartidoTorneo[]
  /** Formatos con grupos: ids de pareja de cada grupo de la liguilla (se fija al empezar). `partidos` guarda la liguilla. */
  grupos?: string[][]
  /** Formatos con grupos: cuadro final (eliminatoria entre los clasificados), vacío hasta que acaba la liguilla */
  cuadroFinal?: PartidoTorneo[]
  /** Formatos con grupos: siembra del cuadro final (id de pareja -> semilla, 1 = mejor) */
  semillasFinal?: Record<string, number>
  /**
   * v10: categorías del torneo (Masculino 3ª, Femenino 3ª, Mixto A…). Ausente = una única categoría implícita cuyos datos son los
   * campos de arriba (torneos de antes de v0.18). Con categorías, `parejas`/`sueltos`/`partidos` del torneo quedan vacíos, `formato`
   * es el de la primera categoría y `estado` es el agregado (ver lib/categorias.ts).
   */
  categorias?: CategoriaTorneo[]
  /** Con categorías: pistas y horario compartidos por todas (las opciones de horario de cada categoría se ignoran) */
  horario?: HorarioTorneo
  /** Logos de patrocinadores del torneo (v0.21). Ausente = hereda los del club; lista (también vacía) = personalizados. */
  patrocinadores?: Patrocinador[]
}

/** Una categoría de un torneo: todo lo que depende del formato (parejas, cuadro, clasificación, campeón). */
export interface CategoriaTorneo {
  id: string
  nombre: string
  /** Plazas máximas (parejas; jugadores en americano/mexicano). Sin valor = ilimitadas */
  plazas?: number
  formato: FormatoTorneo
  estado: EstadoTorneo
  parejas: Pareja[]
  sueltos: string[]
  partidos: PartidoTorneo[]
  configSocial?: ConfigSocial
  rondasSociales?: RondaSocial[]
  participantesSociales?: string[]
  semillaSocial?: number
  opciones?: OpcionesTorneo
  configAbierto?: ConfigAbierto
  consolacion?: PartidoTorneo[]
  grupos?: string[][]
  cuadroFinal?: PartidoTorneo[]
  semillasFinal?: Record<string, number>
}

export interface Equipo {
  id: string
  nombre: string
  jugadores: [string, string]
}

export interface PartidoLiga {
  id: string
  jornada: number
  fecha: string
  club: string
  pista: string
  equipoA: string
  equipoB: string
  sets: SetScore[]
  ganador: Lado | null
}

export interface League {
  id: string
  nombre: string
  temporada: string
  miEquipoId: string
  equipos: Equipo[]
  partidos: PartidoLiga[]
  /** Invitación pendiente: `de` te ha apuntado como pareja suya hasta que aceptes (v7). Mientras exista, la liga no cuenta como tuya. */
  invitacion?: { de: string }
}

type BasePapelera = { id: string; eliminadoEn: string; por: string }
export type ElementoPapelera = BasePapelera &
  ({ tipo: 'partido'; dato: Match } | { tipo: 'abierto'; dato: OpenMatch } | { tipo: 'torneo'; dato: Tournament })
export type TipoPapelera = ElementoPapelera['tipo']

/** Hechos sin rastro en los datos, por jugador (para los primeros pasos). */
export interface Hitos {
  ubicacion?: boolean
  marcador?: boolean
  /** Ha emitido un partido en directo (logro «En directo», v8) */
  emitido?: boolean
  /** Ha grabado un partido (logro «Para la posteridad», v8) */
  grabado?: boolean
}

export interface EstadoOnboarding {
  oculto?: boolean
  celebrado?: boolean
}

export const VERSION_ESQUEMA = 10

export interface AppState {
  /** Versión del esquema guardado (ver migrarEstado) */
  version: number
  players: Player[]
  matches: Match[]
  abiertos: OpenMatch[]
  torneos: Tournament[]
  ligas: League[]
  papelera: ElementoPapelera[]
  hitos: Record<string, Hitos>
  onboarding: Record<string, EstadoOnboarding>
}

/** Id del jugador demo creado por el seed (vinculado a la cuenta demo). */
export const DEMO_ID = 'me'

/** Jugador fantasma que sustituye a las cuentas borradas en partidos y torneos que se conservan (modo servidor). */
export const ELIMINADO_ID = 'eliminado'
export const JUGADOR_ELIMINADO: Player = {
  id: ELIMINADO_ID, nombre: 'Jugador eliminado', avatar: { iniciales: '?', color: '#5c6370' }, nivel: 1, posicion: 'indiferente',
  mano: 'diestro', ciudad: '', lat: 0, lng: 0, disponibilidad: '', franjas: [], fiabilidad: 0, historialNivel: [],
}
/** Jugadores reales (excluye al fantasma de las cuentas borradas) para listas, rankings y estadísticas. */
export const esReal = (p: { id: string }) => p.id !== ELIMINADO_ID
