import { describe, expect, it } from 'vitest'
import type { CategoriaTorneo, Pareja, Tournament } from '../data/types'
import { datosImprimibles } from './imprimirTorneo'
import { generarEliminatoria, registrarResultadoCuadro } from './torneo'

const par = (n: number): Pareja => ({ id: `p${n}`, jugadores: [`a${n}`, `b${n}`], nivel: 3 })
const parejas = (n: number) => Array.from({ length: n }, (_, i) => par(i + 1))
const nombre = (id: string) => id.toUpperCase()
const opc = { nombreJugador: nombre, fecha: 'sáb 1 mar' }

const elim = (n: number, prefijo = 'e'): CategoriaTorneo => ({
  id: prefijo, nombre: `Cat ${prefijo}`, formato: 'eliminatoria', estado: 'en_curso',
  parejas: parejas(n).map((p) => ({ ...p, id: `${prefijo}${p.id}` })), sueltos: [], partidos: [],
})
const conCuadro = (c: CategoriaTorneo): CategoriaTorneo => ({ ...c, partidos: generarEliminatoria(c.parejas, `${c.id}-`) })
const torneo = (extra: Partial<Tournament>): Tournament => ({
  id: 't1', nombre: 'Abierto', formato: 'eliminatoria', fecha: '2026-03-01', club: 'Club Sol', nivelMin: 1, nivelMax: 7, estado: 'en_curso',
  parejas: [], sueltos: [], partidos: [], ...extra,
})

describe('datosImprimibles', () => {
  it('eliminatoria: rondas, partidos jugados con resultado y pendientes por determinar', () => {
    let partidos = generarEliminatoria(parejas(4), 'e')
    const primero = partidos.find((p) => p.ronda === 0 && p.posicion === 0)!
    partidos = registrarResultadoCuadro(partidos, primero.id, [[6, 4], [6, 3]])
    const d = datosImprimibles(torneo({ parejas: parejas(4), partidos, opciones: { horario: { pistas: 2, inicio: '10:00', duracionMin: 60 } } }), opc)
    expect(d.nombre).toBe('Abierto')
    expect(d.club).toBe('Club Sol')
    expect(d.formato).toBe('Eliminatoria')
    expect(d.categorias).toHaveLength(1)
    const rondas = d.categorias[0].bloques[0].rondas
    expect(rondas.map((r) => r.titulo)).toEqual(['Semifinales', 'Final'])
    expect(rondas[0].partidos).toHaveLength(2)
    const jugado = rondas[0].partidos.find((p) => p.jugado)!
    expect(jugado.resultado).toBe('6-4  6-3')
    expect(jugado.a).toBe('A1 / B1')
    expect(d.jugados).toBe(1)
    expect(d.pendientes).toBe(2)
    expect(rondas[1].partidos[0].porDeterminar).toBe(true)
    expect(rondas[1].partidos[0].b).toBe('Por determinar')
  })

  it('calendario por turno y pista con hora cuando hay pistas', () => {
    const partidos = generarEliminatoria(parejas(4), 'e')
    const d = datosImprimibles(torneo({ parejas: parejas(4), partidos, opciones: { horario: { pistas: 2, inicio: '10:00', duracionMin: 60 } } }), opc)
    expect(d.conHorario).toBe(true)
    expect(d.calendario.map((x) => x.titulo)).toEqual(['Turno 1 · 10:00', 'Turno 2 · 11:00'])
    expect(d.calendario[0].partidos.map((p) => p.pista)).toEqual([1, 2])
    expect(d.calendario[1].partidos).toHaveLength(1)
  })

  it('sin pistas: el calendario se agrupa por ronda', () => {
    const d = datosImprimibles(torneo({ parejas: parejas(4), partidos: generarEliminatoria(parejas(4), 'e') }), opc)
    expect(d.conHorario).toBe(false)
    expect(d.calendario.map((x) => x.titulo)).toEqual(['Semifinales', 'Final'])
  })

  it('varias categorías: una sección por categoría y calendario común sin solapes', () => {
    const cats = [conCuadro(elim(4, 'm')), conCuadro(elim(4, 'f'))]
    const t = torneo({ categorias: cats, horario: { pistas: 2, inicio: '09:00', duracionMin: 90 } })
    const d = datosImprimibles(t, opc)
    expect(d.formato).toBe('2 categorías')
    expect(d.categorias.map((c) => c.nombre)).toEqual(['Cat m', 'Cat f'])
    const todos = d.calendario.flatMap((x) => x.partidos)
    expect(todos).toHaveLength(6)
    expect(new Set(todos.map((p) => p.categoria))).toEqual(new Set(['Cat m', 'Cat f']))
    const claves = todos.map((p) => `${p.turno}-${p.pista}`)
    expect(new Set(claves).size).toBe(claves.length)
    expect(d.calendario[0].titulo).toBe('Turno 1 · 09:00')
  })

  it('americano: rondas con resultado, descansos y clasificación', () => {
    const t = torneo({
      formato: 'americano',
      configSocial: { pistas: 1, puntos: 24, rondas: 3 },
      sueltos: ['a', 'b', 'c', 'd', 'e'],
      participantesSociales: ['a', 'b', 'c', 'd', 'e'],
      rondasSociales: [
        { numero: 1, descansan: ['e'], partidos: [{ pista: 1, a: ['a', 'b'], b: ['c', 'd'], pa: 24, pb: 20 }] },
        { numero: 2, descansan: ['d'], partidos: [{ pista: 1, a: ['a', 'c'], b: ['b', 'e'], pa: null, pb: null }] },
      ],
    })
    const d = datosImprimibles(t, opc)
    expect(d.formato).toBe('Americano')
    const rondas = d.categorias[0].bloques[0].rondas
    expect(rondas).toHaveLength(2)
    expect(rondas[0].partidos[0]).toMatchObject({ a: 'A / B', b: 'C / D', resultado: '24-20', jugado: true })
    expect(rondas[0].descansan).toBe('E')
    expect(rondas[1].partidos[0]).toMatchObject({ resultado: '', jugado: false })
    expect(d.categorias[0].tablas[0].titulo).toBe('Clasificación')
    expect(d.categorias[0].tablas[0].filas).toHaveLength(5)
    expect(d.categorias[0].inscritos).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(d.conHorario).toBe(false)
    expect(d.calendario.map((x) => x.titulo)).toEqual(['Ronda 1', 'Ronda 2'])
    expect(d.jugados).toBe(1)
    expect(d.pendientes).toBe(1)
  })

  it('en inscripción solo lista a los inscritos', () => {
    const d = datosImprimibles(torneo({ estado: 'inscripcion', parejas: parejas(2), sueltos: ['z'] }), opc)
    expect(d.categorias[0].inscritos).toEqual(['A1 / B1', 'A2 / B2', 'Z'])
    expect(d.categorias[0].bloques).toEqual([])
    expect(d.calendario).toEqual([])
  })

  it('liguilla: jornadas y tabla; grupos: una tabla por grupo', () => {
    const lig = datosImprimibles(torneo({ formato: 'liguilla', parejas: parejas(3), partidos: [
      { id: 'l1', ronda: 0, posicion: 0, a: 'p1', b: 'p2', sets: [[6, 1], [6, 1]], ganador: 'A' },
      { id: 'l2', ronda: 1, posicion: 0, a: 'p1', b: 'p3', sets: [], ganador: null },
    ] }), opc)
    expect(lig.categorias[0].bloques[0].rondas.map((r) => r.titulo)).toEqual(['Jornada 1', 'Jornada 2'])
    expect(lig.categorias[0].tablas[0].filas[0][1]).toBe('A1 / B1')
    const gr = datosImprimibles(torneo({ formato: 'abierto', parejas: parejas(4), grupos: [['p1', 'p2'], ['p3', 'p4']], configAbierto: { inscripcion: 'ambas', grupos: 'dividir', clasifican: 0 }, partidos: [
      { id: 'g1', ronda: 0, posicion: 0, a: 'p1', b: 'p2', sets: [], ganador: null, grupo: 0 },
      { id: 'g2', ronda: 0, posicion: 0, a: 'p3', b: 'p4', sets: [], ganador: null, grupo: 1 },
    ] }), opc)
    expect(gr.categorias[0].tablas.map((x) => x.titulo)).toEqual(['Clasificación · Grupo A', 'Clasificación · Grupo B'])
    expect(gr.categorias[0].bloques[0].rondas.map((r) => r.titulo)).toEqual(['Grupo A', 'Grupo B'])
  })
})
