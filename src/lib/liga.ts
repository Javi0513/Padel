import type { League, PartidoLiga } from '../data/types'
import { calcularClasificacion } from './clasificacion'

export const clasificacionLiga = (liga: League) =>
  calcularClasificacion(
    liga.equipos.map((e) => e.id),
    liga.partidos.map((p) => ({ a: p.equipoA, b: p.equipoB, sets: p.sets, ganador: p.ganador })),
  )

export const partidosDeEquipo = (liga: League, equipoId: string) =>
  liga.partidos.filter((p) => p.equipoA === equipoId || p.equipoB === equipoId).sort((a, b) => a.fecha.localeCompare(b.fecha))

export const rivalDe = (p: PartidoLiga, equipoId: string) => (p.equipoA === equipoId ? p.equipoB : p.equipoA)

export const ganoEquipo = (p: PartidoLiga, equipoId: string) =>
  p.ganador === null ? null : (p.ganador === 'A') === (p.equipoA === equipoId)

export const proximoPartidoLiga = (liga: League, equipoId: string) => partidosDeEquipo(liga, equipoId).find((p) => !p.ganador)

/** Liga en la que participa el jugador con su equipo (la liga guarda `miEquipoId` del usuario demo). */
export const ligaDeJugador = (ligas: League[], jugadorId: string) =>
  ligas.find((l) => l.equipos.some((e) => e.id === l.miEquipoId && e.jugadores.includes(jugadorId)))
