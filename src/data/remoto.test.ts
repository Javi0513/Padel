import { describe, expect, it } from 'vitest'
import {
  abiertoAFila, abiertoDesdeFilas, iniciales, partidoARpc, partidoDesdeFila, partirNombre, perfilAPlayer, playerAParche,
  rondaAFila, sanearReferencias, torneoACuadro, torneoAConfig, torneoDesdeFilas, type PerfilFila, type TorneoFila,
} from './remoto'
import { estadisticasGlobales } from '../lib/estadisticas'
import { rankingPor } from '../lib/ranking'
import { generarSeed } from './seed'
import { ELIMINADO_ID, JUGADOR_ELIMINADO, type Match, type OpenMatch, type Player, type Tournament } from './types'

const perfil: PerfilFila = {
  id: 'u1', nombre: 'Ana', apellidos: 'López Ruiz', ciudad: 'Madrid', lat: '40.42', lon: '-3.70', nivel: '3.50', fiabilidad: 40,
  posicion: 'revés', mano: 'zurdo', disponibilidad: { franjas: ['0-man'], nota: 'tardes' }, avatar_color: '#3B7500',
  historial_nivel: [{ fecha: '2026-01-01T00:00:00Z', nivel: 3 }],
}

describe('perfiles', () => {
  it('perfilAPlayer convierte numerics, nombre y disponibilidad', () => {
    const p = perfilAPlayer(perfil)
    expect(p).toMatchObject({ id: 'u1', nombre: 'Ana López Ruiz', nivel: 3.5, lat: 40.42, lng: -3.7, franjas: ['0-man'], disponibilidad: 'tardes', posicion: 'revés', mano: 'zurdo' })
    expect(p.avatar).toEqual({ iniciales: 'AL', color: '#3B7500' })
    expect(p.historialNivel).toEqual([{ fecha: '2026-01-01T00:00:00Z', nivel: 3 }])
  })
  it('tolera disponibilidad nula', () => {
    const p = perfilAPlayer({ ...perfil, disponibilidad: null, historial_nivel: null })
    expect(p.franjas).toEqual([])
    expect(p.disponibilidad).toBe('')
    expect(p.historialNivel).toEqual([])
  })
  it('partirNombre e iniciales', () => {
    expect(partirNombre('  Ana   López Ruiz ')).toEqual(['Ana', 'López Ruiz'])
    expect(partirNombre('Ana')).toEqual(['Ana', ''])
    expect(iniciales('', '')).toBe('?')
  })
  it('playerAParche solo incluye columnas editables y redondea la ubicación a ~1 km', () => {
    const actual = perfilAPlayer(perfil)
    const parche = playerAParche({ nombre: 'Berta Gil', lat: 40.41678, lng: -3.70379, nivel: 7, fiabilidad: 100, ciudad: ' Getafe ' } as Partial<Player>, actual)
    expect(parche).toEqual({ nombre: 'Berta', apellidos: 'Gil', lat: 40.42, lon: -3.7, ciudad: 'Getafe' })
    expect(parche).not.toHaveProperty('nivel')
    expect(parche).not.toHaveProperty('fiabilidad')
  })
  it('playerAParche completa la disponibilidad con lo actual', () => {
    const actual = perfilAPlayer(perfil)
    expect(playerAParche({ franjas: ['1-tar'] }, actual)).toEqual({ disponibilidad: { franjas: ['1-tar'], nota: 'tardes' } })
    expect(playerAParche({ disponibilidad: 'otra' }, actual)).toEqual({ disponibilidad: { franjas: ['0-man'], nota: 'otra' } })
  })
})

describe('partidos abiertos', () => {
  const fila = { id: 'o1', creador: 'u1', fecha: '2026-06-01T18:00:00Z', club: 'Club', lat: '40.4', lon: '-3.7', nivel_min: '3.00', nivel_max: '5.00', tipo: 'amistoso', precio: '24.00', duracion_min: 90 }
  const jug = [
    { partido_id: 'o1', jugador_id: 'u2', estado: 'jugador' as const, creado: '2026-01-02' },
    { partido_id: 'o1', jugador_id: 'u1', estado: 'jugador' as const, creado: '2026-01-01' },
    { partido_id: 'o1', jugador_id: 'u3', estado: 'solicitud' as const, creado: '2026-01-03' },
    { partido_id: 'otro', jugador_id: 'u9', estado: 'jugador' as const },
  ]
  it('separa jugadores y solicitudes, por orden de llegada', () => {
    const o = abiertoDesdeFilas(fila, jug)
    expect(o.jugadores).toEqual(['u1', 'u2'])
    expect(o.solicitudes).toEqual(['u3'])
    expect(o).toMatchObject({ nivelMin: 3, nivelMax: 5, precio: 24, duracionMin: 90, tipo: 'amistoso', lng: -3.7 })
  })
  it('ida y vuelta de la fila de inserción', () => {
    const o: OpenMatch = { id: 'o1', creador: 'u1', fecha: 'f', club: 'C', lat: 1, lng: 2, nivelMin: 2, nivelMax: 4, jugadores: ['u1'] }
    expect(abiertoAFila(o)).toEqual({ id: 'o1', creador: 'u1', fecha: 'f', club: 'C', lat: 1, lon: 2, nivel_min: 2, nivel_max: 4, tipo: 'competitivo', precio: null, duracion_min: null })
  })
})

describe('partidos', () => {
  const m: Match = {
    id: 'm1', fecha: '2026-05-01T10:00:00Z', parejaA: ['a', 'b'], parejaB: ['c', 'd'], sets: [[6, 4], [6, 3]], ganador: 'A', estado: 'finalizado',
    tipo: 'competitivo', club: 'Club', directo: { puntoOro: true, puntos: ['A', 'B'] }, duracionMin: 70,
  }
  it('partidoARpc usa los parámetros de registrar_partido', () => {
    expect(partidoARpc(m)).toMatchObject({ p_id: 'm1', p_a1: 'a', p_a2: 'b', p_b1: 'c', p_b2: 'd', p_ganador: 'A', p_tipo: 'competitivo', p_club: 'Club', p_duracion_min: 70, p_golpes: { puntoOro: true, puntos: ['A', 'B'] } })
    expect(partidoARpc({ ...m, directo: undefined, tipo: undefined })).toMatchObject({ p_golpes: null, p_tipo: 'competitivo' })
  })
  it('partidoDesdeFila reconstruye el Match', () => {
    const r = partidoDesdeFila({
      id: 'm1', fecha: 'f', a1: 'a', a2: 'b', b1: 'c', b2: 'd', sets: [[6, 4]], ganador: 'B', tipo: 'amistoso', club: null, pista: null,
      competicion_id: null, duracion_min: null, cambio_nivel: { a: -0.2 }, golpes: null, votos_mvp: { a: 'c' },
    })
    expect(r).toEqual({ id: 'm1', fecha: 'f', parejaA: ['a', 'b'], parejaB: ['c', 'd'], sets: [[6, 4]], ganador: 'B', estado: 'finalizado', tipo: 'amistoso', cambioNivel: { a: -0.2 }, votosMvp: { a: 'c' }, confirmacion: 'confirmado' })
  })
  it('partidoDesdeFila mapea el estado de confirmación y sus campos', () => {
    const base = {
      id: 'm1', fecha: 'f', a1: 'a', a2: 'b', b1: 'c', b2: 'd', sets: [[6, 4]] as [number, number][], ganador: 'A', tipo: 'competitivo', club: null, pista: null,
      competicion_id: null, duracion_min: null, cambio_nivel: {}, golpes: null, votos_mvp: null,
    }
    const p = partidoDesdeFila({ ...base, estado: 'pendiente', registrado_por: 'a', pendiente_desde: 'p', version_resultado: 2 })
    expect(p).toMatchObject({ confirmacion: 'pendiente', registradoPor: 'a', pendienteDesde: 'p', versionResultado: 2 })
    const d = partidoDesdeFila({ ...base, estado: 'disputado', registrado_por: 'a', disputa_motivo: 'no fue así', disputado_por: 'c' })
    expect(d).toMatchObject({ confirmacion: 'disputado', disputaMotivo: 'no fue así', disputadoPor: 'c' })
    const c = partidoDesdeFila({ ...base, estado: 'confirmado', confirmado_por: null, confirmado_en: 'e' })
    expect(c.confirmacion).toBe('confirmado')
    expect(c.confirmadoPor).toBeUndefined()
    expect(c.confirmadoEn).toBe('e')
    // Servidor sin la migración 0003 o valor desconocido: confirmado
    expect(partidoDesdeFila({ ...base, estado: 'raro' }).confirmacion).toBe('confirmado')
    expect(partidoDesdeFila(base).confirmacion).toBe('confirmado')
  })
})

describe('torneos', () => {
  const fila: TorneoFila = { id: 't1', creador: 'u1', nombre: 'Copa', formato: 'americano', fecha: 'f', club: 'C', nivel_min: '1.00', nivel_max: '7.00', estado: 'inscripcion', config: { configSocial: { pistas: 2, puntos: 24, rondas: 4 }, semillaSocial: 7 }, cuadro: null }
  const nivel = (id: string) => ({ u1: 3, u2: 4, u3: 5 })[id] ?? 0
  it('en inscripción deriva parejas y sueltos de las inscripciones', () => {
    const t = torneoDesdeFilas(fila, [
      { torneo_id: 't1', jugador_id: 'u1', companero_id: 'u2' },
      { torneo_id: 't1', jugador_id: 'u2', companero_id: null }, // ya está en la pareja de u1
      { torneo_id: 't1', jugador_id: 'u3', companero_id: null },
      { torneo_id: 'otro', jugador_id: 'u9', companero_id: null },
    ], [], nivel)
    expect(t.parejas).toEqual([{ id: 't-u1-u2', jugadores: ['u1', 'u2'], nivel: 3.5 }])
    expect(t.sueltos).toEqual(['u3'])
    expect(t.configSocial?.pistas).toBe(2)
    expect(t.semillaSocial).toBe(7)
    expect(t.rondasSociales).toEqual([])
  })
  it('en curso usa el cuadro guardado y ordena las rondas', () => {
    const f = { ...fila, estado: 'en_curso', cuadro: { parejas: [{ id: 'p', jugadores: ['u1', 'u2'] as [string, string], nivel: 3 }], sueltos: ['u3'], partidos: [] } }
    const t = torneoDesdeFilas(f, [{ torneo_id: 't1', jugador_id: 'u9', companero_id: null }], [
      { torneo_id: 't1', numero: 2, datos: { partidos: [], descansan: ['u3'] } },
      { torneo_id: 't1', numero: 1, datos: { partidos: [{ pista: 1, a: ['u1'], b: ['u2'], pa: 1, pb: 2 }], descansan: [] } },
    ], nivel)
    expect(t.estado).toBe('en_curso')
    expect(t.parejas).toHaveLength(1)
    expect(t.sueltos).toEqual(['u3'])
    expect(t.rondasSociales?.map((r) => r.numero)).toEqual([1, 2])
    expect(t.rondasSociales?.[1].descansan).toEqual(['u3'])
  })
  it('torneoAConfig / torneoACuadro / rondaAFila', () => {
    const t: Tournament = { id: 't1', nombre: 'Copa', formato: 'americano', fecha: 'f', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'en_curso', parejas: [], sueltos: ['x'], partidos: [], configSocial: { pistas: 1, puntos: 21, rondas: 3 }, semillaSocial: 5, participantesSociales: ['a'] }
    expect(torneoAConfig(t)).toEqual({ configSocial: t.configSocial, semillaSocial: 5, participantesSociales: ['a'] })
    expect(torneoACuadro(t)).toEqual({ parejas: [], sueltos: ['x'], partidos: [] })
    expect(rondaAFila('t1', { numero: 2, partidos: [], descansan: ['a'] })).toMatchObject({ torneo_id: 't1', numero: 2, datos: { partidos: [], descansan: ['a'] } })
  })
})

describe('torneos con grupos y consolación', () => {
  it('el torneo abierto de la demo sobrevive a un viaje de ida y vuelta por config/cuadro', () => {
    const t = generarSeed(Date.parse('2026-12-04T12:00:00Z')).torneos.find((x) => x.formato === 'abierto') as Tournament
    const fila: TorneoFila = {
      id: t.id, creador: 'u1', nombre: t.nombre, formato: t.formato, fecha: t.fecha, club: t.club, nivel_min: 1, nivel_max: 7, estado: t.estado,
      config: torneoAConfig(t), cuadro: torneoACuadro(t),
    }
    const vuelta = torneoDesdeFilas(JSON.parse(JSON.stringify(fila)), [], [], () => 3)
    expect(vuelta.grupos).toEqual(t.grupos)
    expect(vuelta.cuadroFinal).toEqual(t.cuadroFinal)
    expect(vuelta.semillasFinal).toEqual(t.semillasFinal)
    expect(vuelta.configAbierto).toEqual(t.configAbierto)
    expect(vuelta.opciones).toEqual(t.opciones)
    expect(vuelta.partidos).toEqual(t.partidos)
  })
  it('en inscripción conserva las parejas equilibradas del organizador mientras sus jugadores sigan inscritos', () => {
    const auto = { id: 't-a-b', jugadores: ['a', 'b'] as [string, string], nivel: 3, auto: true }
    const f: TorneoFila = {
      id: 'x', creador: 'u1', nombre: 'A', formato: 'abierto', fecha: '2026-01-01T10:00:00Z', club: '', nivel_min: 1, nivel_max: 7, estado: 'inscripcion',
      config: { configAbierto: { inscripcion: 'ambas', grupos: 'dividir', clasifican: 4 } }, cuadro: { parejas: [auto], sueltos: [], partidos: [] },
    }
    const insc = [{ torneo_id: 'x', jugador_id: 'a', companero_id: null }, { torneo_id: 'x', jugador_id: 'b', companero_id: null }, { torneo_id: 'x', jugador_id: 'c', companero_id: null }]
    const t = torneoDesdeFilas(f, insc, [], () => 3)
    expect(t.parejas.map((p) => p.id)).toEqual(['t-a-b'])
    expect(t.sueltos).toEqual(['c'])
    const sinB = torneoDesdeFilas(f, insc.filter((i) => i.jugador_id !== 'b'), [], () => 3)
    expect(sinB.parejas).toEqual([])
    expect(sinB.sueltos.sort()).toEqual(['a', 'c'])
  })
})

describe('cuentas borradas', () => {
  it('un jugador nulo en un partido pasa a «Jugador eliminado»', () => {
    const m = partidoDesdeFila({
      id: 'm1', fecha: 'f', a1: 'a', a2: null, b1: 'c', b2: null, sets: [], ganador: null, tipo: 'competitivo', club: null, pista: null,
      competicion_id: null, duracion_min: null, cambio_nivel: null, golpes: null, votos_mvp: null,
    })
    expect(m.parejaA).toEqual(['a', ELIMINADO_ID])
    expect(m.parejaB).toEqual(['c', ELIMINADO_ID])
  })
  it('sanearReferencias sustituye ids inexistentes en abiertos y torneos (no en rey)', () => {
    const abiertos: OpenMatch[] = [{ id: 'o', creador: 'a', fecha: 'f', club: 'C', lat: 0, lng: 0, nivelMin: 1, nivelMax: 7, jugadores: ['a', 'x'], solicitudes: ['y'] }]
    const base = { nombre: 'T', fecha: 'f', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'en_curso' as const, partidos: [] }
    const torneos: Tournament[] = [
      { ...base, id: 't1', formato: 'americano', parejas: [], sueltos: ['a', 'x'], participantesSociales: ['a', 'x'],
        rondasSociales: [{ numero: 1, partidos: [{ pista: 1, a: ['a'], b: ['x'], pa: 1, pb: 2 }], descansan: ['x'] }] },
      { ...base, id: 't2', formato: 'rey', parejas: [{ id: 't-a-x', jugadores: ['a', 'x'], nivel: 3 }], sueltos: [], participantesSociales: ['t-a-x'] },
    ]
    const r = sanearReferencias(abiertos, torneos, new Set(['a']))
    expect(r.abiertos[0].jugadores).toEqual(['a', ELIMINADO_ID])
    expect(r.abiertos[0].solicitudes).toEqual([])
    expect(r.torneos[0].sueltos).toEqual(['a', ELIMINADO_ID])
    expect(r.torneos[0].rondasSociales?.[0].partidos[0].b).toEqual([ELIMINADO_ID])
    expect(r.torneos[0].rondasSociales?.[0].descansan).toEqual([ELIMINADO_ID])
    expect(r.torneos[1].participantesSociales).toEqual(['t-a-x'])
    expect(r.torneos[1].parejas[0].jugadores).toEqual(['a', ELIMINADO_ID])
  })
  it('el fantasma no cuenta en estadísticas ni rankings', () => {
    const real = { ...JUGADOR_ELIMINADO, id: 'a', nombre: 'A', fiabilidad: 80, nivel: 4 }
    const m: Match = { id: 'm', fecha: 'f', parejaA: ['a', ELIMINADO_ID], parejaB: ['b', 'c'], sets: [[6, 0]], ganador: 'A', estado: 'finalizado' }
    const g = estadisticasGlobales([real, JUGADOR_ELIMINADO], [m])
    expect(g.totalJugadores).toBe(1)
    expect(g.topVictorias.map((x) => x.id)).toEqual(['a'])
    expect(g.mejorPareja).toBeNull()
    const r = rankingPor([real, JUGADOR_ELIMINADO], [m], { tipo: 'global' })
    expect(r.clasificados.map((e) => e.player.id)).toEqual(['a'])
    expect(r.sinClasificar).toEqual([])
  })
})

describe('torneos con categorías', () => {
  const t: Tournament = {
    id: 'k', nombre: 'Open', formato: 'eliminatoria', fecha: '2030-01-01T10:00:00Z', club: 'C', nivelMin: 1, nivelMax: 7, estado: 'en_curso', creador: 'u1',
    parejas: [], sueltos: [], partidos: [], horario: { pistas: 2, duracionMin: 60 },
    categorias: [
      { id: 'c1', nombre: 'Masculino 3ª', plazas: 8, formato: 'eliminatoria', estado: 'en_curso', parejas: [{ id: 'p1', jugadores: ['a', 'b'], nivel: 3 }], sueltos: [], partidos: [{ id: 'k#c1-0-0', ronda: 0, posicion: 0, a: 'p1', b: null, sets: [], ganador: 'A', bye: true }], opciones: { tercerPuesto: true } },
      { id: 'c2', nombre: 'Mixto A', formato: 'americano', estado: 'en_curso', parejas: [], sueltos: [], partidos: [], configSocial: { pistas: 1, puntos: 21, rondas: 2 }, participantesSociales: ['a', 'b', 'c', 'd'], semillaSocial: 3,
        rondasSociales: [{ numero: 1, partidos: [{ pista: 1, a: ['a', 'b'], b: ['c', 'd'], pa: 21, pb: 10 }], descansan: [] }] },
    ],
  }
  const fila = (): TorneoFila => ({ id: 'k', creador: 'u1', nombre: 'Open', formato: 'eliminatoria', fecha: t.fecha, club: 'C', nivel_min: 1, nivel_max: 7, estado: 'en_curso', config: torneoAConfig(t), cuadro: torneoACuadro(t) })
  it('ida y vuelta por config/cuadro sin perder categorías, partidos ni rondas sociales', () => {
    const v = torneoDesdeFilas(JSON.parse(JSON.stringify(fila())), [], [], () => 3)
    expect(v.categorias).toEqual(t.categorias)
    expect(v.horario).toEqual(t.horario)
    expect(v.parejas).toEqual([])
  })
  it('los datos de los torneos sin categorías no cambian (config/cuadro sin claves nuevas)', () => {
    const viejo: Tournament = { id: 'v', nombre: 'V', formato: 'liguilla', fecha: 'f', club: '', nivelMin: 1, nivelMax: 7, estado: 'en_curso', parejas: [], sueltos: [], partidos: [] }
    expect(torneoAConfig(viejo)).toEqual({})
    expect(torneoACuadro(viejo)).toEqual({ parejas: [], sueltos: [], partidos: [] })
  })
  it('en inscripción cada categoría toma sus inscripciones por la columna categoria', () => {
    const f = { ...fila(), estado: 'inscripcion', config: torneoAConfig({ ...t, categorias: t.categorias!.map((c) => ({ ...c, estado: 'inscripcion' as const })) }) }
    const insc = [
      { torneo_id: 'k', jugador_id: 'a', companero_id: 'b', categoria: 'c1' },
      { torneo_id: 'k', jugador_id: 'a', companero_id: 'd', categoria: 'c2' }, // el mismo jugador en otra categoría
      { torneo_id: 'k', jugador_id: 'z', companero_id: null, categoria: 'c2' },
    ]
    const v = torneoDesdeFilas(f, insc, [], () => 4)
    expect(v.categorias![0].parejas.map((p) => p.id)).toEqual(['t-a-b'])
    expect(v.categorias![1].parejas.map((p) => p.id)).toEqual(['t-a-d'])
    expect(v.categorias![1].sueltos).toEqual(['z'])
    expect(v.estado).toBe('inscripcion')
  })
  it('sanearReferencias llega a cada categoría', () => {
    const r = sanearReferencias([], [t], new Set(['a', 'b', 'c']))
    expect(r.torneos[0].categorias![1].participantesSociales).toEqual(['a', 'b', 'c', ELIMINADO_ID])
    expect(r.torneos[0].categorias![1].rondasSociales![0].partidos[0].b).toEqual(['c', ELIMINADO_ID])
  })
})
