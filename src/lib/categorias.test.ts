import { describe, expect, it } from 'vitest'
import type { CategoriaTorneo, Pareja, Tournament } from '../data/types'
import {
  aplicarVista, cabeEnCategoria, categoriasDe, categoriasDeJugador, conNivel, conSexo, crearCategorias, errorIniciarCategoria, estadoAgregado, idCompuesto,
  jugadoresDeTorneo, moverInscrito, ocupacion, plazasLibres, separarId, sugerenciasCategoria, textoPlazas, validarCategorias, variasCategorias, vistaCategoria, vistasDe,
} from './categorias'
import { programarPartidos, programarTorneo, solapes, claveSocial } from './horarios'
import { generarEliminatoria, generarPartidosLiguilla } from './torneo'

const par = (a: string, b: string, nivel = 3): Pareja => ({ id: `t-${a}-${b}`, jugadores: [a, b], nivel })

function base(extra: Partial<Tournament> = {}): Tournament {
  return {
    id: 'T', nombre: 'Open', formato: 'eliminatoria', fecha: '2030-01-01T10:00:00Z', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'inscripcion',
    parejas: [], sueltos: [], partidos: [], ...extra,
  }
}

function multi(): Tournament {
  const categorias = crearCategorias([
    { nombre: 'Masculino 3ª', formato: 'eliminatoria', plazas: 4 },
    { nombre: 'Femenino 3ª', formato: 'liguilla' },
    { nombre: 'Mixto A', formato: 'americano', configSocial: { pistas: 2, puntos: 21, rondas: 3 } },
  ])
  return base({ categorias, horario: { pistas: 2, inicio: '10:00', duracionMin: 60 } })
}

describe('categorías: ids y compatibilidad', () => {
  it('un torneo sin categorías es una única categoría implícita con sus datos y no muestra selector', () => {
    const t = base({ parejas: [par('a', 'b')], sueltos: ['c'] })
    const [c] = categoriasDe(t)
    expect(categoriasDe(t)).toHaveLength(1)
    expect(c).toMatchObject({ id: '', formato: 'eliminatoria', parejas: t.parejas, sueltos: ['c'] })
    expect(variasCategorias(t)).toBe(false)
    expect(vistaCategoria(t, '')).toBe(t)
    expect(vistasDe(t)).toEqual([t])
    expect(aplicarVista(t, '', { ...t, sueltos: [] })).toEqual({ ...t, sueltos: [] })
  })
  it('id compuesto de categoría ida y vuelta', () => {
    expect(idCompuesto('T', 'c2')).toBe('T#c2')
    expect(idCompuesto('T', '')).toBe('T')
    expect(separarId('T#c2')).toEqual({ torneoId: 'T', catId: 'c2' })
    expect(separarId('T')).toEqual({ torneoId: 'T', catId: '' })
  })
  it('la vista de una categoría es un torneo con su formato, datos y el horario compartido', () => {
    const t = multi()
    const v = vistaCategoria(t, 'c3')
    expect(v.id).toBe('T#c3')
    expect(v.formato).toBe('americano')
    expect(v.configSocial?.pistas).toBe(2)
    expect(v.opciones?.horario).toEqual(t.horario)
    expect(v.nombre).toBe('Open')
    expect('categorias' in v).toBe(false)
    expect(vistaCategoria(t, 'c1').formato).toBe('eliminatoria')
  })
  it('aplicar la vista modificada solo cambia su categoría y recalcula el estado', () => {
    const t = multi()
    const v = { ...vistaCategoria(t, 'c2'), sueltos: ['x'], estado: 'en_curso' as const }
    const n = aplicarVista(t, 'c2', v)
    expect(n.categorias![1].sueltos).toEqual(['x'])
    expect(n.categorias![0]).toEqual(t.categorias![0])
    expect(n.categorias![1].opciones?.horario).toBeUndefined()
    expect(n.estado).toBe('en_curso')
  })
  it('estado agregado', () => {
    expect(estadoAgregado([{ estado: 'inscripcion' }, { estado: 'inscripcion' }])).toBe('inscripcion')
    expect(estadoAgregado([{ estado: 'finalizado' }, { estado: 'finalizado' }])).toBe('finalizado')
    expect(estadoAgregado([{ estado: 'finalizado' }, { estado: 'en_curso' }])).toBe('en_curso')
  })
  it('sugerencias y composición del nombre', () => {
    expect(sugerenciasCategoria()).toContain('Mixto A')
    expect(sugerenciasCategoria()).toHaveLength(21)
    expect(conNivel(conSexo('', 'Mixto'), 'A')).toBe('Mixto A')
    expect(conNivel('Mixto A', '3ª')).toBe('Mixto 3ª')
    expect(conSexo('Masculino 4ª', 'Femenino')).toBe('Femenino 4ª')
  })
  it('validación de categorías', () => {
    expect(validarCategorias([{ nombre: 'A' }, { nombre: 'a ' }])).toMatch(/repetida/)
    expect(validarCategorias([{ nombre: '  ' }])).toMatch(/nombre/)
    expect(validarCategorias([{ nombre: 'A', plazas: 1 }])).toMatch(/plazas/)
    expect(validarCategorias([{ nombre: 'A', plazas: 8 }, { nombre: 'B' }])).toBeNull()
  })
})

describe('categorías: plazas y jugadores del torneo', () => {
  const cat = (extra: Partial<CategoriaTorneo> = {}): CategoriaTorneo => ({ id: 'x', nombre: 'X', formato: 'eliminatoria', estado: 'inscripcion', parejas: [], sueltos: [], partidos: [], ...extra })
  it('cuenta parejas (los sueltos de dos en dos) o jugadores en los individuales', () => {
    expect(ocupacion(cat({ parejas: [par('a', 'b')], sueltos: ['c'] }))).toBe(2)
    expect(ocupacion(cat({ formato: 'americano', parejas: [par('a', 'b')], sueltos: ['c'] }))).toBe(3)
  })
  it('respeta las plazas máximas', () => {
    const c = cat({ plazas: 2, parejas: [par('a', 'b')] })
    expect(plazasLibres(c)).toBe(1)
    expect(cabeEnCategoria(c, 2)).toBe(true)
    expect(cabeEnCategoria({ ...c, parejas: [par('a', 'b'), par('c', 'd')] }, 2)).toBe(false)
    expect(cabeEnCategoria({ ...c, parejas: [par('a', 'b')], sueltos: ['z'] }, 1)).toBe(true)
    expect(cabeEnCategoria({ ...c, parejas: [par('a', 'b'), par('c', 'd')] }, 1)).toBe(false)
    expect(cabeEnCategoria(cat(), 2)).toBe(true)
    expect(textoPlazas(c)).toBe('1/2 parejas · 1 plaza libre')
    expect(textoPlazas({ ...c, parejas: [par('a', 'b'), par('c', 'd')] })).toMatch(/^Completa/)
    expect(textoPlazas(cat({ parejas: [par('a', 'b')] }))).toBe('1 parejas')
  })
  it('el total de jugadores cuenta a cada persona una vez aunque esté en varias categorías', () => {
    const t = multi()
    t.categorias![0].parejas = [par('a', 'b'), par('c', 'd')]
    t.categorias![1].parejas = [par('a', 'e')]
    t.categorias![2].sueltos = ['b', 'f']
    expect(jugadoresDeTorneo(t).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    expect(categoriasDeJugador(t, 'a').map((c) => c.id)).toEqual(['c1', 'c2'])
    // un torneo sin categorías cuenta igual que antes
    expect(jugadoresDeTorneo(base({ parejas: [par('a', 'b')], sueltos: ['c'] })).sort()).toEqual(['a', 'b', 'c'])
  })
})

describe('categorías: mover inscritos', () => {
  const t0 = () => {
    const t = multi()
    t.categorias![0].parejas = [par('a', 'b'), par('c', 'd')]
    t.categorias![1].sueltos = ['z']
    return t
  }
  it('mueve una pareja a otra categoría antes de empezar', () => {
    const r = moverInscrito(t0(), 't-a-b', 'c1', 'c2')
    if ('error' in r) throw new Error(r.error)
    expect(r.t.categorias![0].parejas.map((p) => p.id)).toEqual(['t-c-d'])
    expect(r.t.categorias![1].parejas.map((p) => p.id)).toEqual(['t-a-b'])
  })
  it('mueve un suelto', () => {
    const r = moverInscrito(t0(), 'z', 'c2', 'c1')
    if ('error' in r) throw new Error(r.error)
    expect(r.t.categorias![0].sueltos).toEqual(['z'])
    expect(r.t.categorias![1].sueltos).toEqual([])
  })
  it('no mueve si la destino está completa, si ya está inscrito o si el torneo ha empezado', () => {
    const t = t0()
    t.categorias![0].plazas = 2
    t.categorias![1].parejas = [par('p', 'q')]
    const mov = moverInscrito(t, 't-p-q', 'c2', 'c1')
    expect(mov).toEqual({ error: '«Masculino 3ª» está completa.' })
    const t2 = t0()
    t2.categorias![1].sueltos = ['a']
    expect(moverInscrito(t2, 't-a-b', 'c1', 'c2')).toEqual({ error: 'Ya está inscrito en la categoría de destino.' })
    expect('error' in moverInscrito({ ...t0(), estado: 'en_curso' }, 't-a-b', 'c1', 'c2')).toBe(true)
    expect('error' in moverInscrito(t0(), 'nadie', 'c1', 'c2')).toBe(true)
    expect('error' in moverInscrito(t0(), 't-a-b', 'c1', 'c1')).toBe(true)
  })
  it('una categoría necesita participantes suficientes para empezar', () => {
    const t = t0()
    expect(errorIniciarCategoria(t.categorias![0])).toBeNull()
    expect(errorIniciarCategoria(t.categorias![1])).toMatch(/al menos 2 parejas/)
    expect(errorIniciarCategoria(t.categorias![2])).toMatch(/al menos 4 jugadores/)
  })
})

describe('categorías: generación por categoría y calendario compartido', () => {
  function enCurso(): Tournament {
    const t = multi()
    const ps1 = ['a', 'c', 'e', 'g'].map((x, i) => par(x, 'b' + i, 5 - i))
    const ps2 = ['m', 'n', 'o', 'p'].map((x, i) => par(x, 'q' + i, 4 - i))
    const c1 = vistaCategoria(t, 'c1')
    const c2 = vistaCategoria(t, 'c2')
    let n = aplicarVista(t, 'c1', { ...c1, parejas: ps1, partidos: generarEliminatoria(ps1, c1.id), estado: 'en_curso' })
    n = aplicarVista(n, 'c2', { ...c2, parejas: ps2, partidos: generarPartidosLiguilla(ps2, c2.id), estado: 'en_curso' })
    return aplicarVista(n, 'c3', { ...vistaCategoria(n, 'c3'), estado: 'en_curso', participantesSociales: ['u1', 'u2', 'u3', 'u4', 'u5', 'u6', 'u7', 'u8'],
      rondasSociales: [{ numero: 1, partidos: [{ pista: 1, a: ['u1', 'u2'], b: ['u3', 'u4'], pa: null, pb: null }, { pista: 2, a: ['u5', 'u6'], b: ['u7', 'u8'], pa: null, pb: null }], descansan: [] }] })
  }
  it('cada categoría genera su propio cuadro con ids distintos', () => {
    const t = enCurso()
    const ids = t.categorias!.flatMap((c) => c.partidos.map((p) => p.id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => id.startsWith('T#c'))).toBe(true)
    expect(t.categorias![0].partidos.filter((p) => !p.bye)).toHaveLength(3) // 4 parejas: 2 semis + final
    expect(t.categorias![1].partidos).toHaveLength(6) // 4 parejas: 3 jornadas x 2
    expect(t.estado).toBe('en_curso')
  })
  it('los partidos de todas las categorías comparten las pistas sin solaparse', () => {
    const t = enCurso()
    const prog = programarTorneo(t)
    const nPartidos = 3 + 6 + 2 // cuadro + liguilla + ronda social (2 pistas)
    expect(prog.size).toBe(nPartidos)
    expect(solapes(prog)).toEqual([])
    expect([...prog.values()].every((p) => p.pista >= 1 && p.pista <= 2)).toBe(true)
    // cada hueco (pista, turno) se usa una sola vez
    const huecos = new Set([...prog.values()].map((p) => `${p.pista}@${p.turno}`))
    expect(huecos.size).toBe(nPartidos)
    // las horas avanzan de 60 en 60 desde las 10:00 y los partidos sociales también reciben su hueco
    expect([...prog.values()].map((p) => p.hora)).toContain('10:00')
    expect(prog.has(claveSocial('T#c3', 1, 1))).toBe(true)
    // las categorías avanzan a la par: en los primeros turnos juegan partidos de varias categorías
    const primeros = [...prog.entries()].filter(([, p]) => (p.turno ?? 9) <= 2).map(([id]) => id.slice(0, 4))
    expect(new Set(primeros).size).toBeGreaterThan(1)
  })
  it('sin categorías la programación es la de siempre', () => {
    const ps = [par('a', 'b'), par('c', 'd'), par('e', 'f'), par('g', 'h')]
    const t = base({ parejas: ps, partidos: generarEliminatoria(ps, 'T'), estado: 'en_curso', opciones: { horario: { pistas: 2, inicio: '09:00', duracionMin: 90 } } })
    expect(programarTorneo(t)).toEqual(programarPartidos(t, t.opciones!.horario))
  })
  it('sin horario compartido no hay programación', () => {
    expect(programarTorneo({ ...enCurso(), horario: undefined }).size).toBe(0)
  })
})
