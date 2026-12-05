import { describe, expect, it } from 'vitest'
import type { Match, Player } from '../data/types'
import { estadisticasGlobales, estadisticasJugador, mvpDe } from './estadisticas'

const P = (id: string, nivel: number): Player => ({
  id, nombre: id, avatar: { iniciales: id[0], color: '#000' }, nivel, posicion: 'drive', mano: 'diestro',
  ciudad: 'Madrid', lat: 40, lng: -3, disponibilidad: '', franjas: [], fiabilidad: 0, historialNivel: [{ fecha: '2026-01-01', nivel }],
})
let n = 0
const M = (a: [string, string], b: [string, string], ganador: 'A' | 'B', sets = [[6, 3], [6, 4]] as [number, number][], estado: Match['estado'] = 'finalizado'): Match => ({
  id: `m${n}`, fecha: `2026-0${1 + (n++ % 9)}-10T10:00:00Z`.replace(/-0(\d)-10/, (_, d) => `-0${d}-1${n % 10}`), parejaA: a, parejaB: b, sets, ganador, estado,
})

describe('estadisticasJugador', () => {
  const me = P('me', 4)
  const ms = [
    M(['me', 'x'], ['y', 'z'], 'A'),
    M(['me', 'x'], ['y', 'z'], 'A'),
    M(['y', 'z'], ['me', 'w'], 'A', [[6, 1], [6, 2]]),
    M(['me', 'x'], ['y', 'w'], 'A'),
    M(['me', 'x'], ['y', 'w'], 'B', [[3, 6], [4, 6]]),
    M(['me', 'x'], ['y', 'w'], 'A', [], 'programado'),
  ]
  // orden por fecha: se fuerzan fechas crecientes
  ms.forEach((m, i) => (m.fecha = `2026-02-${10 + i}T10:00:00Z`))
  const s = estadisticasJugador(me, ms)
  it('cuenta partidos y victorias (ignora no finalizados)', () => {
    expect(s.partidos).toBe(5)
    expect(s.victorias).toBe(3)
    expect(s.derrotas).toBe(2)
    expect(s.pctVictorias).toBeCloseTo(0.6)
  })
  it('rachas', () => {
    expect(s.mejorRacha).toBe(2)
    expect(s.rachaActual).toEqual({ tipo: 'D', n: 1 })
    expect(s.ultimos).toEqual(['V', 'V', 'D', 'V', 'D'])
  })
  it('compañeros y rivales', () => {
    expect(s.companeroHabitual).toEqual({ id: 'x', partidos: 4 })
    expect(s.mejorCompanero?.id).toBe('x') // w solo 1 partido: no cuenta
    expect(s.mejorCompanero?.pct).toBeCloseTo(0.75)
    expect(s.rivalFrecuente?.id).toBe('y')
    expect(s.rivalFrecuente?.partidos).toBe(5)
  })
  it('sets y juegos desde la perspectiva del jugador', () => {
    expect(s.setsGanados).toBe(2 + 2 + 0 + 2 + 0)
    expect(s.setsPerdidos).toBe(4)
    expect(s.juegosGanados).toBe(12 + 12 + 3 + 12 + 7)
    expect(s.juegosPerdidos).toBe(7 + 7 + 12 + 7 + 12)
  })
  it('jugador sin partidos', () => {
    const e = estadisticasJugador(P('zz', 3), ms)
    expect(e.partidos).toBe(0)
    expect(e.rachaActual.tipo).toBeNull()
    expect(e.companeroHabitual).toBeNull()
    expect(e.evolucionNivel).toHaveLength(1)
  })
})

describe('estadisticasGlobales', () => {
  const players = [P('a', 1.5), P('b', 3.2), P('c', 3.9), P('d', 6.5), P('e', 7)]
  const ms = [M(['a', 'b'], ['c', 'd'], 'A'), M(['a', 'b'], ['c', 'd'], 'A'), M(['a', 'c'], ['b', 'd'], 'B')]
  const g = estadisticasGlobales(players, ms)
  it('totales y media', () => {
    expect(g.totalPartidos).toBe(3)
    expect(g.totalJugadores).toBe(5)
    expect(g.nivelMedio).toBeCloseTo(4.42)
  })
  it('distribución por rangos incluye el 7.0', () => {
    expect(g.distribucion.map((d) => d.cantidad)).toEqual([1, 0, 2, 0, 0, 2])
  })
  it('rankings y récords', () => {
    expect(g.topNivel[0]).toEqual({ id: 'e', valor: 7 })
    expect(g.topVictorias[0].id).toBe('b')
    expect(g.masActivo?.partidos).toBe(3)
    expect(g.mejorPareja).toEqual({ ids: ['a', 'b'], victorias: 2 })
  })
})

describe('MVP', () => {
  const base = M(['me', 'x'], ['y', 'z'], 'A')
  it('sin votos no hay MVP', () => {
    expect(mvpDe(base)).toBeNull()
  })
  it('gana el más votado; en empate, el que antes llegó', () => {
    expect(mvpDe({ ...base, votosMvp: { u1: 'x', u2: 'me', u3: 'me' } })).toBe('me')
    expect(mvpDe({ ...base, votosMvp: { u1: 'x', u2: 'me' } })).toBe('x')
  })
  it('ignora votos a quien no jugó', () => {
    expect(mvpDe({ ...base, votosMvp: { u1: 'otro' } })).toBeNull()
  })
  it('cuenta los MVP del jugador', () => {
    const a = { ...M(['me', 'x'], ['y', 'z'], 'A'), votosMvp: { u: 'me' } }
    const b = { ...M(['me', 'x'], ['y', 'z'], 'B'), votosMvp: { u: 'x' } }
    const c = M(['me', 'x'], ['y', 'z'], 'A')
    expect(estadisticasJugador(P('me', 4), [a, b, c]).mvps).toBe(1)
    expect(estadisticasJugador(P('x', 4), [a, b, c]).mvps).toBe(1)
  })
})
