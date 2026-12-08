import { describe, expect, it } from 'vitest'
import { generarSeed } from '../data/seed'
import type { AppState, Match } from '../data/types'
import {
  HORAS_CONFIRMACION, cuenta, esperandoRespuesta, estaVencido, estadoDe, estadoInicial, msParaVencer, necesitaConfirmacion, parejaRival, porConfirmar,
  puedeAnular, puedeConfirmar, puedeCorregir, puedeDisputar, textoPlazo,
} from './confirmacion'
import { estadisticasGlobales, estadisticasJugador, resultadosDeJugador } from './estadisticas'
import { competitivosDe, fiabilidadJugador } from './fiabilidad'
import { clubesDeJugador } from './ranking'
import { anular, confirmar, confirmarVencidos, corregir, disputar, sellarRegistro, simularRivalesDemo } from './transiciones'

const T0 = Date.parse('2026-12-08T10:00:00Z')
const H = 3600000

const jugador = (id: string, nivel: number, fiabilidad = 0) => ({
  id, nombre: id, avatar: { iniciales: id[0].toUpperCase(), color: '#fff' }, nivel, posicion: 'indiferente' as const, mano: 'diestro' as const,
  ciudad: 'Madrid', lat: 0, lng: 0, disponibilidad: '', franjas: [], fiabilidad, historialNivel: [{ fecha: 'x', nivel }],
})
const base = (): AppState => ({
  version: 6, players: [jugador('a', 4), jugador('b', 3), jugador('c', 4), jugador('d', 5), jugador('z', 3)],
  matches: [], abiertos: [], torneos: [], ligas: [], papelera: [], hitos: {}, onboarding: {},
})
const partido = (patch: Partial<Match> = {}): Match => ({
  id: 'm1', fecha: new Date(T0).toISOString(), parejaA: ['a', 'b'], parejaB: ['c', 'd'], sets: [[6, 4], [6, 3]], ganador: 'A', estado: 'finalizado', ...patch,
})
/** Registra un partido competitivo con `a` como registrador (queda pendiente). */
const registrado = (patch: Partial<Match> = {}, s = base(), reg = 'a'): { s: AppState; m: Match } => {
  const m = sellarRegistro(partido(patch), reg, T0)
  return { s: { ...s, matches: [...s.matches, m] }, m }
}
const niveles = (s: AppState) => Object.fromEntries(s.players.map((p) => [p.id, p.nivel]))

describe('máquina de estados', () => {
  it('un competitivo con ganador queda pendiente; amistoso, sin ganador, simulado y no participante quedan confirmados', () => {
    expect(sellarRegistro(partido(), 'a', T0).confirmacion).toBe('pendiente')
    expect(sellarRegistro(partido({ tipo: 'amistoso' }), 'a', T0).confirmacion).toBe('confirmado')
    expect(sellarRegistro(partido({ ganador: null }), 'a', T0).confirmacion).toBe('confirmado')
    expect(sellarRegistro(partido({ directo: { puntoOro: false, puntos: [], simulado: true } }), 'a', T0).confirmacion).toBe('confirmado')
    expect(estadoInicial(partido(), 'z')).toBe('confirmado') // quien registra no juega: no hay rival que confirme
    expect(necesitaConfirmacion(partido({ estado: 'en_directo' }))).toBe(false)
  })
  it('sin estado (datos antiguos) = confirmado', () => {
    expect(estadoDe(partido())).toBe('confirmado')
    expect(cuenta(partido())).toBe(true)
  })
  it('registrar no cambia el nivel; confirmar lo aplica una sola vez y deja el partido confirmado', () => {
    const { s, m } = registrado()
    expect(niveles(s)).toEqual(niveles(base()))
    const c = confirmar(s, m.id, 'c', T0 + H)
    const cm = c.matches[0]
    expect(cm.confirmacion).toBe('confirmado')
    expect(cm.confirmadoPor).toBe('c')
    expect(cm.confirmadoEn).toBeTruthy()
    expect(niveles(c)).not.toEqual(niveles(s))
    expect(c.players.find((p) => p.id === 'a')!.nivel).toBeGreaterThan(4)
    expect(c.players.find((p) => p.id === 'c')!.nivel).toBeLessThan(4)
    expect(Object.keys(cm.cambioNivel!).sort()).toEqual(['a', 'b', 'c', 'd'])
    // repetir (o que confirme el otro rival) no vuelve a aplicar nada
    expect(confirmar(c, m.id, 'c', T0 + 2 * H)).toBe(c)
    expect(confirmar(c, m.id, 'd', T0 + 2 * H)).toBe(c)
  })
  it('la fiabilidad de los 4 sube al confirmar (el propio partido cuenta)', () => {
    const { s, m } = registrado()
    expect(fiabilidadJugador('a', s.matches)).toBe(0)
    const c = confirmar(s, m.id, 'd', T0 + H)
    expect(fiabilidadJugador('a', c.matches)).toBeGreaterThan(0)
    expect(c.players.find((p) => p.id === 'a')!.fiabilidad).toBe(fiabilidadJugador('a', c.matches))
  })
  it('disputar: sin cambio de nivel; guarda motivo (máx. 140) y quien disputa', () => {
    const { s, m } = registrado()
    const d = disputar(s, m.id, 'd', '  ' + 'x'.repeat(200))
    expect(d.matches[0].confirmacion).toBe('disputado')
    expect(d.matches[0].disputadoPor).toBe('d')
    expect(d.matches[0].disputaMotivo).toHaveLength(140)
    expect(niveles(d)).toEqual(niveles(s))
    expect(disputar(s, m.id, 'c').matches[0].disputaMotivo).toBeUndefined()
    // ya en disputa: no se puede disputar otra vez
    expect(disputar(d, m.id, 'c')).toBe(d)
  })
  it('disputar -> corregir -> confirmar: vuelve a pendiente con versión 2 y plazo nuevo, y luego aplica el resultado corregido', () => {
    const { s, m } = registrado()
    const d = disputar(s, m.id, 'c', 'no fue así')
    const k = corregir(d, m.id, 'a', [[4, 6], [3, 6]], 'B', T0 + 10 * H)
    const km = k.matches[0]
    expect(km.confirmacion).toBe('pendiente')
    expect(km.versionResultado).toBe(2)
    expect(km.ganador).toBe('B')
    expect(km.disputaMotivo).toBeUndefined()
    expect(km.disputadoPor).toBeUndefined()
    expect(Date.parse(km.pendienteDesde!)).toBe(T0 + 10 * H)
    const c = confirmar(k, m.id, 'c', T0 + 11 * H)
    expect(c.players.find((p) => p.id === 'c')!.nivel).toBeGreaterThan(4) // ahora ganan c y d
    expect(c.players.find((p) => p.id === 'a')!.nivel).toBeLessThan(4)
  })
  it('un rival puede confirmar un resultado que él mismo había disputado', () => {
    const { s, m } = registrado()
    const d = disputar(s, m.id, 'c')
    expect(puedeConfirmar(d.matches[0], 'c')).toBe(true)
    expect(confirmar(d, m.id, 'c', T0 + H).matches[0].confirmacion).toBe('confirmado')
  })
  it('anular: solo quien registró y mientras no esté confirmado; no cambia niveles', () => {
    const { s, m } = registrado()
    expect(anular(s, m.id, 'c')).toBe(s)
    const a = anular(s, m.id, 'a')
    expect(a.matches[0].confirmacion).toBe('anulado')
    expect(niveles(a)).toEqual(niveles(s))
    expect(confirmar(a, m.id, 'c', T0 + H)).toBe(a) // un anulado no se confirma
    const c = confirmar(s, m.id, 'c', T0 + H)
    expect(anular(c, m.id, 'a')).toBe(c)
    expect(corregir(c, m.id, 'a', [[6, 0]], 'A')).toBe(c)
  })
})

describe('quién puede hacer qué', () => {
  const { m } = registrado()
  it('confirman/disputan los de la pareja rival de quien registró', () => {
    expect(parejaRival(m)).toEqual(['c', 'd'])
    for (const id of ['c', 'd']) { expect(puedeConfirmar(m, id)).toBe(true); expect(puedeDisputar(m, id)).toBe(true) }
  })
  it('no pueden: quien registró, su compañero, un ajeno', () => {
    for (const id of ['a', 'b', 'z']) { expect(puedeConfirmar(m, id)).toBe(false); expect(puedeDisputar(m, id)).toBe(false) }
  })
  it('si registra un jugador de la pareja B, confirma la A', () => {
    const r = registrado({}, base(), 'd').m
    expect(parejaRival(r)).toEqual(['a', 'b'])
    expect(puedeConfirmar(r, 'a')).toBe(true)
    expect(puedeConfirmar(r, 'c')).toBe(false)
  })
  it('corrigen y anulan solo quien registró (no su compañero)', () => {
    expect(puedeCorregir(m, 'a') && puedeAnular(m, 'a')).toBe(true)
    expect(puedeCorregir(m, 'b') || puedeAnular(m, 'b') || puedeCorregir(m, 'c')).toBe(false)
  })
  it('sin registrador conocido nadie confirma', () => {
    const sin = { ...m, registradoPor: undefined }
    expect(parejaRival(sin)).toBeNull()
    expect(puedeConfirmar(sin, 'c')).toBe(false)
  })
  it('las listas de Inicio: porConfirmar (te toca) y esperandoRespuesta (los tuyos)', () => {
    const { s } = registrado()
    expect(porConfirmar(s.matches, 'c').map((x) => x.id)).toEqual(['m1'])
    expect(porConfirmar(s.matches, 'a')).toEqual([])
    expect(esperandoRespuesta(s.matches, 'a').map((x) => x.id)).toEqual(['m1'])
    expect(esperandoRespuesta(s.matches, 'c')).toEqual([])
    const d = disputar(s, 'm1', 'c')
    expect(porConfirmar(d.matches, 'c')).toEqual([]) // ya respondió
    expect(esperandoRespuesta(d.matches, 'a')).toHaveLength(1) // le toca corregir o anular
  })
})

describe('vencimiento a las 72 h', () => {
  it('el plazo son 72 h desde que queda pendiente', () => {
    expect(HORAS_CONFIRMACION).toBe(72)
    const { m } = registrado()
    expect(msParaVencer(m, T0)).toBe(72 * H)
    expect(estaVencido(m, T0 + 71 * H)).toBe(false)
    expect(estaVencido(m, T0 + 72 * H)).toBe(true)
    expect(textoPlazo(m, T0 + 30 * H)).toBe('42 h')
    expect(textoPlazo(m, T0 + 71.9 * H)).toBe('menos de 1 h')
  })
  it('confirmarVencidos confirma solo los pendientes vencidos en los que participa quien llama, sin confirmador', () => {
    const r1 = registrado({ id: 'v1' })
    const r2 = registrado({ id: 'v2', fecha: new Date(T0 + 60 * H).toISOString() }, r1.s)
    const r3 = registrado({ id: 'v3', parejaA: ['z', 'b'] }, r2.s, 'z') // ajeno a 'c'... juega z,b vs c,d: sí juega c
    const s = { ...r3.s, matches: r3.s.matches.map((x) => (x.id === 'v2' ? { ...x, pendienteDesde: new Date(T0 + 60 * H).toISOString() } : x)) }
    const { estado, n } = confirmarVencidos(s, 'c', T0 + 80 * H) // v1 y v3 vencidos; v2 lleva 20 h
    expect(n).toBe(2)
    const por = (id: string) => estado.matches.find((x) => x.id === id)!
    expect(por('v1').confirmacion).toBe('confirmado')
    expect(por('v1').confirmadoPor).toBeUndefined()
    expect(por('v3').confirmacion).toBe('confirmado')
    expect(por('v2').confirmacion).toBe('pendiente')
    expect(confirmarVencidos(estado, 'c', T0 + 80 * H).n).toBe(0) // repetir no hace nada
    expect(confirmarVencidos(s, 'x-ajeno', T0 + 80 * H).n).toBe(0)
  })
  it('con varios pendientes del mismo jugador, cada confirmación usa su nivel actual en ese momento (del más antiguo al más nuevo)', () => {
    const r1 = registrado({ id: 'v1' })
    const r2 = registrado({ id: 'v2' }, r1.s)
    const s = { ...r2.s, matches: r2.s.matches.map((x) => (x.id === 'v2' ? { ...x, pendienteDesde: new Date(T0 + H).toISOString() } : x)) }
    const { estado } = confirmarVencidos(s, 'c', T0 + 100 * H)
    const c1 = estado.matches.find((x) => x.id === 'v1')!.cambioNivel!.a
    const c2 = estado.matches.find((x) => x.id === 'v2')!.cambioNivel!.a
    expect(c1).toBeGreaterThan(c2) // el segundo se calcula con el nivel ya subido y más fiabilidad: sube menos
    // el resultado final equivale a confirmar uno tras otro a mano
    const manual = confirmar(confirmar(s, 'v1', 'c', 1), 'v2', 'c', 2)
    expect(niveles(estado)).toEqual(niveles(manual))
  })
  it('la simulación demo: la pareja rival demo confirma a los 5 s salvo que el rival sea el usuario', () => {
    const { s } = registrado()
    expect(simularRivalesDemo(s, 'a', T0 + 4000)).toBe(s)
    expect(simularRivalesDemo(s, 'a', T0 + 5000).matches[0].confirmacion).toBe('confirmado')
    expect(simularRivalesDemo(s, 'c', T0 + 60 * H)).toBe(s) // a 'c' le toca confirmar
    expect(simularRivalesDemo(s, '', T0 + 60 * H)).toBe(s) // sin sesión no se simula nada
  })
})

describe('niveles, rankings y estadísticas solo cuentan confirmados', () => {
  it('un pendiente/disputado/anulado no cuenta como competitivo ni como partido jugado', () => {
    const { s, m } = registrado()
    for (const est of [s, disputar(s, m.id, 'c'), anular(s, m.id, 'a')]) {
      expect(competitivosDe('a', est.matches)).toHaveLength(0)
      expect(resultadosDeJugador('a', est.matches)).toHaveLength(0)
      expect(estadisticasJugador(est.players[0], est.matches).partidos).toBe(0)
      expect(estadisticasGlobales(est.players, est.matches).totalPartidos).toBe(0)
      expect(clubesDeJugador('a', est.matches.map((x) => ({ ...x, club: 'C' })), 1)).toEqual([])
      // …pero el historial puede mostrarlos con su chip
      expect(resultadosDeJugador('a', est.matches, true)).toHaveLength(1)
    }
    const c = confirmar(s, m.id, 'c', T0 + H)
    expect(competitivosDe('a', c.matches)).toHaveLength(1)
    expect(estadisticasJugador(c.players[0], c.matches).partidos).toBe(1)
    expect(estadisticasGlobales(c.players, c.matches).totalPartidos).toBe(1)
  })
  it('los amistosos cuentan en estadísticas (nacen confirmados) pero no en nivel/fiabilidad', () => {
    const s = { ...base(), matches: [sellarRegistro(partido({ tipo: 'amistoso' }), 'a', T0)] }
    expect(estadisticasJugador(s.players[0], s.matches).partidos).toBe(1)
    expect(competitivosDe('a', s.matches)).toHaveLength(0)
  })
  it('en la demo, los dos pendientes no cuentan hasta confirmarlos', () => {
    const s = generarSeed(T0)
    const me = s.players.find((p) => p.id === 'me')!
    const antes = estadisticasJugador(me, s.matches).partidos
    expect(porConfirmar(s.matches, 'me')).toHaveLength(2)
    const c = confirmar(s, 'mp1', 'me', T0)
    expect(estadisticasJugador(c.players.find((p) => p.id === 'me')!, c.matches).partidos).toBe(antes + 1)
    expect(c.players.find((p) => p.id === 'me')!.nivel).not.toBe(me.nivel)
  })
})
