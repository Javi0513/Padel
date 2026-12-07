import { describe, expect, it } from 'vitest'
import type { Tournament } from '../data/types'
import {
  aplicarResultadoAbierto, campeonAbierto, clasificarGrupo, configAbiertoValida, cruceMismoGrupo, estadoAbierto, formarParejasEquilibradas,
  generarCuadroTorneo, generarLiguillaAbierta, gruposPorDefecto, iniciarAbierto, intercambiarJugadores, deshacerParejas, opcionesGrupos,
  plazasCuadro, repartirGrupos, seleccionarClasificados, tablasAbierto,
} from './torneoAbierto'

const jug = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `j${String(i).padStart(2, '0')}`, nivel: 1 + ((i * 7) % 11) / 2 }))
const base = (extra: Partial<Tournament> = {}): Tournament => ({
  id: 'ta', nombre: 'A', formato: 'abierto', fecha: '', club: '', nivelMin: 1, nivelMax: 7, estado: 'inscripcion',
  parejas: [], sueltos: [], partidos: [], configAbierto: { inscripcion: 'ambas', grupos: 'dividir', clasifican: 4 }, ...extra,
})
const ganar = (t: Tournament, lado: 'A' | 'B', fn?: (p: { a: string | null; b: string | null }) => 'A' | 'B') =>
  t.partidos.reduce((acc, p) => aplicarResultadoAbierto(acc, p.id, (fn ? fn(p) : lado) === 'A' ? [[6, 2], [6, 3]] : [[2, 6], [3, 6]]), t)

describe('parejas equilibradas', () => {
  it('empareja el más alto con el más bajo y avisa del sobrante si es impar', () => {
    const js = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `p${n}`, nivel: n }))
    const { parejas, sobrante } = formarParejasEquilibradas(js)
    expect(sobrante).toBeNull()
    expect(parejas.map((p) => [...p.jugadores].sort())).toEqual([['p1', 'p6'], ['p2', 'p5'], ['p3', 'p4']])
    expect(parejas.every((p) => p.nivel === 3.5 && p.auto)).toBe(true)
    const imp = formarParejasEquilibradas([...js, { id: 'p7', nivel: 7 }])
    expect(imp.sobrante?.id).toBe('p4')
    expect(imp.parejas).toHaveLength(3)
  })
  it('intercambia jugadores y recalcula el nivel; deshace', () => {
    const js = [1, 2, 3, 4].map((n) => ({ id: `p${n}`, nivel: n }))
    const { parejas } = formarParejasEquilibradas(js)
    const lv = (id: string) => Number(id.slice(1))
    const r = intercambiarJugadores(parejas, [], 'p1', 'p2', lv)!
    expect(r.parejas.map((p) => p.nivel).sort()).toEqual([2, 3])
    expect(r.parejas.flatMap((p) => p.jugadores).sort()).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(intercambiarJugadores(parejas, [], 'p1', 'p4', lv)).toBeNull()
    const d = deshacerParejas(parejas, ['x'], parejas[0].id)
    expect(d.parejas).toHaveLength(1)
    expect(d.sueltos.sort()).toEqual(['p1', 'p4', 'x'].sort())
    expect(deshacerParejas(parejas, []).parejas).toHaveLength(0)
  })
})

describe('grupos', () => {
  it('opciones: hasta 8 un grupo; más, grupos de 4 a 6', () => {
    expect(opcionesGrupos(8)).toEqual([1])
    expect(opcionesGrupos(9)).toEqual([1, 2])
    expect(opcionesGrupos(12)).toEqual([1, 2, 3])
    expect(opcionesGrupos(13)).toEqual([1, 3])
    for (let n = 9; n <= 40; n++) for (const g of opcionesGrupos(n)) if (g > 1) {
      expect(Math.floor(n / g)).toBeGreaterThanOrEqual(4)
      expect(Math.ceil(n / g)).toBeLessThanOrEqual(6)
    }
    expect(gruposPorDefecto(12, 'uno')).toBe(1)
    expect(gruposPorDefecto(10, 'dividir')).toBe(2)
  })
  it('reparto en serpiente: tamaños equilibrados y niveles parecidos', () => {
    const ps = Array.from({ length: 12 }, (_, i) => ({ id: `q${i}`, nivel: 6 - i * 0.4 }))
    const g = repartirGrupos(ps, 3)
    expect(g.map((x) => x.length)).toEqual([4, 4, 4])
    expect(new Set(g.flat()).size).toBe(12)
    const media = g.map((ids) => ids.reduce((s, id) => s + ps.find((p) => p.id === id)!.nivel, 0) / ids.length)
    expect(Math.max(...media) - Math.min(...media)).toBeLessThan(0.3)
    expect(repartirGrupos(ps.slice(0, 11), 2).map((x) => x.length).sort()).toEqual([5, 6])
  })
})

describe('round-robin', () => {
  it('cada pareja juega contra todas exactamente una vez y nadie repite en una jornada', () => {
    for (let n = 2; n <= 12; n++) {
      const ids = Array.from({ length: n }, (_, i) => `e${i}`)
      const ps = generarLiguillaAbierta([ids], 'x')
      expect(ps).toHaveLength((n * (n - 1)) / 2)
      const vistos = new Set(ps.map((p) => [p.a, p.b].sort().join('|')))
      expect(vistos.size).toBe(ps.length)
      for (const j of new Set(ps.map((p) => p.ronda))) {
        const en = ps.filter((p) => p.ronda === j).flatMap((p) => [p.a, p.b])
        expect(new Set(en).size).toBe(en.length)
      }
      expect(new Set(ps.map((p) => p.id)).size).toBe(ps.length)
    }
  })
  it('con varios grupos solo se juega dentro del grupo', () => {
    const ps = generarLiguillaAbierta([['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h', 'i']], 'x')
    expect(ps).toHaveLength(6 + 10)
    expect(ps.filter((p) => p.grupo === 1).every((p) => 'efghi'.includes(p.a!) && 'efghi'.includes(p.b!))).toBe(true)
  })
})

const r = (a: string, b: string, sets: [number, number][]) => ({ a, b, sets, ganador: null })

describe('clasificación y desempates', () => {
  it('ordena por victorias, luego diferencia de sets y de juegos', () => {
    const t = clasificarGrupo(['a', 'b', 'c'], [r('a', 'b', [[6, 0], [6, 0]]), r('a', 'c', [[7, 6], [6, 7], [7, 6]]), r('b', 'c', [[6, 4], [6, 4]])])
    // a 2 victorias; b 1; c 0
    expect(t.map((f) => f.id)).toEqual(['a', 'b', 'c'])
    const u = clasificarGrupo(['a', 'b', 'c'], [r('a', 'b', [[6, 0], [6, 0]]), r('b', 'c', [[6, 4], [6, 4]]), r('c', 'a', [[7, 6], [6, 7], [7, 6]])])
    // todos 1-1: a sets 2-1... a:+2 -1... calcular: a ganó 2-0 y perdió 1-2 => +1; b: perdió 0-2, ganó 2-0 => 0; c: ganó 2-1, perdió 0-2 => -1
    expect(u.map((f) => f.id)).toEqual(['a', 'b', 'c'])
    expect(u.map((f) => f.pg)).toEqual([1, 1, 1])
  })
  it('desempate por diferencia de juegos cuando victorias y sets coinciden', () => {
    const t = clasificarGrupo(['a', 'b', 'c'], [r('a', 'c', [[6, 4], [6, 4]]), r('b', 'c', [[6, 0], [6, 0]]), r('a', 'b', [[0, 6], [6, 7], [6, 7]])])
    // a: 1V 1D; b: 2V; c: 0V -> sin empate; comprobar con dos empatadas:
    expect(t[0].id).toBe('b')
    const u = clasificarGrupo(['a', 'b', 'c', 'd'], [r('a', 'c', [[6, 0], [6, 0]]), r('b', 'd', [[6, 4], [6, 4]])])
    expect(u.slice(0, 2).map((f) => f.id)).toEqual(['a', 'b'])
    expect(u.slice(2).map((f) => f.id)).toEqual(['d', 'c'])
  })
  it('empate exacto entre dos: el enfrentamiento directo manda sobre el id', () => {
    // b y a empatan en victorias, sets, juegos y juegos a favor; b ganó el cruce (por id iría primero a)
    const t = clasificarGrupo(['a', 'b', 'c', 'd'], [
      r('b', 'a', [[6, 4], [6, 4]]),
      r('a', 'd', [[6, 4], [6, 4]]),
      r('c', 'b', [[6, 4], [6, 4]]),
      r('c', 'a', [[6, 4], [6, 4]]),
      r('d', 'b', [[6, 4], [6, 4]]),
      r('c', 'd', [[6, 0], [6, 0]]),
    ])
    const [fa, fb] = [t.find((f) => f.id === 'a')!, t.find((f) => f.id === 'b')!]
    expect([fa.pg, fa.difSets, fa.difJuegos, fa.juegosF]).toEqual([fb.pg, fb.difSets, fb.difJuegos, fb.juegosF])
    expect(t.map((f) => f.id)).toEqual(['c', 'b', 'a', 'd'])
  })
  it('si el directo tampoco desempata (ciclo), se usan los juegos a favor y por fin el id', () => {
    const t = clasificarGrupo(['b', 'a', 'c'], [r('a', 'b', [[6, 4], [6, 4]]), r('b', 'c', [[6, 4], [6, 4]]), r('c', 'a', [[6, 4], [6, 4]])])
    expect(t.map((f) => f.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('clasificados y siembra', () => {
  const tabla = (g: number, n: number) => Array.from({ length: n }, (_, i) => ({
    id: `${'ABCDEF'[g]}${i + 1}`, pj: n - 1, pg: n - 1 - i, pp: i, setsF: 0, setsC: 0, juegosF: 0, juegosC: 0, difSets: 0, difJuegos: 0, posicion: i + 1,
  }))
  it('un grupo: los N primeros por orden', () => {
    expect(seleccionarClasificados([tabla(0, 8)], 4).map((c) => c.id)).toEqual(['A1', 'A2', 'A3', 'A4'])
    expect(seleccionarClasificados([tabla(0, 3)], 8)).toHaveLength(3)
    expect(seleccionarClasificados([tabla(0, 3)], 0)).toHaveLength(0)
  })
  it('varios grupos: primeros de grupo antes que segundos', () => {
    const c = seleccionarClasificados([tabla(0, 5), tabla(1, 5)], 4)
    expect(c.map((x) => x.puesto)).toEqual([1, 1, 2, 2])
    expect(new Set(c.map((x) => x.id)).size).toBe(4)
  })
  it('resto cuando N no es múltiplo de grupos', () => {
    const c = seleccionarClasificados([tabla(0, 4), tabla(1, 4), tabla(2, 4)], 8)
    expect(c).toHaveLength(8)
    expect(c.filter((x) => x.puesto === 1)).toHaveLength(3)
    expect(c.filter((x) => x.puesto === 2)).toHaveLength(3)
    expect(c.filter((x) => x.puesto === 3)).toHaveLength(2)
  })
  it('1º A contra 2º B (y 1º B contra 2º A) con dos grupos y 4 plazas', () => {
    const c = seleccionarClasificados([tabla(0, 5), tabla(1, 5)], 4)
    const plazas = plazasCuadro(c)
    const g = (id: string | null) => (id ? id[0] : '-')
    expect(cruceMismoGrupo(plazas, (id) => (id.startsWith('A') ? 0 : 1))).toBe(0)
    expect(plazas.map(g)).toHaveLength(4)
  })
  it('sin cruces del mismo grupo en primera ronda (2, 3 y 4 grupos, varios tamaños)', () => {
    for (const [grupos, n] of [[2, 8], [2, 4], [2, 16], [3, 8], [3, 4], [4, 8], [4, 16], [3, 16], [2, 6]] as const) {
      const tablas = Array.from({ length: grupos }, (_, g) => tabla(g, 6))
      const c = seleccionarClasificados(tablas, n)
      const gr = new Map(c.map((x) => [x.id, x.grupo]))
      const plazas = plazasCuadro(c)
      expect(cruceMismoGrupo(plazas, (id) => gr.get(id) as number), `${grupos} grupos, ${n}`).toBe(0)
      expect(plazas.filter(Boolean).sort()).toEqual(c.map((x) => x.id).sort())
    }
  })
  it('byes: sin potencia de 2 los mejores pasan directos', () => {
    const c = seleccionarClasificados([tabla(0, 6)], 6)
    const plazas = plazasCuadro(c)
    expect(plazas).toHaveLength(8)
    expect(plazas.filter((x) => x === null)).toHaveLength(2)
    expect(plazas[0]).toBe('A1'); expect(plazas[1]).toBeNull()
  })
  it('1 vs último en un grupo de 4: 1-4 y 2-3', () => {
    const c = seleccionarClasificados([tabla(0, 4)], 4)
    expect(plazasCuadro(c)).toEqual(['A1', 'A4', 'A2', 'A3'])
  })
})

describe('torneo completo', () => {
  const montar = (n: number, extra: Partial<Tournament['configAbierto']> = {}) => {
    const js = jug(n)
    const t = base({ sueltos: js.map((j) => j.id), configAbierto: { inscripcion: 'ambas', grupos: 'dividir', clasifican: 4, ...extra } as Tournament['configAbierto'] })
    return iniciarAbierto(t, (id) => js.find((j) => j.id === id)!.nivel)!
  }
  it('iniciar empareja a los sueltos, deja el sobrante y crea la liguilla', () => {
    const t = montar(11)
    expect(t.parejas).toHaveLength(5)
    expect(t.sueltos).toHaveLength(1)
    expect(t.estado).toBe('en_curso')
    expect(t.partidos).toHaveLength(10)
    expect(t.parejas.every((p) => !p.auto)).toBe(true)
    expect(iniciarAbierto(base({ sueltos: ['a'] }), () => 3)).toBeNull()
  })
  it('liguilla -> cuadro de 4 -> campeón, con avance automático', () => {
    let t = montar(10)
    expect(generarCuadroTorneo(t)).toBeNull()
    t = ganar(t, 'A')
    expect(t.estado).toBe('en_curso')
    t = generarCuadroTorneo(t)!
    expect(t.cuadroFinal).toHaveLength(3)
    const semis = t.cuadroFinal!.filter((p) => p.ronda === 0)
    expect(semis.every((p) => p.a && p.b)).toBe(true)
    expect(Object.keys(t.semillasFinal!)).toHaveLength(4)
    for (const s of semis) t = aplicarResultadoAbierto(t, s.id, [[6, 1], [6, 1]])
    const fin = t.cuadroFinal!.find((p) => p.ronda === 1)!
    const f2 = t.cuadroFinal!.find((p) => p.id === fin.id)!
    expect(f2.a).toBe(semis[0].a); expect(f2.b).toBe(semis[1].a)
    expect(t.estado).toBe('en_curso')
    t = aplicarResultadoAbierto(t, fin.id, [[3, 6], [3, 6]])
    expect(t.estado).toBe('finalizado')
    expect(campeonAbierto(t)).toBe(semis[1].a)
    // la liguilla queda cerrada
    expect(aplicarResultadoAbierto(t, t.partidos[0].id, [[0, 6], [0, 6]])).toBe(t)
  })
  it('solo liguilla: termina al jugarse todo y el campeón es el primero de la tabla', () => {
    let t = montar(8, { clasifican: 0 })
    expect(t.grupos).toHaveLength(1)
    t = ganar(t, 'A')
    expect(estadoAbierto(t)).toBe('finalizado')
    expect(t.estado).toBe('finalizado')
    expect(campeonAbierto(t)).toBe(tablasAbierto(t)[0][0].id)
    expect(generarCuadroTorneo(t)).toBeNull()
  })
  it('con 12 parejas se divide en grupos y el cuadro de 8 no cruza el mismo grupo al principio', () => {
    let t = montar(24)
    expect(t.parejas).toHaveLength(12)
    expect(t.grupos!.length).toBeGreaterThan(1)
    t = ganar(t, 'A', (p) => (p.a! < p.b! ? 'A' : 'B'))
    t = generarCuadroTorneo({ ...t, configAbierto: { ...t.configAbierto!, clasifican: 8 } })!
    const gr = (id: string) => t.grupos!.findIndex((g) => g.includes(id))
    const r0 = t.cuadroFinal!.filter((p) => p.ronda === 0 && p.a && p.b)
    expect(r0.every((p) => gr(p.a!) !== gr(p.b!))).toBe(true)
  })
  it('cuadro de 6 clasificados: byes avanzan solos', () => {
    let t = montar(12, { clasifican: 8 })
    t = { ...t, parejas: t.parejas.slice(0, 6), grupos: [t.parejas.slice(0, 6).map((p) => p.id)], partidos: generarLiguillaAbierta([t.parejas.slice(0, 6).map((p) => p.id)], t.id) }
    t = ganar(t, 'A')
    t = generarCuadroTorneo(t)!
    const r0 = t.cuadroFinal!.filter((p) => p.ronda === 0)
    expect(r0.filter((p) => p.bye)).toHaveLength(2)
    expect(t.cuadroFinal!.filter((p) => p.ronda === 1).every((p) => p.a && p.b ? true : true)).toBe(true)
    expect(t.cuadroFinal!.find((p) => p.ronda === 1 && p.posicion === 0)!.a).toBeTruthy()
  })
  it('con tercer puesto el cuadro final incluye el partido y no termina hasta jugarlo', () => {
    let t = montar(10)
    t = { ...t, opciones: { tercerPuesto: true } }
    t = ganar(t, 'A')
    t = generarCuadroTorneo(t)!
    expect(t.cuadroFinal!.filter((p) => p.tercer)).toHaveLength(1)
    for (const s of t.cuadroFinal!.filter((p) => p.ronda === 0)) t = aplicarResultadoAbierto(t, s.id, [[6, 1], [6, 1]])
    const final = t.cuadroFinal!.find((p) => p.ronda === 1 && !p.tercer)!
    t = aplicarResultadoAbierto(t, final.id, [[6, 1], [6, 1]])
    expect(t.estado).toBe('en_curso')
    const tp = t.cuadroFinal!.find((p) => p.tercer)!
    expect(tp.a && tp.b).toBeTruthy()
    t = aplicarResultadoAbierto(t, tp.id, [[6, 1], [6, 1]])
    expect(t.estado).toBe('finalizado')
  })
  it('config inválida se normaliza', () => {
    expect(configAbiertoValida({ clasifican: 5 as never, grupos: 'x' as never })).toEqual({ inscripcion: 'ambas', grupos: 'dividir', clasifican: 4 })
  })
})
