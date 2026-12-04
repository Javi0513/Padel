import { describe, expect, it } from 'vitest'
import { calcularClasificacion } from './clasificacion'

describe('clasificacion', () => {
  it('suma puntos, sets y juegos', () => {
    const t = calcularClasificacion(['A', 'B', 'C'], [
      { a: 'A', b: 'B', sets: [[6, 4], [6, 3]], ganador: 'A' },
      { a: 'B', b: 'C', sets: [[6, 0], [3, 6], [6, 4]], ganador: 'A' },
    ])
    const f = (id: string) => t.find((x) => x.id === id)!
    expect(f('A')).toMatchObject({ pj: 1, pg: 1, pp: 0, puntos: 3, setsF: 2, setsC: 0, juegosF: 12, juegosC: 7 })
    expect(f('B')).toMatchObject({ pj: 2, pg: 1, pp: 1, puntos: 4, setsF: 2, setsC: 3 })
    expect(f('C')).toMatchObject({ pj: 1, pp: 1, puntos: 1, setsF: 1, setsC: 2 })
    expect(t.map((x) => x.id)).toEqual(['B', 'A', 'C'])
    expect(t.map((x) => x.posicion)).toEqual([1, 2, 3])
  })
  it('desempata por diferencia de sets y luego de juegos', () => {
    const t = calcularClasificacion(['A', 'B', 'C', 'D'], [
      { a: 'A', b: 'C', sets: [[6, 0], [6, 0]], ganador: 'A' },
      { a: 'B', b: 'D', sets: [[7, 6], [7, 6]], ganador: 'A' },
    ])
    expect(t[0].id).toBe('A') // mismos puntos y sets, más diferencia de juegos
    expect(t[1].id).toBe('B')
    const t2 = calcularClasificacion(['A', 'B', 'C', 'D'], [
      { a: 'A', b: 'C', sets: [[6, 0], [6, 0]], ganador: 'A' },
      { a: 'B', b: 'D', sets: [[6, 4], [4, 6], [6, 4]], ganador: 'A' },
    ])
    expect(t2[0].id).toBe('A') // diferencia de sets 2 vs 1
  })
  it('ignora partidos sin resultado', () => {
    const t = calcularClasificacion(['A', 'B'], [{ a: 'A', b: 'B', sets: [], ganador: null }])
    expect(t.every((x) => x.pj === 0 && x.puntos === 0)).toBe(true)
  })
})
