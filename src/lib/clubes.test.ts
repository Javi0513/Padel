import { describe, expect, it } from 'vitest'
import type { Match, OpenMatch } from '../data/types'
import {
  abiertosDelClub, buscarClubes, clubesDistintosDe, clubesPorDistancia, clubIdDe, contarAbiertosPorClub, dominioWeb, duplicadosCercanos, enlaceTelefono, enlacesComoLlegar,
  enlaceWeb, esDuplicadoExacto, FILTROS_CLUBES_INICIALES, filtrarClubes, inicialesClub, limpiarDatosClub, maxPartidosEnUnClub, nombresParecidos, normalizarClub,
  partidosDelClub, partidosEsteMes, puedeEditarClub, rankingDelClub, resolverClubPorNombre, traducirErrorClub, validarClub, type Club,
} from './clubes'

const club = (id: string, nombre: string, lat: number, lng: number, extra: Partial<Club> = {}): Club => ({
  id, nombre, direccion: 'Calle 1', municipio: 'Madrid', lat, lng, pistas: 4, tipo: 'mixto', servicios: [], creadoPor: null, verificado: true, ...extra,
})
const A = club('a', 'Club Pádel Chamartín', 40.46, -3.68)
const B = club('b', 'Madrid Padel Indoor', 40.4, -3.72, { tipo: 'indoor', municipio: 'Madrid' })
const C = club('c', 'Real Club Somosaguas', 40.43, -3.8, { tipo: 'outdoor', municipio: 'Pozuelo de Alarcón', verificado: false, creadoPor: 'yo' })
const CLUBES = [C, A, B]
const YO = { lat: 40.4168, lng: -3.7038 }

describe('texto', () => {
  it('normaliza sin acentos ni mayúsculas', () => {
    expect(normalizarClub('  Club  PÁDEL   Chamartín! ')).toBe('club padel chamartin')
    expect(normalizarClub('Ñandú-Sport')).toBe('nandu sport')
  })
  it('detecta nombres parecidos', () => {
    expect(nombresParecidos('Club Pádel Chamartín', 'club padel chamartin')).toBe(true)
    expect(nombresParecidos('Padel Chamartín', 'Club Pádel Chamartín')).toBe(true)
    expect(nombresParecidos('Chamartín Padel Club Madrid', 'Club Pádel Chamartín')).toBe(true)
    expect(nombresParecidos('Club Pádel Chamartín', 'Madrid Padel Indoor')).toBe(false)
    expect(nombresParecidos('Club Pádel Norte', 'Club Pádel Sur')).toBe(false)
    expect(nombresParecidos('', 'Club')).toBe(false)
  })
  it('iniciales', () => {
    expect(inicialesClub('Club Pádel Chamartín')).toBe('CH')
    expect(inicialesClub('Real Club Somosaguas')).toBe('SO')
    expect(inicialesClub('Madrid Padel Indoor')).toBe('MI')
    expect(inicialesClub('???')).toBe('?')
  })
})

describe('distancias y orden', () => {
  it('ordena por distancia desde la ubicación', () => {
    const l = clubesPorDistancia(CLUBES, YO)
    expect(l.map((x) => x.club.id)).toEqual(['b', 'a', 'c'])
    expect(l[0].km).toBeLessThan(l[1].km!)
    expect(l[0].km).toBeGreaterThan(1)
  })
  it('sin ubicación ordena por nombre y no calcula km', () => {
    const l = clubesPorDistancia(CLUBES, null)
    expect(l.map((x) => x.club.nombre)).toEqual(['Club Pádel Chamartín', 'Madrid Padel Indoor', 'Real Club Somosaguas'])
    expect(l.every((x) => x.km === null)).toBe(true)
  })
  it('busca por nombre, municipio y varias palabras sin acentos', () => {
    const l = clubesPorDistancia(CLUBES, YO)
    expect(buscarClubes(l, 'somosaguas').map((x) => x.club.id)).toEqual(['c'])
    expect(buscarClubes(l, 'pozuelo alarcon').map((x) => x.club.id)).toEqual(['c'])
    expect(buscarClubes(l, 'PADEL indoor').map((x) => x.club.id)).toEqual(['b'])
    expect(buscarClubes(l, 'zzz')).toHaveLength(0)
    expect(buscarClubes(l, '  ')).toHaveLength(3)
  })
})

describe('duplicados', () => {
  it('sugiere los de nombre parecido y los de menos de 300 m', () => {
    const d = duplicadosCercanos(CLUBES, { nombre: 'Chamartin Padel', lat: 40.46, lng: -3.68 })
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ motivo: 'ambos' })
    const cerca = duplicadosCercanos(CLUBES, { nombre: 'Otro nombre distinto', lat: 40.4615, lng: -3.68 })
    expect(cerca.map((x) => [x.club.id, x.motivo])).toEqual([['a', 'cerca']])
    const nombre = duplicadosCercanos(CLUBES, { nombre: 'Club Padel Chamartin', lat: 40.6, lng: -3.68 })
    expect(nombre.map((x) => [x.club.id, x.motivo])).toEqual([['a', 'nombre']])
  })
  it('a 400 m con otro nombre no es duplicado; con el mismo nombre a 200 km tampoco', () => {
    expect(duplicadosCercanos(CLUBES, { nombre: 'Algo distinto', lat: 40.4636, lng: -3.68 })).toHaveLength(0)
    expect(duplicadosCercanos(CLUBES, { nombre: 'Club Pádel Chamartín', lat: 41.9, lng: -3.68 })).toHaveLength(0)
  })
  it('excluye el propio club al editar y detecta el duplicado exacto', () => {
    expect(duplicadosCercanos(CLUBES, { nombre: 'Club Pádel Chamartín', lat: 40.46, lng: -3.68 }, 'a')).toHaveLength(0)
    expect(esDuplicadoExacto(CLUBES, { nombre: 'club PADEL chamartin', lat: 40.4601, lng: -3.68 })).toBe(true)
    expect(esDuplicadoExacto(CLUBES, { nombre: 'club PADEL chamartin', lat: 40.4601, lng: -3.68 }, 'a')).toBe(false)
    expect(esDuplicadoExacto(CLUBES, { nombre: 'club PADEL chamartin', lat: 40.5, lng: -3.68 })).toBe(false)
  })
})

const abierto = (id: string, club: string, clubId: string | undefined, fecha: string, extra: Partial<OpenMatch> = {}): OpenMatch => ({
  id, creador: 'x', fecha, club, ...(clubId ? { clubId } : {}), lat: 40, lng: -3, nivelMin: 2, nivelMax: 5, jugadores: ['x'], ...extra,
})
const AHORA = Date.parse('2030-03-10T12:00:00Z')
const futuro = '2030-03-12T18:00:00Z'

describe('vínculo con partidos, filtros y abiertos', () => {
  it('resuelve por nombre solo si es único', () => {
    expect(resolverClubPorNombre('club padel chamartin', CLUBES)).toBe('a')
    expect(resolverClubPorNombre('Otro', CLUBES)).toBeUndefined()
    expect(resolverClubPorNombre('Club Pádel Chamartín', [A, club('a2', 'Club Padel Chamartin', 41, -3)])).toBeUndefined()
    expect(clubIdDe({ clubId: 'zz', club: 'Madrid Padel Indoor' }, CLUBES)).toBe('zz')
    expect(clubIdDe({ club: 'Madrid Padel Indoor' }, CLUBES)).toBe('b')
  })
  it('cuenta y lista los abiertos del club: futuros, y solo los visibles (nunca «solo peña» ajenos)', () => {
    const abiertos = [
      abierto('1', 'x', 'a', futuro), abierto('2', 'Club Pádel Chamartín', undefined, '2030-03-11T10:00:00Z'), abierto('3', 'x', 'a', '2030-03-01T10:00:00Z'),
      abierto('4', 'x', 'a', futuro, { penaId: 'p1' }), abierto('5', 'x', 'b', futuro),
    ]
    const visible = (o: OpenMatch) => !o.penaId
    expect(abiertosDelClub(abiertos, 'a', CLUBES, AHORA, visible).map((o) => o.id)).toEqual(['2', '1'])
    expect(abiertosDelClub(abiertos, 'a', CLUBES, AHORA).map((o) => o.id)).toEqual(['2', '1', '4'])
    const n = contarAbiertosPorClub(abiertos, CLUBES, AHORA, visible)
    expect(n.get('a')).toBe(2)
    expect(n.get('b')).toBe(1)
    expect(n.get('c')).toBeUndefined()
  })
  it('filtra por distancia, tipo, abiertos y favoritos', () => {
    const l = clubesPorDistancia(CLUBES, YO)
    const abiertos = new Map([['a', 2]])
    const f = (p: Partial<typeof FILTROS_CLUBES_INICIALES>, seg: string[] = []) => filtrarClubes(l, { ...FILTROS_CLUBES_INICIALES, ...p }, abiertos, new Set(seg)).map((x) => x.club.id)
    expect(f({})).toEqual(['b', 'a', 'c'])
    expect(f({ maxKm: 5 })).toEqual(['b'])
    expect(f({ maxKm: 25 })).toEqual(['b', 'a', 'c'])
    expect(f({ tipo: 'indoor' })).toEqual(['b', 'a'])
    expect(f({ tipo: 'outdoor' })).toEqual(['a', 'c'])
    expect(f({ conAbiertos: true })).toEqual(['a'])
    expect(f({ favoritos: true }, ['c'])).toEqual(['c'])
    expect(f({ favoritos: true })).toEqual([])
    expect(filtrarClubes(clubesPorDistancia(CLUBES, null), { ...FILTROS_CLUBES_INICIALES, maxKm: 5 }, abiertos, new Set())).toHaveLength(3)
  })
})

const partido = (id: string, dias: number, clubId: string | undefined, ganador: 'A' | 'B', extra: Partial<Match> = {}): Match => ({
  id, fecha: new Date(AHORA - dias * 86400000).toISOString(), parejaA: ['p1', 'p2'], parejaB: ['p3', 'p4'], sets: [[6, 3], [6, 3]], ganador, estado: 'finalizado', confirmacion: 'confirmado',
  ...(clubId ? { clubId } : { club: 'Club Pádel Chamartín' }), ...extra,
})

describe('ranking del club', () => {
  const nivel = (id: string) => ({ p1: 3, p2: 4, p3: 5, p4: 2, p5: 6 } as Record<string, number>)[id] ?? 0
  const ms = [
    partido('m1', 1, 'a', 'A'), partido('m2', 5, undefined, 'A'), partido('m3', 10, 'a', 'B'),
    partido('m4', 20, 'a', 'A', { parejaA: ['p5', 'p1'] }),
    partido('viejo', 120, 'a', 'A'), partido('pend', 2, 'a', 'A', { confirmacion: 'pendiente' }), partido('disp', 2, 'a', 'A', { confirmacion: 'disputado' }),
    partido('otro', 2, 'b', 'A'), partido('curso', 2, 'a', 'A', { estado: 'en_directo', ganador: null }),
  ]
  it('solo confirmados de los últimos 90 días en ese club (por id o por nombre)', () => {
    expect(partidosDelClub(ms, 'a', CLUBES, AHORA).map((m) => m.id).sort()).toEqual(['m1', 'm2', 'm3', 'm4'])
  })
  it('ordena por partidos, luego victorias y nivel; cuenta victorias por lado', () => {
    const r = rankingDelClub(ms, 'a', CLUBES, nivel, AHORA)
    expect(r[0]).toMatchObject({ jugador: 'p1', partidos: 4, victorias: 3 })
    expect(r.find((x) => x.jugador === 'p3')).toMatchObject({ partidos: 4, victorias: 1 })
    expect(r.find((x) => x.jugador === 'p5')).toMatchObject({ partidos: 1, victorias: 1 })
    // p3 y p4 empatan a 4 partidos y 1 victoria: gana el de más nivel; p2 (3 partidos) va después
    expect(r.map((x) => x.jugador)).toEqual(['p1', 'p3', 'p4', 'p2', 'p5'])
  })
  it('limita a 20 y un club sin partidos da vacío', () => {
    expect(rankingDelClub(ms, 'c', CLUBES, nivel, AHORA)).toEqual([])
    const muchos = Array.from({ length: 30 }, (_, i) => partido(`x${i}`, 1, 'a', 'A', { parejaA: [`j${i}a`, `j${i}b`], parejaB: [`j${i}c`, `j${i}d`] }))
    expect(rankingDelClub(muchos, 'a', CLUBES, nivel, AHORA)).toHaveLength(20)
  })
  it('partidos este mes: solo del mes natural', () => {
    // 9 y 5 de marzo sí; el del 28 de febrero y el de hace 20 días no
    expect(partidosEsteMes(ms, 'a', CLUBES, AHORA)).toBe(2)
  })
})

describe('logros de clubes', () => {
  const ms = [
    partido('1', 1, 'a', 'A'), partido('2', 2, 'a', 'A'), partido('3', 3, undefined, 'A'), partido('4', 4, 'b', 'A'), partido('5', 5, 'c', 'B'),
    partido('6', 6, 'zz', 'A', { confirmacion: 'pendiente' }), partido('7', 7, undefined, 'A', { club: 'Sitio sin catálogo' }),
  ]
  it('clubes distintos y máximo en un mismo club (solo confirmados y del catálogo o por nombre)', () => {
    expect(clubesDistintosDe('p1', ms, CLUBES)).toBe(3)
    expect(maxPartidosEnUnClub('p1', ms, CLUBES)).toBe(3)
    expect(clubesDistintosDe('nadie', ms, CLUBES)).toBe(0)
    expect(maxPartidosEnUnClub('nadie', ms, CLUBES)).toBe(0)
  })
})

describe('enlaces', () => {
  it('«Cómo llegar» con lat/lon', () => {
    const e = enlacesComoLlegar({ lat: 40.46, lng: -3.68 })
    expect(e.google).toBe('https://www.google.com/maps/dir/?api=1&destination=40.460000,-3.680000')
    expect(e.apple).toBe('https://maps.apple.com/?daddr=40.460000,-3.680000&dirflg=d')
  })
  it('teléfono y web solo si son válidos', () => {
    expect(enlaceTelefono('+34 600 00 00 00')).toBe('tel:+34600000000')
    expect(enlaceTelefono('abc')).toBeNull()
    expect(enlaceTelefono(undefined)).toBeNull()
    expect(enlaceWeb('https://club.example/pistas')).toBe('https://club.example/pistas')
    expect(enlaceWeb('javascript:alert(1)')).toBeNull()
    expect(enlaceWeb('no es url')).toBeNull()
    expect(dominioWeb('https://www.club.example/x')).toBe('club.example')
  })
})

describe('validaciones', () => {
  const ok = { nombre: 'Club Nuevo', direccion: 'Calle Mayor 1', municipio: 'Madrid', lat: 40.4, lng: -3.7, pistas: 4, tipo: 'mixto' as const, servicios: [] }
  it('datos correctos', () => expect(validarClub(ok)).toEqual({}))
  it('rechaza lo que rechaza el servidor', () => {
    expect(validarClub({ ...ok, nombre: 'x' }).nombre).toBeTruthy()
    expect(validarClub({ ...ok, nombre: 'x'.repeat(81) }).nombre).toBeTruthy()
    expect(validarClub({ ...ok, direccion: 'ab' }).direccion).toBeTruthy()
    expect(validarClub({ ...ok, municipio: ' ' }).municipio).toBeTruthy()
    expect(validarClub({ ...ok, lat: 91 }).ubicacion).toBeTruthy()
    expect(validarClub({ ...ok, lng: -181 }).ubicacion).toBeTruthy()
    expect(validarClub({ ...ok, lat: NaN }).ubicacion).toBeTruthy()
    expect(validarClub({ ...ok, lat: undefined }).ubicacion).toBeTruthy()
    expect(validarClub({ ...ok, pistas: 0 }).pistas).toBeTruthy()
    expect(validarClub({ ...ok, pistas: 61 }).pistas).toBeTruthy()
    expect(validarClub({ ...ok, pistas: 2.5 }).pistas).toBeTruthy()
    expect(validarClub({ ...ok, tipo: 'techado' as never }).tipo).toBeTruthy()
    expect(validarClub({ ...ok, web: 'ftp://x.es' }).web).toBeTruthy()
    expect(validarClub({ ...ok, web: 'https://club.es' })).toEqual({})
    expect(validarClub({ ...ok, telefono: '12' }).telefono).toBeTruthy()
    expect(validarClub({ ...ok, telefono: '+34 91 000 00 00' })).toEqual({})
    expect(validarClub({ ...ok, superficie: 'x' }).superficie).toBeTruthy()
  })
  it('limpia: servicios conocidos sin repetir y opcionales vacíos fuera', () => {
    const l = limpiarDatosClub({ ...ok, nombre: '  Club   Nuevo ', servicios: ['parking', 'raro', 'parking', 'cafeteria'], web: ' ', telefono: '', superficie: ' Cristal ' })
    expect(l.nombre).toBe('Club Nuevo')
    expect(l.servicios).toEqual(['cafeteria', 'parking'])
    expect(l).not.toHaveProperty('web')
    expect(l).not.toHaveProperty('telefono')
    expect(l.superficie).toBe('Cristal')
  })
  it('traduce los errores del servidor y decide quién edita', () => {
    expect(traducirErrorClub('club_limite CL429')).toMatch(/5 clubes hoy/)
    expect(traducirErrorClub('club_duplicado')).toMatch(/Ya existe/)
    expect(traducirErrorClub('algo raro')).toMatch(/No se pudo/)
    expect(puedeEditarClub(C, 'yo')).toBe(true)
    expect(puedeEditarClub({ ...C, verificado: true }, 'yo')).toBe(false)
    expect(puedeEditarClub(C, 'otro')).toBe(false)
    expect(puedeEditarClub(A, 'yo')).toBe(false)
  })
})
