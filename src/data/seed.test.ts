import { describe, expect, it } from 'vitest'
import { haversineKm } from '../lib/distancia'
import { MADRID, generarSeed } from './seed'

const AHORA = Date.parse('2026-12-04T12:00:00Z')

describe('seed', () => {
  const s = generarSeed(AHORA)
  it('es determinista', () => {
    expect(generarSeed(AHORA)).toEqual(s)
  })
  it('40 jugadores en ~25 km de Madrid, con niveles variados y "me"', () => {
    expect(s.players).toHaveLength(40)
    expect(s.players.find((p) => p.id === 'me')).toBeTruthy()
    for (const p of s.players) {
      expect(haversineKm(MADRID, p)).toBeLessThan(27)
      expect(p.nivel).toBeGreaterThanOrEqual(1)
      expect(p.nivel).toBeLessThanOrEqual(7)
    }
    expect(new Set(s.players.map((p) => Math.floor(p.nivel))).size).toBeGreaterThanOrEqual(4)
  })
  it('60 partidos finalizados, 5 abiertos, torneos y liga', () => {
    expect(s.matches.filter((m) => m.estado === 'finalizado')).toHaveLength(60)
    expect(s.matches.filter((m) => m.estado === 'en_directo')).toHaveLength(2)
    expect(s.abiertos).toHaveLength(5)
    expect(s.torneos.map((t) => t.estado).sort()).toEqual(['en_curso', 'finalizado', 'inscripcion'])
    const liga = s.ligas[0]
    expect(liga.equipos).toHaveLength(8)
    expect(liga.equipos.find((e) => e.id === liga.miEquipoId)!.jugadores).toContain('me')
    expect(liga.partidos.filter((p) => p.ganador).length).toBe(16)
    expect(liga.partidos.filter((p) => !p.ganador).length).toBe(12)
  })
  it('los equipos de la liga no repiten jugadores', () => {
    const ids = s.ligas[0].equipos.flatMap((e) => e.jugadores)
    expect(new Set(ids).size).toBe(16)
  })
})
