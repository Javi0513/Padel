import { describe, expect, it } from 'vitest'
import type { Pareja, Tournament } from '../data/types'
import { programarPartidos, sumarMinutos, textoProgramacion, validarHorario } from './horarios'
import { campeon, generarEliminatoria, tercerPuesto } from './torneo'
import { aplicarResultadoConsolacion, perdedoresPrimerPartido } from './torneoConsolacion'

const parejas = (n: number): Pareja[] => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, jugadores: [`a${i}`, `b${i}`], nivel: 7 - i * 0.3 }))
const mk = (n: number, tercer = false): Tournament => ({
  id: 'tc', nombre: 'C', formato: 'consolacion', fecha: '', club: '', nivelMin: 1, nivelMax: 7, estado: 'en_curso',
  parejas: parejas(n), sueltos: [], partidos: generarEliminatoria(parejas(n), 'tc', tercer), opciones: tercer ? { tercerPuesto: true } : undefined,
})
// gana siempre la pareja de menor número (mejor semilla)
const jugarTodo = (t: Tournament, orden: (a: string, b: string) => boolean = (a, b) => Number(a.slice(1)) < Number(b.slice(1))): Tournament => {
  for (let guard = 0; guard < 60; guard++) {
    const pend = [...t.partidos, ...(t.consolacion ?? [])].find((p) => p.a && p.b && !p.ganador)
    if (!pend) break
    t = aplicarResultadoConsolacion(t, pend.id, orden(pend.a!, pend.b!) ? [[6, 2], [6, 2]] : [[2, 6], [2, 6]])
  }
  return t
}

describe('tercer y cuarto puesto', () => {
  it('los perdedores de semifinales juegan el partido y el cuadro acaba cuando se juega', () => {
    let t = mk(8, true)
    expect(t.partidos.filter((p) => p.tercer)).toHaveLength(1)
    expect(t.partidos.find((p) => p.tercer)!.a).toBeNull()
    t = jugarTodo({ ...t, formato: 'eliminatoria' } as Tournament)
    const semis = t.partidos.filter((p) => p.ronda === 1 && !p.tercer)
    const perdedores = semis.map((p) => (p.ganador === 'A' ? p.b : p.a))
    const tp = t.partidos.find((p) => p.tercer)!
    expect([tp.a, tp.b].sort()).toEqual([...perdedores].sort())
    expect(campeon(t.partidos)).toBe('p1')
    expect(tercerPuesto(t.partidos)).not.toBeNull()
  })
  it('sin la opción no se crea; con 3 parejas no hay tercer puesto', () => {
    expect(mk(8).partidos.some((p) => p.tercer)).toBe(false)
    expect(mk(3, true).partidos.some((p) => p.tercer)).toBe(false)
    expect(mk(4, true).partidos.some((p) => p.tercer)).toBe(true)
  })
})

describe('consolación', () => {
  it('6 parejas: entran los que pierden su primer partido real (incluidos los de bye)', () => {
    const t0 = mk(6)
    // byes para p1 y p2; R0 reales: p4-p5 y p3-p6
    expect(t0.partidos.filter((p) => p.ronda === 0 && p.bye)).toHaveLength(2)
    expect(perdedoresPrimerPartido(t0.partidos).listo).toBe(false)
    const t = jugarTodo(t0)
    const { listo, ids } = perdedoresPrimerPartido(t.partidos)
    expect(listo).toBe(true)
    // gana el mejor: pierden p5 y p6 (R0); en semis p1-p4 y p2-p3 pierden p4 y p3 (2º partido, no entran)... 
    expect(ids.sort()).toEqual(['p5', 'p6'].sort())
    expect(t.consolacion).toHaveLength(1)
    expect(campeon(t.consolacion!)).toBe('p5')
    expect(t.estado).toBe('finalizado')
  })
  it('un cabeza de serie con bye que pierde su primer partido va a consolación', () => {
    let t = mk(6)
    // gana el peor: el de mayor número
    t = jugarTodo(t, (a, b) => Number(a.slice(1)) > Number(b.slice(1)))
    const ids = perdedoresPrimerPartido(t.partidos).ids.sort()
    // R0 reales: ganan p5 y p6, pierden p4 y p3; semis: p1 pierde contra p5/p6 (su primer partido real), p2 igual
    expect(ids).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(t.consolacion!.filter((p) => p.ronda === 0)).toHaveLength(2)
    expect(campeon(t.consolacion!)).not.toBeNull()
    expect(t.estado).toBe('finalizado')
  })
  it('no se finaliza hasta jugar la consolación y 8 parejas dan una consolación de 4', () => {
    let t = mk(8)
    t = aplicarResultadoConsolacion(t, t.partidos[0].id, [[6, 1], [6, 1]])
    expect(t.consolacion ?? []).toHaveLength(0)
    t = jugarTodo(t)
    expect(t.consolacion).toHaveLength(3)
    expect(t.estado).toBe('finalizado')
    const medio = mk(8)
    let m = medio
    for (const p of medio.partidos.filter((x) => x.ronda === 0)) m = aplicarResultadoConsolacion(m, p.id, [[6, 1], [6, 1]])
    expect(m.consolacion).toHaveLength(3)
    expect(m.estado).toBe('en_curso')
  })
  it('corregir un resultado de primera ronda regenera la consolación', () => {
    let t = mk(8)
    for (const p of t.partidos.filter((x) => x.ronda === 0)) t = aplicarResultadoConsolacion(t, p.id, [[6, 1], [6, 1]])
    const antes = t.consolacion!.flatMap((p) => [p.a, p.b])
    const r0 = t.partidos.find((p) => p.ronda === 0)!
    t = aplicarResultadoConsolacion(t, r0.id, [[1, 6], [1, 6]])
    expect(t.consolacion!.flatMap((p) => [p.a, p.b])).not.toEqual(antes)
    expect(t.consolacion!.flatMap((p) => [p.a, p.b])).toContain(r0.a)
  })
})

describe('horarios', () => {
  it('reparte partidos en pistas y turnos', () => {
    const t = mk(8)
    const prog = programarPartidos(t, { pistas: 2, inicio: '10:00', duracionMin: 60 })
    const r0 = t.partidos.filter((p) => p.ronda === 0)
    expect(textoProgramacion(prog.get(r0[0].id))).toBe('Pista 1 · 10:00')
    expect(textoProgramacion(prog.get(r0[1].id))).toBe('Pista 2 · 10:00')
    expect(textoProgramacion(prog.get(r0[2].id))).toBe('Pista 1 · 11:00')
    expect(prog.size).toBe(7)
  })
  it('solo pistas si no hay hora; byes sin pista; validación', () => {
    const t = mk(6)
    const prog = programarPartidos(t, { pistas: 1, duracionMin: 90 })
    expect(textoProgramacion(prog.get(t.partidos.find((p) => !p.bye)!.id))).toBe('Pista 1')
    expect(t.partidos.filter((p) => p.bye).every((p) => !prog.has(p.id))).toBe(true)
    expect(programarPartidos(t, undefined).size).toBe(0)
    expect(validarHorario({ pistas: 0, duracionMin: 60 })).not.toBeNull()
    expect(validarHorario({ pistas: 2, inicio: '25:00', duracionMin: 60 })).not.toBeNull()
    expect(validarHorario({ pistas: 2, inicio: '09:30', duracionMin: 60 })).toBeNull()
    expect(sumarMinutos('23:30', 60)).toBe('00:30')
  })
})
