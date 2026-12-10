import { describe, expect, it } from 'vitest'
import type { Match } from '../data/types'
import {
  accionesDisponibles, cancelarReto, caraACara, completo, datosRevancha, DIAS_CADUCIDAD_RETO, diasParaCaducar, estadoEfectivo, fijarFecha, ganoReto, invitarCompanero,
  nuevoReto, proponerHora, puedeRetar, responderHora, responderPlaza, responderReto, resultadoDeReto, retoConResultado, retosParaRevancha, retosPendientesDeMi,
  validarDatosReto, type Reto,
} from './retos'

const T0 = '2030-01-01T10:00:00.000Z'
const FUT = '2030-01-05T18:00:00.000Z'
const ok = (r: ReturnType<typeof responderReto>): Reto => { if (!r.ok) throw new Error(r.error); return r.reto }

const base = (extra = {}) => nuevoReto('r1', { retador: 'a', retado: 'c', companero: 'b', fecha: FUT, tipo: 'competitivo', ...extra }, T0)
const completoConfirmado = (): Reto => {
  let r = ok(responderReto(base(), 'c', true, T0))
  r = ok(invitarCompanero(r, 'c', 'd', T0))
  r = ok(responderPlaza(r, 'b', true, T0))
  r = ok(responderPlaza(r, 'd', true, T0))
  return r
}
const partido = (id: string, fecha: string, ganador: 'A' | 'B', A: [string, string] = ['a', 'b'], B: [string, string] = ['c', 'd'], extra: Partial<Match> = {}): Match =>
  ({ id, fecha, parejaA: A, parejaB: B, sets: [[6, 3], [6, 3]], ganador, estado: 'finalizado', ...extra })

describe('retos: creación y validación', () => {
  it('empieza propuesto con retador aceptado y retado pendiente', () => {
    const r = base()
    expect(r.estado).toBe('propuesto')
    expect(r.plazas.find((p) => p.id === 'a')!.estado).toBe('aceptado')
    expect(r.plazas.find((p) => p.id === 'c')!.estado).toBe('pendiente')
    expect(r.plazas.find((p) => p.id === 'b')!.estado).toBe('pendiente')
  })
  it('valida: uno mismo, compañero rival, mensaje largo, fecha pasada', () => {
    const now = Date.parse(T0)
    expect(validarDatosReto({ retador: 'a', retado: 'a', tipo: 'amistoso' }, now)).toBeTruthy()
    expect(validarDatosReto({ retador: 'a', retado: 'c', companero: 'c', tipo: 'amistoso' }, now)).toBeTruthy()
    expect(validarDatosReto({ retador: 'a', retado: 'c', mensaje: 'x'.repeat(141), tipo: 'amistoso' }, now)).toBeTruthy()
    expect(validarDatosReto({ retador: 'a', retado: 'c', fecha: '2020-01-01T00:00:00Z', tipo: 'amistoso' }, now)).toBeTruthy()
    expect(validarDatosReto({ retador: 'a', retado: 'c', fecha: FUT, tipo: 'amistoso' }, now)).toBeNull()
  })
})

describe('retos: transiciones', () => {
  it('rechazar termina el reto', () => {
    expect(ok(responderReto(base(), 'c', false, T0)).estado).toBe('rechazado')
  })
  it('solo el retado responde', () => {
    expect(responderReto(base(), 'a', true, T0).ok).toBe(false)
  })
  it('aceptar abre; con las cuatro plazas y fecha queda confirmado', () => {
    const abierto = ok(responderReto(base(), 'c', true, T0))
    expect(abierto.estado).toBe('abierto')
    const r = completoConfirmado()
    expect(completo(r)).toBe(true)
    expect(r.estado).toBe('confirmado')
  })
  it('sin fecha no se confirma hasta fijarla', () => {
    let r = base({ fecha: null })
    r = ok(responderReto(r, 'c', true, T0))
    r = ok(invitarCompanero(r, 'c', 'd', T0))
    r = ok(responderPlaza(r, 'b', true, T0))
    r = ok(responderPlaza(r, 'd', true, T0))
    expect(r.estado).toBe('abierto')
    r = ok(fijarFecha(r, 'a', FUT, 'Club', T0))
    expect(r.estado).toBe('confirmado')
    expect(r.club).toBe('Club')
  })
  it('contrapropuesta: el retador acepta la hora o cancela', () => {
    const p = ok(proponerHora(base(), 'c', '2030-01-06T18:00:00.000Z', T0))
    expect(p.estado).toBe('contrapropuesta')
    const acepta = ok(responderHora(p, 'a', true, T0))
    expect(acepta.estado).toBe('abierto')
    expect(acepta.fecha).toBe('2030-01-06T18:00:00.000Z')
    expect(ok(responderHora(p, 'a', false, T0)).estado).toBe('cancelado')
    expect(proponerHora(base(), 'c', '2020-01-01T00:00:00Z', T0).ok).toBe(false)
  })
  it('un compañero que rechaza deja el reto sin completar y se puede invitar a otro', () => {
    let r = ok(responderReto(base(), 'c', true, T0))
    r = ok(responderPlaza(r, 'b', false, T0))
    expect(completo(r)).toBe(false)
    expect(invitarCompanero(r, 'a', 'b', T0).ok).toBe(true)
  })
  it('no se invita a quien ya participa ni se elige compañero dos veces', () => {
    const r = ok(responderReto(base(), 'c', true, T0))
    expect(invitarCompanero(r, 'a', 'e', T0).ok).toBe(false)
    const r2 = ok(invitarCompanero(r, 'c', 'd', T0))
    expect(invitarCompanero(r2, 'c', 'e', T0).ok).toBe(false)
    expect(invitarCompanero(r, 'c', 'a', T0).ok).toBe(false)
  })
  it('cancelar: el retador siempre, el retado solo tras aceptar', () => {
    expect(ok(cancelarReto(base(), 'a', T0)).estado).toBe('cancelado')
    expect(cancelarReto(base(), 'c', T0).ok).toBe(false)
    expect(ok(cancelarReto(completoConfirmado(), 'c', T0)).estado).toBe('cancelado')
  })
  it('acciones disponibles por rol', () => {
    expect(accionesDisponibles(base(), 'c')).toContain('aceptar')
    expect(accionesDisponibles(base(), 'a')).not.toContain('aceptar')
    expect(accionesDisponibles(base(), 'b')).toContain('responder_plaza')
  })
})

describe('retos: caducidad', () => {
  it('sin respuesta caduca a los 7 días', () => {
    const r = base({ fecha: null })
    const justo = Date.parse(T0) + DIAS_CADUCIDAD_RETO * 86400000
    expect(estadoEfectivo(r, justo - 1000)).toBe('propuesto')
    expect(estadoEfectivo(r, justo + 1000)).toBe('caducado')
    expect(diasParaCaducar(r, Date.parse(T0))).toBe(DIAS_CADUCIDAD_RETO)
  })
  it('con fecha pasada sin completarse caduca; confirmado no', () => {
    const abierto = ok(responderReto(base(), 'c', true, T0))
    expect(estadoEfectivo(abierto, Date.parse(FUT) + 1000)).toBe('caducado')
    expect(estadoEfectivo(completoConfirmado(), Date.parse(FUT) + 1000)).toBe('confirmado')
  })
  it('un reto caducado no aparece entre los pendientes de mi respuesta', () => {
    expect(retosPendientesDeMi([base()], 'c', Date.parse(T0))).toHaveLength(1)
    expect(retosPendientesDeMi([base()], 'c', Date.parse(T0) + 8 * 86400000)).toHaveLength(0)
  })
})

describe('retos: resultado y revancha', () => {
  it('enlaza el partido con las mismas parejas jugado después y calcula quién ganó', () => {
    const r = completoConfirmado()
    const ms = [partido('m1', '2030-01-05T20:00:00.000Z', 'B', ['c', 'd'], ['a', 'b'])]
    const res = resultadoDeReto(r, ms)!
    expect(res.ganadora).toBe('A')
    expect([...res.ganadores].sort()).toEqual(['a', 'b'])
    expect(ganoReto(r, ms, 'a')).toBe(true)
    expect(ganoReto(r, ms, 'c')).toBe(false)
    expect(retoConResultado(r, ms).estado).toBe('jugado')
  })
  it('un partido anterior al reto o con otras parejas no cuenta', () => {
    const r = completoConfirmado()
    expect(resultadoDeReto(r, [partido('m0', '2029-12-01T10:00:00.000Z', 'A')])).toBeNull()
    expect(resultadoDeReto(r, [partido('m2', '2030-01-05T20:00:00.000Z', 'A', ['a', 'c'], ['b', 'd'])])).toBeNull()
  })
  it('un resultado pendiente de confirmación aún no da ganador', () => {
    const r = completoConfirmado()
    const m = partido('m3', '2030-01-05T20:00:00.000Z', 'A', ['a', 'b'], ['c', 'd'], { confirmacion: 'pendiente', registradoPor: 'a' })
    expect(ganoReto(r, [m], 'a')).toBeNull()
  })
  it('revancha: solo tras perder y una vez; los datos invierten los papeles', () => {
    const r = { ...completoConfirmado(), id: 'rx' }
    const ms = [partido('m1', '2030-01-05T20:00:00.000Z', 'A')]
    expect(retosParaRevancha([r], ms, 'c').map((x) => x.id)).toEqual(['rx'])
    expect(retosParaRevancha([r], ms, 'a')).toHaveLength(0)
    const d = datosRevancha(retoConResultado(r, ms), 'c')
    expect(d).toMatchObject({ retador: 'c', retado: 'a', companero: 'd', revanchaDe: 'rx' })
    const rev = nuevoReto('r2', d, T0)
    expect(retosParaRevancha([r, rev], ms, 'c')).toHaveLength(0)
  })
})

describe('retos: cara a cara', () => {
  it('cuenta victorias y derrotas contra y con, últimos 5 y racha', () => {
    const ms = [
      partido('1', '2030-01-01T10:00:00Z', 'A'),
      partido('2', '2030-01-02T10:00:00Z', 'B'),
      partido('3', '2030-01-03T10:00:00Z', 'B'),
      partido('4', '2030-01-04T10:00:00Z', 'A', ['a', 'b'], ['x', 'y']),
      partido('5', '2030-01-05T10:00:00Z', 'A', ['a', 'c'], ['x', 'y']),
      partido('6', '2030-01-06T10:00:00Z', 'A', ['a', 'z'], ['c', 'y'], { estado: 'en_curso' as never }),
    ]
    const c = caraACara('a', 'c', ms)
    expect(c.contra).toEqual({ v: 1, d: 2 })
    expect(c.con).toEqual({ v: 1, d: 0 })
    expect(c.racha).toEqual({ tipo: 'D', n: 2 })
    expect(c.ultimos.map((e) => e.match.id)).toEqual(['5', '3', '2', '1'])
  })
  it('sin partidos juntos', () => {
    const c = caraACara('a', 'q', [partido('1', '2030-01-01T10:00:00Z', 'A')])
    expect(c.contra).toEqual({ v: 0, d: 0 })
    expect(c.racha.tipo).toBeNull()
  })
  it('un resultado pendiente de confirmar no cuenta', () => {
    const m = partido('p', '2030-01-01T10:00:00Z', 'A', ['a', 'b'], ['c', 'd'], { confirmacion: 'pendiente', registradoPor: 'a' })
    expect(caraACara('a', 'c', [m]).contra).toEqual({ v: 0, d: 0 })
  })
})

describe('retos: quién puede retar', () => {
  const d = { amigos: ['f'], bloqueados: ['x'], penas: [{ miembros: [{ id: 'yo' }, { id: 'p' }, { id: 'x' }] }] }
  it('amigos o miembros de la misma peña', () => {
    expect(puedeRetar('yo', 'f', d)).toBe(true)
    expect(puedeRetar('yo', 'p', d)).toBe(true)
    expect(puedeRetar('yo', 'z', d)).toBe(false)
  })
  it('no a bloqueados ni a uno mismo', () => {
    expect(puedeRetar('yo', 'x', d)).toBe(false)
    expect(puedeRetar('yo', 'yo', d)).toBe(false)
  })
})
