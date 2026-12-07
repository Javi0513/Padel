import type { ReglasPartido, SetScore } from '../data/types'
import { ganadorDeSets } from './torneo'

export const REGLAS_POR_DEFECTO: ReglasPartido = { formato: 'mejor3', puntoOro: false }

export const NOMBRE_REGLAS: Record<ReglasPartido['formato'], string> = {
  un_set: '1 set',
  mejor3: 'Mejor de 3 sets',
  mejor3_stb: 'Mejor de 3 con super tie-break',
  juegos: 'A X juegos',
}

export const JUEGOS_OPCIONES = [6, 8, 9, 10]

export function textoReglas(r: ReglasPartido): string {
  const base = r.formato === 'juegos' ? `Un partido a ${r.juegos ?? 8} juegos` : NOMBRE_REGLAS[r.formato]
  return `${base} · ${r.puntoOro ? 'punto de oro' : 'ventajas'}`
}

/** Número de casillas de resultado que necesita el formato. */
export const maxSets = (r?: ReglasPartido) => (!r ? 3 : r.formato === 'un_set' || r.formato === 'juegos' ? 1 : 3)

/** Un set normal: 6-0..6-4, 7-5 o 7-6 (tie-break). */
export function setValido([a, b]: SetScore): boolean {
  const [g, p] = a > b ? [a, b] : [b, a]
  return (g === 6 && p <= 4) || (g === 7 && (p === 5 || p === 6))
}

/** Super tie-break: a 10 puntos con diferencia de 2 (10-0..10-8, 11-9, 12-10…). */
export function superTieBreakValido([a, b]: SetScore): boolean {
  const [g, p] = a > b ? [a, b] : [b, a]
  return g >= 10 && g - p >= 2 && (g === 10 || g - p === 2)
}

/** Partido a X juegos: gana quien llega a X con 2 de ventaja; a X-1 iguales se juega tie-break (X+1 a X-1/X). */
export function juegosValido([a, b]: SetScore, x: number): boolean {
  const [g, p] = a > b ? [a, b] : [b, a]
  return (g === x && p <= x - 2) || (g === x + 1 && (p === x - 1 || p === x))
}

/** Error del resultado según las reglas del torneo, o null si es válido. Sin reglas solo se exige un ganador. */
export function validarSets(sets: SetScore[], reglas?: ReglasPartido): string | null {
  if (sets.length === 0) return 'Introduce al menos un set.'
  if (sets.some(([a, b]) => a === b)) return 'Un set no puede acabar en empate.'
  if (!ganadorDeSets(sets)) return 'El resultado no tiene ganador.'
  if (!reglas) return null
  switch (reglas.formato) {
    case 'un_set':
      if (sets.length !== 1) return 'Este torneo se juega a un solo set.'
      return setValido(sets[0]) ? null : 'Set no válido: se gana 6-0 a 6-4, 7-5 o 7-6.'
    case 'juegos': {
      const x = reglas.juegos ?? 8
      if (sets.length !== 1) return `Este torneo se juega a un único partido a ${x} juegos.`
      return juegosValido(sets[0], x) ? null : `Resultado no válido: se gana a ${x} con 2 de ventaja (${x + 1}-${x - 1} o ${x + 1}-${x} con tie-break).`
    }
    case 'mejor3':
    case 'mejor3_stb': {
      if (sets.length < 2) return 'Se juega al mejor de 3 sets: faltan sets.'
      if (sets.length > 3) return 'Máximo 3 sets.'
      const stb = reglas.formato === 'mejor3_stb'
      for (let i = 0; i < sets.length; i++) {
        const esTercero = i === 2
        if (esTercero && stb) {
          if (!superTieBreakValido(sets[i])) return 'Super tie-break no válido: a 10 con diferencia de 2 (10-8, 11-9…).'
        } else if (!setValido(sets[i])) return `Set ${i + 1} no válido: se gana 6-0 a 6-4, 7-5 o 7-6.`
      }
      const ganaA = (set: SetScore) => set[0] > set[1]
      const primeros = sets.slice(0, 2).filter(ganaA).length
      if (sets.length === 2 && primeros === 1) return 'Con 1-1 en sets hace falta jugar el tercero.'
      if (sets.length === 3 && primeros !== 1) return 'El tercer set sobra: el partido ya estaba decidido.'
      return null
    }
  }
}
