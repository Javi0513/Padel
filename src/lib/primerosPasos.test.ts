import { describe, expect, it } from 'vitest'
import type { AppState, Match, Player } from '../data/types'
import { pasosPendientes, primerosPasos } from './primerosPasos'

const yo: Player = {
  id: 'yo', nombre: 'Yo Mismo', avatar: { iniciales: 'YM', color: '#000' }, nivel: 3, posicion: 'indiferente', mano: 'diestro',
  ciudad: '', lat: 0, lng: 0, disponibilidad: '', franjas: [], fiabilidad: 0, historialNivel: [],
}
const estado = (): Pick<AppState, 'players' | 'matches' | 'abiertos' | 'torneos' | 'hitos'> => ({
  players: [yo], matches: [], abiertos: [], torneos: [], hitos: {},
})
const ids = (s: ReturnType<typeof estado>) => pasosPendientes(s, 'yo').map((p) => p.id)

describe('primeros pasos', () => {
  it('un usuario nuevo tiene los 6 pendientes', () => {
    expect(ids(estado())).toEqual(['perfil', 'ubicacion', 'abierto', 'partido', 'marcador', 'torneo'])
  })
  it('perfil: necesita ciudad y posición elegida', () => {
    const s = estado()
    s.players = [{ ...yo, ciudad: 'Madrid' }]
    expect(ids(s)).toContain('perfil')
    s.players = [{ ...yo, ciudad: 'Madrid', posicion: 'drive' }]
    expect(ids(s)).not.toContain('perfil')
    s.players = [{ ...yo, ciudad: '  ', posicion: 'drive' }]
    expect(ids(s)).toContain('perfil')
  })
  it('se deduce de los datos: abierto, partido y torneo', () => {
    const s = estado()
    s.abiertos = [{ id: 'o', creador: 'x', fecha: '', club: '', lat: 0, lng: 0, nivelMin: 1, nivelMax: 7, jugadores: ['x', 'yo'] }]
    const m: Match = { id: 'm', fecha: '', parejaA: ['yo', 'a'], parejaB: ['b', 'c'], sets: [], ganador: 'A', estado: 'finalizado' }
    s.matches = [m, { ...m, id: 'm2', parejaA: ['q', 'a'], estado: 'en_directo' }]
    s.torneos = [{ id: 't', nombre: '', formato: 'liguilla', fecha: '', club: '', nivelMin: 1, nivelMax: 7, estado: 'inscripcion', parejas: [], sueltos: ['yo'], partidos: [] }]
    expect(ids(s)).toEqual(['perfil', 'ubicacion', 'marcador'])
  })
  it('un partido en directo sin terminar no cuenta como registrado', () => {
    const s = estado()
    s.matches = [{ id: 'm', fecha: '', parejaA: ['yo', 'a'], parejaB: ['b', 'c'], sets: [], ganador: null, estado: 'en_directo' }]
    expect(ids(s)).toContain('partido')
  })
  it('los hitos marcan ubicación y marcador, por usuario', () => {
    const s = estado()
    s.hitos = { yo: { ubicacion: true, marcador: true }, otro: {} }
    expect(ids(s)).toEqual(['perfil', 'abierto', 'partido', 'torneo'])
    expect(primerosPasos(s, 'otro').every((p) => !p.hecho)).toBe(true)
  })
})
