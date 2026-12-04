import type { Lado, SetScore } from '../data/types'
import { ganadorDeSets } from './torneo'

export interface PartidoResultado {
  a: string
  b: string
  sets: SetScore[]
  ganador: Lado | null
}

export interface FilaClasificacion {
  id: string
  pj: number
  pg: number
  pp: number
  setsF: number
  setsC: number
  juegosF: number
  juegosC: number
  puntos: number
  posicion: number
}

export const PUNTOS_VICTORIA = 3
export const PUNTOS_DERROTA = 1

export function calcularClasificacion(ids: string[], partidos: PartidoResultado[]): FilaClasificacion[] {
  const mapa = new Map<string, FilaClasificacion>(
    ids.map((id) => [id, { id, pj: 0, pg: 0, pp: 0, setsF: 0, setsC: 0, juegosF: 0, juegosC: 0, puntos: 0, posicion: 0 }]),
  )
  for (const p of partidos) {
    const ganador = p.ganador ?? (p.sets.length ? ganadorDeSets(p.sets) : null)
    const fa = mapa.get(p.a)
    const fb = mapa.get(p.b)
    if (!ganador || !fa || !fb) continue
    for (const [x, y] of p.sets) {
      fa.juegosF += x
      fa.juegosC += y
      fb.juegosF += y
      fb.juegosC += x
      if (x > y) {
        fa.setsF++
        fb.setsC++
      } else if (y > x) {
        fb.setsF++
        fa.setsC++
      }
    }
    fa.pj++
    fb.pj++
    const [g, l] = ganador === 'A' ? [fa, fb] : [fb, fa]
    g.pg++
    l.pp++
    g.puntos += PUNTOS_VICTORIA
    l.puntos += PUNTOS_DERROTA
  }
  const filas = [...mapa.values()].sort(
    (x, y) =>
      y.puntos - x.puntos ||
      y.setsF - y.setsC - (x.setsF - x.setsC) ||
      y.juegosF - y.juegosC - (x.juegosF - x.juegosC) ||
      x.id.localeCompare(y.id),
  )
  filas.forEach((f, i) => (f.posicion = i + 1))
  return filas
}
