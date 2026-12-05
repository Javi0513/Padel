import { describe, expect, it } from 'vitest'
import type { ConfigSocial, FormatoSocial, RondaSocial } from '../data/types'
import {
  aplicarResultado, clasificacionSocial, configSocialPorDefecto, ganadorSocial, generarSiguienteRonda, maxParticipantes,
  podio, puntosRey, rondaCompleta, validarParticipantes, validarResultado,
} from './formatosSociales'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `j${i + 1}`)
const cfg = (pistas: number, extra: Partial<ConfigSocial> = {}): ConfigSocial => ({ pistas, puntos: 24, rondas: 10, ...extra })

/** Juega `n` rondas con resultado determinista (gana A por 14-10 en pistas pares, B en impares). */
function jugar(formato: FormatoSocial, participantes: string[], config: ConfigSocial, n: number, semilla = 1): RondaSocial[] {
  let rondas: RondaSocial[] = []
  for (let i = 0; i < n; i++) {
    const r = generarSiguienteRonda({ formato, config, participantes, rondas, semilla })
    let nuevas = [...rondas, r]
    for (const p of r.partidos) nuevas = aplicarResultado(nuevas, r.numero, p.pista, p.pista % 2 ? 10 : 14, p.pista % 2 ? 14 : 10)
    rondas = nuevas
  }
  return rondas
}

describe('americano', () => {
  it('9 jugadores y 2 pistas: 8 juegan, 1 descansa, y cada uno descansa una vez en 9 rondas', () => {
    const js = ids(9)
    const rondas = jugar('americano', js, cfg(2), 9)
    for (const r of rondas) {
      expect(r.partidos).toHaveLength(2)
      expect(r.descansan).toHaveLength(1)
      const todos = [...r.partidos.flatMap((p) => [...p.a, ...p.b]), ...r.descansan]
      expect([...todos].sort()).toEqual([...js].sort())
    }
    expect(rondas.flatMap((r) => r.descansan).sort()).toEqual([...js].sort())
  })
  it('descansos equilibrados: la diferencia nunca pasa de 1 (10 jugadores, 2 pistas)', () => {
    const rondas = jugar('americano', ids(10), cfg(2), 7)
    const cuenta = new Map<string, number>()
    for (let i = 0; i < rondas.length; i++) {
      for (const d of rondas[i].descansan) cuenta.set(d, (cuenta.get(d) ?? 0) + 1)
      const v = ids(10).map((id) => cuenta.get(id) ?? 0)
      expect(Math.max(...v) - Math.min(...v)).toBeLessThanOrEqual(1)
    }
  })
  it('8 jugadores y 2 pistas: no repite compañero en las primeras 5 rondas', () => {
    const rondas = jugar('americano', ids(8), cfg(2), 5)
    const vistos = new Set<string>()
    for (const r of rondas) for (const p of r.partidos) for (const par of [p.a, p.b]) {
      const k = [...par].sort().join('|')
      expect(vistos.has(k)).toBe(false)
      vistos.add(k)
    }
  })
  it('con menos jugadores que pistas usa solo las pistas posibles', () => {
    const r = generarSiguienteRonda({ formato: 'americano', config: cfg(3), participantes: ids(5), rondas: [], semilla: 3 })
    expect(r.partidos).toHaveLength(1)
    expect(r.descansan).toHaveLength(1)
  })
  it('es determinista con la misma semilla', () => {
    expect(jugar('americano', ids(9), cfg(2), 3, 5)).toEqual(jugar('americano', ids(9), cfg(2), 3, 5))
  })
  it('no genera ronda si falta un resultado', () => {
    const r1 = generarSiguienteRonda({ formato: 'americano', config: cfg(2), participantes: ids(8), rondas: [], semilla: 1 })
    expect(() => generarSiguienteRonda({ formato: 'americano', config: cfg(2), participantes: ids(8), rondas: [r1], semilla: 1 })).toThrow()
  })
})

describe('validaciones', () => {
  it('límites de jugadores', () => {
    expect(validarParticipantes('americano', cfg(2), 3)).toMatch(/al menos 4/)
    expect(validarParticipantes('americano', cfg(2), 4)).toBeNull()
    expect(validarParticipantes('americano', cfg(2), maxParticipantes('americano', 2))).toBeNull()
    expect(validarParticipantes('americano', cfg(2), maxParticipantes('americano', 2) + 1)).toMatch(/máximo/)
    expect(validarParticipantes('rey', cfg(2), 1)).toMatch(/al menos 2/)
  })
  it('resultados', () => {
    expect(validarResultado('americano', cfg(1), 12, 12)).toBeNull()
    expect(validarResultado('rey', cfg(1), 12, 12)).toMatch(/empate/)
    expect(validarResultado('americano', cfg(1), 25, 0)).toMatch(/pasar/)
    expect(validarResultado('americano', cfg(1), -1, 3)).toMatch(/enteros/)
  })
  it('ganador', () => {
    const p = { pista: 1, a: ['x'], b: ['y'], pa: 3, pb: 2 }
    expect(ganadorSocial(p)).toBe('A')
    expect(ganadorSocial({ ...p, pb: 3 })).toBeNull()
    expect(ganadorSocial({ ...p, pa: null })).toBeNull()
  })
})

describe('clasificación en vivo', () => {
  it('suma puntos individuales, partidos y diferencia', () => {
    const rondas: RondaSocial[] = [{ numero: 1, descansan: ['e'], partidos: [{ pista: 1, a: ['a', 'b'], b: ['c', 'd'], pa: 15, pb: 9 }] }]
    const t = clasificacionSocial('americano', ['a', 'b', 'c', 'd', 'e'], rondas)
    const f = (id: string) => t.find((x) => x.id === id)!
    expect(f('a')).toMatchObject({ puntos: 15, pj: 1, pg: 1, diferencia: 6, posicion: 1 })
    expect(f('c')).toMatchObject({ puntos: 9, pg: 0, pp: 1, diferencia: -6 })
    expect(f('e')).toMatchObject({ pj: 0, descansos: 1, puntos: 0 })
    expect(podio(t)).toHaveLength(3)
  })
})

describe('mexicano', () => {
  it('rondas siguientes: 1º+4º contra 2º+3º, por clasificación', () => {
    const js = ids(8)
    const r1 = generarSiguienteRonda({ formato: 'mexicano', config: cfg(2), participantes: js, rondas: [], semilla: 4 })
    let rondas = [r1]
    // puntos distintos por jugador para evitar empates: gana A 20-4 en pista 1, 16-8 en pista 2
    rondas = aplicarResultado(rondas, 1, 1, 20, 4)
    rondas = aplicarResultado(rondas, 1, 2, 16, 8)
    const tabla = clasificacionSocial('mexicano', js, rondas)
    const r2 = generarSiguienteRonda({ formato: 'mexicano', config: cfg(2), participantes: js, rondas, semilla: 4 })
    const top = tabla.slice(0, 4).map((f) => f.id)
    // la pista 1 reúne a los 4 mejores: 1º+4º vs 2º+3º
    const p1 = r2.partidos.find((p) => p.pista === 1)!
    expect([...p1.a, ...p1.b].sort()).toEqual([...top].sort())
    // con empates por parejas (20,20,16,16): cada lado lleva un 20 y un 16
    const puntos = (id: string) => tabla.find((f) => f.id === id)!.puntos
    expect([...p1.a].map(puntos).sort()).toEqual([16, 20])
    expect([...p1.b].map(puntos).sort()).toEqual([16, 20])
  })
  it('primera ronda por nivel agrupa a los mejores en la pista 1', () => {
    const js = ids(8)
    const niveles = Object.fromEntries(js.map((id, i) => [id, 8 - i]))
    const r = generarSiguienteRonda({ formato: 'mexicano', config: cfg(2, { primeraPorNivel: true }), participantes: js, rondas: [], semilla: 9, niveles })
    const p1 = r.partidos.find((p) => p.pista === 1)!
    expect([...p1.a, ...p1.b].sort()).toEqual(['j1', 'j2', 'j3', 'j4'])
    expect([...p1.a].sort()).toEqual(['j1', 'j4'])
  })
  it('descansos equilibrados con 9 jugadores', () => {
    const rondas = jugar('mexicano', ids(9), cfg(2), 9)
    expect(rondas.flatMap((r) => r.descansan).sort()).toEqual(ids(9).sort())
  })
})

describe('rey de la pista', () => {
  const ps = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']
  it('ganadores suben y perdedores bajan', () => {
    const niveles = Object.fromEntries(ps.map((id, i) => [id, 10 - i]))
    const r1 = generarSiguienteRonda({ formato: 'rey', config: cfg(3), participantes: ps, rondas: [], semilla: 1, niveles })
    expect(r1.partidos.map((p) => [p.a[0], p.b[0]])).toEqual([['p1', 'p2'], ['p3', 'p4'], ['p5', 'p6']])
    let rondas = [r1]
    // gana la pareja A en todas las pistas
    for (const p of r1.partidos) rondas = aplicarResultado(rondas, 1, p.pista, 10, 5)
    const r2 = generarSiguienteRonda({ formato: 'rey', config: cfg(3), participantes: ps, rondas, semilla: 1, niveles })
    const en = (pista: number) => r2.partidos.find((p) => p.pista === pista)!
    expect([en(1).a[0], en(1).b[0]].sort()).toEqual(['p1', 'p3']) // gana la 1 (sigue), gana la 2 (sube)
    expect([en(2).a[0], en(2).b[0]].sort()).toEqual(['p2', 'p5']) // pierde la 1 (baja), gana la 3 (sube)
    expect([en(3).a[0], en(3).b[0]].sort()).toEqual(['p4', 'p6']) // pierden la 2 (baja) y la 3 (se queda)
  })
  it('puntos según la pista', () => {
    expect(puntosRey(1, 3, true)).toBe(5)
    expect(puntosRey(1, 3, false)).toBe(3)
    expect(puntosRey(3, 3, true)).toBe(3)
    expect(puntosRey(3, 3, false)).toBe(1)
    const rondas: RondaSocial[] = [{ numero: 1, descansan: [], partidos: [{ pista: 1, a: ['x'], b: ['y'], pa: 10, pb: 6 }, { pista: 2, a: ['z'], b: ['w'], pa: 5, pb: 9 }] }]
    const t = clasificacionSocial('rey', ['x', 'y', 'z', 'w'], rondas)
    // pista 1 de 2: base 2 (+2 si gana); pista 2: base 1 (+2 si gana)
    expect(t.map((f) => [f.id, f.puntos])).toEqual([['x', 4], ['w', 3], ['y', 2], ['z', 1]])
  })
  it('con más parejas que plazas, descansan por turnos', () => {
    const siete = [...ps, 'p7', 'p8']
    const rondas = jugar('rey', siete, cfg(3), 4)
    for (const r of rondas) { expect(r.partidos).toHaveLength(3); expect(r.descansan).toHaveLength(2); expect(rondaCompleta(r)).toBe(true) }
    expect(new Set(rondas.flatMap((r) => r.descansan)).size).toBe(8)
  })
})

describe('config', () => {
  it('valores por defecto', () => {
    expect(configSocialPorDefecto('americano')).toMatchObject({ pistas: 2, puntos: 24 })
  })
})
