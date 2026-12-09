import { describe, expect, it } from 'vitest'
import {
  cuentaParaPena, esAdminPena, esMiembro, historialPena, idsPenasDe, ordenarMiembros, rankingPena, siguienteAdmin, textoDifNivel, validarPena, visibleParaMi,
  type Pena,
} from './penas'
import type { Match } from '../data/types'

const AHORA = Date.parse('2026-12-04T12:00:00Z')
const dias = (n: number) => new Date(AHORA - n * 86400000).toISOString()
const pena = (miembros: [string, 'admin' | 'miembro', string?][]): Pena => ({
  id: 'g1', nombre: 'Los del jueves', emoji: '🎾', color: '#3B7500', ciudad: 'Madrid', descripcion: '', creador: 'a', creadaEn: dias(100),
  miembros: miembros.map(([id, rol, desde]) => ({ id, rol, desde: desde ?? dias(50) })),
})
const partido = (id: string, fecha: string, a: [string, string], b: [string, string], ganador: 'A' | 'B' | null, extra: Partial<Match> = {}): Match =>
  ({ id, fecha, parejaA: a, parejaB: b, sets: [], ganador, estado: 'finalizado', ...extra })

const P = ['a', 'b', 'c', 'd', 'e']

describe('qué partidos cuentan', () => {
  const set = new Set(P)
  it('finalizado, con ganador, confirmado y con los cuatro jugadores miembros', () => {
    expect(cuentaParaPena(partido('1', dias(1), ['a', 'b'], ['c', 'd'], 'A'), set)).toBe(true)
    expect(cuentaParaPena(partido('1', dias(1), ['a', 'b'], ['c', 'x'], 'A'), set)).toBe(false)
    expect(cuentaParaPena(partido('1', dias(1), ['a', 'b'], ['c', 'd'], null), set)).toBe(false)
    expect(cuentaParaPena(partido('1', dias(1), ['a', 'b'], ['c', 'd'], 'A', { estado: 'programado' }), set)).toBe(false)
    for (const c of ['pendiente', 'disputado', 'anulado'] as const) expect(cuentaParaPena(partido('1', dias(1), ['a', 'b'], ['c', 'd'], 'A', { confirmacion: c }), set)).toBe(false)
    expect(cuentaParaPena(partido('1', dias(1), ['a', 'b'], ['c', 'd'], 'A', { confirmacion: 'confirmado' }), set)).toBe(true)
  })
})

describe('ranking interno', () => {
  const ms = [
    partido('1', dias(5), ['a', 'b'], ['c', 'd'], 'A', { cambioNivel: { a: 0.1, b: 0.05, c: -0.1, d: -0.05 } }),
    partido('2', dias(10), ['a', 'c'], ['b', 'd'], 'A', { cambioNivel: { a: 0.04, c: 0.02, b: -0.04, d: -0.02 } }),
    partido('3', dias(120), ['a', 'd'], ['b', 'c'], 'B', { cambioNivel: { a: -0.1, d: -0.1, b: 0.1, c: 0.1 } }),
    partido('4', dias(3), ['a', 'b'], ['c', 'x'], 'A'),
  ]
  it('total: victorias, luego % y diferencia de nivel; los miembros sin partidos al final', () => {
    const r = rankingPena(P, ms, AHORA, null)
    // a, b y c empatan a 2 victorias y 2/3: manda la diferencia de nivel (b 0,11; a 0,04; c 0,02)
    expect(r.map((f) => f.id)).toEqual(['b', 'a', 'c', 'd', 'e'])
    const a = r[1]
    expect(a).toMatchObject({ posicion: 2, partidos: 3, victorias: 2, derrotas: 1 })
    expect(a.difNivel).toBeCloseTo(0.04, 5)
    expect(r[4]).toMatchObject({ id: 'e', partidos: 0, victorias: 0 })
  })
  it('últimos 90 días: deja fuera el partido antiguo', () => {
    const r = rankingPena(P, ms, AHORA, 90)
    expect(r.find((f) => f.id === 'a')).toMatchObject({ partidos: 2, victorias: 2, derrotas: 0 })
    expect(r.find((f) => f.id === 'b')).toMatchObject({ partidos: 2, victorias: 1 })
    expect(r[0].id).toBe('a')
  })
  it('sin partidos queda siempre detrás de quien ha jugado, aunque haya perdido', () => {
    const r = rankingPena(P, ms, AHORA, null)
    expect(r.findIndex((f) => f.id === 'd')).toBeLessThan(r.findIndex((f) => f.id === 'e'))
  })
  it('el partido con alguien de fuera no cuenta', () => {
    expect(rankingPena(P, ms, AHORA, null).reduce((n, f) => n + f.partidos, 0)).toBe(12)
  })
  it('empate a victorias: gana el mayor % y, después, la mayor diferencia de nivel; el id desempata de forma estable', () => {
    const solo = [partido('1', dias(1), ['a', 'b'], ['c', 'd'], 'A', { cambioNivel: { a: 0.1, b: 0.3, c: -0.1, d: -0.3 } })]
    const r = rankingPena(['a', 'b', 'c', 'd'], solo, AHORA, null)
    expect(r.map((f) => f.id)).toEqual(['b', 'a', 'c', 'd'])
    expect(rankingPena(['d', 'c', 'b', 'a'], [], AHORA, null).map((f) => f.id)).toEqual(['a', 'b', 'c', 'd'])
  })
  it('historial: del más reciente al más antiguo y limitado por ventana', () => {
    expect(historialPena(P, ms, AHORA).map((m) => m.id)).toEqual(['1', '2', '3'])
    expect(historialPena(P, ms, AHORA, 90).map((m) => m.id)).toEqual(['1', '2'])
    expect(historialPena([], ms, AHORA)).toEqual([])
  })
  it('formatea la diferencia de nivel', () => {
    expect(textoDifNivel(0.123)).toBe('+0,12')
    expect(textoDifNivel(-0.05)).toBe('−0,05')
    expect(textoDifNivel(0)).toBe('0,00')
  })
})

describe('roles y pertenencia', () => {
  const g = pena([['a', 'admin', '2026-01-01'], ['b', 'miembro', '2026-02-01'], ['c', 'miembro', '2026-01-15']])
  it('miembro, admin y mis peñas', () => {
    expect(esMiembro(g, 'b')).toBe(true)
    expect(esMiembro(g, 'z')).toBe(false)
    expect(esAdminPena(g, 'a')).toBe(true)
    expect(esAdminPena(g, 'b')).toBe(false)
    expect(idsPenasDe([g, { ...g, id: 'g2', miembros: [] }], 'a')).toEqual(['g1'])
  })
  it('partidos «solo peña»: visibles solo para miembros; los públicos, para todos', () => {
    expect(visibleParaMi({}, [])).toBe(true)
    expect(visibleParaMi({ penaId: 'g1' }, ['g1'])).toBe(true)
    expect(visibleParaMi({ penaId: 'g1' }, ['g2'])).toBe(false)
  })
  it('al irse el último admin hereda el cargo el miembro más antiguo; si queda otro admin, nadie', () => {
    expect(siguienteAdmin(g, 'a')).toBe('c')
    expect(siguienteAdmin(pena([['a', 'admin'], ['b', 'admin']]), 'a')).toBeNull()
    expect(siguienteAdmin(pena([['a', 'admin']]), 'a')).toBeNull()
  })
  it('ordena miembros: admins primero y luego por nivel', () => {
    const nivel = (id: string) => ({ a: 3, b: 5, c: 4 })[id] ?? 0
    expect(ordenarMiembros(g, nivel).map((m) => m.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('validación de datos', () => {
  const ok = { nombre: '  Los   del jueves ', emoji: '', color: '', ciudad: ' Getafe ', descripcion: '' }
  it('recorta, normaliza y aplica valores por defecto', () => {
    const v = validarPena(ok)
    expect(v.ok).toBe(true)
    if (v.ok) expect(v.datos).toMatchObject({ nombre: 'Los del jueves', emoji: '🎾', color: '#3B7500', ciudad: 'Getafe' })
  })
  it('rechaza nombre corto o largo, color inválido y textos largos', () => {
    const e = (d: Partial<typeof ok>) => { const v = validarPena({ ...ok, ...d }); return v.ok ? {} : v.errores }
    expect(e({ nombre: 'a' }).nombre).toBeDefined()
    expect(e({ nombre: 'x'.repeat(41) }).nombre).toBeDefined()
    expect(e({ color: 'rojo' }).color).toBeDefined()
    expect(e({ descripcion: 'x'.repeat(161) }).descripcion).toBeDefined()
    expect(e({ ciudad: 'x'.repeat(81) }).ciudad).toBeDefined()
    expect(e({ nombre: 'Ab' })).toEqual({})
  })
})
