/**
 * Catálogo de logros (medallas) y su progreso. Todo son funciones puras sobre los datos de la app: solo cuentan los partidos
 * CONFIRMADOS (los pendientes, en disputa o anulados no suman). Los logros con `servidor: true` los vuelve a validar el
 * servidor (0007: logros_sincronizar) con las mismas reglas antes de guardarlos y mostrarlos en perfiles ajenos; el resto
 * (`servidor: false`) se calculan solo en el dispositivo y no se publican porque el servidor no tiene datos para comprobarlos.
 */
import { resultadosDeJugador, mvpDe } from '../lib/estadisticas'
import { juegaEnTorneo, vistasDe } from '../lib/categorias'
import { campeon } from '../lib/torneo'
import { campeonAbierto } from '../lib/torneoAbierto'
import { ganoReto, retoConResultado, type Reto } from '../lib/retos'
import type { Pena } from '../lib/penas'
import { clubesDistintosDe, maxPartidosEnUnClub, type Club } from '../lib/clubes'
import type { Hitos, Match, Tournament } from './types'

export type NivelLogro = 'unico' | 'bronce' | 'plata' | 'oro'
export type CategoriaLogro = 'partidos' | 'juego' | 'torneos' | 'nivel' | 'social' | 'retos' | 'extras'

export const CATEGORIAS_LOGRO: { id: CategoriaLogro; nombre: string }[] = [
  { id: 'partidos', nombre: 'Partidos' }, { id: 'juego', nombre: 'Juego' }, { id: 'torneos', nombre: 'Torneos' }, { id: 'nivel', nombre: 'Nivel' },
  { id: 'social', nombre: 'Social' }, { id: 'retos', nombre: 'Retos' }, { id: 'extras', nombre: 'Extras' },
]
export const NOMBRE_NIVEL_LOGRO: Record<NivelLogro, string> = { unico: 'Logro', bronce: 'Bronce', plata: 'Plata', oro: 'Oro' }
const RANGO: Record<NivelLogro, number> = { bronce: 1, plata: 2, unico: 3, oro: 4 }

/** Datos de los que salen los logros de un jugador. */
export interface DatosLogros {
  yo: string
  /** Nivel actual del jugador */
  nivel: number
  matches: Match[]
  torneos: Tournament[]
  retos: Reto[]
  penas: Pena[]
  amigos: string[]
  hitos?: Hitos
  /** Catálogo de clubes (para Trotamundos y De la casa); sin él esos logros valen 0 */
  clubes?: Club[]
}

export interface LogroDef {
  id: string
  nombre: string
  categoria: CategoriaLogro
  /** Dibujo de la medalla (ver lib/medallas.ts) */
  glifo: string
  niveles: { nivel: NivelLogro; meta: number }[]
  descripcion: (meta: number) => string
  valor: (d: DatosLogros) => number
  /** El servidor puede volver a comprobarlo (partidos confirmados, torneos, peñas, retos, amistades) */
  servidor: boolean
  /** Depende solo de los partidos y crece con ellos: permite calcular la fecha real en que se consiguió */
  porPartidos?: boolean
  /** Unidad para el progreso («7/10 partidos»); por defecto, nada */
  unidad?: string
}

/* ------------------------------ Cálculos ------------------------------ */

const misResultados = (d: DatosLogros) => resultadosDeJugador(d.yo, d.matches)

/** Mejor racha de victorias consecutivas */
export function mejorRachaVictorias(gana: boolean[]): number {
  let mejor = 0
  let n = 0
  for (const g of gana) { n = g ? n + 1 : 0; if (n > mejor) mejor = n }
  return mejor
}

/** Sets desde mi punto de vista */
const setsMios = (m: Match, id: string) => m.sets.map(([a, b]) => (m.parejaA.includes(id) ? [a, b] : [b, a]) as [number, number])

const esRemontada = (m: Match, id: string, gana: boolean) => {
  const s = setsMios(m, id)
  return gana && s.length >= 3 && s[0][0] < s[0][1]
}
const esRosco = (m: Match, id: string) => setsMios(m, id).some(([f, c]) => f === 6 && c === 0)

/** Índice de semana (lunes a domingo) de una fecha, en hora local: consecutivas = números consecutivos. */
export function semanaDe(iso: string): number {
  const f = new Date(iso)
  const dias = Math.floor(Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()) / 86400000)
  return Math.floor((dias + 3) / 7)
}
/** Mayor número de semanas seguidas con al menos un partido */
export function mejorRachaSemanas(fechas: string[]): number {
  const s = [...new Set(fechas.map(semanaDe))].sort((a, b) => a - b)
  let mejor = 0
  let n = 0
  for (let i = 0; i < s.length; i++) { n = i > 0 && s[i] === s[i - 1] + 1 ? n + 1 : 1; if (n > mejor) mejor = n }
  return mejor
}

export const juegaTorneo = (t: Tournament, id: string) => juegaEnTorneo(t, id)

/** Jugadores de la pareja campeona (solo formatos con campeón claro: eliminatoria, consolación, abierto y grupos). */
export function campeonesDeTorneo(t: Tournament): string[] {
  // Con categorías, campeones de cualquiera de ellas (cada categoría acaba por su cuenta)
  if (t.categorias?.length) return [...new Set(vistasDe(t).flatMap(campeonesDeVista))]
  return campeonesDeVista(t)
}

function campeonesDeVista(t: Tournament): string[] {
  if (t.estado !== 'finalizado') return []
  const idPareja = t.formato === 'eliminatoria' ? campeon(t.partidos)
    : t.formato === 'consolacion' ? campeon(t.partidos)
    : t.formato === 'abierto' || t.formato === 'grupos' ? campeonAbierto(t)
    : null
  return t.parejas.find((p) => p.id === idPareja)?.jugadores ?? []
}

const horaLocal = (iso: string) => new Date(iso).getHours()
const nombreDistintos = (l: string[]) => new Set(l).size

/* ------------------------------ Catálogo ------------------------------ */

const T3 = (a: number, b: number, c: number): LogroDef['niveles'] => [{ nivel: 'bronce', meta: a }, { nivel: 'plata', meta: b }, { nivel: 'oro', meta: c }]
const UNICO: LogroDef['niveles'] = [{ nivel: 'unico', meta: 1 }]

export const LOGROS: LogroDef[] = [
  { id: 'primer_partido', nombre: 'Primer partido', categoria: 'partidos', glifo: 'pelota', niveles: UNICO, servidor: true, porPartidos: true,
    descripcion: () => 'Juega y confirma tu primer partido.', valor: (d) => Math.min(1, misResultados(d).length) },
  { id: 'partidos', nombre: 'Currante de pista', categoria: 'partidos', glifo: 'raqueta', niveles: T3(10, 50, 100), servidor: true, porPartidos: true, unidad: 'partidos',
    descripcion: (m) => `Juega ${m} partidos confirmados.`, valor: (d) => misResultados(d).length },
  { id: 'racha', nombre: 'Imparable', categoria: 'juego', glifo: 'llama', niveles: T3(3, 5, 10), servidor: true, porPartidos: true, unidad: 'victorias',
    descripcion: (m) => `Encadena ${m} victorias seguidas.`, valor: (d) => mejorRachaVictorias(misResultados(d).map((r) => r.gana)) },
  { id: 'remontada', nombre: 'Remontada', categoria: 'juego', glifo: 'remontada', niveles: T3(1, 5, 20), servidor: true, porPartidos: true, unidad: 'remontadas',
    descripcion: (m) => (m === 1 ? 'Gana un partido tras perder el primer set.' : `Gana ${m} partidos tras perder el primer set.`),
    valor: (d) => misResultados(d).filter((r) => esRemontada(r.match, d.yo, r.gana)).length },
  { id: 'rosco', nombre: 'Rosco', categoria: 'juego', glifo: 'rosco', niveles: T3(1, 5, 20), servidor: true, porPartidos: true, unidad: 'roscos',
    descripcion: (m) => (m === 1 ? 'Gana un set por 6-0.' : `Gana un set por 6-0 en ${m} partidos.`), valor: (d) => misResultados(d).filter((r) => esRosco(r.match, d.yo)).length },
  { id: 'tres_sets', nombre: 'Maratón', categoria: 'juego', glifo: 'tres_sets', niveles: T3(1, 5, 20), servidor: true, porPartidos: true, unidad: 'partidos',
    descripcion: (m) => (m === 1 ? 'Gana un partido a tres sets.' : `Gana ${m} partidos a tres sets.`), valor: (d) => misResultados(d).filter((r) => r.gana && r.match.sets.length >= 3).length },
  { id: 'mvp', nombre: 'MVP', categoria: 'juego', glifo: 'corona', niveles: T3(1, 5, 15), servidor: true, porPartidos: true, unidad: 'veces',
    descripcion: (m) => (m === 1 ? 'Sé elegido MVP de un partido.' : `Sé elegido MVP en ${m} partidos.`), valor: (d) => misResultados(d).filter((r) => mvpDe(r.match) === d.yo).length },
  { id: 'madrugador', nombre: 'Madrugador', categoria: 'extras', glifo: 'sol', niveles: T3(1, 5, 15), servidor: true, porPartidos: true, unidad: 'partidos',
    descripcion: (m) => (m === 1 ? 'Juega un partido antes de las 9:00.' : `Juega ${m} partidos antes de las 9:00.`), valor: (d) => misResultados(d).filter((r) => horaLocal(r.match.fecha) < 9).length },
  { id: 'noctambulo', nombre: 'Noctámbulo', categoria: 'extras', glifo: 'luna', niveles: T3(1, 5, 15), servidor: true, porPartidos: true, unidad: 'partidos',
    descripcion: (m) => (m === 1 ? 'Juega un partido después de las 22:00.' : `Juega ${m} partidos después de las 22:00.`), valor: (d) => misResultados(d).filter((r) => horaLocal(r.match.fecha) >= 22).length },
  { id: 'fiel', nombre: 'Fiel a la pista', categoria: 'extras', glifo: 'calendario', niveles: T3(4, 8, 12), servidor: true, porPartidos: true, unidad: 'semanas',
    descripcion: (m) => `Juega ${m} semanas seguidas.`, valor: (d) => mejorRachaSemanas(misResultados(d).map((r) => r.match.fecha)) },

  { id: 'primer_torneo', nombre: 'A competir', categoria: 'torneos', glifo: 'bandera', niveles: T3(1, 5, 15), servidor: true, unidad: 'torneos',
    descripcion: (m) => (m === 1 ? 'Juega tu primer torneo.' : `Juega ${m} torneos.`), valor: (d) => d.torneos.filter((t) => t.estado === 'finalizado' && juegaTorneo(t, d.yo)).length },
  { id: 'campeon', nombre: 'Campeón', categoria: 'torneos', glifo: 'trofeo', niveles: T3(1, 3, 10), servidor: false, unidad: 'torneos',
    descripcion: (m) => (m === 1 ? 'Gana un torneo.' : `Gana ${m} torneos.`), valor: (d) => d.torneos.filter((t) => campeonesDeTorneo(t).includes(d.yo)).length },
  { id: 'organizador', nombre: 'Organizador', categoria: 'torneos', glifo: 'lista', niveles: T3(1, 3, 10), servidor: true, unidad: 'torneos',
    descripcion: (m) => (m === 1 ? 'Organiza un torneo.' : `Organiza ${m} torneos.`), valor: (d) => d.torneos.filter((t) => t.creador === d.yo).length },

  { id: 'sube_nivel', nombre: 'En ascenso', categoria: 'nivel', glifo: 'ascenso', niveles: T3(0.5, 1, 2), servidor: true, unidad: 'de nivel',
    descripcion: (m) => `Sube ${String(m).replace('.', ',')} de nivel con tus partidos confirmados.`,
    valor: (d) => Math.max(0, Math.round(misResultados(d).reduce((a, r) => a + (r.match.cambioNivel?.[d.yo] ?? 0), 0) * 100) / 100) },
  { id: 'nivel', nombre: 'Nivel alcanzado', categoria: 'nivel', glifo: 'nivel', niveles: T3(4, 5, 6), servidor: true, unidad: 'de nivel',
    descripcion: (m) => `Alcanza el nivel ${m}.`, valor: (d) => d.nivel },

  { id: 'companeros', nombre: 'Siempre acompañado', categoria: 'social', glifo: 'parejas', niveles: T3(5, 10, 20), servidor: true, porPartidos: true, unidad: 'compañeros',
    descripcion: (m) => `Juega con ${m} compañeros distintos.`, valor: (d) => nombreDistintos(misResultados(d).map((r) => r.companero)) },
  { id: 'rivales', nombre: 'Mundo pádel', categoria: 'social', glifo: 'rivales', niveles: T3(10, 20, 40), servidor: true, porPartidos: true, unidad: 'rivales',
    descripcion: (m) => `Juega contra ${m} rivales distintos.`, valor: (d) => nombreDistintos(misResultados(d).flatMap((r) => r.rivales)) },
  { id: 'amigos', nombre: 'Gente de pista', categoria: 'social', glifo: 'amigos', niveles: T3(1, 5, 15), servidor: true, unidad: 'amigos',
    descripcion: (m) => (m === 1 ? 'Haz tu primer amigo en Palazo.' : `Ten ${m} amigos en Palazo.`), valor: (d) => d.amigos.length },
  { id: 'crear_pena', nombre: 'Fundador', categoria: 'social', glifo: 'pena', niveles: UNICO, servidor: true,
    descripcion: () => 'Crea una peña.', valor: (d) => Math.min(1, d.penas.filter((p) => p.creador === d.yo).length) },
  { id: 'pena_grande', nombre: 'Peña con peso', categoria: 'social', glifo: 'pena_grande', niveles: UNICO, servidor: true, unidad: 'miembros',
    descripcion: () => 'Pertenece a una peña de 8 o más miembros.', valor: (d) => Math.max(0, ...d.penas.filter((p) => p.miembros.some((m) => m.id === d.yo)).map((p) => p.miembros.length)) / 8 },

  { id: 'retos_ganados', nombre: 'Retador', categoria: 'retos', glifo: 'espadas', niveles: T3(1, 5, 15), servidor: true, unidad: 'retos',
    descripcion: (m) => (m === 1 ? 'Gana tu primer reto.' : `Gana ${m} retos.`), valor: (d) => d.retos.map((r) => retoConResultado(r, d.matches)).filter((r) => ganoReto(r, d.matches, d.yo) === true).length },
  { id: 'revancha', nombre: 'Revancha', categoria: 'retos', glifo: 'revancha', niveles: T3(1, 3, 10), servidor: true, unidad: 'revanchas',
    descripcion: (m) => (m === 1 ? 'Gana una revancha tras perder un reto.' : `Gana ${m} revanchas.`),
    valor: (d) => d.retos.filter((r) => r.revanchaDe).map((r) => retoConResultado(r, d.matches)).filter((r) => ganoReto(r, d.matches, d.yo) === true).length },

  { id: 'trotamundos', nombre: 'Trotamundos', categoria: 'extras', glifo: 'mundo', niveles: [{ nivel: 'unico', meta: 5 }], servidor: true, porPartidos: true, unidad: 'clubes',
    descripcion: (m) => `Juega partidos confirmados en ${m} clubes distintos.`, valor: (d) => clubesDistintosDe(d.yo, d.matches, d.clubes ?? []) },
  { id: 'de_la_casa', nombre: 'De la casa', categoria: 'extras', glifo: 'casa', niveles: [{ nivel: 'unico', meta: 20 }], servidor: true, porPartidos: true, unidad: 'partidos',
    descripcion: (m) => `Juega ${m} partidos confirmados en el mismo club.`, valor: (d) => maxPartidosEnUnClub(d.yo, d.matches, d.clubes ?? []) },

  { id: 'directo', nombre: 'En directo', categoria: 'extras', glifo: 'directo', niveles: UNICO, servidor: false,
    descripcion: () => 'Emite un partido en directo.', valor: (d) => (d.hitos?.emitido ? 1 : 0) },
  { id: 'grabacion', nombre: 'Para la posteridad', categoria: 'extras', glifo: 'camara', niveles: UNICO, servidor: false,
    descripcion: () => 'Graba un partido.', valor: (d) => (d.hitos?.grabado ? 1 : 0) },
]

export const logroPorId = (id: string) => LOGROS.find((l) => l.id === id)

/* ------------------------------ Estado ------------------------------ */

export interface EstadoLogro {
  def: LogroDef
  valor: number
  conseguidos: NivelLogro[]
  /** Mejor medalla conseguida */
  mejor: NivelLogro | null
  /** Siguiente meta (null si ya lo tiene todo) */
  siguiente: { nivel: NivelLogro; meta: number } | null
  /** 0–1 hacia la siguiente meta (1 si completado) */
  fraccion: number
}

export function estadoLogro(def: LogroDef, d: DatosLogros): EstadoLogro {
  const valor = Math.round(def.valor(d) * 100) / 100
  const conseguidos = def.niveles.filter((n) => valor >= n.meta).map((n) => n.nivel)
  const siguiente = def.niveles.find((n) => valor < n.meta) ?? null
  return {
    def, valor, conseguidos, mejor: conseguidos.length ? conseguidos[conseguidos.length - 1] : null,
    siguiente: siguiente ? { nivel: siguiente.nivel, meta: siguiente.meta } : null,
    fraccion: siguiente ? Math.max(0, Math.min(1, valor / siguiente.meta)) : 1,
  }
}

export const estadoLogros = (d: DatosLogros): EstadoLogro[] => LOGROS.map((l) => estadoLogro(l, d))

export interface MedallaConseguida { def: LogroDef; nivel: NivelLogro }

/** Todas las medallas conseguidas (una por logro y nivel) */
export function medallasConseguidas(estados: EstadoLogro[]): MedallaConseguida[] {
  return estados.flatMap((e) => e.conseguidos.map((nivel) => ({ def: e.def, nivel })))
}

/** Las mejores medallas (una por logro, la de mayor nivel), para la fila del perfil. */
export function mejoresMedallas(estados: EstadoLogro[], n = 5): MedallaConseguida[] {
  return estados
    .filter((e) => e.mejor)
    .map((e) => ({ def: e.def, nivel: e.mejor! }))
    .sort((a, b) => RANGO[b.nivel] - RANGO[a.nivel] || metaDe(b) - metaDe(a) || a.def.nombre.localeCompare(b.def.nombre))
    .slice(0, n)
}
const metaDe = (m: MedallaConseguida) => m.def.niveles.find((x) => x.nivel === m.nivel)?.meta ?? 0

/** Las mejores medallas a partir de lo guardado en el servidor (perfiles ajenos): ids y niveles. */
export function mejoresDeGuardados(guardados: { logro: string; nivel: NivelLogro }[], n = 5): MedallaConseguida[] {
  const porLogro = new Map<string, NivelLogro>()
  for (const g of guardados) {
    const act = porLogro.get(g.logro)
    if (!logroPorId(g.logro)) continue
    if (!act || RANGO[g.nivel] > RANGO[act]) porLogro.set(g.logro, g.nivel)
  }
  return [...porLogro.entries()]
    .map(([id, nivel]) => ({ def: logroPorId(id)!, nivel }))
    .sort((a, b) => RANGO[b.nivel] - RANGO[a.nivel] || metaDe(b) - metaDe(a) || a.def.nombre.localeCompare(b.def.nombre))
    .slice(0, n)
}

/** Texto del progreso: «7/10 partidos», «0,3/0,5 de nivel». */
export function textoProgreso(e: EstadoLogro): string {
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '').replace('.', ','))
  if (!e.siguiente) return 'Completado'
  if (e.def.id === 'pena_grande') return `${Math.min(8, Math.round(e.valor * 8))}/8 miembros`
  return `${f(Math.min(e.valor, e.siguiente.meta))}/${f(e.siguiente.meta)}${e.def.unidad ? ` ${e.def.unidad}` : ''}`
}

/* ------------------------------ Fechas ------------------------------ */

/**
 * Fecha real en que se consiguió una medalla basada solo en partidos: la del partido en que la cifra alcanzó la meta
 * (búsqueda binaria sobre los partidos por orden de fecha). null si no se puede deducir.
 */
export function fechaConseguido(def: LogroDef, meta: number, d: DatosLogros): string | null {
  if (!def.porPartidos) return null
  const propios = d.matches
    .filter((m) => m.estado === 'finalizado' && m.ganador && (m.parejaA.includes(d.yo) || m.parejaB.includes(d.yo)))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  const con = (k: number) => def.valor({ ...d, matches: propios.slice(0, k) })
  if (propios.length === 0 || con(propios.length) < meta) return null
  let lo = 1
  let hi = propios.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (con(mid) >= meta) hi = mid
    else lo = mid + 1
  }
  return propios[lo - 1].fecha
}

/** Clave estable «logro:nivel» */
export const claveLogro = (id: string, nivel: NivelLogro) => `${id}:${nivel}`
