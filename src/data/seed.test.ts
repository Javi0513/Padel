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
  it('60 partidos confirmados (+ 2 pendientes de que confirme la demo), 6 abiertos, torneos y liga', () => {
    expect(s.matches.filter((m) => m.estado === 'finalizado' && m.confirmacion === 'confirmado')).toHaveLength(60)
    const pend = s.matches.filter((m) => m.confirmacion === 'pendiente')
    expect(pend).toHaveLength(2)
    // Le toca confirmar a la demo: la registró otro jugador de la pareja contraria
    for (const m of pend) { expect(m.parejaB).toContain('me'); expect(m.parejaA).toContain(m.registradoPor) }
    expect(s.matches.filter((m) => m.estado === 'en_directo')).toHaveLength(2)
    expect(s.abiertos).toHaveLength(6)
    expect(s.torneos.map((t) => t.estado).sort()).toEqual(['en_curso', 'en_curso', 'finalizado', 'inscripcion'])
    const liga = s.ligas[0]
    expect(liga.equipos).toHaveLength(8)
    expect(liga.equipos.find((e) => e.id === liga.miEquipoId)!.jugadores).toContain('me')
    expect(liga.partidos.filter((p) => p.ganador).length).toBe(16)
    expect(liga.partidos.filter((p) => !p.ganador).length).toBe(12)
  })
  it('fiabilidad inicial según partidos competitivos y franjas desde el texto', () => {
    const me = s.players.find((p) => p.id === 'me')!
    expect(me.fiabilidad).toBeGreaterThan(70)
    expect(s.players.every((p) => p.fiabilidad >= 0 && p.fiabilidad <= 100)).toBe(true)
    expect(s.players.some((p) => p.fiabilidad < 30)).toBe(true)
    expect(me.franjas.length).toBeGreaterThan(0)
    expect(s.matches.some((m) => m.tipo === 'amistoso')).toBe(true)
  })
  it('el abierto de la demo tiene 1–2 solicitudes pendientes', () => {
    const o = s.abiertos.find((x) => x.creador === 'me')!
    expect(o.solicitudes!.length).toBeGreaterThanOrEqual(1)
    expect(o.solicitudes!.length).toBeLessThanOrEqual(2)
    for (const id of o.solicitudes!) {
      const p = s.players.find((x) => x.id === id)!
      expect(p.nivel < o.nivelMin || p.nivel > o.nivelMax).toBe(true)
      expect(o.jugadores).not.toContain(id)
    }
  })
  it('los equipos de la liga no repiten jugadores', () => {
    const ids = s.ligas[0].equipos.flatMap((e) => e.jugadores)
    expect(new Set(ids).size).toBe(16)
  })
})
