import { describe, expect, it } from 'vitest'
import type { Match, Tournament } from './types'
import type { Pena } from '../lib/penas'
import {
  estadoLogro, estadoLogros, fechaConseguido, LOGROS, logroPorId, medallasConseguidas, mejorRachaSemanas, mejorRachaVictorias,
  mejoresDeGuardados, mejoresMedallas, textoProgreso, type DatosLogros,
} from './logros'

const ids = (a: string) => a
let n = 0
const partido = (fecha: string, gana: boolean, sets: [number, number][] = [[6, 3], [6, 3]], extra: Partial<Match> = {}): Match => {
  const s = sets.map(([a, b]): [number, number] => (gana ? [a, b] : [b, a]))
  return { id: `m${++n}`, fecha, parejaA: ['yo', 'c1'], parejaB: ['r1', 'r2'], sets: s, ganador: gana ? 'A' : 'B', estado: 'finalizado', ...extra }
}
const datos = (extra: Partial<DatosLogros> = {}): DatosLogros => ({ yo: 'yo', nivel: 3, matches: [], torneos: [], retos: [], penas: [], amigos: [], ...extra })
const valor = (id: string, d: DatosLogros) => estadoLogro(logroPorId(id)!, d).valor
const dia = (i: number, h = 12) => `2030-03-${String(i).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`

describe('catálogo', () => {
  it('tiene entre 20 y 30 logros con ids únicos y metas crecientes', () => {
    expect(LOGROS.length).toBeGreaterThanOrEqual(20)
    expect(LOGROS.length).toBeLessThanOrEqual(30)
    expect(new Set(LOGROS.map((l) => l.id)).size).toBe(LOGROS.length)
    for (const l of LOGROS) {
      expect(l.niveles.length).toBeGreaterThan(0)
      const metas = l.niveles.map((x) => x.meta)
      expect([...metas].sort((a, b) => a - b)).toEqual(metas)
      expect(l.descripcion(metas[0]).length).toBeGreaterThan(5)
    }
  })
  it('sin datos no hay ningún logro (salvo ninguno)', () => {
    const e = estadoLogros(datos({ nivel: 0 }))
    expect(medallasConseguidas(e)).toHaveLength(0)
    expect(e.every((x) => x.fraccion === 0)).toBe(true)
  })
})

describe('progreso de cada logro', () => {
  it('partidos: solo cuentan los confirmados', () => {
    const ms = [partido(dia(1), true), partido(dia(2), false), partido(dia(3), true, undefined, { confirmacion: 'pendiente', registradoPor: 'r1' }), partido(dia(4), true, undefined, { estado: 'en_curso' as never })]
    expect(valor('primer_partido', datos({ matches: ms }))).toBe(1)
    expect(valor('partidos', datos({ matches: ms }))).toBe(2)
  })
  it('un partido pendiente de confirmar no desbloquea nada', () => {
    const ms = [partido(dia(1), true, undefined, { confirmacion: 'pendiente', registradoPor: 'r1' })]
    expect(valor('primer_partido', datos({ matches: ms }))).toBe(0)
  })
  it('racha de victorias', () => {
    expect(mejorRachaVictorias([true, true, false, true, true, true, false])).toBe(3)
    expect(mejorRachaVictorias([])).toBe(0)
    const ms = [true, true, true, false, true].map((g, i) => partido(dia(i + 1), g))
    const e = estadoLogro(logroPorId('racha')!, datos({ matches: ms }))
    expect(e.valor).toBe(3)
    expect(e.mejor).toBe('bronce')
  })
  it('remontada: ganar tras perder el primer set', () => {
    const rem = partido(dia(1), true, [[4, 6], [6, 3], [6, 3]])
    rem.sets = [[4, 6], [6, 3], [6, 3]]
    const normal = partido(dia(2), true)
    const derrota = partido(dia(3), false, [[4, 6], [6, 3], [6, 3]])
    derrota.sets = [[4, 6], [6, 3], [3, 6]]
    expect(valor('remontada', datos({ matches: [rem, normal, derrota] }))).toBe(1)
  })
  it('rosco: ganar un set 6-0', () => {
    const r = partido(dia(1), true)
    r.sets = [[6, 0], [6, 4]]
    expect(valor('rosco', datos({ matches: [r, partido(dia(2), true)] }))).toBe(1)
  })
  it('tres sets: solo victorias a tres sets', () => {
    const ganado = partido(dia(1), true)
    ganado.sets = [[6, 3], [3, 6], [6, 3]]
    const perdido = partido(dia(2), false)
    perdido.sets = [[6, 3], [3, 6], [3, 6]]
    expect(valor('tres_sets', datos({ matches: [ganado, perdido] }))).toBe(1)
  })
  it('madrugador y noctámbulo usan la hora de Madrid', () => {
    const ms = [partido('2030-01-10T06:00:00.000Z', true), partido('2030-01-11T22:30:00.000Z', true), partido('2030-01-12T12:00:00.000Z', true)]
    expect(valor('madrugador', datos({ matches: ms }))).toBe(1)
    expect(valor('noctambulo', datos({ matches: ms }))).toBe(1)
  })
  it('semanas seguidas', () => {
    expect(mejorRachaSemanas(['2030-03-04T10:00:00Z', '2030-03-05T10:00:00Z', '2030-03-12T10:00:00Z', '2030-03-19T10:00:00Z', '2030-04-09T10:00:00Z'])).toBe(3)
    expect(mejorRachaSemanas([])).toBe(0)
  })
  it('compañeros y rivales distintos', () => {
    const a = partido(dia(1), true)
    const b = partido(dia(2), true)
    b.parejaA = ['yo', 'c2']
    b.parejaB = ['r3', 'r1']
    const d = datos({ matches: [a, b] })
    expect(valor('companeros', d)).toBe(2)
    expect(valor('rivales', d)).toBe(3)
  })
  it('amigos', () => {
    expect(valor('amigos', datos({ amigos: ['a', 'b', 'c', 'd', 'e'] }))).toBe(5)
    expect(estadoLogro(logroPorId('amigos')!, datos({ amigos: ['a', 'b', 'c', 'd', 'e'] })).mejor).toBe('plata')
  })
  it('nivel y subida de nivel', () => {
    expect(estadoLogro(logroPorId('nivel')!, datos({ nivel: 4.5 })).mejor).toBe('bronce')
    const ms = [partido(dia(1), true, undefined, { cambioNivel: { yo: 0.3 } }), partido(dia(2), true, undefined, { cambioNivel: { yo: 0.4 } }), partido(dia(3), false, undefined, { cambioNivel: { yo: -0.1 } })]
    expect(valor('sube_nivel', datos({ matches: ms }))).toBe(0.6)
    expect(estadoLogro(logroPorId('sube_nivel')!, datos({ matches: ms })).mejor).toBe('bronce')
  })
  it('peñas: fundador y peña grande', () => {
    const miembros = (k: number) => Array.from({ length: k }, (_, i) => ({ id: i === 0 ? 'yo' : `u${i}` }))
    const pena = { id: 'p', nombre: 'P', creador: 'yo', miembros: miembros(8) } as unknown as Pena
    const d = datos({ penas: [pena] })
    expect(valor('crear_pena', d)).toBe(1)
    expect(valor('pena_grande', d)).toBe(1)
    const chica = { id: 'q', nombre: 'Q', creador: 'otro', miembros: miembros(4) } as unknown as Pena
    expect(valor('pena_grande', datos({ penas: [chica] }))).toBe(0.5)
    expect(valor('crear_pena', datos({ penas: [chica] }))).toBe(0)
  })
  it('torneos jugados y organizados', () => {
    const t = (extra: Partial<Tournament>) => ({ id: 't', estado: 'finalizado', creador: 'otro', sueltos: [], parejas: [{ jugadores: ['yo', 'c1'] }], ...extra }) as unknown as Tournament
    const d = datos({ torneos: [t({}), t({ estado: 'en_curso' as never }), t({ creador: 'yo', parejas: [] })] })
    expect(valor('primer_torneo', d)).toBe(1)
    expect(valor('organizador', d)).toBe(1)
  })
  it('directo y grabación vienen de los hitos y no los valida el servidor', () => {
    expect(valor('directo', datos({ hitos: { emitido: true } as never }))).toBe(1)
    expect(valor('grabacion', datos())).toBe(0)
    expect(logroPorId('directo')!.servidor).toBe(false)
    expect(logroPorId('campeon')!.servidor).toBe(false)
    expect(logroPorId('partidos')!.servidor).toBe(true)
  })
})

describe('niveles, textos y medallas', () => {
  it('bronce, plata y oro según el valor', () => {
    const def = logroPorId('partidos')!
    const con = (k: number) => estadoLogro(def, datos({ matches: Array.from({ length: k }, (_, i) => partido(dia(1 + (i % 28)), true)) }))
    expect(con(9).mejor).toBeNull()
    expect(con(10).mejor).toBe('bronce')
    expect(con(50).conseguidos).toEqual(['bronce', 'plata'])
    expect(con(100).mejor).toBe('oro')
    expect(con(100).siguiente).toBeNull()
    expect(con(100).fraccion).toBe(1)
  })
  it('texto de progreso «7/10 partidos»', () => {
    const ms = Array.from({ length: 7 }, (_, i) => partido(dia(i + 1), true))
    const e = estadoLogro(logroPorId('partidos')!, datos({ matches: ms }))
    expect(textoProgreso(e)).toBe('7/10 partidos')
    expect(e.fraccion).toBeCloseTo(0.7)
  })
  it('las mejores medallas se ordenan por nivel y se recortan', () => {
    const ms = Array.from({ length: 10 }, (_, i) => partido(dia(i + 1), true))
    const top = mejoresMedallas(estadoLogros(datos({ matches: ms, amigos: Array.from({ length: 5 }, (_, i) => ids(`a${i}`)) })), 3)
    expect(top).toHaveLength(3)
    expect(top[0].nivel).toBe('oro')
  })
  it('mejores de lo guardado ignora ids desconocidos y se queda con el mayor nivel', () => {
    const r = mejoresDeGuardados([{ logro: 'partidos', nivel: 'bronce' }, { logro: 'partidos', nivel: 'plata' }, { logro: 'inventado', nivel: 'oro' }])
    expect(r).toHaveLength(1)
    expect(r[0].nivel).toBe('plata')
  })
  it('fecha conseguida: la del partido en que se alcanzó la meta', () => {
    const ms = Array.from({ length: 12 }, (_, i) => partido(dia(i + 1), true))
    const def = logroPorId('partidos')!
    expect(fechaConseguido(def, 10, datos({ matches: ms }))).toBe(dia(10))
    expect(fechaConseguido(def, 50, datos({ matches: ms }))).toBeNull()
    expect(fechaConseguido(logroPorId('amigos')!, 1, datos({ amigos: ['a'] }))).toBeNull()
  })
})

describe('logros de clubes', () => {
  const clubs = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, nombre: `Club ${id}`, direccion: 'x', municipio: 'x', lat: 40, lng: -3, pistas: 2, tipo: 'mixto' as const, servicios: [], creadoPor: null, verificado: true }))
  it('Trotamundos: 5 clubes distintos con partidos confirmados', () => {
    const ms = clubs.slice(0, 4).map((c, i) => partido(dia(i + 1), true, undefined, { clubId: c.id }))
    expect(valor('trotamundos', datos({ matches: ms, clubes: clubs }))).toBe(4)
    expect(estadoLogro(logroPorId('trotamundos')!, datos({ matches: ms, clubes: clubs })).conseguidos).toEqual([])
    const ms5 = [...ms, partido(dia(6), true, undefined, { clubId: 'e' }), partido(dia(7), true, undefined, { clubId: 'f', confirmacion: 'pendiente', registradoPor: 'r1' })]
    const e = estadoLogro(logroPorId('trotamundos')!, datos({ matches: ms5, clubes: clubs }))
    expect(e.valor).toBe(5)
    expect(e.conseguidos).toEqual(['unico'])
  })
  it('De la casa: 20 partidos en el mismo club', () => {
    const mk = (n: number, clubId: string) => Array.from({ length: n }, (_, i) => partido(`2030-04-${String(i + 1).padStart(2, '0')}T12:00:00.000Z`, true, undefined, { clubId }))
    expect(valor('de_la_casa', datos({ matches: [...mk(19, 'a'), ...mk(10, 'b')], clubes: clubs }))).toBe(19)
    const e = estadoLogro(logroPorId('de_la_casa')!, datos({ matches: [...mk(20, 'a'), ...mk(3, 'b')], clubes: clubs }))
    expect(e.conseguidos).toEqual(['unico'])
  })
  it('sin catálogo de clubes valen 0 y no rompen nada', () => {
    const ms = [partido(dia(1), true, undefined, { club: 'Club a' })]
    expect(valor('trotamundos', datos({ matches: ms }))).toBe(0)
    expect(valor('de_la_casa', datos({ matches: ms }))).toBe(0)
  })
})
