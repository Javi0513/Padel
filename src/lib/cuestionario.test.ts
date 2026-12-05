import { describe, expect, it } from 'vitest'
import { PREGUNTAS, PUNTOS_MAX, cuestionarioCompleto, nivelDesdeCuestionario, rangoDe, type Respuestas } from './cuestionario'

/** Respuestas por índice de opción, en el orden de PREGUNTAS. */
const perfil = (idx: number[]): Respuestas => Object.fromEntries(PREGUNTAS.map((p, i) => [p.id, idx[i]]))
const maxIdx = PREGUNTAS.map((p) => p.opciones.length - 1)

describe('cuestionario de nivel', () => {
  it('tiene entre 6 y 8 preguntas con opciones', () => {
    expect(PREGUNTAS.length).toBeGreaterThanOrEqual(6)
    expect(PREGUNTAS.length).toBeLessThanOrEqual(8)
    for (const p of PREGUNTAS) expect(p.opciones.length).toBeGreaterThanOrEqual(3)
  })
  it('principiante ≈ 1.0–1.5', () => {
    const n = nivelDesdeCuestionario(perfil([0, 0, 0, 0, 0, 0, 0, 0]))
    expect(n).toBe(1)
    expect(nivelDesdeCuestionario(perfil([1, 1, 0, 1, 0, 0, 0, 1]))).toBeLessThanOrEqual(1.8)
    expect(nivelDesdeCuestionario(perfil([0, 1, 0, 0, 1, 0, 0, 0]))).toBeLessThanOrEqual(1.5)
  })
  it('intermedio ≈ 3–3.5', () => {
    const n = nivelDesdeCuestionario(perfil([2, 2, 1, 2, 2, 2, 1, 1]))
    expect(n).toBeGreaterThanOrEqual(3)
    expect(n).toBeLessThanOrEqual(3.5)
  })
  it('avanzado ≥ 5', () => {
    const n = nivelDesdeCuestionario(perfil([3, 3, 2, 3, 3, 3, 2, 2]))
    expect(n).toBeGreaterThanOrEqual(5)
    expect(n).toBeLessThan(6)
  })
  it('competición ≥ 6', () => {
    expect(nivelDesdeCuestionario(perfil([4, 3, 3, 4, 3, 4, 3, 2]))).toBeGreaterThanOrEqual(6)
    expect(nivelDesdeCuestionario(perfil(maxIdx))).toBe(7)
  })
  it('un decimal, dentro de 1–7 y monótono con las respuestas', () => {
    let prev = 0
    for (let k = 0; k <= 4; k++) {
      const n = nivelDesdeCuestionario(perfil(maxIdx.map((m) => Math.min(m, k))))
      expect(n).toBeGreaterThanOrEqual(1)
      expect(n).toBeLessThanOrEqual(7)
      expect(Math.round(n * 10)).toBeCloseTo(n * 10, 8)
      expect(n).toBeGreaterThanOrEqual(prev)
      prev = n
    }
    expect(PUNTOS_MAX).toBeGreaterThan(0)
  })
  it('respuestas incompletas puntúan 0 y se detectan', () => {
    expect(nivelDesdeCuestionario({})).toBe(1)
    expect(cuestionarioCompleto({ anios: 1 })).toBe(false)
    expect(cuestionarioCompleto(perfil(maxIdx))).toBe(true)
  })
  it('rango descriptivo', () => {
    expect(rangoDe(1.2).nombre).toBe('Iniciación')
    expect(rangoDe(3.4).nombre).toBe('Intermedio')
    expect(rangoDe(7).nombre).toBe('Competición')
  })
})
