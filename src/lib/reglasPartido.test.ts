import { describe, expect, it } from 'vitest'
import type { ReglasPartido } from '../data/types'
import { juegosValido, maxSets, setValido, superTieBreakValido, textoReglas, validarSets } from './reglasPartido'

const R = (formato: ReglasPartido['formato'], extra: Partial<ReglasPartido> = {}): ReglasPartido => ({ formato, puntoOro: false, ...extra })

describe('sets y super tie-break', () => {
  it('sets válidos', () => {
    for (const s of [[6, 0], [6, 4], [7, 5], [7, 6], [4, 6], [5, 7]] as [number, number][]) expect(setValido(s)).toBe(true)
    for (const s of [[6, 5], [8, 6], [7, 7], [5, 3], [7, 4]] as [number, number][]) expect(setValido(s)).toBe(false)
  })
  it('super tie-break a 10 con diferencia de 2', () => {
    for (const s of [[10, 0], [10, 8], [11, 9], [12, 10], [8, 10], [14, 12]] as [number, number][]) expect(superTieBreakValido(s)).toBe(true)
    for (const s of [[10, 9], [11, 10], [9, 7], [12, 9], [11, 8]] as [number, number][]) expect(superTieBreakValido(s)).toBe(false)
  })
  it('a X juegos', () => {
    expect(juegosValido([8, 6], 8)).toBe(true)
    expect(juegosValido([9, 7], 8)).toBe(true)
    expect(juegosValido([9, 8], 8)).toBe(true)
    expect(juegosValido([8, 7], 8)).toBe(false)
    expect(juegosValido([7, 3], 8)).toBe(false)
  })
})

describe('validarSets por formato', () => {
  it('sin reglas solo exige ganador', () => {
    expect(validarSets([[3, 1]])).toBeNull()
    expect(validarSets([])).toMatch(/al menos/)
    expect(validarSets([[6, 6]])).toMatch(/empate/)
    expect(validarSets([[6, 4], [4, 6]])).toMatch(/ganador/)
  })
  it('1 set', () => {
    expect(validarSets([[6, 3]], R('un_set'))).toBeNull()
    expect(validarSets([[6, 5]], R('un_set'))).not.toBeNull()
    expect(validarSets([[6, 3], [6, 3]], R('un_set'))).not.toBeNull()
  })
  it('mejor de 3', () => {
    const r = R('mejor3')
    expect(validarSets([[6, 3], [6, 4]], r)).toBeNull()
    expect(validarSets([[6, 3], [4, 6], [7, 5]], r)).toBeNull()
    expect(validarSets([[6, 3]], r)).toMatch(/faltan/)
    expect(validarSets([[6, 3], [4, 6]], r)).toMatch(/tercero/)
    expect(validarSets([[6, 3], [6, 4], [6, 0]], r)).toMatch(/sobra/)
    expect(validarSets([[6, 3], [6, 5]], r)).toMatch(/Set 2/)
    expect(validarSets([[6, 3], [4, 6], [10, 7]], r)).toMatch(/Set 3/)
  })
  it('mejor de 3 con super tie-break', () => {
    const r = R('mejor3_stb')
    expect(validarSets([[6, 3], [4, 6], [10, 7]], r)).toBeNull()
    expect(validarSets([[6, 3], [4, 6], [11, 9]], r)).toBeNull()
    expect(validarSets([[6, 3], [4, 6], [10, 9]], r)).toMatch(/Super tie-break/)
    expect(validarSets([[6, 3], [4, 6], [7, 5]], r)).toMatch(/Super tie-break/)
    expect(validarSets([[6, 3], [6, 2]], r)).toBeNull()
  })
  it('a X juegos y utilidades', () => {
    expect(validarSets([[8, 5]], R('juegos', { juegos: 8 }))).toBeNull()
    expect(validarSets([[8, 7]], R('juegos', { juegos: 8 }))).not.toBeNull()
    expect(maxSets(R('mejor3'))).toBe(3)
    expect(maxSets(R('juegos'))).toBe(1)
    expect(maxSets(undefined)).toBe(3)
    expect(textoReglas(R('mejor3_stb', { puntoOro: true }))).toBe('Mejor de 3 con super tie-break · punto de oro')
  })
})
