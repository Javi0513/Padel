import { describe, expect, it } from 'vitest'
import type { Lado } from '../data/types'
import { deshacer, estadoInicial, registroPuntos, reproducir, sumarPunto, textoPuntos, setsFinales } from './puntuacion'

const rep = (lado: Lado, n: number): Lado[] => Array<Lado>(n).fill(lado)
const juego = (l: Lado) => rep(l, 4)
const juegos = (l: Lado, n: number) => Array.from({ length: n }, () => juego(l)).flat()
const cfg = { puntoOro: false }
const oro = { puntoOro: true }

describe('puntuacion', () => {
  it('cuenta 15, 30, 40', () => {
    let e = estadoInicial(cfg)
    const vistos: string[] = []
    for (let i = 0; i < 3; i++) {
      e = sumarPunto(e, 'A')
      vistos.push(textoPuntos(e)[0])
    }
    expect(vistos).toEqual(['15', '30', '40'])
  })

  it('gana un juego a 0/15/30', () => {
    const e = reproducir(cfg, [...juego('A')])
    expect(e.juegos).toEqual([1, 0])
    expect(e.puntos).toEqual([0, 0])
    const e2 = reproducir(cfg, ['B', 'A', 'A', 'B', 'A', 'A'])
    expect(e2.juegos).toEqual([1, 0])
  })

  it('es inmutable', () => {
    const e = estadoInicial(cfg)
    const e2 = sumarPunto(e, 'A')
    expect(e.puntos).toEqual([0, 0])
    expect(e.historial).toEqual([])
    expect(e2).not.toBe(e)
  })

  it('deuce con ventaja', () => {
    let e = reproducir(cfg, [...rep('A', 3), ...rep('B', 3)])
    expect(textoPuntos(e)).toEqual(['40', '40'])
    e = sumarPunto(e, 'A')
    expect(textoPuntos(e)).toEqual(['Ad', '40'])
    e = sumarPunto(e, 'B')
    expect(textoPuntos(e)).toEqual(['40', '40'])
    e = sumarPunto(e, 'B')
    expect(textoPuntos(e)).toEqual(['40', 'Ad'])
    e = sumarPunto(e, 'B')
    expect(e.juegos).toEqual([0, 1])
  })

  it('punto de oro: a 40-40 el siguiente punto decide', () => {
    let e = reproducir(oro, [...rep('A', 3), ...rep('B', 3)])
    expect(textoPuntos(e)).toEqual(['40', '40'])
    e = sumarPunto(e, 'B')
    expect(e.juegos).toEqual([0, 1])
    expect(e.puntos).toEqual([0, 0])
  })

  it('gana el set 6-0', () => {
    const e = reproducir(cfg, juegos('A', 6))
    expect(e.sets).toEqual([[6, 0]])
    expect(e.juegos).toEqual([0, 0])
    expect(e.ganador).toBeNull()
  })

  it('6-5 no termina el set; 7-5 sí', () => {
    const alternos = Array.from({ length: 5 }, () => [...juego('A'), ...juego('B')]).flat()
    let e = reproducir(cfg, alternos)
    expect(e.juegos).toEqual([5, 5])
    e = reproducir(cfg, [...alternos, ...juego('A')])
    expect(e.juegos).toEqual([6, 5])
    expect(e.sets).toEqual([])
    e = reproducir(cfg, [...alternos, ...juegos('A', 2)])
    expect(e.sets).toEqual([[7, 5]])
  })

  it('tie-break a 6-6 hasta 7 con diferencia de 2', () => {
    const alternos = Array.from({ length: 6 }, () => [...juego('A'), ...juego('B')]).flat()
    let e = reproducir(cfg, alternos)
    expect(e.juegos).toEqual([6, 6])
    expect(e.tieBreak).toBe(true)
    // 6-6 en el tie-break
    e = reproducir(cfg, [...alternos, ...Array.from({ length: 6 }, () => ['A', 'B'] as Lado[]).flat()])
    expect(e.puntos).toEqual([6, 6])
    expect(textoPuntos(e)).toEqual(['6', '6'])
    e = sumarPunto(e, 'A')
    expect(e.sets).toEqual([])
    e = sumarPunto(e, 'B')
    expect(e.puntos).toEqual([7, 7])
    e = sumarPunto(e, 'B')
    e = sumarPunto(e, 'B')
    expect(e.sets).toEqual([[6, 7]])
    expect(e.tieBreak).toBe(false)
    expect(e.puntos).toEqual([0, 0])
  })

  it('tie-break ganado 7-0', () => {
    const alternos = Array.from({ length: 6 }, () => [...juego('A'), ...juego('B')]).flat()
    const e = reproducir(cfg, [...alternos, ...rep('A', 7)])
    expect(e.sets).toEqual([[7, 6]])
  })

  it('el partido termina al ganar 2 sets', () => {
    const e = reproducir(cfg, [...juegos('A', 6), ...juegos('A', 6)])
    expect(e.ganador).toBe('A')
    expect(e.sets).toEqual([[6, 0], [6, 0]])
    // no sigue sumando
    expect(sumarPunto(e, 'B')).toBe(e)
  })

  it('al mejor de 3: 1-1 lleva al tercer set', () => {
    let e = reproducir(cfg, [...juegos('A', 6), ...juegos('B', 6)])
    expect(e.ganador).toBeNull()
    expect(e.sets).toEqual([[6, 0], [0, 6]])
    e = reproducir(cfg, [...juegos('A', 6), ...juegos('B', 6), ...juegos('B', 6)])
    expect(e.ganador).toBe('B')
    expect(e.sets).toHaveLength(3)
  })

  it('deshacer revierte el último punto, también tras ganar un juego o el partido', () => {
    let e = reproducir(cfg, [...juego('A')])
    e = deshacer(e)
    expect(e.juegos).toEqual([0, 0])
    expect(e.puntos).toEqual([3, 0])
    const fin = reproducir(cfg, [...juegos('A', 12)])
    expect(fin.ganador).toBe('A')
    const antes = deshacer(fin)
    expect(antes.ganador).toBeNull()
    expect(antes.juegos).toEqual([5, 0])
    expect(deshacer(estadoInicial(cfg)).historial).toEqual([])
  })

  it('setsFinales incluye el set en curso', () => {
    const e = reproducir(cfg, [...juegos('A', 6), ...juegos('A', 2)])
    expect(setsFinales(e)).toEqual([[6, 0], [2, 0]])
  })

  it('registroPuntos describe cada punto', () => {
    const r = registroPuntos(cfg, ['A', 'B'])
    expect(r).toHaveLength(2)
    expect(r[1].marcador).toContain('(15-15)')
  })
})
