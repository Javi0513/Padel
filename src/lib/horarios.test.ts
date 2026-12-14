import { describe, expect, it } from 'vitest'
import type { Pareja, Tournament } from '../data/types'
import { aplicarVista, crearCategorias, vistaCategoria } from './categorias'
import { programarPartidos, programarTorneo, solapes } from './horarios'
import { generarEliminatoria, generarPartidosLiguilla } from './torneo'

const par = (a: string, b: string): Pareja => ({ id: `t-${a}-${b}`, jugadores: [a, b], nivel: 3 })

function torneo(pistas: number, ps1: Pareja[], ps2: Pareja[]): Tournament {
  const categorias = crearCategorias([
    { nombre: 'Masculino', formato: 'eliminatoria' },
    { nombre: 'Mixto', formato: 'liguilla' },
  ])
  const t: Tournament = {
    id: 'T', nombre: 'Open', formato: 'eliminatoria', fecha: '2030-01-01T10:00:00Z', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'en_curso',
    parejas: [], sueltos: [], partidos: [], categorias, horario: { pistas, inicio: '10:00', duracionMin: 60 },
  }
  const v1 = vistaCategoria(t, 'c1')
  const v2 = vistaCategoria(t, 'c2')
  const n = aplicarVista(t, 'c1', { ...v1, parejas: ps1, partidos: generarEliminatoria(ps1, v1.id), estado: 'en_curso' })
  return aplicarVista(n, 'c2', { ...v2, parejas: ps2, partidos: generarPartidosLiguilla(ps2, v2.id), estado: 'en_curso' })
}

/** Jugadores de cada partido por id, para comprobar coincidencias. */
function jugadoresPorPartido(t: Tournament): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const c of t.categorias ?? []) {
    const j = (id: string | null) => (id ? c.parejas.find((x) => x.id === id)!.jugadores : [])
    for (const p of [...c.partidos, ...(c.cuadroFinal ?? [])]) if (!p.bye) m.set(p.id, [...j(p.a), ...j(p.b)])
  }
  return m
}

function conflictos(t: Tournament) {
  const prog = programarTorneo(t)
  const jug = jugadoresPorPartido(t)
  const vistos = new Set<string>()
  const malos: string[] = []
  for (const [id, p] of prog) for (const j of jug.get(id) ?? []) {
    const k = `${j}@${p.turno}`
    if (vistos.has(k)) malos.push(k)
    vistos.add(k)
  }
  return malos
}

// Los mismos 2 jugadores (a y b) están en ambas categorías
const ps1 = [par('a', 'b'), par('c', 'd'), par('e', 'f'), par('g', 'h')]
const ps2 = [par('a', 'b'), par('i', 'j'), par('k', 'l'), par('m', 'n')]

describe('programarTorneo: jugadores en varias categorías', () => {
  it('un jugador en 2 categorías nunca coincide en turno', () => {
    for (const pistas of [1, 2, 3, 4]) {
      const t = torneo(pistas, ps1, ps2)
      expect(conflictos(t)).toEqual([])
      expect(solapes(programarTorneo(t))).toEqual([])
    }
  })
  it('con 4 pistas y muchos partidos no hay solapes de pista ni de jugador', () => {
    const muchas = Array.from({ length: 8 }, (_, i) => par(`x${i}`, `y${i}`))
    const otras = [par('x0', 'y0'), par('x1', 'y1'), ...Array.from({ length: 6 }, (_, i) => par(`z${i}`, `w${i}`))]
    const t = torneo(4, muchas, otras)
    const prog = programarTorneo(t)
    expect(prog.size).toBe(7 + 28)
    expect(solapes(prog)).toEqual([])
    expect([...prog.values()].every((p) => p.pista >= 1 && p.pista <= 4)).toBe(true)
    expect(conflictos(t)).toEqual([])
  })
  it('una ronda posterior de una categoría no va antes que la anterior', () => {
    const t = torneo(4, ps1, ps2)
    const prog = programarTorneo(t)
    const ps = t.categorias![0].partidos.filter((p) => !p.bye)
    const maxR1 = Math.max(...ps.filter((p) => p.ronda === 0).map((p) => prog.get(p.id)!.turno!))
    for (const p of ps.filter((x) => x.ronda > 0)) expect(prog.get(p.id)!.turno!).toBeGreaterThanOrEqual(maxR1)
  })
  it('es idempotente', () => {
    const t = torneo(2, ps1, ps2)
    expect(programarTorneo(t)).toEqual(programarTorneo(t))
  })
  it('sin jugadores compartidos coincide con el reparto lineal de siempre', () => {
    const solo = torneo(2, ps1, [par('i', 'j'), par('k', 'l')])
    const prog = programarTorneo(solo)
    const ids = [...prog.keys()]
    ids.forEach((id, k) => {
      expect(prog.get(id)!.pista).toBe((k % 2) + 1)
      expect(prog.get(id)!.turno).toBe(Math.floor(k / 2))
    })
  })
  it('sin categorías sigue siendo programarPartidos', () => {
    const t: Tournament = { id: 'T', nombre: 'Open', formato: 'eliminatoria', fecha: '2030-01-01T10:00:00Z', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'en_curso',
      parejas: ps1, sueltos: [], partidos: generarEliminatoria(ps1, 'T'), opciones: { horario: { pistas: 2, inicio: '09:00', duracionMin: 90 } } }
    expect(programarTorneo(t)).toEqual(programarPartidos(t, t.opciones!.horario))
  })
})
