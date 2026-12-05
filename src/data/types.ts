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
}

/** Los amistosos no cambian el nivel ni la fiabilidad. Sin tipo = competitivo (datos antiguos). */
export type TipoPartido = 'amistoso' | 'competitivo'

export type EstadoPartido = 'programado' | 'en_directo' | 'finalizado'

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
  pista?: string
  /** Registro de puntos para partidos en directo (se reproduce con puntuacion.ts) */
  directo?: { puntoOro: boolean; puntos: Lado[]; simulado?: boolean; detalles?: (DetallePunto | null)[] }
  /** Minutos de juego, si se conocen (partidos en directo) */
  duracionMin?: number
  /** Cambio de nivel de cada jugador al cerrar el partido */
  cambioNivel?: Record<string, number>
  /** Votos de MVP: id del votante -> id del jugador votado */
  votosMvp?: Record<string, string>
}

export interface OpenMatch {
  id: string
  creador: string
  fecha: string
  club: string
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
}

export interface Pareja {
  id: string
  jugadores: [string, string]
  nivel: number
  nombre?: string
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
}

export type FormatoTorneo = 'eliminatoria' | 'liguilla' | 'americano' | 'mexicano' | 'rey'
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
export type EstadoTorneo = 'inscripcion' | 'en_curso' | 'finalizado'

export interface Tournament {
  id: string
  nombre: string
  formato: FormatoTorneo
  fecha: string
  club: string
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
}

type BasePapelera = { id: string; eliminadoEn: string; por: string }
export type ElementoPapelera = BasePapelera &
  ({ tipo: 'partido'; dato: Match } | { tipo: 'abierto'; dato: OpenMatch } | { tipo: 'torneo'; dato: Tournament })
export type TipoPapelera = ElementoPapelera['tipo']

/** Hechos sin rastro en los datos, por jugador (para los primeros pasos). */
export interface Hitos {
  ubicacion?: boolean
  marcador?: boolean
}

export interface EstadoOnboarding {
  oculto?: boolean
  celebrado?: boolean
}

export const VERSION_ESQUEMA = 4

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
