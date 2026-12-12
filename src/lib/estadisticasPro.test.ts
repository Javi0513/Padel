import { describe, expect, it } from 'vitest'
import type { Match, Player } from '../data/types'
import { estadisticasPro } from './estadisticasPro'

const yo: Player = {
  id: 'me', nombre: 'Yo', avatar: { iniciales: 'Y', color: '#000' }, nivel: 3.6, posicion: 'drive', mano: 'diestro', ciudad: 'Madrid', lat: 0, lng: 0,
  disponibilidad: '', franjas: [], fiabilidad: 50,
  historialNivel: [{ fecha: '2026-10-01T00:00:00Z', nivel: 3.0 }, { fecha: '2026-11-01T00:00:00Z', nivel: 3.2 }, { fecha: '2026-12-10T00:00:00Z', nivel: 3.6 }],
}
let i = 0
const M = (compa: string, gana: boolean, club: string): Match => ({
  id: `m${i}`, fecha: `2026-11-${String(1 + i++).padStart(2, '0')}T10:00:00Z`, parejaA: ['me', compa], parejaB: ['r1', 'r2'],
  sets: gana ? [[6, 2], [6, 3]] : [[2, 6], [3, 6]], ganador: gana ? 'A' : 'B', estado: 'finalizado', club,
})
const ms = [M('ana', true, 'Club A'), M('ana', true, 'Club A'), M('ana', false, 'Club B'), M('luis', false, 'Club B'), M('luis', false, 'Club B'), M('luis', true, 'Club A')]
const s = estadisticasPro(yo, ms, Date.parse('2026-12-12T12:00:00Z'))

describe('estadisticasPro', () => {
  it('% de victorias por compañero', () => {
    expect(s.partidos).toBe(6)
    expect(s.porCompanero.map((c) => [c.clave, c.partidos, c.victorias])).toEqual([['ana', 3, 2], ['luis', 3, 1]])
    expect(s.porCompanero[0].pct).toBeCloseTo(2 / 3)
  })
  it('% de victorias por club', () => {
    expect(s.porClub.find((c) => c.clave === 'Club A')).toMatchObject({ partidos: 3, victorias: 3, pct: 1 })
    expect(s.porClub.find((c) => c.clave === 'Club B')).toMatchObject({ partidos: 3, victorias: 0 })
  })
  it('rachas', () => {
    expect(s.rachas.mejorVictorias).toBe(2)
    expect(s.rachas.peorDerrotas).toBe(3)
    expect(s.rachas.actual).toEqual({ tipo: 'V', n: 1 })
    expect(s.rachas.ultimos).toEqual(['V', 'V', 'D', 'D', 'D', 'V'])
  })
  it('evolución del nivel', () => {
    expect(s.evolucion.inicial).toBe(3)
    expect(s.evolucion.actual).toBe(3.6)
    expect(s.evolucion.cambio).toBeCloseTo(0.6)
    expect(s.evolucion.cambio30).toBeCloseTo(0.4) // hace 30 días (12 nov): el último punto anterior es el de 1 nov (3.2)
  })
  it('sin partidos no falla', () => {
    const v = estadisticasPro({ ...yo, historialNivel: [] }, [])
    expect(v.partidos).toBe(0)
    expect(v.porCompanero).toEqual([])
    expect(v.evolucion.cambio).toBe(0)
  })
})
