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
  disponibilidad: string
  historialNivel: { fecha: string; nivel: number }[]
}

export type EstadoPartido = 'programado' | 'en_directo' | 'finalizado'

export interface Match {
  id: string
  fecha: string
  parejaA: [string, string]
  parejaB: [string, string]
  sets: SetScore[]
  ganador: Lado | null
  estado: EstadoPartido
  competitionId?: string
  club?: string
  pista?: string
  /** Registro de puntos para partidos en directo (se reproduce con puntuacion.ts) */
  directo?: { puntoOro: boolean; puntos: Lado[]; simulado?: boolean }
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

export type FormatoTorneo = 'eliminatoria' | 'liguilla'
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
  parejas: Pareja[]
  sueltos: string[]
  partidos: PartidoTorneo[]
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

export interface AppState {
  players: Player[]
  matches: Match[]
  abiertos: OpenMatch[]
  torneos: Tournament[]
  ligas: League[]
}

/** Id del jugador demo creado por el seed (vinculado a la cuenta demo). */
export const DEMO_ID = 'me'
