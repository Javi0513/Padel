import { describe, expect, it } from 'vitest'
import { migrarEstado } from './migracion'
import { generarSeed } from './seed'
import { VERSION_ESQUEMA } from './types'

const AHORA = Date.parse('2026-12-04T12:00:00Z')

describe('migración del store', () => {
  it('un estado v1 (sin version/papelera/hitos) conserva todos sus datos', () => {
    const { version: _v, papelera: _p, hitos: _h, onboarding: _o, ...v1 } = generarSeed(AHORA)
    const m = migrarEstado(JSON.parse(JSON.stringify(v1)), AHORA)!
    expect(m.version).toBe(VERSION_ESQUEMA)
    expect(m.players).toEqual(v1.players)
    expect(m.matches).toEqual(v1.matches)
    expect(m.abiertos).toEqual(v1.abiertos)
    expect(m.torneos).toEqual(v1.torneos)
    expect(m.ligas).toEqual(v1.ligas)
    expect(m.papelera).toEqual([])
    expect(m.hitos.me?.ubicacion).toBe(true)
  })
  it('es idempotente con un estado actual', () => {
    const s = generarSeed(AHORA)
    expect(migrarEstado(s, AHORA)).toEqual(s)
  })
  it('purga la papelera caducada al cargar', () => {
    const s = generarSeed(AHORA)
    const m = s.matches[0]
    const viejo = { id: `partido:${m.id}`, tipo: 'partido' as const, dato: m, por: 'me', eliminadoEn: new Date(AHORA - 25 * 3600000).toISOString() }
    const nuevo = { ...viejo, id: 'partido:otro', eliminadoEn: new Date(AHORA - 3600000).toISOString() }
    expect(migrarEstado({ ...s, papelera: [viejo, nuevo] }, AHORA)!.papelera.map((e) => e.id)).toEqual(['partido:otro'])
  })
  it('v3 -> v4: conserva los torneos y completa los ajustes de los formatos sociales', () => {
    const s = generarSeed(AHORA)
    const v3 = JSON.parse(JSON.stringify({ ...s, version: 3 }))
    v3.torneos.push({ id: 'x', nombre: 'Social', formato: 'americano', fecha: '', club: '', nivelMin: 1, nivelMax: 7, estado: 'inscripcion', parejas: [], sueltos: ['me'], partidos: [] })
    v3.torneos.push({ id: 'y', nombre: 'Raro', formato: 'desconocido', fecha: '', club: '', nivelMin: 1, nivelMax: 7, estado: 'inscripcion', parejas: [], sueltos: [], partidos: [] })
    const m = migrarEstado(v3, AHORA)!
    expect(m.version).toBe(VERSION_ESQUEMA)
    expect(m.torneos.slice(0, s.torneos.length)).toEqual(s.torneos)
    const x = m.torneos.find((t) => t.id === 'x')!
    expect(x.configSocial).toMatchObject({ pistas: 2, puntos: 24 })
    expect(x.rondasSociales).toEqual([])
    expect(m.torneos.find((t) => t.id === 'y')!.formato).toBe('liguilla')
    expect(migrarEstado(m, AHORA)).toEqual(m)
  })
  it('v4 -> v5: conserva los torneos y completa los ajustes de los formatos con grupos', () => {
    const s = generarSeed(AHORA)
    const v4 = JSON.parse(JSON.stringify({ ...s, version: 4 }))
    v4.torneos.push({ id: 'g', nombre: 'Grupos', formato: 'grupos', fecha: '', club: '', nivelMin: 3, nivelMax: 5, estado: 'inscripcion', parejas: [], sueltos: [], partidos: [], configAbierto: { clasifican: 99 } })
    const m = migrarEstado(v4, AHORA)!
    expect(m.version).toBe(VERSION_ESQUEMA)
    expect(m.torneos.slice(0, s.torneos.length)).toEqual(s.torneos)
    expect(m.torneos.find((t) => t.id === 'g')!.configAbierto).toEqual({ inscripcion: 'ambas', grupos: 'dividir', clasifican: 4 })
    expect(m.torneos.find((t) => t.formato === 'abierto')!.cuadroFinal?.length).toBeGreaterThan(0)
  })
  it('rechaza contenido irreconocible', () => {
    for (const x of [null, 3, 'x', {}, { players: [] }]) expect(migrarEstado(x)).toBeNull()
  })
  it('v5 -> v6: los partidos finalizados sin confirmación pasan a «confirmado» y conservan su cambio de nivel', () => {
    const s = generarSeed(AHORA)
    const viejo = JSON.parse(JSON.stringify(s)) as typeof s
    for (const m of viejo.matches) { delete m.confirmacion; delete m.registradoPor; delete m.pendienteDesde; delete m.versionResultado }
    viejo.matches[0].cambioNivel = { me: 0.05 }
    const m = migrarEstado(viejo, AHORA)!
    expect(m.version).toBe(VERSION_ESQUEMA)
    expect(m.matches.filter((x) => x.estado === 'finalizado').every((x) => x.confirmacion === 'confirmado')).toBe(true)
    expect(m.matches.filter((x) => x.estado !== 'finalizado').every((x) => x.confirmacion === undefined)).toBe(true)
    expect(m.matches[0].cambioNivel).toEqual({ me: 0.05 })
    expect(m.players.map((p) => p.nivel)).toEqual(viejo.players.map((p) => p.nivel))
  })
  it('respeta un estado de confirmación ya guardado', () => {
    const s = generarSeed(AHORA)
    const m = migrarEstado(JSON.parse(JSON.stringify(s)), AHORA)!
    expect(m.matches.find((x) => x.id === 'mp1')?.confirmacion).toBe('pendiente')
  })

  it('v9: la demo vincula por nombre los partidos, abiertos y torneos existentes a los clubes de ejemplo', () => {
    const s = generarSeed(AHORA)
    const viejo = JSON.parse(JSON.stringify({ ...s, version: 8 }))
    for (const lista of [viejo.matches, viejo.abiertos, viejo.torneos]) for (const x of lista) delete x.clubId
    viejo.abiertos[0].club = '  PADEL getafe CENTER '
    viejo.abiertos[1].club = 'Club que no está en el catálogo'
    const m = migrarEstado(viejo, AHORA)!
    expect(m.version).toBe(VERSION_ESQUEMA)
    expect(m.abiertos[0].clubId).toBe('club-4')
    expect(m.abiertos[1].clubId).toBeUndefined()
    expect(m.abiertos[1].club).toBe('Club que no está en el catálogo')
    expect(m.matches.every((x) => !x.club || x.clubId)).toBe(true)
    expect(m.torneos.find((t) => t.id === 't1')?.clubId).toBe('club-1')
    expect(m.matches.find((x) => x.club === 'Madrid Padel Indoor')?.clubId).toBe('club-2')
  })
  it('el seed actual ya trae los vínculos y no se pierde ningún dato', () => {
    const s = generarSeed(AHORA)
    expect(s.abiertos.every((o) => o.clubId)).toBe(true)
    expect(s.torneos.every((t) => t.clubId)).toBe(true)
    expect(migrarEstado(JSON.parse(JSON.stringify(s)), AHORA)).toEqual(s)
  })
})
