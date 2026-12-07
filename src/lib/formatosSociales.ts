/**
 * Formatos sociales con varias pistas: Americano, Mexicano y Rey de la pista.
 * Todo es lógica pura: dadas las rondas ya jugadas, `generarSiguienteRonda` crea la siguiente.
 *
 * - Americano / Mexicano: participantes = jugadores individuales; cada partido enfrenta a dos parejas
 *   de 2 jugadores. Los puntos del partido suman individualmente a cada jugador.
 * - Rey de la pista: participantes = parejas fijas; pista 1 es la más alta. Ganan y suben, pierden y bajan.
 */
import { crearRng, type Rng } from '../data/prng'
import type { ConfigSocial, FormatoSocial, FormatoTorneo, Lado, PartidoSocial, RondaSocial } from '../data/types'

export const FORMATOS: FormatoTorneo[] = ['eliminatoria', 'liguilla', 'americano', 'mexicano', 'rey', 'abierto', 'grupos', 'consolacion']

export const NOMBRE_FORMATO: Record<FormatoTorneo, string> = {
  eliminatoria: 'Eliminatoria',
  liguilla: 'Liguilla',
  americano: 'Americano',
  mexicano: 'Mexicano',
  rey: 'Rey de la pista',
  abierto: 'Abierto',
  grupos: 'Grupos + cuadro final',
  consolacion: 'Eliminatoria con consolación',
}

export const PUNTOS_OPCIONES = [16, 21, 24, 32]
export const MAX_PISTAS = 8
export const MAX_RONDAS = 20
/** Puntos de clasificación extra por ganar en Rey de la pista. */
export const BONUS_VICTORIA_REY = 2

export const esFormatoSocial = (f: FormatoTorneo): f is FormatoSocial => f === 'americano' || f === 'mexicano' || f === 'rey'

export function configSocialPorDefecto(formato: FormatoSocial): ConfigSocial {
  return { pistas: 2, puntos: 24, rondas: formato === 'rey' ? 6 : 7, ...(formato === 'mexicano' ? { primeraPorNivel: false } : {}) }
}

/** Jugadores (o parejas, en rey) por partido y lado. */
const porLado = (f: FormatoSocial) => (f === 'rey' ? 1 : 2)
const porPista = (f: FormatoSocial) => porLado(f) * 2

/** Pistas que se usarán de verdad con `n` participantes. */
export function pistasEfectivas(f: FormatoSocial, config: ConfigSocial, n: number): number {
  return Math.max(0, Math.min(config.pistas, Math.floor(n / porPista(f))))
}

export const minParticipantes = (f: FormatoSocial) => (f === 'rey' ? 2 : 4)

/** Máximo razonable: las plazas de las pistas más un grupo de descansos. */
export function maxParticipantes(f: FormatoSocial, pistas: number): number {
  return f === 'rey' ? 2 * pistas + 2 : 4 * pistas + 4
}

/** Mensaje de error si el número de participantes no sirve, o null si es válido. */
export function validarParticipantes(f: FormatoSocial, config: ConfigSocial, n: number): string | null {
  const min = minParticipantes(f)
  const max = maxParticipantes(f, config.pistas)
  const unidad = f === 'rey' ? 'parejas' : 'jugadores'
  if (n < min) return `Hacen falta al menos ${min} ${unidad}.`
  if (n > max) return `Con ${config.pistas} ${config.pistas === 1 ? 'pista' : 'pistas'} el máximo es de ${max} ${unidad}. Añade pistas o quita ${unidad}.`
  return null
}

export function validarConfig(f: FormatoSocial, c: ConfigSocial): string | null {
  if (!Number.isInteger(c.pistas) || c.pistas < 1 || c.pistas > MAX_PISTAS) return `Las pistas deben estar entre 1 y ${MAX_PISTAS}.`
  if (!Number.isInteger(c.puntos) || c.puntos < 1 || c.puntos > 99) return 'Los puntos por partido deben estar entre 1 y 99.'
  if (!Number.isInteger(c.rondas) || c.rondas < 1 || c.rondas > MAX_RONDAS) return `Las rondas deben estar entre 1 y ${MAX_RONDAS}.`
  void f
  return null
}

/* ------------------------------ Resultados ------------------------------ */

export function ganadorSocial(p: PartidoSocial): Lado | null {
  if (p.pa === null || p.pb === null || p.pa === p.pb) return null
  return p.pa > p.pb ? 'A' : 'B'
}

export const partidoJugado = (p: PartidoSocial) => p.pa !== null && p.pb !== null
export const rondaCompleta = (r: RondaSocial) => r.partidos.every(partidoJugado)

/** Error de un resultado introducido, o null si vale. En rey no se admiten empates (alguien tiene que subir). */
export function validarResultado(f: FormatoSocial, config: ConfigSocial, pa: number, pb: number): string | null {
  if (![pa, pb].every((x) => Number.isInteger(x) && x >= 0)) return 'Introduce los dos resultados como números enteros.'
  if (pa > config.puntos || pb > config.puntos) return `Ningún equipo puede pasar de ${config.puntos} puntos.`
  if (f === 'rey' && pa === pb) return 'En Rey de la pista no puede haber empate: alguien sube y alguien baja.'
  return null
}

/** Devuelve las rondas con el resultado de un partido guardado (no valida: ver validarResultado). */
export function aplicarResultado(rondas: RondaSocial[], numero: number, pista: number, pa: number, pb: number): RondaSocial[] {
  return rondas.map((r) =>
    r.numero !== numero ? r : { ...r, partidos: r.partidos.map((p) => (p.pista === pista ? { ...p, pa, pb } : p)) },
  )
}

/* ---------------------------- Clasificación ---------------------------- */

export interface FilaSocial {
  id: string
  puntos: number
  pj: number
  pg: number
  pp: number
  /** Puntos a favor y en contra (de partido) */
  pf: number
  pc: number
  diferencia: number
  descansos: number
  posicion: number
}

/** Puntos de clasificación de un equipo de rey: base por pista (la 1 vale más) + bonus por ganar. */
export const puntosRey = (pista: number, pistas: number, gana: boolean) => pistas - pista + 1 + (gana ? BONUS_VICTORIA_REY : 0)

/** Clasificación en vivo: americano/mexicano puntúan lo que anotan; rey, según la pista. */
export function clasificacionSocial(formato: FormatoSocial, participantes: string[], rondas: RondaSocial[]): FilaSocial[] {
  const mapa = new Map<string, FilaSocial>(
    participantes.map((id) => [id, { id, puntos: 0, pj: 0, pg: 0, pp: 0, pf: 0, pc: 0, diferencia: 0, descansos: 0, posicion: 0 }]),
  )
  for (const r of rondas) {
    for (const id of r.descansan) {
      const f = mapa.get(id)
      if (f) f.descansos++
    }
    for (const p of r.partidos) {
      if (p.pa === null || p.pb === null) continue
      const g = ganadorSocial(p)
      const lados: [string[], number, number, boolean][] = [
        [p.a, p.pa, p.pb, g === 'A'],
        [p.b, p.pb, p.pa, g === 'B'],
      ]
      for (const [ids, pf, pc, gana] of lados) {
        for (const id of ids) {
          const f = mapa.get(id)
          if (!f) continue
          f.pj++
          f.pf += pf
          f.pc += pc
          if (gana) f.pg++
          else if (g) f.pp++
          f.puntos += formato === 'rey' ? puntosRey(p.pista, r.partidos.length, gana) : pf
        }
      }
    }
  }
  const filas = [...mapa.values()]
  for (const f of filas) f.diferencia = f.pf - f.pc
  filas.sort((x, y) => y.puntos - x.puntos || y.diferencia - x.diferencia || y.pg - x.pg || x.id.localeCompare(y.id))
  filas.forEach((f, i) => (f.posicion = i + 1))
  return filas
}

/** Los tres primeros (el podio), con empates de puntos y diferencia resueltos por el orden de la tabla. */
export const podio = (filas: FilaSocial[]) => filas.slice(0, 3)

/* ------------------------------- Rondas -------------------------------- */

export interface EntradaRonda {
  formato: FormatoSocial
  config: ConfigSocial
  participantes: string[]
  /** Rondas ya generadas (la nueva será la siguiente) */
  rondas: RondaSocial[]
  semilla: number
  /** Nivel por participante (jugador o pareja), para la primera ronda por nivel */
  niveles?: Record<string, number>
}

const clavePar = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** Quién descansa: los que menos han descansado (empates al azar). Nadie repite hasta que todos han descansado una vez. */
export function elegirDescansan(ids: string[], rondas: RondaSocial[], cuantos: number, rng: Rng): string[] {
  if (cuantos <= 0) return []
  const cuenta = new Map(ids.map((id) => [id, 0]))
  for (const r of rondas) for (const id of r.descansan) if (cuenta.has(id)) cuenta.set(id, (cuenta.get(id) ?? 0) + 1)
  const orden = rng.shuffle(ids).sort((a, b) => (cuenta.get(a) ?? 0) - (cuenta.get(b) ?? 0))
  return orden.slice(0, cuantos)
}

interface Historial {
  companeros: Map<string, number>
  rivales: Map<string, number>
}

function historialDe(rondas: RondaSocial[]): Historial {
  const h: Historial = { companeros: new Map(), rivales: new Map() }
  const suma = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
  for (const r of rondas) {
    for (const p of r.partidos) {
      if (p.a.length === 2) suma(h.companeros, clavePar(p.a[0], p.a[1]))
      if (p.b.length === 2) suma(h.companeros, clavePar(p.b[0], p.b[1]))
      for (const x of p.a) for (const y of p.b) suma(h.rivales, clavePar(x, y))
    }
  }
  return h
}

/** Coste de una distribución en pistas: slots de 4 = [a1, a2, b1, b2]. Repetir compañero pesa mucho más que repetir rival. */
function costeAmericano(slots: string[], h: Historial): number {
  let c = 0
  for (let i = 0; i < slots.length; i += 4) {
    const [a1, a2, b1, b2] = slots.slice(i, i + 4)
    for (const k of [clavePar(a1, a2), clavePar(b1, b2)]) {
      const n = h.companeros.get(k) ?? 0
      c += 1000 * n * n
    }
    for (const x of [a1, a2]) for (const y of [b1, b2]) c += 10 * (h.rivales.get(clavePar(x, y)) ?? 0)
  }
  return c
}

/** Parejas rotativas: reparto aleatorio con mejora local (intercambios) para minimizar compañeros y rivales repetidos. */
function repartirAmericano(jugando: string[], rondas: RondaSocial[], rng: Rng): string[] {
  const h = historialDe(rondas)
  let mejor: string[] = jugando
  let mejorCoste = Infinity
  for (let intento = 0; intento < 24; intento++) {
    let slots = rng.shuffle(jugando)
    let coste = costeAmericano(slots, h)
    let mejora = true
    while (mejora) {
      mejora = false
      for (let i = 0; i < slots.length; i++) {
        for (let j = i + 1; j < slots.length; j++) {
          const prueba = [...slots]
          ;[prueba[i], prueba[j]] = [prueba[j], prueba[i]]
          const c = costeAmericano(prueba, h)
          if (c < coste) {
            slots = prueba
            coste = c
            mejora = true
          }
        }
      }
    }
    if (coste < mejorCoste) {
      mejor = slots
      mejorCoste = coste
    }
    if (mejorCoste === 0) break
  }
  return mejor
}

const partidoDeSlots = (pista: number, s: string[]): PartidoSocial => ({ pista, a: [s[0], s[1]], b: [s[2], s[3]], pa: null, pb: null })

/** Cada grupo de 4 (por orden de clasificación) forma una pista: 1º+4º contra 2º+3º. */
function repartirPorOrden(ordenados: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < ordenados.length; i += 4) {
    const [p1, p2, p3, p4] = ordenados.slice(i, i + 4)
    out.push(p1, p4, p2, p3)
  }
  return out
}

/** Clave de ordenación en rey según lo ocurrido en la última ronda que jugó la pareja. */
function claveRey(id: string, rondas: RondaSocial[], pistas: number): number {
  for (let i = rondas.length - 1; i >= 0; i--) {
    const p = rondas[i].partidos.find((x) => x.a.includes(id) || x.b.includes(id))
    if (!p) continue
    const gana = (ganadorSocial(p) === 'A') === p.a.includes(id) && ganadorSocial(p) !== null
    const destino = gana ? Math.max(1, p.pista - 1) : Math.min(pistas, p.pista + 1)
    return destino + (gana ? 0 : 0.5)
  }
  return pistas + 1
}

/** Genera la ronda siguiente. Lanza error si faltan resultados en la última o si los participantes no valen. */
export function generarSiguienteRonda(e: EntradaRonda): RondaSocial {
  const { formato, config, participantes, rondas } = e
  const error = validarParticipantes(formato, config, participantes.length)
  if (error) throw new Error(error)
  const ultima = rondas[rondas.length - 1]
  if (ultima && !rondaCompleta(ultima)) throw new Error('Faltan resultados en la ronda actual.')
  const numero = rondas.length + 1
  const rng = crearRng(e.semilla + numero * 7919)
  const pistas = pistasEfectivas(formato, config, participantes.length)
  const descansan = elegirDescansan(participantes, rondas, participantes.length - pistas * porPista(formato), rng)
  const jugando = participantes.filter((id) => !descansan.includes(id))

  if (formato === 'americano') {
    const slots = repartirAmericano(jugando, rondas, rng)
    return { numero, descansan, partidos: Array.from({ length: pistas }, (_, i) => partidoDeSlots(i + 1, slots.slice(i * 4, i * 4 + 4))) }
  }

  if (formato === 'mexicano') {
    let ordenados: string[]
    if (!ultima) {
      const niveles = e.niveles
      ordenados = config.primeraPorNivel && niveles
        ? rng.shuffle(jugando).sort((a, b) => (niveles[b] ?? 0) - (niveles[a] ?? 0))
        : rng.shuffle(jugando)
    } else {
      const filas = clasificacionSocial(formato, participantes, rondas)
      const rank = new Map(filas.map((f) => [f.id, f]))
      // empates exactos de puntos y diferencia: al azar
      ordenados = rng.shuffle(jugando).sort((a, b) => {
        const x = rank.get(a)!
        const y = rank.get(b)!
        return y.puntos - x.puntos || y.diferencia - x.diferencia
      })
    }
    const slots = repartirPorOrden(ordenados)
    return { numero, descansan, partidos: Array.from({ length: pistas }, (_, i) => partidoDeSlots(i + 1, slots.slice(i * 4, i * 4 + 4))) }
  }

  // rey de la pista: el orden de las parejas decide quién va a cada pista (dos por pista)
  let orden: string[]
  if (!ultima) {
    const niveles = e.niveles
    orden = niveles ? [...jugando].sort((a, b) => (niveles[b] ?? 0) - (niveles[a] ?? 0)) : rng.shuffle(jugando)
  } else {
    const pistasAntes = ultima.partidos.length
    orden = [...jugando].sort((a, b) => claveRey(a, rondas, pistasAntes) - claveRey(b, rondas, pistasAntes))
  }
  return {
    numero,
    descansan,
    partidos: Array.from({ length: pistas }, (_, i) => ({ pista: i + 1, a: [orden[2 * i]], b: [orden[2 * i + 1]], pa: null, pb: null })),
  }
}
