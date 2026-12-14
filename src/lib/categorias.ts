/**
 * Categorías de un torneo (v0.18): un torneo puede tener 1..N categorías (Masculino 3ª, Femenino 3ª, Mixto A…), cada una con
 * su formato, sus parejas, su cuadro y su campeón. Lo común (nombre, fecha, club, pistas, organizador) vive en el torneo.
 *
 * Compatibilidad: un torneo SIN `categorias` es un torneo con una única categoría implícita (id '') cuyos datos son los campos
 * del propio torneo. Para no reescribir la lógica de cada formato (que trabaja sobre un `Tournament`), una categoría se «proyecta»
 * como un Tournament (`vistaCategoria`) y se vuelve a escribir en el torneo (`aplicarVista`). El id de esa vista es compuesto
 * (`<torneo>#<categoría>`), de modo que las acciones existentes apuntan solas a la categoría correcta.
 * Todo es lógica pura, sin React ni red.
 */
import type { CategoriaTorneo, EstadoTorneo, FormatoTorneo, Pareja, Tournament } from '../data/types'

export const SEP_CATEGORIA = '#'
export const MAX_CATEGORIAS = 12
export const MAX_NOMBRE_CATEGORIA = 40
export const MAX_PLAZAS = 128

/** Campos de un torneo que pertenecen a cada categoría (el resto es común). */
const CAMPOS_CATEGORIA = [
  'formato', 'estado', 'parejas', 'sueltos', 'partidos', 'configSocial', 'rondasSociales', 'participantesSociales', 'semillaSocial',
  'opciones', 'configAbierto', 'consolacion', 'grupos', 'cuadroFinal', 'semillasFinal',
] as const

/** Sugerencias rápidas del selector: sexo × nivel, y niveles A/B. */
export const SEXOS_CATEGORIA = ['Masculino', 'Femenino', 'Mixto'] as const
export const NIVELES_CATEGORIA = ['1ª', '2ª', '3ª', '4ª', '5ª', 'A', 'B'] as const
export function sugerenciasCategoria(): string[] {
  return SEXOS_CATEGORIA.flatMap((s) => NIVELES_CATEGORIA.map((n) => `${s} ${n}`))
}

/** «3ª» + «Mixto» -> «Mixto 3ª»: las sugerencias se combinan (sexo y nivel) sobre lo que ya haya escrito. */
export function conSexo(nombre: string, sexo: string): string {
  const resto = nombre.replace(/^(Masculino|Femenino|Mixto)\s*/, '').trim()
  return resto ? `${sexo} ${resto}` : sexo
}
export function conNivel(nombre: string, nivel: string): string {
  return `${nombre.replace(new RegExp(`(^|\\s)(${NIVELES_CATEGORIA.join('|')})$`), '').trim()} ${nivel}`.trim()
}

/* ---------- Ids ---------- */

export const idCompuesto = (torneoId: string, catId: string) => (catId ? `${torneoId}${SEP_CATEGORIA}${catId}` : torneoId)

export function separarId(id: string): { torneoId: string; catId: string } {
  const i = id.indexOf(SEP_CATEGORIA)
  return i < 0 ? { torneoId: id, catId: '' } : { torneoId: id.slice(0, i), catId: id.slice(i + 1) }
}

/* ---------- Lectura ---------- */

export const tieneCategorias = (t: Pick<Tournament, 'categorias'>): boolean => !!t.categorias?.length

/** ¿Hay que mostrar selector de categoría? (con una sola categoría no: el torneo se ve como siempre) */
export const variasCategorias = (t: Pick<Tournament, 'categorias'>): boolean => (t.categorias?.length ?? 0) > 1

/** Categorías del torneo; sin `categorias`, una implícita (id '', sin nombre) con los datos del propio torneo. */
export function categoriasDe(t: Tournament): CategoriaTorneo[] {
  if (t.categorias?.length) return t.categorias
  return [{
    id: '', nombre: '', formato: t.formato, estado: t.estado, parejas: t.parejas, sueltos: t.sueltos, partidos: t.partidos,
    ...(t.configSocial ? { configSocial: t.configSocial } : {}),
    ...(t.rondasSociales ? { rondasSociales: t.rondasSociales } : {}),
    ...(t.participantesSociales ? { participantesSociales: t.participantesSociales } : {}),
    ...(t.semillaSocial !== undefined ? { semillaSocial: t.semillaSocial } : {}),
    ...(t.opciones ? { opciones: t.opciones } : {}),
    ...(t.configAbierto ? { configAbierto: t.configAbierto } : {}),
    ...(t.consolacion ? { consolacion: t.consolacion } : {}),
    ...(t.grupos ? { grupos: t.grupos } : {}),
    ...(t.cuadroFinal ? { cuadroFinal: t.cuadroFinal } : {}),
    ...(t.semillasFinal ? { semillasFinal: t.semillasFinal } : {}),
  }]
}

/** Torneo proyectado a una categoría (id compuesto). Sin categorías devuelve el propio torneo. */
export function vistaCategoria(t: Tournament, catId: string): Tournament {
  if (!t.categorias?.length) return t
  const c = t.categorias.find((x) => x.id === catId) ?? t.categorias[0]
  const base: Record<string, unknown> = { ...t }
  for (const k of CAMPOS_CATEGORIA) delete base[k]
  delete base.categorias
  delete base.horario
  const opciones = c.opciones || t.horario ? { ...(c.opciones ?? {}), ...(t.horario ? { horario: t.horario } : {}) } : undefined
  const v = { ...base, id: idCompuesto(t.id, c.id) } as unknown as Tournament
  for (const k of CAMPOS_CATEGORIA) {
    const val = k === 'opciones' ? opciones : c[k]
    if (val !== undefined) (v as unknown as Record<string, unknown>)[k] = val
  }
  return v
}

/** Una vista por categoría (o el propio torneo si no tiene). */
export const vistasDe = (t: Tournament): Tournament[] => (t.categorias?.length ? t.categorias.map((c) => vistaCategoria(t, c.id)) : [t])

/** Categoría seleccionada de una lista (la primera si el id ya no existe). */
export const categoriaActiva = (t: Tournament, catId: string): CategoriaTorneo => categoriasDe(t).find((c) => c.id === catId) ?? categoriasDe(t)[0]

/** Estado del torneo a partir de sus categorías: inscripción si siguen todas abiertas, finalizado si han acabado todas. */
export function estadoAgregado(cats: Pick<CategoriaTorneo, 'estado'>[]): EstadoTorneo {
  if (cats.every((c) => c.estado === 'finalizado')) return 'finalizado'
  if (cats.every((c) => c.estado === 'inscripcion')) return 'inscripcion'
  return 'en_curso'
}

/** Escribe en el torneo lo que ha cambiado una categoría (vista modificada) y recalcula el estado agregado. */
export function aplicarVista(t: Tournament, catId: string, v: Tournament): Tournament {
  if (!t.categorias?.length) return { ...v, id: t.id }
  const categorias = t.categorias.map((c) => {
    if (c.id !== catId) return c
    const nueva: Record<string, unknown> = { id: c.id, nombre: c.nombre, ...(c.plazas !== undefined ? { plazas: c.plazas } : {}) }
    for (const k of CAMPOS_CATEGORIA) {
      if (k === 'opciones') {
        if (v.opciones) {
          const { horario: _h, ...resto } = v.opciones
          if (Object.keys(resto).length) nueva.opciones = resto
        }
      } else if (v[k] !== undefined) nueva[k] = v[k]
    }
    return nueva as unknown as CategoriaTorneo
  })
  return { ...t, categorias, estado: estadoAgregado(categorias) }
}

/* ---------- Participantes y límites ---------- */

/** Jugadores distintos del torneo (suma de todas las categorías: un jugador en dos categorías cuenta una vez). */
export function jugadoresDeTorneo(t: Tournament): string[] {
  const set = new Set<string>()
  for (const c of categoriasDe(t)) {
    c.sueltos.forEach((j) => set.add(j))
    c.parejas.forEach((p) => p.jugadores.forEach((j) => set.add(j)))
    if (c.formato !== 'rey') c.participantesSociales?.forEach((j) => set.add(j))
  }
  return [...set]
}

export const juegaEnTorneo = (t: Tournament, id: string): boolean => jugadoresDeTorneo(t).includes(id)

/** Categorías en las que está inscrito el jugador. */
export const categoriasDeJugador = (t: Tournament, id: string): CategoriaTorneo[] =>
  categoriasDe(t).filter((c) => c.sueltos.includes(id) || c.parejas.some((p) => p.jugadores.includes(id)) || (c.formato !== 'rey' && !!c.participantesSociales?.includes(id)))

const individual = (f: FormatoTorneo) => f === 'americano' || f === 'mexicano'

/** Plazas ocupadas: parejas (los sueltos cuentan por parejas completas) o jugadores en americano/mexicano. */
export function ocupacion(c: Pick<CategoriaTorneo, 'formato' | 'parejas' | 'sueltos'>): number {
  return individual(c.formato) ? c.sueltos.length + c.parejas.length * 2 : c.parejas.length + Math.ceil(c.sueltos.length / 2)
}

export const unidadPlazas = (f: FormatoTorneo) => (individual(f) ? 'jugadores' : 'parejas')

/** Plazas libres (null = ilimitadas). */
export const plazasLibres = (c: Pick<CategoriaTorneo, 'formato' | 'parejas' | 'sueltos' | 'plazas'>): number | null =>
  c.plazas === undefined ? null : Math.max(0, c.plazas - ocupacion(c))

/** ¿Caben `nuevos` más (1 jugador suelto o 1 pareja = 1 en formatos de parejas; 1 o 2 jugadores en individuales)? */
export function cabeEnCategoria(c: Pick<CategoriaTorneo, 'formato' | 'parejas' | 'sueltos' | 'plazas'>, jugadoresNuevos: number): boolean {
  if (c.plazas === undefined) return true
  const despues = individual(c.formato)
    ? ocupacion(c) + jugadoresNuevos
    : c.parejas.length + (jugadoresNuevos === 2 ? 1 : 0) + Math.ceil((c.sueltos.length + (jugadoresNuevos === 1 ? 1 : 0)) / 2)
  return despues <= c.plazas
}

export const textoPlazas = (c: Pick<CategoriaTorneo, 'formato' | 'parejas' | 'sueltos' | 'plazas'>): string => {
  const o = ocupacion(c)
  const u = unidadPlazas(c.formato)
  if (c.plazas === undefined) return `${o} ${u}`
  const libres = plazasLibres(c) as number
  return libres === 0 ? `Completa · ${o}/${c.plazas} ${u}` : `${o}/${c.plazas} ${u} · ${libres} ${libres === 1 ? 'plaza libre' : 'plazas libres'}`
}

/* ---------- Creación y validación ---------- */

export const normalizarNombreCategoria = (n: string) => n.replace(/\s+/g, ' ').trim().slice(0, MAX_NOMBRE_CATEGORIA)

export interface BorradorCategoria {
  nombre: string
  plazas?: number
  formato: FormatoTorneo
  opciones?: CategoriaTorneo['opciones']
  configSocial?: CategoriaTorneo['configSocial']
  configAbierto?: CategoriaTorneo['configAbierto']
}

export function validarCategorias(b: Pick<BorradorCategoria, 'nombre' | 'plazas'>[]): string | null {
  if (b.length < 1) return 'Añade al menos una categoría.'
  if (b.length > MAX_CATEGORIAS) return `Máximo ${MAX_CATEGORIAS} categorías.`
  const vistos = new Set<string>()
  for (const c of b) {
    const n = normalizarNombreCategoria(c.nombre)
    if (!n) return 'Cada categoría necesita un nombre.'
    if (vistos.has(n.toLowerCase())) return `La categoría «${n}» está repetida.`
    vistos.add(n.toLowerCase())
    if (c.plazas !== undefined && (!Number.isInteger(c.plazas) || c.plazas < 2 || c.plazas > MAX_PLAZAS)) return `Las plazas de «${n}» deben estar entre 2 y ${MAX_PLAZAS}.`
  }
  return null
}

/** Categorías nuevas (ids estables `c1`, `c2`…) a partir de los borradores del formulario. */
export function crearCategorias(b: BorradorCategoria[]): CategoriaTorneo[] {
  return b.map((x, i) => ({
    id: `c${i + 1}`,
    nombre: normalizarNombreCategoria(x.nombre),
    ...(x.plazas !== undefined ? { plazas: x.plazas } : {}),
    formato: x.formato,
    estado: 'inscripcion' as const,
    parejas: [],
    sueltos: [],
    partidos: [],
    ...(x.configSocial ? { configSocial: x.configSocial } : {}),
    ...(x.opciones ? { opciones: x.opciones } : {}),
    ...(x.configAbierto ? { configAbierto: x.configAbierto } : {}),
  }))
}

/* ---------- Gestión de inscritos ---------- */

export type ResultadoMover = { t: Tournament } | { error: string }

/**
 * Mueve una pareja (o un jugador suelto) de categoría antes de empezar. `quien` es el id de la pareja o del jugador suelto.
 * Respeta las plazas de la categoría de destino y no admite duplicar al jugador en ella.
 */
export function moverInscrito(t: Tournament, quien: string, desde: string, hasta: string): ResultadoMover {
  if (t.estado !== 'inscripcion') return { error: 'Solo se puede mover antes de empezar el torneo.' }
  const cats = categoriasDe(t)
  const o = cats.find((c) => c.id === desde)
  const d = cats.find((c) => c.id === hasta)
  if (!o || !d || o.id === d.id) return { error: 'Elige otra categoría.' }
  const pareja: Pareja | undefined = o.parejas.find((p) => p.id === quien)
  const suelto = pareja ? undefined : o.sueltos.find((s) => s === quien)
  if (!pareja && !suelto) return { error: 'No está inscrito en esa categoría.' }
  const jugadores = pareja ? pareja.jugadores : [quien]
  const ya = jugadores.find((j) => d.sueltos.includes(j) || d.parejas.some((p) => p.jugadores.includes(j)))
  if (ya) return { error: 'Ya está inscrito en la categoría de destino.' }
  if (!cabeEnCategoria(d, jugadores.length)) return { error: `«${d.nombre}» está completa.` }
  const categorias = cats.map((c) => {
    if (c.id === o.id) return { ...c, parejas: c.parejas.filter((p) => p.id !== quien), sueltos: c.sueltos.filter((s) => s !== quien) }
    if (c.id === d.id) return { ...c, parejas: pareja ? [...c.parejas, pareja] : c.parejas, sueltos: suelto ? [...c.sueltos, quien] : c.sueltos }
    return c
  })
  return { t: { ...t, categorias } }
}

/** Error que impide cerrar la inscripción e iniciar (null = se puede). Cada categoría necesita participantes suficientes. */
export function errorIniciarCategoria(c: CategoriaTorneo): string | null {
  const min = individual(c.formato) ? 4 : 2
  const n = individual(c.formato) ? c.sueltos.length + c.parejas.length * 2 : c.parejas.length + Math.floor(c.sueltos.length / 2)
  return n < min ? `«${c.nombre || 'La categoría'}» necesita al menos ${min} ${unidadPlazas(c.formato)} (hay ${n}).` : null
}

export const eliminarCategoriaVacia = (t: Tournament, catId: string): Tournament => {
  const c = t.categorias?.find((x) => x.id === catId)
  if (!t.categorias || !c || t.estado !== 'inscripcion' || t.categorias.length < 2 || c.parejas.length || c.sueltos.length) return t
  return { ...t, categorias: t.categorias.filter((x) => x.id !== catId) }
}

/* ---------- Campeón ---------- */

/** Etiqueta corta de la categoría para chips («Masculino 3ª»); vacía en torneos sin categorías visibles. */
export const etiquetaCategoria = (t: Tournament, catId: string): string => (variasCategorias(t) ? (categoriasDe(t).find((c) => c.id === catId)?.nombre ?? '') : '')
