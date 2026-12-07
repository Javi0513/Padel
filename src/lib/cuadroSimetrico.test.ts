import { describe, expect, it } from 'vitest'
import type { Pareja } from '../data/types'
import { calcularEscala, dividirCuadro, etiquetaRonda } from './cuadroSimetrico'
import { generarEliminatoria } from './torneo'

const parejas = (n: number): Pareja[] => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, jugadores: [`a${i}`, `b${i}`], nivel: 7 - i * 0.2 }))

describe('dividirCuadro', () => {
  it('octavos: 4 partidos por mitad, luego 2, luego 1 y final aparte', () => {
    const e = dividirCuadro(generarEliminatoria(parejas(16), 'x'))
    expect(e.rondas).toBe(4)
    expect(e.izquierda.map((r) => r.length)).toEqual([4, 2, 1])
    expect(e.derecha.map((r) => r.length)).toEqual([4, 2, 1])
    expect(e.final?.ronda).toBe(3)
    expect(e.izquierda[0].map((p) => p.posicion)).toEqual([0, 1, 2, 3])
    expect(e.derecha[0].map((p) => p.posicion)).toEqual([4, 5, 6, 7])
  })
  it('las mitades alimentan a su semifinal (posiciones contiguas)', () => {
    const e = dividirCuadro(generarEliminatoria(parejas(8), 'x'))
    expect(e.izquierda[1][0].posicion).toBe(0)
    expect(e.derecha[1][0].posicion).toBe(1)
  })
  it('solo final y casos vacíos', () => {
    const e = dividirCuadro(generarEliminatoria(parejas(2), 'x'))
    expect(e.rondas).toBe(1)
    expect(e.izquierda).toEqual([])
    expect(e.final).not.toBeNull()
    expect(dividirCuadro([]).final).toBeNull()
  })
  it('etiquetas de ronda', () => {
    expect([0, 1, 2, 3].map((r) => etiquetaRonda(r, 4))).toEqual(['Octavos', 'Cuartos', 'Semifinal', 'Final'])
  })
})

describe('calcularEscala', () => {
  it('escritorio: se ajusta entero sin pasar de 1', () => {
    expect(calcularEscala(1200, 1000).escala).toBe(1)
    expect(calcularEscala(800, 1000).escala).toBeCloseTo(0.8)
    expect(calcularEscala(800, 1000).desborda).toBe(false)
  })
  it('móvil vertical: mínimo legible con desplazamiento y zoom del usuario', () => {
    const r = calcularEscala(358, 1000)
    expect(r.movilVertical).toBe(true)
    expect(r.escala).toBeCloseTo(0.62)
    expect(r.desborda).toBe(true)
    expect(calcularEscala(358, 1000, 1.5).escala).toBeCloseTo(0.93)
  })
  it('móvil vertical con cuadro pequeño: cabe entero', () => {
    const r = calcularEscala(358, 300)
    expect(r.escala).toBe(1)
    expect(r.desborda).toBe(false)
  })
  it('valores no válidos', () => {
    expect(calcularEscala(0, 100).escala).toBe(1)
  })
})
