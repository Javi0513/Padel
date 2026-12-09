import { franjasDesdeTexto } from '../lib/compatibilidad'
import { fiabilidadJugador } from '../lib/fiabilidad'
import { nivelPareja, probabilidadVictoria } from '../lib/nivel'
import { generarCalendarioLiguilla, generarEliminatoria, registrarResultadoCuadro } from '../lib/torneo'
import { aplicarResultadoAbierto, formarParejasEquilibradas, generarCuadroTorneo, iniciarAbierto } from '../lib/torneoAbierto'
import { crearRng, type Rng } from './prng'
import type {
  AppState, Lado, League, Match, OpenMatch, Pareja, PartidoLiga, Player, Posicion, SetScore, Tournament,
} from './types'
import { DEMO_ID, VERSION_ESQUEMA } from './types'

export const MADRID = { lat: 40.4168, lng: -3.7038 }

export const CLUBES = [
  { nombre: 'Club Pádel Chamartín', lat: 40.46, lng: -3.68 },
  { nombre: 'Madrid Padel Indoor', lat: 40.4, lng: -3.72 },
  { nombre: 'Real Club Somosaguas', lat: 40.43, lng: -3.8 },
  { nombre: 'Padel Getafe Center', lat: 40.31, lng: -3.73 },
  { nombre: 'Alcobendas Padel Club', lat: 40.54, lng: -3.64 },
  { nombre: 'Rivas Padel Arena', lat: 40.33, lng: -3.52 },
]

const CIUDADES = [
  { nombre: 'Madrid', lat: 40.4168, lng: -3.7038 },
  { nombre: 'Alcobendas', lat: 40.5475, lng: -3.6419 },
  { nombre: 'Getafe', lat: 40.3083, lng: -3.7327 },
  { nombre: 'Pozuelo de Alarcón', lat: 40.4356, lng: -3.8138 },
  { nombre: 'Las Rozas', lat: 40.4929, lng: -3.8738 },
  { nombre: 'Leganés', lat: 40.3272, lng: -3.7635 },
  { nombre: 'Móstoles', lat: 40.3223, lng: -3.865 },
  { nombre: 'Rivas-Vaciamadrid', lat: 40.326, lng: -3.518 },
  { nombre: 'Coslada', lat: 40.4238, lng: -3.5612 },
  { nombre: 'Fuenlabrada', lat: 40.2842, lng: -3.7942 },
]

const NOMBRES = ['Álvaro', 'Carlos', 'Gabriel', 'Pablo', 'Sergio', 'Daniel', 'Adrián', 'Miguel', 'Hugo', 'Diego', 'Lucía', 'Marta', 'Laura', 'Paula', 'Elena', 'Sara', 'Carmen', 'Irene', 'Nuria', 'Claudia', 'Rubén', 'Iván', 'Jorge', 'Andrés']
const APELLIDOS = ['García', 'Martínez', 'López', 'Sánchez', 'Pérez', 'Gómez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Gil', 'Vázquez', 'Serrano', 'Ramos']
const COLORES = ['#e76f51', '#2a9d8f', '#6a4c93', '#e9a100', '#277da1', '#c9184a', '#43aa8b', '#f3722c', '#577590', '#9b5de5']
const DISPONIBILIDAD = ['Tardes entre semana', 'Fines de semana', 'Mañanas', 'Noches (después de las 20:00)', 'Sábados por la mañana', 'Flexible', 'Mediodías']

const dia = 24 * 3600 * 1000
const r2 = (n: number) => Math.round(n * 100) / 100
const iso = (t: number) => new Date(t).toISOString()
const iniciales = (n: string) => n.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()

/** Historial de nivel: paseo aleatorio hacia atrás que acaba en el nivel actual. */
function historialNivel(rng: Rng, nivel: number, ahora: number) {
  const puntos: { fecha: string; nivel: number }[] = []
  let n = nivel
  for (let i = 0; i <= 6; i++) {
    puntos.unshift({ fecha: iso(ahora - i * 30 * dia), nivel: r2(n) })
    n = Math.min(7, Math.max(1, n + (rng.next() - 0.45) * 0.35))
  }
  return puntos
}

function crearJugadores(rng: Rng, ahora: number): Player[] {
  const yo: Player = {
    id: 'me',
    nombre: 'Alex Rivera',
    avatar: { iniciales: 'AR', color: '#0f7b5f' },
    nivel: 4.3,
    posicion: 'drive',
    mano: 'diestro',
    ciudad: 'Madrid',
    lat: 40.43,
    lng: -3.69,
    disponibilidad: 'Tardes entre semana y sábados',
    franjas: franjasDesdeTexto('Tardes entre semana y sábados'),
    fiabilidad: 0,
    historialNivel: [],
  }
  yo.historialNivel = historialNivel(rng, yo.nivel, ahora)
  const jugadores: Player[] = [yo]
  const usados = new Set<string>()
  for (let i = 1; i < 40; i++) {
    let nombre = ''
    do nombre = `${rng.pick(NOMBRES)} ${rng.pick(APELLIDOS)}`
    while (usados.has(nombre))
    usados.add(nombre)
    const ciudad = rng.pick(CIUDADES)
    // nivel con distribución campana aproximada entre 1.5 y 6.8
    const nivel = r2(Math.min(6.8, Math.max(1.5, 3.8 + (rng.next() + rng.next() + rng.next() - 1.5) * 2.4)))
    const disponibilidad = rng.pick(DISPONIBILIDAD)
    jugadores.push({
      id: `p${i}`,
      nombre,
      avatar: { iniciales: iniciales(nombre), color: rng.pick(COLORES) },
      nivel: Math.round(nivel * 10) / 10,
      posicion: rng.pick<Posicion>(['drive', 'revés', 'indiferente']),
      mano: rng.next() < 0.85 ? 'diestro' : 'zurdo',
      ciudad: ciudad.nombre,
      lat: r2(ciudad.lat + (rng.next() - 0.5) * 0.06),
      lng: r2(ciudad.lng + (rng.next() - 0.5) * 0.06),
      disponibilidad,
      franjas: franjasDesdeTexto(disponibilidad),
      fiabilidad: 0,
      historialNivel: [],
    })
  }
  for (const p of jugadores.slice(1)) p.historialNivel = historialNivel(rng, p.nivel, ahora)
  return jugadores
}

/** Sets coherentes con el ganador. */
export function generarSets(rng: Rng, ganador: Lado, parejo: boolean): SetScore[] {
  const set = (gana: Lado): SetScore => {
    const r = rng.next()
    const perd = parejo ? (r < 0.3 ? 5 : r < 0.5 ? 6 : rng.int(3, 4)) : rng.int(0, 4)
    const gan = perd === 5 ? 7 : perd === 6 ? 7 : 6
    return gana === 'A' ? [gan, perd] : [perd, gan]
  }
  const otro: Lado = ganador === 'A' ? 'B' : 'A'
  const sets = [set(rng.next() < 0.7 ? ganador : otro), set(ganador)]
  const w = sets.filter((s) => (ganador === 'A' ? s[0] > s[1] : s[1] > s[0])).length
  if (w === 1) sets.push(set(ganador))
  return sets
}

function crearPartidos(rng: Rng, jugadores: Player[], ahora: number): Match[] {
  const porId = new Map(jugadores.map((p) => [p.id, p]))
  const cerca = (n: number, excl: string[], rango: number) =>
    jugadores.filter((p) => !excl.includes(p.id) && Math.abs(p.nivel - n) <= rango)
  const partidos: Match[] = []
  for (let i = 0; i < 60; i++) {
    const conYo = i < 22
    const base = conYo ? porId.get('me')! : rng.pick(jugadores.slice(1))
    const grupo = [base.id]
    if (conYo) {
      // compañero frecuente: p1..p3 con más probabilidad
      const fav = rng.next() < 0.55 ? jugadores.find((p) => p.id === 'p3')! : rng.pick(cerca(base.nivel, grupo, 1.5))
      grupo.push(fav.id)
    }
    while (grupo.length < 4) {
      const c = cerca(base.nivel, grupo, 1.4)
      grupo.push(rng.pick(c.length ? c : jugadores.filter((p) => !grupo.includes(p.id))).id)
    }
    const g = rng.shuffle(conYo ? [grupo[0], grupo[1], ...rng.shuffle(grupo.slice(2))] : grupo)
    const a: [string, string] = conYo ? [grupo[0], grupo[1]] : [g[0], g[1]]
    const b: [string, string] = conYo ? [grupo[2], grupo[3]] : [g[2], g[3]]
    const nA = nivelPareja(porId.get(a[0])!.nivel, porId.get(a[1])!.nivel)
    const nB = nivelPareja(porId.get(b[0])!.nivel, porId.get(b[1])!.nivel)
    const pA = probabilidadVictoria(nA, nB)
    const ganador: Lado = rng.next() < pA ? 'A' : 'B'
    const club = rng.pick(CLUBES)
    // distribución uniforme en 6 meses (sin los últimos 2 días)
    const t = ahora - (2 + (i / 60) * 178 + rng.next() * 2) * dia
    partidos.push({
      id: `m${i + 1}`,
      fecha: iso(Math.round(t / 60000) * 60000),
      parejaA: a,
      parejaB: b,
      sets: generarSets(rng, ganador, Math.abs(pA - 0.5) < 0.2),
      ganador,
      estado: 'finalizado',
      confirmacion: 'confirmado',
      // Algunos amistosos para variar; el resto (y los datos antiguos) son competitivos
      ...(i % 8 === 5 ? { tipo: 'amistoso' as const } : {}),
      club: club.nombre,
      pista: `Pista ${rng.int(1, 8)}`,
    })
  }
  return partidos.sort((x, y) => x.fecha.localeCompare(y.fecha))
}

function crearAbiertos(rng: Rng, jugadores: Player[], ahora: number): OpenMatch[] {
  const otros = jugadores.slice(1)
  const horas = [18, 19, 20, 9, 10, 17]
  return Array.from({ length: 5 }, (_, i) => {
    const club = CLUBES[(i * 2 + 1) % CLUBES.length]
    const creador = otros[(i * 7 + 2) % otros.length]
    const centro = i === 0 ? 4.3 : creador.nivel
    const extra = rng.shuffle(otros.filter((p) => p.id !== creador.id && Math.abs(p.nivel - centro) < 1)).slice(0, i % 3)
    const fecha = new Date(ahora + (i + 1) * dia)
    fecha.setUTCHours(horas[i % horas.length], 0, 0, 0)
    return {
      id: `o${i + 1}`,
      creador: creador.id,
      fecha: fecha.toISOString(),
      club: club.nombre,
      lat: club.lat,
      lng: club.lng,
      nivelMin: Math.max(1, Math.round((centro - 0.8) * 10) / 10),
      nivelMax: Math.min(7, Math.round((centro + 0.8) * 10) / 10),
      jugadores: [creador.id, ...extra.map((p) => p.id)],
      tipo: i % 2 === 0 ? 'competitivo' : 'amistoso',
      duracionMin: [90, 60, 90, 120, 90][i],
      ...(i % 3 !== 1 ? { precio: [24, 0, 32, 0, 28][i] || undefined } : {}),
    }
  })
}

/** Partido abierto creado por la demo, con solicitudes de jugadores fuera de su rango de nivel. */
function crearAbiertoDemo(jugadores: Player[], ahora: number): OpenMatch {
  const yo = jugadores[0]
  const club = CLUBES[0]
  const otros = jugadores.slice(1)
  const nivelMin = Math.round((yo.nivel - 0.6) * 10) / 10
  const nivelMax = Math.round((yo.nivel + 0.6) * 10) / 10
  const dentro = otros.find((p) => p.nivel >= nivelMin && p.nivel <= nivelMax && p.id !== 'p3')!
  const arriba = otros.find((p) => p.nivel > nivelMax + 0.8)!
  const abajo = otros.find((p) => p.nivel < nivelMin - 0.8)!
  const fecha = new Date(ahora + 2 * dia)
  fecha.setUTCHours(19, 0, 0, 0)
  return {
    id: 'o6', creador: DEMO_ID, fecha: fecha.toISOString(), club: club.nombre, lat: club.lat, lng: club.lng,
    nivelMin, nivelMax, jugadores: [DEMO_ID, dentro.id], tipo: 'competitivo', precio: 36, duracionMin: 90,
    solicitudes: [arriba.id, abajo.id],
  }
}

function crearLiga(rng: Rng, jugadores: Player[], ahora: number): League {
  const nombres = ['Los Remates', 'Smash Brothers', 'La Red', 'Bandeja Team', 'Vibora FC', 'Globo Loco', 'Chiquita Crew', 'Los Bajadas']
  const resto = rng.shuffle(jugadores.slice(1).filter((p) => p.id !== 'p3'))
  const equipos = nombres.map((nombre, i) => ({
    id: `e${i + 1}`,
    nombre,
    jugadores: (i === 0 ? ['me', 'p3'] : [resto[(i - 1) * 2].id, resto[(i - 1) * 2 + 1].id]) as [string, string],
  }))
  const nivelEq = (id: string) => {
    const e = equipos.find((x) => x.id === id)!
    return nivelPareja(...(e.jugadores.map((j) => jugadores.find((p) => p.id === j)!.nivel) as [number, number]))
  }
  const cal = generarCalendarioLiguilla(equipos.map((e) => e.id))
  const hoy = new Date(ahora)
  hoy.setUTCHours(0, 0, 0, 0)
  const partidos: PartidoLiga[] = []
  for (const j of cal) {
    j.partidos.forEach(([a, b], k) => {
      const pasado = j.jornada <= 4
      const base = pasado ? hoy.getTime() - (5 - j.jornada) * 7 * dia : hoy.getTime() + ((j.jornada - 5) * 7 + 2) * dia
      const hora = 18 + (k % 4) * 1 + (rng.next() < 0.5 ? 0.5 : 0)
      const club = CLUBES[(k + j.jornada) % CLUBES.length]
      let sets: SetScore[] = []
      let ganador: Lado | null = null
      if (pasado) {
        const p = probabilidadVictoria(nivelEq(a), nivelEq(b))
        ganador = rng.next() < p ? 'A' : 'B'
        sets = generarSets(rng, ganador, Math.abs(p - 0.5) < 0.2)
      }
      partidos.push({
        id: `lp${j.jornada}-${k}`,
        jornada: j.jornada,
        fecha: iso(base + hora * 3600 * 1000),
        club: club.nombre,
        pista: `Pista ${k + 1}`,
        equipoA: a,
        equipoB: b,
        sets,
        ganador,
      })
    })
  }
  return { id: 'liga1', nombre: 'Liga Pádel Madrid Norte', temporada: '2026/27', miEquipoId: 'e1', equipos, partidos }
}

/**
 * Liga de ejemplo a la que te invita un amigo (sin partidos jugados): sirve para probar «Aceptar / Rechazar» y «Salir de la liga»
 * sin servidor (las ligas solo existen en el modo local). No consume el generador aleatorio.
 */
export function crearLigaInvitacion(jugadores: Player[], ahora: number): League | null {
  const ids = jugadores.map((p) => p.id)
  const par = (a: string, b: string) => [a, b] as [string, string]
  const libres = ids.filter((i) => /^p\d+$/.test(i) && !['p3', 'p4'].includes(i)).slice(10, 16)
  if (!ids.includes(DEMO_ID) || !ids.includes('p4') || libres.length < 6) return null
  const nombres = ['Los Pichichis', 'Rebote Club', 'Net Cord', 'Los de la Red']
  const equipos = [par(DEMO_ID, 'p4'), par(libres[0], libres[1]), par(libres[2], libres[3]), par(libres[4], libres[5])].map((jugadoresEq, i) => ({ id: `ei${i + 1}`, nombre: nombres[i], jugadores: jugadoresEq }))
  const hoy = new Date(ahora)
  hoy.setUTCHours(0, 0, 0, 0)
  const partidos: PartidoLiga[] = []
  for (const j of generarCalendarioLiguilla(equipos.map((e) => e.id))) {
    j.partidos.forEach(([a, b], k) => {
      partidos.push({
        id: `lpi${j.jornada}-${k}`, jornada: j.jornada, fecha: iso(hoy.getTime() + (j.jornada * 7 + k) * dia + 19 * 3600000),
        club: CLUBES[(k + j.jornada) % CLUBES.length].nombre, pista: `Pista ${k + 1}`, equipoA: a, equipoB: b, sets: [], ganador: null,
      })
    })
  }
  return { id: 'liga2', nombre: 'Liga de Invierno Palazo', temporada: '2026/27', miEquipoId: 'ei1', equipos, partidos, invitacion: { de: 'p4' } }
}

function crearParejas(jugadores: Player[], ids: string[], nombres?: string[]): Pareja[] {
  const lv = (id: string) => jugadores.find((p) => p.id === id)!.nivel
  const res: Pareja[] = []
  for (let i = 0; i + 1 < ids.length; i += 2) {
    res.push({
      id: `t-${ids[i]}-${ids[i + 1]}`,
      jugadores: [ids[i], ids[i + 1]],
      nivel: nivelPareja(lv(ids[i]), lv(ids[i + 1])),
      nombre: nombres?.[i / 2],
    })
  }
  return res
}

function crearTorneos(rng: Rng, jugadores: Player[], ahora: number): Tournament[] {
  const libres = jugadores.filter((p) => !['me', 'p3'].includes(p.id))
  const ordenados = [...libres].sort((a, b) => b.nivel - a.nivel)
  // T1: 8 parejas niveles 3.5–5.5 aprox. (los 16 intermedios)
  const medios = ordenados.slice(4, 20)
  const ids1 = rng.shuffle(medios).map((p) => p.id)
  const parejas1 = crearParejas(jugadores, ids1)
  let partidos1 = generarEliminatoria(parejas1, 't1')
  const ronda = (r: number) => partidos1.filter((p) => p.ronda === r)
  const jugar = (id: string, ganador: Lado, parejo = true) => {
    partidos1 = registrarResultadoCuadro(partidos1, id, generarSets(rng, ganador, parejo))
  }
  ronda(0).forEach((p, i) => jugar(p.id, i % 3 === 1 ? 'B' : 'A'))
  jugar(ronda(1)[0].id, 'A')
  const t1: Tournament = {
    id: 't1', nombre: 'Open Ciudad de Madrid', formato: 'eliminatoria', fecha: iso(ahora - 3 * dia),
    club: CLUBES[0].nombre, nivelMin: 3, nivelMax: 6, estado: 'en_curso', parejas: parejas1, sueltos: [], partidos: partidos1,
  }
  // T2: liguilla abierta
  const ids2 = rng.shuffle(libres.slice(0, 6)).map((p) => p.id)
  const parejas2 = crearParejas(jugadores, ids2.slice(0, 4))
  const t2: Tournament = {
    id: 't2', nombre: 'Liguilla Navideña', formato: 'liguilla', fecha: iso(ahora + 12 * dia),
    club: CLUBES[4].nombre, nivelMin: 2, nivelMax: 5, estado: 'inscripcion', parejas: parejas2, sueltos: ids2.slice(4), partidos: [],
  }
  // T3: finalizado (4 parejas)
  const ids3 = rng.shuffle(ordenados.slice(20)).slice(0, 8).map((p) => p.id)
  const parejas3 = crearParejas(jugadores, ids3)
  let partidos3 = generarEliminatoria(parejas3, 't3')
  for (const p of partidos3.filter((x) => x.ronda === 0)) partidos3 = registrarResultadoCuadro(partidos3, p.id, generarSets(rng, 'A', true))
  const fin = partidos3.find((x) => x.ronda === 1)!
  partidos3 = registrarResultadoCuadro(partidos3, fin.id, generarSets(rng, 'B', true))
  const t3: Tournament = {
    id: 't3', nombre: 'Copa Otoño Alcobendas', formato: 'eliminatoria', fecha: iso(ahora - 40 * dia),
    club: CLUBES[4].nombre, nivelMin: 1, nivelMax: 4, estado: 'finalizado', parejas: parejas3, sueltos: [], partidos: partidos3,
  }
  return [t1, t2, t3, crearTorneoAbiertoDemo(jugadores, ahora)]
}

/**
 * T4: torneo Abierto en curso. 8 parejas equilibradas (cada fuerte con un flojo), liguilla jugada
 * y cuadro final de cuartos con resultados parciales, para que el cuadro simétrico se vea nada más entrar.
 */
function crearTorneoAbiertoDemo(jugadores: Player[], ahora: number): Tournament {
  const rng = crearRng(20260707)
  const ordenados = jugadores.filter((p) => !['me', 'p3'].includes(p.id)).sort((a, b) => b.nivel - a.nivel || a.id.localeCompare(b.id))
  const elegidos = [...ordenados.slice(0, 8), ...ordenados.slice(-8)]
  const nivelDe = (id: string) => jugadores.find((p) => p.id === id)?.nivel ?? 3
  const { parejas } = formarParejasEquilibradas(elegidos)
  const inicial: Tournament = {
    id: 't4', nombre: 'Abierto Palazo de Invierno', formato: 'abierto', fecha: iso(ahora - 2 * dia), club: CLUBES[1].nombre,
    nivelMin: 1, nivelMax: 7, estado: 'inscripcion', parejas, sueltos: [], partidos: [],
    configAbierto: { inscripcion: 'ambas', grupos: 'dividir', clasifican: 8 },
    opciones: { sexo: 'libre', reglas: { formato: 'mejor3', puntoOro: false } },
  }
  let t = iniciarAbierto(inicial, nivelDe) as Tournament
  const nivelPar = new Map(t.parejas.map((p) => [p.id, p.nivel]))
  const ganador = (a: string, b: string): Lado => (rng.next() < probabilidadVictoria(nivelPar.get(a) ?? 3, nivelPar.get(b) ?? 3) ? 'A' : 'B')
  for (const p of t.partidos) {
    const g = ganador(p.a as string, p.b as string)
    t = aplicarResultadoAbierto(t, p.id, generarSets(rng, g, true))
  }
  t = generarCuadroTorneo(t) as Tournament
  // Cuartos: tres jugados, el último pendiente; así hay semifinal ya abierta y partidos por jugar
  for (const p of (t.cuadroFinal ?? []).filter((x) => x.ronda === 0).slice(0, 3)) {
    const g = ganador(p.a as string, p.b as string)
    t = aplicarResultadoAbierto(t, p.id, generarSets(rng, g, true))
  }
  return t
}

function crearDirecto(rng: Rng, jugadores: Player[], ahora: number): Match[] {
  const ids = rng.shuffle(jugadores.slice(1).filter((p) => p.nivel > 3 && p.nivel < 5.5)).map((p) => p.id)
  const puntos = (n: number): Lado[] => Array.from({ length: n }, () => (rng.next() < 0.5 ? 'A' : 'B'))
  const base = (i: number, estado: Match['estado'], offset: number): Match => ({
    id: `d${i}`,
    fecha: iso(ahora + offset),
    parejaA: [ids[i * 4], ids[i * 4 + 1]],
    parejaB: [ids[i * 4 + 2], ids[i * 4 + 3]],
    sets: [],
    ganador: null,
    estado,
    club: CLUBES[i % CLUBES.length].nombre,
    pista: `Pista ${i + 1}`,
  })
  return [
    { ...base(0, 'en_directo', -3600000), directo: { puntoOro: false, puntos: puntos(55), simulado: true } },
    { ...base(1, 'en_directo', -1800000), directo: { puntoOro: true, puntos: puntos(20), simulado: true } },
    base(2, 'programado', 4 * 3600000),
    base(3, 'programado', 28 * 3600000),
  ]
}

/**
 * Resultados registrados por otros jugadores que le toca confirmar a la cuenta demo (se ven en «Pendientes de confirmar»).
 * Son recientes y no cambian niveles hasta que se confirmen. No consumen el generador aleatorio.
 */
function crearPendientesDemo(jugadores: Player[], ahora: number): Match[] {
  const hay = (...ids: string[]) => ids.every((i) => jugadores.some((p) => p.id === i))
  const pend = (id: string, registrador: string, A: [string, string], B: [string, string], sets: SetScore[], ganador: Lado, horas: number, club: string): Match => ({
    id, fecha: iso(ahora - (horas + 1) * 3600000), parejaA: A, parejaB: B, sets, ganador, estado: 'finalizado', tipo: 'competitivo',
    club, pista: 'Pista 3', confirmacion: 'pendiente', registradoPor: registrador, versionResultado: 1, pendienteDesde: iso(ahora - horas * 3600000),
  })
  const out: Match[] = []
  if (hay('p4', 'p7', 'p3')) out.push(pend('mp1', 'p4', ['p4', 'p7'], [DEMO_ID, 'p3'], [[6, 3], [6, 4]], 'A', 6, CLUBES[0].nombre))
  if (hay('p5', 'p9', 'p2')) out.push(pend('mp2', 'p5', ['p5', 'p9'], [DEMO_ID, 'p2'], [[7, 5], [4, 6], [6, 4]], 'A', 30, CLUBES[1].nombre))
  return out
}

/** Estado inicial determinista (dada la misma fecha de referencia). */
export function generarSeed(ahora: number = Date.now(), semilla = 20260101): AppState {
  const rng = crearRng(semilla)
  const players = crearJugadores(rng, ahora)
  const matches = [...crearPartidos(rng, players, ahora), ...crearDirecto(rng, players, ahora), ...crearPendientesDemo(players, ahora)]
  const abiertos = crearAbiertos(rng, players, ahora)
  // La demo ya está apuntada a uno de los partidos abiertos (el último)
  const ultimo = abiertos[abiertos.length - 1]
  if (ultimo.jugadores.length < 4 && !ultimo.jugadores.includes(DEMO_ID)) ultimo.jugadores.push(DEMO_ID)
  abiertos.push(crearAbiertoDemo(players, ahora))
  const torneos = crearTorneos(rng, players, ahora)
  const ligas = [crearLiga(rng, players, ahora)]
  const ligaInvitacion = crearLigaInvitacion(players, ahora)
  if (ligaInvitacion) ligas.push(ligaInvitacion)
  // Fiabilidad inicial calculada a partir de los partidos competitivos de cada jugador
  for (const p of players) p.fiabilidad = fiabilidadJugador(p.id, matches)
  // La cuenta demo arranca con casi todos los primeros pasos hechos (le faltan probar el marcador e inscribirse en un torneo).
  return { version: VERSION_ESQUEMA, players, matches, abiertos, torneos, ligas, papelera: [], hitos: { [DEMO_ID]: { ubicacion: true } }, onboarding: {} }
}
