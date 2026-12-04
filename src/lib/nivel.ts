import type { Lado } from '../data/types'

export const NIVEL_MIN = 1
export const NIVEL_MAX = 7

export const clampNivel = (n: number) => Math.min(NIVEL_MAX, Math.max(NIVEL_MIN, n))
export const redondear2 = (n: number) => Math.round(n * 100) / 100
export const formatoNivel = (n: number) => n.toFixed(1)

export function nivelPareja(a: number, b: number): number {
  return (a + b) / 2
}

/** Probabilidad esperada (logística) de que gane la pareja con nivel `nA` contra `nB`. */
export function probabilidadVictoria(nA: number, nB: number): number {
  return 1 / (1 + Math.exp(-1.2 * (nA - nB)))
}

/** Factor K: alto con pocos partidos, decrece al acumular experiencia. */
export function factorK(partidos: number): number {
  return Math.min(0.4, Math.max(0.05, 0.4 / (1 + partidos / 8)))
}

export interface Jugador {
  nivel: number
  partidos: number
}

/** Nuevos niveles tras un partido. Orden de salida igual al de entrada. */
export function actualizarNiveles(
  parejaA: [Jugador, Jugador],
  parejaB: [Jugador, Jugador],
  ganador: Lado,
): { a: [number, number]; b: [number, number] } {
  const nA = nivelPareja(parejaA[0].nivel, parejaA[1].nivel)
  const nB = nivelPareja(parejaB[0].nivel, parejaB[1].nivel)
  const esperadoA = probabilidadVictoria(nA, nB)
  const resA = ganador === 'A' ? 1 : 0
  const ajuste = (j: Jugador, esperado: number, res: number) =>
    redondear2(clampNivel(j.nivel + factorK(j.partidos) * (res - esperado)))
  return {
    a: [ajuste(parejaA[0], esperadoA, resA), ajuste(parejaA[1], esperadoA, resA)],
    b: [ajuste(parejaB[0], 1 - esperadoA, 1 - resA), ajuste(parejaB[1], 1 - esperadoA, 1 - resA)],
  }
}
