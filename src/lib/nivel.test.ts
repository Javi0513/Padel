import { describe, expect, it } from 'vitest'
import { actualizarNiveles, factorK, nivelPareja, probabilidadVictoria, clampNivel } from './nivel'

describe('nivel', () => {
  it('media de pareja', () => expect(nivelPareja(3, 4)).toBe(3.5))
  it('probabilidad 0.5 con igual nivel y simétrica', () => {
    expect(probabilidadVictoria(4, 4)).toBeCloseTo(0.5)
    expect(probabilidadVictoria(5, 4) + probabilidadVictoria(4, 5)).toBeCloseTo(1)
    expect(probabilidadVictoria(5, 4)).toBeGreaterThan(0.5)
  })
  it('K disminuye con la fiabilidad y está acotado', () => {
    expect(factorK(0)).toBeCloseTo(0.4)
    expect(factorK(0)).toBeGreaterThan(factorK(30))
    expect(factorK(30)).toBeGreaterThan(factorK(80))
    expect(factorK(100)).toBeCloseTo(0.05)
    expect(factorK(1000)).toBeGreaterThanOrEqual(0.05)
    expect(factorK(-5)).toBeLessThanOrEqual(0.4)
  })
  it('el ganador sube y el perdedor baja', () => {
    const j = { nivel: 4, fiabilidad: 60 }
    const r = actualizarNiveles([j, j], [j, j], 'A')
    expect(r.a[0]).toBeGreaterThan(4)
    expect(r.b[0]).toBeLessThan(4)
    expect(r.a[0] - 4).toBeCloseTo(4 - r.b[0], 2)
  })
  it('una sorpresa mueve más el nivel que una victoria esperada', () => {
    const fuerte = { nivel: 5.5, fiabilidad: 60 }
    const debil = { nivel: 3, fiabilidad: 60 }
    const esperada = actualizarNiveles([fuerte, fuerte], [debil, debil], 'A')
    const sorpresa = actualizarNiveles([fuerte, fuerte], [debil, debil], 'B')
    expect(Math.abs(sorpresa.b[0] - 3)).toBeGreaterThan(Math.abs(esperada.a[0] - 5.5))
  })
  it('jugadores con poca fiabilidad se mueven más', () => {
    const r = actualizarNiveles([{ nivel: 4, fiabilidad: 0 }, { nivel: 4, fiabilidad: 600 }], [{ nivel: 4, fiabilidad: 40 }, { nivel: 4, fiabilidad: 40 }], 'A')
    expect(r.a[0] - 4).toBeGreaterThan(r.a[1] - 4)
  })
  it('respeta límites 1.0–7.0 y redondea a 2 decimales', () => {
    const tope = { nivel: 7, fiabilidad: 0 }
    const r = actualizarNiveles([tope, tope], [{ nivel: 1, fiabilidad: 0 }, { nivel: 1, fiabilidad: 0 }], 'A')
    expect(r.a[0]).toBeLessThanOrEqual(7)
    expect(r.b[0]).toBeGreaterThanOrEqual(1)
    const x = actualizarNiveles([{ nivel: 4.123, fiabilidad: 30 }, tope], [tope, tope], 'B')
    expect(Math.round(x.a[0] * 100)).toBeCloseTo(x.a[0] * 100, 6)
    expect(clampNivel(9)).toBe(7)
    expect(clampNivel(0)).toBe(1)
  })
})
