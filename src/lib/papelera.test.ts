import { describe, expect, it } from 'vitest'
import type { AppState, Match, OpenMatch, Tournament } from '../data/types'
import { moverAPapelera, msRestantes, purgar, restaurar, TTL_PAPELERA_MS } from './papelera'

const match = (id: string): Match => ({ id, fecha: '2026-01-01T10:00:00Z', parejaA: ['a', 'b'], parejaB: ['c', 'd'], sets: [[6, 0]], ganador: 'A', estado: 'finalizado' })
const abierto = (id: string): OpenMatch => ({ id, creador: 'a', fecha: '2026-01-01T10:00:00Z', club: 'C', lat: 0, lng: 0, nivelMin: 1, nivelMax: 7, jugadores: ['a'] })
const torneo = (id: string): Tournament => ({ id, nombre: 'T', formato: 'liguilla', fecha: '2026-01-01', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'inscripcion', parejas: [], sueltos: [], partidos: [] })

const base = (): Pick<AppState, 'matches' | 'abiertos' | 'torneos' | 'papelera'> => ({
  matches: [match('m1'), match('m2')], abiertos: [abierto('o1')], torneos: [torneo('t1')], papelera: [],
})
const T0 = Date.parse('2026-03-01T10:00:00Z')

describe('papelera', () => {
  it('mueve partidos, abiertos y torneos', () => {
    let s = moverAPapelera(base(), 'partido', 'm1', 'yo', T0)
    expect(s.matches.map((m) => m.id)).toEqual(['m2'])
    expect(s.papelera[0]).toMatchObject({ id: 'partido:m1', tipo: 'partido', por: 'yo', eliminadoEn: new Date(T0).toISOString() })
    s = moverAPapelera(s, 'abierto', 'o1', 'yo', T0)
    s = moverAPapelera(s, 'torneo', 't1', 'yo', T0)
    expect(s.abiertos).toHaveLength(0)
    expect(s.torneos).toHaveLength(0)
    expect(s.papelera).toHaveLength(3)
  })
  it('no hace nada si no existe', () => {
    const s = base()
    expect(moverAPapelera(s, 'partido', 'nope', 'yo', T0)).toBe(s)
  })
  it('restaura al sitio de origen y vacía la entrada', () => {
    let s = moverAPapelera(base(), 'partido', 'm1', 'yo', T0)
    s = moverAPapelera(s, 'torneo', 't1', 'yo', T0)
    s = restaurar(s, 'partido:m1')
    s = restaurar(s, 'torneo:t1')
    expect(s.matches.map((m) => m.id).sort()).toEqual(['m1', 'm2'])
    expect(s.torneos).toHaveLength(1)
    expect(s.papelera).toHaveLength(0)
    expect(restaurar(s, 'partido:zz')).toBe(s)
  })
  it('restaurar no duplica si ya existe', () => {
    const s0 = moverAPapelera(base(), 'abierto', 'o1', 'yo', T0)
    const s1 = { ...s0, abiertos: [abierto('o1')] }
    expect(restaurar(s1, 'abierto:o1').abiertos).toHaveLength(1)
  })
  it('purga lo de más de 24 h y conserva lo reciente', () => {
    let s = moverAPapelera(base(), 'partido', 'm1', 'yo', T0)
    s = moverAPapelera(s, 'partido', 'm2', 'yo', T0 + 3600000 * 10)
    expect(purgar(s, T0 + TTL_PAPELERA_MS - 1).papelera).toHaveLength(2)
    const p = purgar(s, T0 + TTL_PAPELERA_MS)
    expect(p.papelera.map((e) => e.id)).toEqual(['partido:m2'])
    expect(purgar(p, T0 + TTL_PAPELERA_MS)).toBe(p)
    expect(purgar(s, T0 + TTL_PAPELERA_MS + 10 * 3600000).papelera).toHaveLength(0)
  })
  it('calcula el tiempo restante', () => {
    const s = moverAPapelera(base(), 'partido', 'm1', 'yo', T0)
    expect(msRestantes(s.papelera[0], T0 + 3600000)).toBe(TTL_PAPELERA_MS - 3600000)
    expect(msRestantes(s.papelera[0], T0 + 2 * TTL_PAPELERA_MS)).toBe(0)
  })
})
