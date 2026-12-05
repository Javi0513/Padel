import { describe, expect, it } from 'vitest'
import type { Match } from '../data/types'
import { competitivosDe, esCompetitivo, etiquetaFiabilidad, fiabilidadDesde, fiabilidadJugador } from './fiabilidad'

const m = (id: string, extra: Partial<Match> = {}): Match => ({
  id, fecha: '2026-01-01T10:00:00Z', parejaA: ['a', 'b'], parejaB: ['c', 'd'], sets: [[6, 3], [6, 4]], ganador: 'A', estado: 'finalizado', ...extra,
})

describe('fiabilidad', () => {
  it('0 sin partidos y crece de forma monótona hasta ~100', () => {
    expect(fiabilidadDesde(0, 0)).toBe(0)
    let prev = 0
    for (const n of [1, 3, 5, 10, 20, 40]) {
      const f = fiabilidadDesde(n, 12)
      expect(f).toBeGreaterThan(prev)
      prev = f
    }
    expect(fiabilidadDesde(60, 12)).toBeGreaterThanOrEqual(98)
    expect(fiabilidadDesde(500, 50)).toBeLessThanOrEqual(100)
  })
  it('la variedad de rivales suma algo', () => {
    expect(fiabilidadDesde(10, 12)).toBeGreaterThan(fiabilidadDesde(10, 1))
  })
  it('amistosos, directos simulados y partidos sin cerrar no cuentan', () => {
    expect(esCompetitivo(m('1'))).toBe(true)
    expect(esCompetitivo(m('2', { tipo: 'amistoso' }))).toBe(false)
    expect(esCompetitivo(m('3', { tipo: 'competitivo' }))).toBe(true)
    expect(esCompetitivo(m('4', { estado: 'en_directo' }))).toBe(false)
    expect(esCompetitivo(m('5', { ganador: null }))).toBe(false)
    expect(esCompetitivo(m('6', { directo: { puntoOro: false, puntos: [], simulado: true } }))).toBe(false)
  })
  it('calcula la fiabilidad de un jugador solo con sus competitivos', () => {
    const ms = [m('1'), m('2', { tipo: 'amistoso' }), m('3', { parejaA: ['x', 'y'] })]
    expect(competitivosDe('a', ms)).toHaveLength(1)
    expect(fiabilidadJugador('a', ms)).toBe(fiabilidadDesde(1, 2))
    expect(fiabilidadJugador('z', ms)).toBe(0)
  })
  it('etiquetas', () => {
    expect(etiquetaFiabilidad(10)).toBe('Baja')
    expect(etiquetaFiabilidad(50)).toBe('Media')
    expect(etiquetaFiabilidad(90)).toBe('Alta')
  })
})
