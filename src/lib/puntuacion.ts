import type { Lado, SetScore } from '../data/types'

export interface ConfigMarcador {
  puntoOro: boolean
}

export interface EstadoMarcador {
  config: ConfigMarcador
  /** Sets terminados */
  sets: SetScore[]
  /** Juegos del set en curso */
  juegos: [number, number]
  /** Puntos en bruto del juego (o tie-break) en curso */
  puntos: [number, number]
  tieBreak: boolean
  ganador: Lado | null
  /** Secuencia de puntos jugados: el estado es función pura de config + historial */
  historial: Lado[]
}

export const SETS_PARA_GANAR = 2

export function estadoInicial(config: ConfigMarcador = { puntoOro: false }): EstadoMarcador {
  return { config, sets: [], juegos: [0, 0], puntos: [0, 0], tieBreak: false, ganador: null, historial: [] }
}

const idx = (l: Lado) => (l === 'A' ? 0 : 1)

function ganaJuego(p: number, q: number, puntoOro: boolean, tieBreak: boolean): boolean {
  if (tieBreak) return p >= 7 && p - q >= 2
  if (puntoOro) return p >= 4
  return p >= 4 && p - q >= 2
}

/** Suma un punto. Devuelve un estado nuevo (el original no se modifica). */
export function sumarPunto(estado: EstadoMarcador, lado: Lado): EstadoMarcador {
  if (estado.ganador) return estado
  const i = idx(lado)
  const j = 1 - i
  const puntos: [number, number] = [estado.puntos[0], estado.puntos[1]]
  puntos[i] += 1
  const historial = [...estado.historial, lado]
  if (!ganaJuego(puntos[i], puntos[j], estado.config.puntoOro, estado.tieBreak)) {
    return { ...estado, puntos, historial }
  }
  // Juego (o tie-break) ganado
  const juegos: [number, number] = [estado.juegos[0], estado.juegos[1]]
  juegos[i] += 1
  const setGanado = (juegos[i] >= 6 && juegos[i] - juegos[j] >= 2) || juegos[i] === 7
  if (!setGanado) {
    const tieBreak = juegos[0] === 6 && juegos[1] === 6
    return { ...estado, juegos, puntos: [0, 0], tieBreak, historial }
  }
  const sets: SetScore[] = [...estado.sets, [juegos[0], juegos[1]]]
  const ganados = sets.filter((s) => (i === 0 ? s[0] > s[1] : s[1] > s[0])).length
  return {
    ...estado,
    sets,
    juegos: [0, 0],
    puntos: [0, 0],
    tieBreak: false,
    ganador: ganados >= SETS_PARA_GANAR ? lado : null,
    historial,
  }
}

/** Reproduce una secuencia de puntos desde cero. */
export function reproducir(config: ConfigMarcador, puntos: Lado[]): EstadoMarcador {
  return puntos.reduce(sumarPunto, estadoInicial(config))
}

/** Deshace el último punto. */
export function deshacer(estado: EstadoMarcador): EstadoMarcador {
  if (estado.historial.length === 0) return estado
  return reproducir(estado.config, estado.historial.slice(0, -1))
}

const TABLA = ['0', '15', '30', '40']

/** Texto de los puntos del juego en curso para cada pareja: 0/15/30/40/Ad o puntos del tie-break. */
export function textoPuntos(estado: EstadoMarcador): [string, string] {
  const [a, b] = estado.puntos
  if (estado.tieBreak) return [String(a), String(b)]
  if (a >= 3 && b >= 3) {
    if (estado.config.puntoOro || a === b) return ['40', '40']
    return a > b ? ['Ad', '40'] : ['40', 'Ad']
  }
  return [TABLA[a] ?? '40', TABLA[b] ?? '40']
}

/** Sets terminados + set en curso, para guardar el resultado final. */
export function setsFinales(estado: EstadoMarcador): SetScore[] {
  const enCurso = estado.juegos[0] + estado.juegos[1] > 0 && !estado.ganador
  return enCurso ? [...estado.sets, estado.juegos] : estado.sets
}

export function textoMarcador(estado: EstadoMarcador): string {
  const [pa, pb] = textoPuntos(estado)
  const sets = estado.sets.map((s) => `${s[0]}-${s[1]}`).join(' ')
  return `${sets ? sets + ' · ' : ''}${estado.juegos[0]}-${estado.juegos[1]} (${pa}-${pb})`
}

export interface EntradaRegistro {
  lado: Lado
  marcador: string
}

/** Registro legible de los puntos jugados. */
export function registroPuntos(config: ConfigMarcador, puntos: Lado[]): EntradaRegistro[] {
  const out: EntradaRegistro[] = []
  let e = estadoInicial(config)
  for (const lado of puntos) {
    e = sumarPunto(e, lado)
    out.push({ lado, marcador: textoMarcador(e) })
  }
  return out
}
