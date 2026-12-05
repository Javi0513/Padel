import { describe, expect, it } from 'vitest'
import type { DetallePunto, Lado, Match } from '../data/types'
import {
  detalleCoherente, distribucionGolpes, golpesDePartido, golpesPorJugador, ladoDeJugador, textoDetalle, tieneDetalle,
} from './golpes'

const g = (tipo: 'ganador' | 'error', jugadorId: string, golpe: DetallePunto['golpe']): DetallePunto => ({ tipo, jugadorId, golpe })

function partido(puntos: Lado[], detalles: (DetallePunto | null)[], estado: Match['estado'] = 'finalizado'): Match {
  return {
    id: 'm', fecha: '2026-01-01T10:00:00Z', parejaA: ['a1', 'a2'], parejaB: ['b1', 'b2'], sets: [], ganador: 'A', estado,
    directo: { puntoOro: false, puntos, detalles },
  }
}

const m = partido(
  ['A', 'A', 'B', 'A', 'B', 'A'],
  [g('ganador', 'a1', 'remate'), g('ganador', 'a1', 'remate'), g('error', 'a2', 'volea'), g('ganador', 'a2', 'bandeja'), null, g('error', 'b1', 'globo')],
)

describe('golpes de un partido', () => {
  it('cuenta ganadores, errores y puntos de la pareja', () => {
    const r = golpesDePartido(m)
    expect(r.a1.ganadores).toBe(2)
    expect(r.a1.errores).toBe(0)
    expect(r.a2.ganadores).toBe(1)
    expect(r.a2.errores).toBe(1)
    expect(r.b1.errores).toBe(1)
    expect(r.a1.puntosPareja).toBe(4)
    expect(r.b2.puntosPareja).toBe(2)
  })
  it('calcula el golpe estrella y el % de puntos de ganadores', () => {
    const r = golpesDePartido(m)
    expect(r.a1.golpeEstrella).toBe('remate')
    expect(r.a1.pctGanadores).toBeCloseTo(0.5)
    expect(r.a2.golpeEstrella).toBe('bandeja')
    expect(r.b2.golpeEstrella).toBeNull()
    expect(r.b2.pctGanadores).toBe(0)
  })
  it('compatibilidad: partido sin detalle o sin directo', () => {
    const sin = { ...m, directo: undefined }
    expect(tieneDetalle(sin)).toBe(false)
    expect(golpesDePartido(sin).a1.ganadores).toBe(0)
    expect(tieneDetalle(partido(['A'], [null]))).toBe(false)
    expect(tieneDetalle(m)).toBe(true)
  })
  it('distribución de golpes', () => {
    const d = distribucionGolpes(m)
    expect(d.find((x) => x.golpe === 'remate')).toEqual({ golpe: 'remate', ganadores: 2, errores: 0 })
    expect(d.find((x) => x.golpe === 'volea')?.errores).toBe(1)
  })
})

describe('agregados por jugador', () => {
  it('suma partidos finalizados con detalle e ignora el resto', () => {
    const otro = partido(['A', 'B'], [g('ganador', 'a1', 'fondo'), null])
    const enDirecto = partido(['A'], [g('ganador', 'a1', 'saque')], 'en_directo')
    const sin = partido(['A'], [null])
    const r = golpesPorJugador('a1', [m, otro, enDirecto, sin])
    expect(r.partidos).toBe(2)
    expect(r.ganadores).toBe(3)
    expect(r.porGolpe.remate).toBe(2)
    expect(r.golpeEstrella).toBe('remate')
    expect(r.puntosPareja).toBe(5)
    expect(r.pctGanadores).toBeCloseTo(3 / 5)
    expect(golpesPorJugador('zz', [m]).partidos).toBe(0)
  })
})

describe('coherencia y textos', () => {
  it('ganador del lado que gana, error del rival', () => {
    expect(detalleCoherente(m, 'A', g('ganador', 'a1', 'remate'))).toBe(true)
    expect(detalleCoherente(m, 'A', g('ganador', 'b1', 'remate'))).toBe(false)
    expect(detalleCoherente(m, 'A', g('error', 'b1', 'remate'))).toBe(true)
    expect(detalleCoherente(m, 'A', g('error', 'a1', 'remate'))).toBe(false)
    expect(detalleCoherente(m, 'A', g('error', 'zz', 'remate'))).toBe(false)
    expect(ladoDeJugador(m, 'b2')).toBe('B')
  })
  it('texto legible', () => {
    expect(textoDetalle('ganador', 'remate', 'Hugo M.')).toBe('Remate ganador de Hugo M.')
    expect(textoDetalle('error', 'volea', 'Hugo M.')).toBe('Error de Hugo M. (Volea)')
  })
})
