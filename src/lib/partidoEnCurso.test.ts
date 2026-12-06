import { describe, expect, it } from 'vitest'
import {
  aEstadoDirecto, deshacerPartido, desdeEstadoDirecto, estadisticasVivo, marcadorDe, partidoInicial, sumarPuntoPartido, terminarPartido,
} from './partidoEnCurso'
import { validarMensaje, crearMensajeEstado, type DetalleRed } from './directoMensajes'
import type { Lado } from '../data/types'

const N = ['Hugo M.', 'Ana', 'Luis', 'Eva']
const punto = (e: ReturnType<typeof partidoInicial>, l: Lado, d?: DetalleRed | null) => sumarPuntoPartido(e, false, l, d)!

describe('estado del partido en curso', () => {
  it('cada cambio sube la versión y mantiene detalles alineados', () => {
    let e = partidoInicial()
    e = punto(e, 'A', { tipo: 'ganador', j: 0, golpe: 'remate' })
    e = punto(e, 'B')
    expect(e.v).toBe(2)
    expect(e.puntos).toEqual(['A', 'B'])
    expect(e.detalles).toEqual([{ tipo: 'ganador', j: 0, golpe: 'remate' }, null])
    e = deshacerPartido(e)!
    expect(e.v).toBe(3)
    expect(e.puntos).toEqual(['A'])
    expect(e.detalles).toHaveLength(1)
    expect(deshacerPartido(partidoInicial())).toBeNull()
  })
  it('descarta un detalle incoherente con el lado pero cuenta el punto', () => {
    const e = punto(partidoInicial(), 'A', { tipo: 'ganador', j: 3, golpe: 'remate' })
    expect(e.puntos).toEqual(['A'])
    expect(e.detalles).toEqual([null])
  })
  it('terminar bloquea puntos y deshacer; el partido ganado no admite más puntos', () => {
    let e = partidoInicial()
    e = terminarPartido(e)!
    expect(e.terminado).toBe(true)
    expect(terminarPartido(e)).toBeNull()
    expect(sumarPuntoPartido(e, false, 'A')).toBeNull()
    expect(deshacerPartido(e)).toBeNull()
    let g = partidoInicial()
    for (let i = 0; i < 100 && !marcadorDe(g, false).ganador; i++) g = punto(g, 'A')
    expect(marcadorDe(g, false).ganador).toBe('A')
    expect(sumarPuntoPartido(g, false, 'B')).toBeNull()
  })
  it('ida y vuelta por la red conserva v, terminado y detalle', () => {
    let e = punto(partidoInicial(), 'B', { tipo: 'error', j: 0, golpe: 'volea' })
    e = terminarPartido(e)!
    const d = aEstadoDirecto(e, N, true)
    const m = validarMensaje(JSON.parse(JSON.stringify(crearMensajeEstado(d))))
    expect(m).not.toBeNull()
    const { t: _t, ...resto } = m as { t: string }
    void _t
    expect(desdeEstadoDirecto(resto as never)).toEqual(e)
    expect(d.nombreA).toBe('Hugo M. / Ana')
  })
  it('sin detalles no viajan jugadores ni detalles', () => {
    const d = aEstadoDirecto(punto(partidoInicial(), 'A'), N, false)
    expect(d.detalles).toBeUndefined()
    expect(d.jugadores).toBeUndefined()
  })
})

describe('estadísticas en vivo', () => {
  it('puntos, rachas y juegos', () => {
    let e = partidoInicial()
    for (const l of ['A', 'A', 'A', 'B', 'B', 'A'] as Lado[]) e = punto(e, l)
    const s = estadisticasVivo(aEstadoDirecto(e, N, false))
    expect([s.puntosA, s.puntosB, s.total]).toEqual([4, 2, 6])
    expect(s.mejorRachaA).toBe(3)
    expect(s.mejorRachaB).toBe(2)
    expect(s.racha).toEqual({ lado: 'A', n: 1 })
    expect(s.golpes).toBeNull()
  })
  it('golpes por jugador y por tipo si hay detalle', () => {
    let e = partidoInicial()
    e = punto(e, 'A', { tipo: 'ganador', j: 0, golpe: 'remate' })
    e = punto(e, 'A', { tipo: 'ganador', j: 0, golpe: 'remate' })
    e = punto(e, 'B', { tipo: 'error', j: 1, golpe: 'volea' })
    const s = estadisticasVivo(aEstadoDirecto(e, N, false))
    expect(s.golpes?.jugadores[0]).toMatchObject({ nombre: 'Hugo M.', ganadores: 2, errores: 0 })
    expect(s.golpes?.jugadores[0].porGolpe.remate).toBe(2)
    expect(s.golpes?.jugadores[1].errores).toBe(1)
    expect(s.golpes?.ganadoresPorGolpe).toEqual([{ golpe: 'remate', ganadores: 2, errores: 0 }, { golpe: 'volea', ganadores: 0, errores: 1 }])
  })
})
