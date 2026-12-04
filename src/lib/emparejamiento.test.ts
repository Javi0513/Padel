import { describe, expect, it } from 'vitest'
import { generarParejas, mejorDivision, sugerirJugadores } from './emparejamiento'

const J = (id: string, nivel: number, lat = 40.4168, lng = -3.7038) => ({ id, nivel, lat, lng })

describe('mejorDivision', () => {
  it('empareja el más fuerte con el más débil', () => {
    const d = mejorDivision([J('a', 6), J('b', 5), J('c', 3), J('d', 2)])
    const ids = [d.parejaA.map((p) => p.id).sort(), d.parejaB.map((p) => p.id).sort()].sort()
    expect(ids).toEqual([['a', 'd'], ['b', 'c']])
    expect(d.diferencia).toBeCloseTo(0)
  })
  it('minimiza la diferencia', () => {
    const d = mejorDivision([J('a', 6), J('b', 5.5), J('c', 4), J('d', 2)])
    // opciones: (6,5.5)/(4,2)=2.75; (6,4)/(5.5,2)=1.25; (6,2)/(5.5,4)=0.75
    expect(d.diferencia).toBeCloseTo(0.75)
    expect(d.probA).toBeGreaterThan(0)
    expect(d.probA).toBeLessThan(1)
  })
  it('exige 4 jugadores', () => {
    expect(() => mejorDivision([J('a', 1)])).toThrow()
  })
})

describe('sugerirJugadores', () => {
  const yo = J('me', 4)
  it('ordena por cercanía de nivel y distancia y excluye al propio usuario', () => {
    const lejosMismoNivel = J('lejos', 4, 40.9, -3.7)
    const cercaDistintoNivel = J('cerca', 6, 40.42, -3.7)
    const ideal = J('ideal', 4.1, 40.42, -3.7)
    const r = sugerirJugadores(yo, [yo, lejosMismoNivel, cercaDistintoNivel, ideal])
    expect(r.map((s) => s.jugador.id)[0]).toBe('ideal')
    expect(r.find((s) => s.jugador.id === 'me')).toBeUndefined()
    expect(r).toHaveLength(3)
    for (let i = 1; i < r.length; i++) expect(r[i].puntuacion).toBeGreaterThanOrEqual(r[i - 1].puntuacion)
  })
  it('filtra por radio y diferencia de nivel', () => {
    const c = [J('a', 4.2), J('b', 4, 41.5, -3.7), J('c', 6)]
    expect(sugerirJugadores(yo, c, { radioKm: 10 }).map((s) => s.jugador.id)).toEqual(['a', 'c'])
    expect(sugerirJugadores(yo, c, { maxDifNivel: 0.5 }).map((s) => s.jugador.id)).toEqual(['a', 'b'])
  })
})

describe('generarParejas', () => {
  it('forma parejas equilibradas', () => {
    const { parejas, sobrante } = generarParejas([J('a', 6), J('b', 5), J('c', 4), J('d', 3), J('e', 2), J('f', 1)])
    expect(sobrante).toBeNull()
    expect(parejas).toHaveLength(3)
    const medias = parejas.map(([x, y]) => (x.nivel + y.nivel) / 2)
    expect(Math.max(...medias) - Math.min(...medias)).toBeLessThanOrEqual(0.5)
  })
  it('con impares devuelve un sobrante', () => {
    const { parejas, sobrante } = generarParejas([J('a', 6), J('b', 4), J('c', 2)])
    expect(parejas).toHaveLength(1)
    expect(sobrante?.id).toBe('b')
  })
  it('lista vacía', () => {
    expect(generarParejas([])).toEqual({ parejas: [], sobrante: null })
  })
})
