import { describe, expect, it } from 'vitest'
import type { Match, Player } from '../data/types'
import { ciudadesConJugadores, clubesConJugadores, clubesDeJugador, miPosicion, rankingPor } from './ranking'

const pl = (id: string, nivel: number, fiabilidad: number, ciudad = 'Madrid'): Player => ({
  id, nombre: id.toUpperCase(), avatar: { iniciales: id, color: '#000' }, nivel, posicion: 'drive', mano: 'diestro', ciudad, lat: 0, lng: 0,
  disponibilidad: '', franjas: [], fiabilidad, historialNivel: [],
})
const m = (id: string, club: string, a: [string, string], b: [string, string]): Match => ({
  id, fecha: '2026-01-01T10:00:00Z', parejaA: a, parejaB: b, sets: [[6, 0], [6, 0]], ganador: 'A', estado: 'finalizado', club,
})

const players = [pl('a', 5, 80), pl('b', 4.5, 60, 'Getafe'), pl('c', 4, 50), pl('d', 6, 20), pl('e', 3, 90, 'Getafe')]
const matches = [
  m('1', 'Club X', ['a', 'b'], ['c', 'd']),
  m('2', 'Club X', ['a', 'c'], ['b', 'd']),
  m('3', 'Club Y', ['a', 'e'], ['c', 'd']),
]

describe('ranking', () => {
  it('global: ordena por nivel y deja fuera a los de fiabilidad < 30 %', () => {
    const r = rankingPor(players, matches, { tipo: 'global' })
    expect(r.clasificados.map((e) => e.player.id)).toEqual(['a', 'b', 'c', 'e'])
    expect(r.clasificados.map((e) => e.posicion)).toEqual([1, 2, 3, 4])
    expect(r.sinClasificar.map((p) => p.id)).toEqual(['d'])
  })
  it('exactamente 30 % ya clasifica', () => {
    const r = rankingPor([pl('z', 3, 30), pl('y', 3, 29.9)], [], { tipo: 'global' })
    expect(r.clasificados.map((e) => e.player.id)).toEqual(['z'])
  })
  it('por ciudad (sin distinguir mayúsculas)', () => {
    const r = rankingPor(players, matches, { tipo: 'ciudad', ciudad: 'madrid' })
    expect(r.clasificados.map((e) => e.player.id)).toEqual(['a', 'c'])
    expect(r.clasificados[1].posicion).toBe(2)
  })
  it('club: pertenecen los que han jugado ≥2 partidos allí', () => {
    expect(clubesDeJugador('a', matches)).toEqual(['Club X'])
    expect(clubesDeJugador('c', matches)).toEqual(['Club X'])
    expect(clubesDeJugador('e', matches)).toEqual([])
    expect(clubesConJugadores(players, matches)).toEqual(['Club X'])
    const r = rankingPor(players, matches, { tipo: 'club', club: 'Club X' })
    expect(r.clasificados.map((e) => e.player.id)).toEqual(['a', 'b', 'c'])
    expect(r.sinClasificar.map((p) => p.id)).toEqual(['d'])
  })
  it('ciudades disponibles', () => {
    expect(ciudadesConJugadores(players)).toEqual(['Getafe', 'Madrid'])
  })
  it('mi posición y puntos para subir un puesto', () => {
    const r = rankingPor(players, matches, { tipo: 'global' })
    const p = miPosicion(r, 'c')!
    expect(p.posicion).toBe(3)
    expect(p.total).toBe(4)
    expect(p.puntosParaSubir).toBeCloseTo(0.5)
    expect(miPosicion(r, 'a')!.puntosParaSubir).toBeNull()
    expect(miPosicion(r, 'd')).toBeNull()
    expect(miPosicion(r, 'zz')).toBeNull()
  })
  it('empate de nivel: hay que pasar al de arriba por al menos 0,01', () => {
    const r = rankingPor([pl('a', 4, 90), pl('b', 4, 50)], [], { tipo: 'global' })
    expect(miPosicion(r, 'b')!.puntosParaSubir).toBe(0.01)
  })
})
