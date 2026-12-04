import { describe, expect, it } from 'vitest'
import type { Pareja } from '../data/types'
import {
  campeon, generarCalendarioLiguilla, generarEliminatoria, generarPartidosLiguilla, ganadorDeSets,
  nombreRonda, ordenSemillas, registrarResultadoCuadro,
} from './torneo'

const parejas = (n: number): Pareja[] =>
  Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, jugadores: [`a${i}`, `b${i}`], nivel: 7 - i * 0.3 }))

describe('eliminatoria', () => {
  it('orden de semillas estándar', () => {
    expect(ordenSemillas(4)).toEqual([1, 4, 2, 3])
    expect(ordenSemillas(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6])
  })
  it('8 parejas: 7 partidos, 3 rondas, 1 vs 8', () => {
    const c = generarEliminatoria(parejas(8))
    expect(c).toHaveLength(7)
    expect(Math.max(...c.map((p) => p.ronda))).toBe(2)
    const p0 = c.find((p) => p.ronda === 0 && p.posicion === 0)!
    expect([p0.a, p0.b]).toEqual(['P1', 'P8'])
    expect(c.filter((p) => p.bye)).toHaveLength(0)
  })
  it('6 parejas: cuadro de 8 con 2 byes para las cabezas de serie 1 y 2', () => {
    const c = generarEliminatoria(parejas(6))
    const byes = c.filter((p) => p.bye)
    expect(byes).toHaveLength(2)
    const avanzan = byes.map((p) => (p.ganador === 'A' ? p.a : p.b)).sort()
    expect(avanzan).toEqual(['P1', 'P2'])
    // los ganadores de bye ya están en semifinales
    const semis = c.filter((p) => p.ronda === 1)
    expect(semis.flatMap((p) => [p.a, p.b]).filter(Boolean).sort()).toEqual(['P1', 'P2'])
  })
  it('3 parejas: la 1 pasa por bye', () => {
    const c = generarEliminatoria(parejas(3))
    expect(c).toHaveLength(3)
    expect(c.filter((p) => p.bye)).toHaveLength(1)
  })
  it('menos de 2 parejas no genera cuadro', () => {
    expect(generarEliminatoria(parejas(1))).toEqual([])
  })
  it('avanza ganadores hasta el campeón', () => {
    let c = generarEliminatoria(parejas(4))
    expect(campeon(c)).toBeNull()
    const r0 = c.filter((p) => p.ronda === 0)
    c = registrarResultadoCuadro(c, r0[0].id, [[6, 2], [6, 3]]) // P1 gana
    c = registrarResultadoCuadro(c, r0[1].id, [[3, 6], [4, 6]]) // gana B de P2-P3 => P3
    const final = c.find((p) => p.ronda === 1)!
    expect(final.a).toBe('P1')
    expect(final.b).toBe('P3')
    c = registrarResultadoCuadro(c, final.id, [[6, 4], [3, 6], [2, 6]])
    expect(campeon(c)).toBe('P3')
  })
  it('no registra resultado si faltan rivales', () => {
    const c = generarEliminatoria(parejas(4))
    const final = c.find((p) => p.ronda === 1)!
    const c2 = registrarResultadoCuadro(c, final.id, [[6, 0], [6, 0]])
    expect(c2.find((p) => p.id === final.id)!.ganador).toBeNull()
  })
  it('corregir un resultado anterior invalida el posterior', () => {
    let c = generarEliminatoria(parejas(4))
    const [m0, m1] = c.filter((p) => p.ronda === 0)
    c = registrarResultadoCuadro(c, m0.id, [[6, 0], [6, 0]])
    c = registrarResultadoCuadro(c, m1.id, [[6, 0], [6, 0]])
    const final = c.find((p) => p.ronda === 1)!
    c = registrarResultadoCuadro(c, final.id, [[6, 0], [6, 0]])
    expect(campeon(c)).not.toBeNull()
    c = registrarResultadoCuadro(c, m0.id, [[0, 6], [0, 6]])
    expect(campeon(c)).toBeNull()
  })
  it('nombres de ronda y ganador por sets', () => {
    expect(nombreRonda(2, 3)).toBe('Final')
    expect(nombreRonda(1, 3)).toBe('Semifinales')
    expect(nombreRonda(0, 3)).toBe('Cuartos')
    expect(ganadorDeSets([[6, 4], [4, 6], [7, 6]])).toBe('A')
    expect(ganadorDeSets([])).toBeNull()
  })
})

describe('liguilla (método del círculo)', () => {
  for (const n of [4, 5, 6, 8]) {
    it(`${n} equipos: todos juegan contra todos exactamente una vez`, () => {
      const ids = Array.from({ length: n }, (_, i) => `E${i}`)
      const cal = generarCalendarioLiguilla(ids)
      expect(cal).toHaveLength(n % 2 === 0 ? n - 1 : n)
      const vistos = new Set<string>()
      for (const j of cal) {
        const enJornada = new Set<string>()
        for (const [a, b] of j.partidos) {
          expect(a).not.toBe(b)
          expect(enJornada.has(a) || enJornada.has(b)).toBe(false)
          enJornada.add(a)
          enJornada.add(b)
          const k = [a, b].sort().join('-')
          expect(vistos.has(k)).toBe(false)
          vistos.add(k)
        }
      }
      expect(vistos.size).toBe((n * (n - 1)) / 2)
    })
  }
  it('genera partidos de torneo', () => {
    const ps = generarPartidosLiguilla(parejas(4))
    expect(ps).toHaveLength(6)
    expect(new Set(ps.map((p) => p.id)).size).toBe(6)
  })
})
