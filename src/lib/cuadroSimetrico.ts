import type { PartidoTorneo } from '../data/types'
import { nombreRonda } from './torneo'

export interface EstructuraCuadro {
  /** Número de rondas del cuadro (la última es la final) */
  rondas: number
  /** Partidos de la mitad izquierda por ronda (0 = primera ronda), sin la final */
  izquierda: PartidoTorneo[][]
  /** Mitad derecha: mismos índices de ronda; se dibuja en espejo */
  derecha: PartidoTorneo[][]
  final: PartidoTorneo | null
}

/** Reparte el cuadro en dos mitades simétricas que convergen en la final. */
export function dividirCuadro(partidos: PartidoTorneo[]): EstructuraCuadro {
  if (!partidos.length) return { rondas: 0, izquierda: [], derecha: [], final: null }
  const rondas = Math.max(...partidos.map((p) => p.ronda)) + 1
  const izquierda: PartidoTorneo[][] = []
  const derecha: PartidoTorneo[][] = []
  for (let r = 0; r < rondas - 1; r++) {
    const ps = partidos.filter((p) => p.ronda === r).sort((a, b) => a.posicion - b.posicion)
    const mitad = ps.length / 2
    izquierda.push(ps.slice(0, mitad))
    derecha.push(ps.slice(mitad))
  }
  return { rondas, izquierda, derecha, final: partidos.find((p) => p.ronda === rondas - 1) ?? null }
}

export const etiquetaRonda = (r: number, total: number) => {
  const n = nombreRonda(r, total)
  return n === 'Semifinales' ? 'Semifinal' : n
}

export const ESCALA_MIN = 0.35
export const ESCALA_MAX = 2
/** Por debajo de este ancho disponible (móvil en vertical) el cuadro no se encoge hasta caber: se desplaza. */
export const ANCHO_MOVIL_VERTICAL = 560
export const ESCALA_MINIMA_LEGIBLE = 0.62

/** Escala del cuadro: ajustada al ancho disponible; en móvil vertical, un mínimo legible con desplazamiento horizontal. */
export function calcularEscala(disponible: number, natural: number, zoom = 1): { escala: number; desborda: boolean; movilVertical: boolean } {
  if (disponible <= 0 || natural <= 0) return { escala: 1, desborda: false, movilVertical: false }
  const ajuste = Math.min(1, disponible / natural)
  const movilVertical = disponible < ANCHO_MOVIL_VERTICAL && ajuste < 1
  const base = movilVertical ? Math.max(ajuste, ESCALA_MINIMA_LEGIBLE) : ajuste
  const escala = Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, base * zoom))
  return { escala, desborda: escala * natural > disponible + 1, movilVertical }
}
