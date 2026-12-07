/**
 * Formato «Abierto»: sin categorías por nivel, por parejas fijas (un jugador fuerte puede ir con uno más flojo).
 *
 * Fase 1 · Todos contra todos (liguilla): cada pareja juega contra todas las de su grupo (método del círculo).
 *   Con más de 8 parejas se puede dividir en grupos equilibrados de 4–6 (reparto «en serpiente» por nivel medio).
 * Fase 2 · Cuadro final (opcional): pasan las 2/4/8/16 mejores y se emparejan por siembra.
 *
 * Criterios de clasificación en cada grupo (en este orden, ver CRITERIOS_DESEMPATE):
 *   1. Más victorias.
 *   2. Mejor diferencia de sets (a favor − en contra).
 *   3. Mejor diferencia de juegos.
 *   4. Enfrentamiento directo (victorias en los partidos entre las parejas que siguen empatadas).
 *   5. Más juegos a favor.
 *   6. Orden alfabético del id de pareja (solo para que el orden sea siempre el mismo).
 *
 * Siembra del cuadro final: la semilla 1 es la mejor clasificada. Con varios grupos, primero van los primeros de grupo,
 * luego los segundos, etc. (dentro de cada nivel de puesto, por % de victorias y diferencias por partido).
 * El cuadro usa la siembra estándar (1 contra la última semilla, 2 contra la penúltima…, y 1 y 2 en mitades opuestas);
 * si un cruce de primera ronda enfrenta a dos parejas del mismo grupo, se intercambia con otro cruce cercano.
 * Si no hay potencia de 2, las mejores semillas pasan la primera ronda con bye.
 */
import type { ConfigAbierto, Pareja, PartidoTorneo, SetScore, Tournament } from '../data/types'
import type { PartidoResultado } from './clasificacion'
import { generarParejas } from './emparejamiento'
import { nivelPareja } from './nivel'
import {
  campeon, construirCuadro, cuadroTerminado, ganadorDeSets, generarCalendarioLiguilla, ordenSemillas, potenciaDos, registrarResultadoCuadro,
} from './torneo'

/** Formatos con liguilla por grupos + cuadro final: Abierto (sin categorías) y Grupos + cuadro final (por categoría de nivel). */
export const esFormatoGrupos = (f: string) => f === 'abierto' || f === 'grupos'

export const CLASIFICAN_OPCIONES: ConfigAbierto['clasifican'][] = [0, 2, 4, 8, 16]
export const CONFIG_ABIERTO_DEFECTO: ConfigAbierto = { inscripcion: 'ambas', grupos: 'dividir', clasifican: 4 }
/** Hasta este número de parejas la liguilla es de un solo grupo. */
export const MAX_PAREJAS_UN_GRUPO = 8
export const TAM_GRUPO_MIN = 4
export const TAM_GRUPO_MAX = 6

export const CRITERIOS_DESEMPATE = [
  'Más victorias',
  'Mejor diferencia de sets',
  'Mejor diferencia de juegos',
  'Enfrentamiento directo entre las parejas empatadas',
  'Más juegos a favor',
]

export function configAbiertoValida(c?: Partial<ConfigAbierto>): ConfigAbierto {
  return {
    inscripcion: c?.inscripcion && ['parejas', 'sueltos', 'ambas'].includes(c.inscripcion) ? c.inscripcion : CONFIG_ABIERTO_DEFECTO.inscripcion,
    grupos: c?.grupos === 'uno' || c?.grupos === 'dividir' ? c.grupos : CONFIG_ABIERTO_DEFECTO.grupos,
    clasifican: c?.clasifican !== undefined && CLASIFICAN_OPCIONES.includes(c.clasifican) ? c.clasifican : CONFIG_ABIERTO_DEFECTO.clasifican,
  }
}

/* ------------------------------ Parejas ------------------------------ */

export interface JugadorNivel { id: string; nivel: number }

export const idPareja = (a: string, b: string) => `t-${a}-${b}`

export function crearPareja(a: JugadorNivel, b: JugadorNivel, auto = false): Pareja {
  return { id: idPareja(a.id, b.id), jugadores: [a.id, b.id], nivel: nivelPareja(a.nivel, b.nivel), ...(auto ? { auto: true } : {}) }
}

/**
 * Empareja a los sueltos: el de más nivel con el de menos, el 2º con el penúltimo, etc.
 * Con número impar queda sin pareja el de nivel más cercano a la mediana (`sobrante`).
 */
export function formarParejasEquilibradas<T extends JugadorNivel>(jugadores: T[]): { parejas: Pareja[]; sobrante: T | null } {
  const { parejas, sobrante } = generarParejas(jugadores)
  return { parejas: parejas.map(([a, b]) => crearPareja(a, b, true)), sobrante }
}

/** Intercambia a dos jugadores entre parejas formadas por el organizador (auto) o con los sueltos. Null si no se puede. */
export function intercambiarJugadores(
  parejas: Pareja[], sueltos: string[], x: string, y: string, nivelDe: (id: string) => number,
): { parejas: Pareja[]; sueltos: string[] } | null {
  if (x === y) return null
  const dondeX = parejas.find((p) => p.jugadores.includes(x))
  const dondeY = parejas.find((p) => p.jugadores.includes(y))
  if ((dondeX && !dondeX.auto) || (dondeY && !dondeY.auto)) return null
  if (!dondeX && !sueltos.includes(x)) return null
  if (!dondeY && !sueltos.includes(y)) return null
  if (dondeX && dondeX === dondeY) return null
  const cambiar = (id: string) => (id === x ? y : id === y ? x : id)
  const nuevas = parejas.map((p) => {
    if (p !== dondeX && p !== dondeY) return p
    const [a, b] = p.jugadores.map(cambiar) as [string, string]
    return { ...crearPareja({ id: a, nivel: nivelDe(a) }, { id: b, nivel: nivelDe(b) }, true) }
  })
  return { parejas: nuevas, sueltos: sueltos.map(cambiar) }
}

/** Deshace una pareja formada por el organizador (o todas si no se indica id): los jugadores vuelven a sueltos. */
export function deshacerParejas(parejas: Pareja[], sueltos: string[], id?: string): { parejas: Pareja[]; sueltos: string[] } {
  const quitar = parejas.filter((p) => p.auto && (id === undefined || p.id === id))
  return {
    parejas: parejas.filter((p) => !quitar.includes(p)),
    sueltos: [...sueltos, ...quitar.flatMap((p) => p.jugadores)],
  }
}

/* ------------------------------ Grupos ------------------------------ */

/** Número de grupos posibles con `n` parejas: hasta 8, uno solo; con más, uno o los que dejen grupos de 4 a 6. */
export function opcionesGrupos(n: number): number[] {
  if (n <= MAX_PAREJAS_UN_GRUPO) return [1]
  const res = [1]
  for (let g = 2; g <= Math.floor(n / TAM_GRUPO_MIN); g++) if (Math.ceil(n / g) <= TAM_GRUPO_MAX) res.push(g)
  return res
}

/** Grupos que se usan por defecto según el ajuste del torneo (el reparto más cercano a grupos de 5). */
export function gruposPorDefecto(n: number, modo: ConfigAbierto['grupos']): number {
  const ops = opcionesGrupos(n)
  if (modo === 'uno' || ops.length === 1) return 1
  return ops.filter((g) => g > 1).reduce((m, g) => (Math.abs(n / g - 5) < Math.abs(n / m - 5) ? g : m))
}

/** Reparto equilibrado en serpiente: parejas ordenadas por nivel medio, el grupo A recibe 1º, 2g-ésima… */
export function repartirGrupos(parejas: { id: string; nivel: number }[], g: number): string[][] {
  const orden = [...parejas].sort((a, b) => b.nivel - a.nivel || a.id.localeCompare(b.id))
  const grupos: string[][] = Array.from({ length: Math.max(1, g) }, () => [])
  orden.forEach((p, i) => {
    const fila = Math.floor(i / grupos.length)
    const col = i % grupos.length
    grupos[fila % 2 === 0 ? col : grupos.length - 1 - col].push(p.id)
  })
  return grupos
}

export const nombreGrupo = (i: number) => `Grupo ${String.fromCharCode(65 + i)}`

/** Partidos de la liguilla de cada grupo: `ronda` = jornada (0..), `grupo` = índice del grupo. */
export function generarLiguillaAbierta(grupos: string[][], prefijo: string): PartidoTorneo[] {
  return grupos.flatMap((ids, gi) =>
    generarCalendarioLiguilla(ids).flatMap((j) =>
      j.partidos.map(([a, b], i) => ({
        id: `${prefijo}-g${gi}-${j.jornada - 1}-${i}`,
        ronda: j.jornada - 1,
        posicion: i,
        grupo: gi,
        a,
        b,
        sets: [] as SetScore[],
        ganador: null as PartidoTorneo['ganador'],
      })),
    ),
  )
}

/* ------------------------------ Clasificación ------------------------------ */

export interface FilaAbierto {
  id: string
  pj: number
  pg: number
  pp: number
  setsF: number
  setsC: number
  juegosF: number
  juegosC: number
  difSets: number
  difJuegos: number
  posicion: number
}

export function clasificarGrupo(ids: string[], partidos: PartidoResultado[]): FilaAbierto[] {
  const mapa = new Map<string, FilaAbierto>(
    ids.map((id) => [id, { id, pj: 0, pg: 0, pp: 0, setsF: 0, setsC: 0, juegosF: 0, juegosC: 0, difSets: 0, difJuegos: 0, posicion: 0 }]),
  )
  const jugados: { a: string; b: string; ganador: 'A' | 'B' }[] = []
  for (const p of partidos) {
    const ganador = p.ganador ?? (p.sets.length ? ganadorDeSets(p.sets) : null)
    const fa = mapa.get(p.a)
    const fb = mapa.get(p.b)
    if (!ganador || !fa || !fb) continue
    jugados.push({ a: p.a, b: p.b, ganador })
    for (const [x, y] of p.sets) {
      fa.juegosF += x; fa.juegosC += y
      fb.juegosF += y; fb.juegosC += x
      if (x > y) { fa.setsF++; fb.setsC++ } else if (y > x) { fb.setsF++; fa.setsC++ }
    }
    fa.pj++; fb.pj++
    const [g, l] = ganador === 'A' ? [fa, fb] : [fb, fa]
    g.pg++; l.pp++
  }
  const filas = [...mapa.values()]
  for (const f of filas) { f.difSets = f.setsF - f.setsC; f.difJuegos = f.juegosF - f.juegosC }
  const clave = (f: FilaAbierto) => `${f.pg}|${f.difSets}|${f.difJuegos}`
  filas.sort((x, y) => y.pg - x.pg || y.difSets - x.difSets || y.difJuegos - x.difJuegos)
  // Dentro de cada bloque empatado a victorias, sets y juegos: enfrentamiento directo, juegos a favor, id.
  const res: FilaAbierto[] = []
  for (let i = 0; i < filas.length;) {
    let j = i
    while (j < filas.length && clave(filas[j]) === clave(filas[i])) j++
    const bloque = filas.slice(i, j)
    if (bloque.length > 1) {
      const dentro = new Set(bloque.map((f) => f.id))
      const directas = new Map<string, number>(bloque.map((f) => [f.id, 0]))
      for (const m of jugados) {
        if (!dentro.has(m.a) || !dentro.has(m.b)) continue
        const gana = m.ganador === 'A' ? m.a : m.b
        directas.set(gana, (directas.get(gana) ?? 0) + 1)
      }
      bloque.sort((x, y) => (directas.get(y.id) ?? 0) - (directas.get(x.id) ?? 0) || y.juegosF - x.juegosF || x.id.localeCompare(y.id))
    }
    res.push(...bloque)
    i = j
  }
  res.forEach((f, k) => (f.posicion = k + 1))
  return res
}

export function tablasAbierto(t: Pick<Tournament, 'parejas' | 'grupos' | 'partidos'>): FilaAbierto[][] {
  const grupos = t.grupos?.length ? t.grupos : [t.parejas.map((p) => p.id)]
  return grupos.map((ids, gi) =>
    clasificarGrupo(
      ids,
      t.partidos.filter((p) => (p.grupo ?? 0) === gi && p.a && p.b).map((p) => ({ a: p.a as string, b: p.b as string, sets: p.sets, ganador: p.ganador })),
    ),
  )
}

export const liguillaCompleta = (partidos: PartidoTorneo[]) => partidos.length > 0 && partidos.every((p) => p.ganador)

/* ------------------------------ Clasificados y cuadro final ------------------------------ */

export interface Clasificado {
  id: string
  grupo: number
  /** Puesto en su grupo (1 = primero) */
  puesto: number
  fila: FilaAbierto
}

const ratio = (f: FilaAbierto) => (f.pj ? f.pg / f.pj : 0)
const porPartido = (v: number, f: FilaAbierto) => (f.pj ? v / f.pj : 0)
/** Compara dos filas de grupos distintos (mejor primero). */
const compararEntreGrupos = (x: Clasificado, y: Clasificado) =>
  ratio(y.fila) - ratio(x.fila) ||
  porPartido(y.fila.difSets, y.fila) - porPartido(x.fila.difSets, x.fila) ||
  porPartido(y.fila.difJuegos, y.fila) - porPartido(x.fila.difJuegos, x.fila) ||
  x.id.localeCompare(y.id)

/**
 * Elige `n` clasificados de las tablas de grupo y los devuelve ordenados por semilla (1ª semilla primero).
 * Cada grupo aporta n/grupos parejas; las que sobran son las mejores de los siguientes puestos.
 */
export function seleccionarClasificados(tablas: FilaAbierto[][], n: number): Clasificado[] {
  const total = tablas.reduce((s, t) => s + t.length, 0)
  const objetivo = Math.min(n, total)
  if (objetivo < 1) return []
  const base = Math.floor(objetivo / tablas.length)
  const elegidos: Clasificado[] = []
  const tomados = tablas.map((t) => Math.min(base, t.length))
  tablas.forEach((t, g) => t.slice(0, tomados[g]).forEach((fila, i) => elegidos.push({ id: fila.id, grupo: g, puesto: i + 1, fila })))
  while (elegidos.length < objetivo) {
    const candidatos: Clasificado[] = []
    tablas.forEach((t, g) => {
      const fila = t[tomados[g]]
      if (fila) candidatos.push({ id: fila.id, grupo: g, puesto: tomados[g] + 1, fila })
    })
    candidatos.sort(compararEntreGrupos)
    const mejor = candidatos[0]
    elegidos.push(mejor)
    tomados[mejor.grupo]++
  }
  return elegidos.sort((x, y) => x.puesto - y.puesto || compararEntreGrupos(x, y))
}

/** Número de cruces de primera ronda entre parejas del mismo grupo. */
export function cruceMismoGrupo(plazas: (string | null)[], grupoDe: (id: string) => number): number {
  let n = 0
  for (let i = 0; i < plazas.length; i += 2) {
    const a = plazas[i]
    const b = plazas[i + 1]
    if (a && b && grupoDe(a) === grupoDe(b)) n++
  }
  return n
}

/** Plazas de la primera ronda del cuadro (siembra estándar) evitando, si se puede, cruces del mismo grupo. */
export function plazasCuadro(clasificados: Clasificado[]): (string | null)[] {
  const size = potenciaDos(clasificados.length)
  const orden = ordenSemillas(size)
  const plazas: (string | null)[] = orden.map((s) => clasificados[s - 1]?.id ?? null)
  const grupoDe = new Map(clasificados.map((c) => [c.id, c.grupo]))
  const g = (id: string) => grupoDe.get(id) as number
  for (let pasada = 0; pasada < 4; pasada++) {
    let cambio = false
    for (let i = 0; i < size / 2; i++) {
      const a = plazas[2 * i]
      const b = plazas[2 * i + 1]
      if (!a || !b || g(a) !== g(b)) continue
      // Candidatos: las plazas de la misma posición (la débil) de otros cruces completos, de menor a mayor distancia de semilla.
      const cands: number[] = []
      for (let j = 0; j < size / 2; j++) {
        if (j === i || !plazas[2 * j] || !plazas[2 * j + 1]) continue
        cands.push(2 * j + 1, 2 * j)
      }
      cands.sort((p, q) => Math.abs(orden[p] - orden[2 * i + 1]) - Math.abs(orden[q] - orden[2 * i + 1]))
      for (const c of cands) {
        const x = plazas[c] as string
        const socio = plazas[c ^ 1] as string
        if (g(x) !== g(a) && g(b) !== g(socio)) {
          plazas[2 * i + 1] = x
          plazas[c] = b
          cambio = true
          break
        }
      }
    }
    if (!cambio) break
  }
  return plazas
}

export interface CuadroFinalAbierto { partidos: PartidoTorneo[]; semillas: Record<string, number> }

export function generarCuadroFinalAbierto(clasificados: Clasificado[], prefijo: string, tercerPuesto = false): CuadroFinalAbierto {
  if (clasificados.length < 2) return { partidos: [], semillas: {} }
  return {
    partidos: construirCuadro(plazasCuadro(clasificados), prefijo, tercerPuesto),
    semillas: Object.fromEntries(clasificados.map((c, i) => [c.id, i + 1])),
  }
}

/* ------------------------------ Ciclo de vida del torneo ------------------------------ */

type Fase = Pick<Tournament, 'partidos' | 'cuadroFinal' | 'configAbierto' | 'parejas' | 'grupos'>

export function estadoAbierto(t: Fase): 'en_curso' | 'finalizado' {
  if (!liguillaCompleta(t.partidos)) return 'en_curso'
  if (t.cuadroFinal?.length) return cuadroTerminado(t.cuadroFinal) ? 'finalizado' : 'en_curso'
  return (t.configAbierto?.clasifican ?? 0) === 0 ? 'finalizado' : 'en_curso'
}

/** Campeones: el ganador del cuadro final o, en liguilla sin cuadro y de un solo grupo, el primero de la tabla. */
export function campeonAbierto(t: Fase): string | null {
  if (t.cuadroFinal?.length) return campeon(t.cuadroFinal)
  if (!t.configAbierto?.clasifican && liguillaCompleta(t.partidos) && (t.grupos?.length ?? 1) <= 1) return tablasAbierto(t)[0]?.[0]?.id ?? null
  return null
}

/** Cuántas parejas habría en total si se cerrase la inscripción ahora (las sueltas se emparejan de dos en dos). */
export const parejasPrevistas = (t: Pick<Tournament, 'parejas' | 'sueltos'>) => t.parejas.length + Math.floor(t.sueltos.length / 2)

/** Cierra la inscripción: empareja a los sueltos que queden, reparte grupos y crea la liguilla. Null si hay menos de 2 parejas. */
export function iniciarAbierto(t: Tournament, nivelDe: (id: string) => number, gruposElegidos?: number): Tournament | null {
  const config = configAbiertoValida(t.configAbierto)
  const restantes = formarParejasEquilibradas(t.sueltos.map((id) => ({ id, nivel: nivelDe(id) })))
  const sinAuto = ({ auto: _a, ...p }: Pareja): Pareja => p
  const parejas = [...t.parejas, ...restantes.parejas].map(sinAuto)
  if (parejas.length < 2) return null
  const opciones = opcionesGrupos(parejas.length)
  let g = gruposElegidos && opciones.includes(gruposElegidos) ? gruposElegidos : gruposPorDefecto(parejas.length, config.grupos)
  if (config.clasifican === 0) g = 1
  const grupos = repartirGrupos(parejas, g)
  return {
    ...t,
    configAbierto: config,
    parejas,
    sueltos: restantes.sobrante ? [restantes.sobrante.id] : [],
    grupos,
    partidos: generarLiguillaAbierta(grupos, t.id),
    cuadroFinal: [],
    semillasFinal: {},
    estado: 'en_curso',
  }
}

/** Genera el cuadro final cuando la liguilla ha terminado. Null si aún no se puede. */
export function generarCuadroTorneo(t: Tournament): Tournament | null {
  const n = t.configAbierto?.clasifican ?? 0
  if (t.estado !== 'en_curso' || n < 2 || t.cuadroFinal?.length || !liguillaCompleta(t.partidos)) return null
  const clasificados = seleccionarClasificados(tablasAbierto(t), n)
  const { partidos, semillas } = generarCuadroFinalAbierto(clasificados, `${t.id}-f`, !!t.opciones?.tercerPuesto)
  if (!partidos.length) return null
  return { ...t, cuadroFinal: partidos, semillasFinal: semillas, estado: estadoAbierto({ ...t, cuadroFinal: partidos }) }
}

/** Registra un resultado de la liguilla o del cuadro final (el ganador del cuadro avanza solo). */
export function aplicarResultadoAbierto(t: Tournament, partidoId: string, sets: SetScore[]): Tournament {
  const enCuadro = t.cuadroFinal?.some((p) => p.id === partidoId)
  let nuevo: Tournament
  if (enCuadro) {
    nuevo = { ...t, cuadroFinal: registrarResultadoCuadro(t.cuadroFinal as PartidoTorneo[], partidoId, sets) }
  } else {
    // Con el cuadro ya generado la liguilla queda cerrada (los clasificados salieron de ella).
    if (t.cuadroFinal?.length) return t
    const ganador = ganadorDeSets(sets)
    nuevo = { ...t, partidos: t.partidos.map((p) => (p.id === partidoId && p.a && p.b ? { ...p, sets, ganador } : p)) }
  }
  return { ...nuevo, estado: estadoAbierto(nuevo) }
}
