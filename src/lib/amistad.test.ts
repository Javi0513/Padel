import { describe, expect, it } from 'vitest'
import {
  buscarJugadores, estadoRelacion, invitables, ordenarAmigos, puedeAceptar, puedeEscribir, puedeSolicitar, textoUltimaActividad, traducirErrorSocial, ultimaActividad,
  type DatosAmistad,
} from './amistad'
import { ELIMINADO_ID, type Match, type Player } from '../data/types'

const base = {
  id: 'x', nombre: 'X', avatar: { iniciales: 'X', color: '#000' }, nivel: 3, posicion: 'drive', mano: 'diestro', ciudad: 'Madrid', lat: 0, lng: 0,
  disponibilidad: '', franjas: [], fiabilidad: 50,
} as unknown as Player
const jug = (id: string, nombre: string): Player => ({ ...base, id, nombre })
const partido = (id: string, fecha: string, a: [string, string], b: [string, string], estado: Match['estado'] = 'finalizado'): Match =>
  ({ id, fecha, parejaA: a, parejaB: b, sets: [], ganador: 'A', estado })

const vacio: DatosAmistad = { amigos: [], enviadas: [], recibidas: [], bloqueados: [] }

describe('estado de la relación', () => {
  it('deduce el estado con prioridad bloqueado > amigos > recibida > enviada', () => {
    expect(estadoRelacion('me', 'me', vacio)).toBe('yo')
    expect(estadoRelacion('me', 'a', vacio)).toBe('ninguna')
    expect(estadoRelacion('me', 'a', { ...vacio, amigos: ['a'] })).toBe('amigos')
    expect(estadoRelacion('me', 'a', { ...vacio, enviadas: ['a'] })).toBe('enviada')
    expect(estadoRelacion('me', 'a', { ...vacio, recibidas: ['a'] })).toBe('recibida')
    expect(estadoRelacion('me', 'a', { ...vacio, amigos: ['a'], bloqueados: ['a'] })).toBe('bloqueado')
  })
  it('qué se puede hacer en cada estado', () => {
    expect(puedeSolicitar('ninguna')).toBe(true)
    for (const e of ['yo', 'amigos', 'enviada', 'recibida', 'bloqueado'] as const) expect(puedeSolicitar(e)).toBe(false)
    expect(puedeAceptar('recibida')).toBe(true)
    expect(puedeAceptar('enviada')).toBe(false)
    expect(puedeEscribir('amigos')).toBe(true)
    expect(puedeEscribir('bloqueado')).toBe(false)
    expect(puedeEscribir('ninguna')).toBe(false)
  })
})

describe('búsqueda por nombre', () => {
  const todos = [jug('me', 'Javier Ruiz'), jug('a', 'Álvaro Pérez'), jug('b', 'María Alvaro'), jug('c', 'Lucía Gómez'), jug(ELIMINADO_ID, 'Alvaro Fantasma')]
  it('ignora acentos y mayúsculas, y excluye al propio usuario y al fantasma', () => {
    expect(buscarJugadores(todos, 'alvaro', 'me').map((p) => p.id)).toEqual(['a', 'b'])
    expect(buscarJugadores(todos, 'JAVIER', 'me')).toEqual([])
  })
  it('todas las palabras deben aparecer; vacío no devuelve nada', () => {
    expect(buscarJugadores(todos, 'maria alv', 'me').map((p) => p.id)).toEqual(['b'])
    expect(buscarJugadores(todos, '   ', 'me')).toEqual([])
  })
  it('respeta el máximo de resultados', () => {
    expect(buscarJugadores(todos, 'a', 'me', 2)).toHaveLength(2)
  })
})

describe('última actividad', () => {
  const ms = [
    partido('1', '2026-10-01T10:00:00Z', ['a', 'b'], ['c', 'd']),
    partido('2', '2026-11-20T10:00:00Z', ['a', 'c'], ['b', 'd']),
    partido('3', '2026-12-01T10:00:00Z', ['a', 'c'], ['b', 'd'], 'programado'),
  ]
  it('devuelve la fecha del último partido finalizado', () => {
    expect(ultimaActividad('a', ms)).toBe('2026-11-20T10:00:00Z')
    expect(ultimaActividad('zz', ms)).toBeNull()
  })
  it('textos relativos', () => {
    const ahora = Date.parse('2026-12-04T12:00:00Z')
    expect(textoUltimaActividad(null, ahora)).toBe('Sin partidos aún')
    expect(textoUltimaActividad('2026-12-04T08:00:00Z', ahora)).toBe('Jugó hoy')
    expect(textoUltimaActividad('2026-12-03T08:00:00Z', ahora)).toBe('Jugó ayer')
    expect(textoUltimaActividad('2026-12-01T08:00:00Z', ahora)).toBe('Jugó hace 3 días')
    expect(textoUltimaActividad('2026-11-13T08:00:00Z', ahora)).toBe('Jugó hace 3 semanas')
    expect(textoUltimaActividad('2026-07-01T08:00:00Z', ahora)).toBe('Jugó hace 5 meses')
  })
  it('ordena amigos: los más activos primero y luego por nombre', () => {
    const lista = [jug('e', 'Aaron'), jug('d', 'Zoe'), jug('c', 'Ana'), jug('a', 'Luis'), jug('b', 'Bea')]
    // a, b, c y d jugaron el mismo día (empatan: por nombre); e no ha jugado nunca y va el último
    expect(ordenarAmigos(lista, ms).map((p) => p.id)).toEqual(['c', 'b', 'a', 'd', 'e'])
  })
})

describe('invitables', () => {
  it('excluye a quienes ya juegan o tienen invitación pendiente', () => {
    expect(invitables(['a', 'b', 'c', 'd'], ['a'], ['c'])).toEqual(['b', 'd'])
    expect(invitables([], ['a'], [])).toEqual([])
  })
})

describe('errores del servidor', () => {
  it('traduce los códigos conocidos', () => {
    expect(traducirErrorSocial({ message: 'partido_completo' })).toMatch(/completo/)
    expect(traducirErrorSocial({ message: 'no_permitido' })).toMatch(/No se puede/)
    expect(traducirErrorSocial({ message: 'codigo_invalido' })).toMatch(/caducado/)
    expect(traducirErrorSocial({ code: '42501', message: 'new row violates row-level security' })).toMatch(/permiso/)
    expect(traducirErrorSocial(new TypeError('Failed to fetch'))).toMatch(/Sin conexión/)
    expect(traducirErrorSocial({ message: 'otra cosa' })).toMatch(/No se pudo/)
  })
})
