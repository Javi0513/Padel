import { describe, expect, it } from 'vitest'
import { haversineKm } from './distancia'

describe('haversineKm', () => {
  it('es 0 para el mismo punto', () => {
    expect(haversineKm({ lat: 40, lng: -3 }, { lat: 40, lng: -3 })).toBe(0)
  })
  it('Madrid-Barcelona ≈ 505 km', () => {
    const d = haversineKm({ lat: 40.4168, lng: -3.7038 }, { lat: 41.3874, lng: 2.1686 })
    expect(d).toBeGreaterThan(495)
    expect(d).toBeLessThan(515)
  })
  it('es simétrica', () => {
    const a = { lat: 40.4, lng: -3.7 }
    const b = { lat: 40.5, lng: -3.6 }
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 10)
  })
})
