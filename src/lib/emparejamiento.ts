import { haversineKm, type Coord } from './distancia'
import { nivelPareja, probabilidadVictoria } from './nivel'

export interface JugadorNivel {
  id: string
  nivel: number
}

export interface Division<T extends JugadorNivel> {
  parejaA: [T, T]
  parejaB: [T, T]
  nivelA: number
  nivelB: number
  diferencia: number
  probA: number
}

/** Dado un grupo de 4, devuelve la división en dos parejas con menor diferencia de nivel medio. */
export function mejorDivision<T extends JugadorNivel>(grupo: [T, T, T, T] | T[]): Division<T> {
  if (grupo.length !== 4) throw new Error('Se necesitan exactamente 4 jugadores')
  const [p0, p1, p2, p3] = grupo as [T, T, T, T]
  const opciones: [[T, T], [T, T]][] = [
    [[p0, p1], [p2, p3]],
    [[p0, p2], [p1, p3]],
    [[p0, p3], [p1, p2]],
  ]
  let mejor: Division<T> | null = null
  for (const [a, b] of opciones) {
    const nivelA = nivelPareja(a[0].nivel, a[1].nivel)
    const nivelB = nivelPareja(b[0].nivel, b[1].nivel)
    const diferencia = Math.abs(nivelA - nivelB)
    if (!mejor || diferencia < mejor.diferencia - 1e-9) {
      mejor = { parejaA: a, parejaB: b, nivelA, nivelB, diferencia, probA: probabilidadVictoria(nivelA, nivelB) }
    }
  }
  return mejor as Division<T>
}

export interface Sugerencia<T> {
  jugador: T
  distanciaKm: number
  difNivel: number
  /** Menor es mejor */
  puntuacion: number
}

export interface OpcionesSugerencia {
  radioKm?: number
  maxDifNivel?: number
  /** Peso de la distancia frente al nivel (0–1). Por defecto 0.35 */
  pesoDistancia?: number
}

/** Sugiere jugadores compatibles ordenados por una puntuación combinada de cercanía de nivel y distancia. */
export function sugerirJugadores<T extends JugadorNivel & Coord>(
  yo: JugadorNivel & Coord,
  candidatos: T[],
  opciones: OpcionesSugerencia = {},
): Sugerencia<T>[] {
  const { radioKm = Infinity, maxDifNivel = Infinity, pesoDistancia = 0.35 } = opciones
  return candidatos
    .filter((c) => c.id !== yo.id)
    .map((c) => {
      const distanciaKm = haversineKm(yo, c)
      const difNivel = Math.abs(yo.nivel - c.nivel)
      // Normalización: 1 nivel ≈ 25 km
      const puntuacion = (1 - pesoDistancia) * difNivel + pesoDistancia * (distanciaKm / 25)
      return { jugador: c, distanciaKm, difNivel, puntuacion }
    })
    .filter((s) => s.distanciaKm <= radioKm && s.difNivel <= maxDifNivel)
    .sort((a, b) => a.puntuacion - b.puntuacion)
}

/** Forma parejas equilibradas con jugadores sueltos: el más fuerte con el más débil. */
export function generarParejas<T extends JugadorNivel>(jugadores: T[]): { parejas: [T, T][]; sobrante: T | null } {
  const orden = [...jugadores].sort((a, b) => b.nivel - a.nivel || a.id.localeCompare(b.id))
  const parejas: [T, T][] = []
  let sobrante: T | null = null
  if (orden.length % 2 === 1) {
    // El sobrante es el de nivel más cercano a la mediana, para no desequilibrar
    sobrante = orden.splice(Math.floor(orden.length / 2), 1)[0]
  }
  while (orden.length >= 2) {
    const fuerte = orden.shift() as T
    const debil = orden.pop() as T
    parejas.push([fuerte, debil])
  }
  return { parejas, sobrante }
}
