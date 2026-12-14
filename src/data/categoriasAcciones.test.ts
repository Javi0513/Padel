import { beforeEach, describe, expect, it, vi } from 'vitest'
import { generarSeed } from './seed'
import { getState, setState } from './store'
import { aplicarSesionRemota } from './authStore'
import { crearTorneo, inscribirJugador, inscribirPareja, inscribirSuelto, iniciarTorneo, moverInscritoTorneo, registrarResultadoTorneo } from './acciones'
import { crearCategorias, type BorradorCategoria, idCompuesto, jugadoresDeTorneo, vistaCategoria } from '../lib/categorias'
import { solapes, programarTorneo } from '../lib/horarios'
import { LIMITES } from '../lib/planes'
import { campeonesDeTorneo } from './logros'
import type { Player, Tournament } from './types'

vi.mock('./sync', () => ({ encolar: vi.fn(), encolarPerfil: vi.fn(), programarRefresco: vi.fn() }))

const jug = (i: number, nivel = 3): Player => ({ ...generarSeed().players[1], id: `j${i}`, nombre: `Jug ${i}`, nivel })
const torneo = (id: string): Tournament => getState().torneos.find((t) => t.id === id)!

function nuevoTorneo(cats = 3) {
  const base: BorradorCategoria[] = [
    { nombre: 'Masculino 3ª', formato: 'eliminatoria', plazas: 4 },
    { nombre: 'Femenino 3ª', formato: 'liguilla' },
    { nombre: 'Mixto A', formato: 'americano', configSocial: { pistas: 2, puntos: 21, rondas: 3 } },
  ]
  const categorias = crearCategorias(base.slice(0, cats))
  return crearTorneo({ nombre: 'Open', formato: 'eliminatoria', fecha: '2030-01-01T10:00:00Z', club: 'C', nivelMin: 1, nivelMax: 7, categorias, horario: { pistas: 2, inicio: '10:00', duracionMin: 60 } })
}

beforeEach(() => {
  const seed = generarSeed()
  setState(() => ({ ...seed, torneos: [], players: [...seed.players, ...Array.from({ length: 80 }, (_, i) => jug(i + 1, 2 + (i % 5)))] }))
  aplicarSesionRemota({ id: 'me' })
})

describe('torneos con categorías (acciones)', () => {
  it('crea un torneo con varias categorías vacías', () => {
    const t = nuevoTorneo()
    expect(torneo(t.id).categorias).toHaveLength(3)
    expect(torneo(t.id).estado).toBe('inscripcion')
    expect(torneo(t.id).creador).toBe('me')
  })
  it('respeta las plazas por categoría y no deja inscribir de más', () => {
    const t = nuevoTorneo()
    const c1 = idCompuesto(t.id, 'c1')
    inscribirPareja(c1, 'j1')
    // yo (me) + j1 = 1 pareja; plazas 4
    inscribirJugador(c1, 'j2'); inscribirJugador(c1, 'j3')
    inscribirJugador(c1, 'j4'); inscribirJugador(c1, 'j5') // 1 pareja + 4 sueltos = 3 parejas
    inscribirJugador(c1, 'j6'); inscribirJugador(c1, 'j7') // 4 parejas = completa
    inscribirJugador(c1, 'j8')
    const c = torneo(t.id).categorias![0]
    expect(c.sueltos).not.toContain('j8')
    expect(c.sueltos).toHaveLength(6)
  })
  it('un jugador puede estar en varias categorías y cuenta una vez en el límite del torneo', () => {
    const t = nuevoTorneo()
    inscribirSuelto(idCompuesto(t.id, 'c1'))
    inscribirSuelto(idCompuesto(t.id, 'c2'))
    expect(torneo(t.id).categorias![0].sueltos).toEqual(['me'])
    expect(torneo(t.id).categorias![1].sueltos).toEqual(['me'])
    expect(jugadoresDeTorneo(torneo(t.id))).toEqual(['me'])
  })
  it('el límite del plan Gratis (32 jugadores) cuenta todo el torneo, no cada categoría', () => {
    const t = nuevoTorneo()
    const tope = LIMITES.gratis.jugadoresPorTorneo
    // 16 jugadores en la categoría 2 y 16 en la 3 = 32
    for (let i = 1; i <= 16; i++) inscribirJugador(idCompuesto(t.id, 'c2'), `j${i}`)
    for (let i = 17; i <= 32; i++) inscribirJugador(idCompuesto(t.id, 'c3'), `j${i}`)
    expect(jugadoresDeTorneo(torneo(t.id))).toHaveLength(tope)
    // el 33.º jugador distinto no entra en ninguna categoría
    inscribirJugador(idCompuesto(t.id, 'c2'), 'j33')
    inscribirJugador(idCompuesto(t.id, 'c1'), 'j33')
    expect(jugadoresDeTorneo(torneo(t.id))).toHaveLength(tope)
    // pero uno que ya está dentro puede apuntarse a otra categoría (no suma jugadores)
    inscribirJugador(idCompuesto(t.id, 'c1'), 'j1')
    expect(torneo(t.id).categorias![0].sueltos).toContain('j1')
    expect(jugadoresDeTorneo(torneo(t.id))).toHaveLength(tope)
  })
  it('mover una pareja de categoría antes de empezar', () => {
    const t = nuevoTorneo()
    inscribirPareja(idCompuesto(t.id, 'c1'), 'j1')
    const id = torneo(t.id).categorias![0].parejas[0].id
    expect(moverInscritoTorneo(t.id, id, 'c1', 'c2')).toBeNull()
    expect(torneo(t.id).categorias![0].parejas).toHaveLength(0)
    expect(torneo(t.id).categorias![1].parejas.map((p) => p.id)).toEqual([id])
    expect(moverInscritoTorneo(t.id, id, 'c2', 'c2')).toBeTruthy()
  })
  it('iniciar genera todas las categorías a la vez, cada una con su formato, sin solapes en pistas', () => {
    const t = nuevoTorneo()
    for (let i = 1; i <= 8; i += 2) inscribirPareja(idCompuesto(t.id, 'c1'), `j${i}`) // 'me' solo puede una vez: usa sueltos
    const t0 = torneo(t.id)
    expect(t0.categorias![0].parejas.length).toBeGreaterThan(0)
    // categoría 1: 8 sueltos (plazas 4 parejas), 2: 8 sueltos, 3: 6 jugadores
    setState((s) => ({ ...s, torneos: s.torneos.map((x) => (x.id === t.id ? { ...x, categorias: x.categorias!.map((c) => ({ ...c, parejas: [], sueltos: [] })) } : x)) }))
    for (let i = 1; i <= 8; i++) inscribirJugador(idCompuesto(t.id, 'c1'), `j${i}`)
    for (let i = 9; i <= 16; i++) inscribirJugador(idCompuesto(t.id, 'c2'), `j${i}`)
    for (let i = 17; i <= 22; i++) inscribirJugador(idCompuesto(t.id, 'c3'), `j${i}`)
    iniciarTorneo(t.id, 4)
    const n = torneo(t.id)
    expect(n.estado).toBe('en_curso')
    expect(n.categorias!.map((c) => c.estado)).toEqual(['en_curso', 'en_curso', 'en_curso'])
    expect(n.categorias![0].partidos.length).toBeGreaterThan(0)
    expect(n.categorias![1].partidos.length).toBe(6)
    expect(n.categorias![2].rondasSociales).toHaveLength(1)
    expect(solapes(programarTorneo(n))).toEqual([])
    // un resultado en una categoría no toca a las demás
    const v = vistaCategoria(n, 'c1')
    const p = v.partidos.find((x) => x.a && x.b)!
    expect(registrarResultadoTorneo(v.id, p.id, [[6, 2], [6, 3]])).toBeNull()
    const d = torneo(t.id)
    expect(d.categorias![0].partidos.find((x) => x.id === p.id)?.ganador).toBe('A')
    expect(d.categorias![1].partidos.every((x) => !x.ganador)).toBe(true)
    // jugar toda la categoría 1 la finaliza sin finalizar el torneo
    let c1 = vistaCategoria(torneo(t.id), 'c1')
    while (c1.estado !== 'finalizado') {
      const sig = c1.partidos.find((x) => x.a && x.b && !x.ganador)!
      registrarResultadoTorneo(c1.id, sig.id, [[6, 1], [6, 1]])
      c1 = vistaCategoria(torneo(t.id), 'c1')
    }
    expect(torneo(t.id).estado).toBe('en_curso')
    expect(torneo(t.id).categorias![0].estado).toBe('finalizado')
    expect(campeonesDeTorneo(torneo(t.id)).length).toBe(2)
  })
  it('no inicia ninguna categoría si alguna no tiene participantes suficientes', () => {
    const t = nuevoTorneo(2)
    for (let i = 1; i <= 4; i++) inscribirJugador(idCompuesto(t.id, 'c1'), `j${i}`)
    iniciarTorneo(t.id)
    expect(torneo(t.id).estado).toBe('inscripcion')
    expect(torneo(t.id).categorias!.every((c) => c.estado === 'inscripcion')).toBe(true)
  })
})
