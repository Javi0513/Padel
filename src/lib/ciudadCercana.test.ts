import { describe, expect, it } from 'vitest'
import { ciudadCercana } from './ciudadCercana'
import { MUNICIPIOS } from '../data/municipios'

describe('ciudadCercana', () => {
  it('Madrid centro', () => expect(ciudadCercana({ lat: 40.4168, lng: -3.7038 })).toBe('Madrid'))
  it('Alcobendas', () => expect(ciudadCercana({ lat: 40.547, lng: -3.642 })).toBe('Alcobendas'))
  it('Palma', () => expect(ciudadCercana({ lat: 39.5696, lng: 2.6502 })).toBe('Palma'))
  it('Las Palmas', () => expect(ciudadCercana({ lat: 28.1235, lng: -15.4363 })).toBe('Las Palmas de Gran Canaria'))
  it('Ceuta y Melilla', () => {
    expect(ciudadCercana({ lat: 35.89, lng: -5.32 })).toBe('Ceuta')
    expect(ciudadCercana({ lat: 35.29, lng: -2.94 })).toBe('Melilla')
  })
  it('mar abierto lejos de la costa: null', () => expect(ciudadCercana({ lat: 44.5, lng: -8.0 })).toBeNull())
  it('lista sin duplicados y con coordenadas válidas', () => {
    expect(new Set(MUNICIPIOS.map((m) => m[0])).size).toBe(MUNICIPIOS.length)
    for (const [, lat, lon] of MUNICIPIOS) { expect(lat).toBeGreaterThan(27); expect(lat).toBeLessThan(44); expect(lon).toBeGreaterThan(-19); expect(lon).toBeLessThan(5) }
    expect(MUNICIPIOS.length).toBeGreaterThan(400)
  })
})
