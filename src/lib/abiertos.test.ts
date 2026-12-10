import { describe, expect, it } from 'vitest'
import type { OpenMatch } from '../data/types'
import { FILTROS_INICIALES, coincideFecha, filtrarAbiertos, precioPorPersona, tipoDe } from './abiertos'

const AHORA = new Date(2026, 11, 5, 12, 0).getTime()
const en = (dias: number, h = 19) => new Date(2026, 11, 5 + dias, h, 0).toISOString()
const o = (id: string, extra: Partial<OpenMatch> = {}): OpenMatch => ({
  id, creador: 'x', fecha: en(1), club: 'C', lat: 40.4, lng: -3.7, nivelMin: 3, nivelMax: 5, jugadores: ['x'], ...extra,
})
const YO = { lat: 40.4, lng: -3.7 }

describe('partidos abiertos', () => {
  it('precio por persona = total/4 redondeado a 0,05', () => {
    expect(precioPorPersona(40)).toBe(10)
    expect(precioPorPersona(34)).toBe(8.5)
    expect(precioPorPersona(37)).toBe(9.25)
    expect(precioPorPersona(35.3)).toBe(8.85)
    expect(precioPorPersona(0)).toBe(0)
  })
  it('sin tipo = competitivo', () => {
    expect(tipoDe(o('a'))).toBe('competitivo')
    expect(tipoDe(o('a', { tipo: 'amistoso' }))).toBe('amistoso')
  })
  it('filtro de fecha: hoy, mañana y esta semana', () => {
    expect(coincideFecha(en(0), 'hoy', AHORA)).toBe(true)
    expect(coincideFecha(en(1), 'hoy', AHORA)).toBe(false)
    expect(coincideFecha(en(1), 'manana', AHORA)).toBe(true)
    expect(coincideFecha(en(2), 'manana', AHORA)).toBe(false)
    expect(coincideFecha(en(6), 'semana', AHORA)).toBe(true)
    expect(coincideFecha(en(8), 'semana', AHORA)).toBe(false)
    expect(coincideFecha(en(30), 'todas', AHORA)).toBe(true)
  })
  it('filtra por tipo, nivel compatible, distancia y fecha', () => {
    const lista = [
      o('a', { tipo: 'amistoso' }),
      o('b'),
      o('c', { nivelMin: 5.5, nivelMax: 7 }),
      o('d', { lat: 41.4 }),
      o('e', { fecha: en(3) }),
    ]
    const ids = (f: Partial<typeof FILTROS_INICIALES>) => filtrarAbiertos(lista, { ...FILTROS_INICIALES, ...f }, 4, YO, AHORA).map((x) => x.id)
    expect(ids({})).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(ids({ tipo: 'amistoso' })).toEqual(['a'])
    expect(ids({ tipo: 'competitivo' })).toEqual(['b', 'c', 'd', 'e'])
    expect(ids({ compatibles: true })).toEqual(['a', 'b', 'd', 'e'])
    expect(ids({ maxKm: 25 })).toEqual(['a', 'b', 'c', 'e'])
    expect(ids({ fecha: 'manana' })).toEqual(['a', 'b', 'c', 'd'])
    expect(ids({ fecha: 'manana', tipo: 'competitivo', compatibles: true, maxKm: 25 })).toEqual(['b'])
  })
  it('filtro «en mis clubes»', () => {
    const lista = [o('a'), o('b'), o('c')]
    const mios = (x: { id: string }) => x.id === 'b'
    expect(filtrarAbiertos(lista, { ...FILTROS_INICIALES, misClubes: true }, 4, YO, AHORA, mios).map((x) => x.id)).toEqual(['b'])
    expect(filtrarAbiertos(lista, FILTROS_INICIALES, 4, YO, AHORA, mios)).toHaveLength(3)
  })
})
