/**
 * Catálogo de clubes (v0.15.0): lógica pura (distancias, búsqueda, duplicados, filtros, ranking, enlaces y validaciones).
 * Sin red ni almacenamiento: el estado vive en data/clubes.ts y las reglas de validación reflejan las de 0008_clubes.sql.
 */
import type { Match, OpenMatch } from '../data/types'
import { haversineKm, type Coord } from './distancia'
import type { Patrocinador } from './patrocinadores'
import { clubPlanVigente, type InfoPlanClub, type OrigenPlan, type PlanClub } from './planes'

export type TipoClub = 'indoor' | 'outdoor' | 'mixto'
export const TIPOS_CLUB: { id: TipoClub; nombre: string }[] = [
  { id: 'indoor', nombre: 'Cubierta (indoor)' }, { id: 'outdoor', nombre: 'Aire libre (outdoor)' }, { id: 'mixto', nombre: 'Mixto' },
]
export const NOMBRE_TIPO_CLUB: Record<TipoClub, string> = { indoor: 'Indoor', outdoor: 'Outdoor', mixto: 'Mixto' }

export const SERVICIOS_CLUB = [
  { id: 'vestuarios', nombre: 'Vestuarios' }, { id: 'duchas', nombre: 'Duchas' }, { id: 'parking', nombre: 'Parking' },
  { id: 'cafeteria', nombre: 'Cafetería' }, { id: 'tienda', nombre: 'Tienda' }, { id: 'alquiler_palas', nombre: 'Alquiler de palas' },
  { id: 'iluminacion', nombre: 'Iluminación' }, { id: 'accesible', nombre: 'Accesible' }, { id: 'wifi', nombre: 'Wi-Fi' },
] as const
export const nombreServicio = (id: string) => SERVICIOS_CLUB.find((s) => s.id === id)?.nombre ?? id

export const SUPERFICIES_CLUB = ['Césped artificial', 'Cristal', 'Moqueta', 'Hormigón poroso'] as const

export interface Club {
  id: string
  nombre: string
  direccion: string
  municipio: string
  lat: number
  lng: number
  pistas: number
  tipo: TipoClub
  superficie?: string
  servicios: string[]
  web?: string
  telefono?: string
  /** Quien lo propuso (null = cuenta borrada o dato de ejemplo) */
  creadoPor: string | null
  /** Solo lo cambia el dueño de la app por SQL; sin verificar se muestra «Añadido por la comunidad» */
  verificado: boolean
  /** Plan Club / Club Pro (0009): un club con plan en vigor tiene sus torneos sin límite. Usa `clubPlanVigente` (caducidad y verificación). */
  clubPlan?: PlanClub
  /** Inicio, fin y origen del plan (0014); sin fin = no caduca (plan puesto a mano) */
  planDesde?: string | null
  planHasta?: string | null
  planOrigen?: OrigenPlan | null
  /** El club ya gastó su prueba gratuita (0014) */
  pruebaUsada?: boolean
  /** Logos de patrocinadores del club (0012); solo los cambia su gestor (`creadoPor`) */
  patrocinadores?: Patrocinador[]
}

export type DatosClub = Omit<Club, 'id' | 'creadoPor' | 'verificado' | 'clubPlan' | 'planDesde' | 'planHasta' | 'planOrigen' | 'pruebaUsada' | 'patrocinadores'>

/** ¿Es el gestor del club (quien lo creó)? Gestiona sus patrocinadores aunque el club esté verificado. */
export const esGestorClub = (club: Pick<Club, 'creadoPor'>, uid: string | null | undefined): boolean => !!uid && club.creadoPor === uid

/** Distancia mínima (km) entre clubes distintos para no considerarlos el mismo sitio. */
export const RADIO_DUPLICADO_KM = 0.3
export const MAX_CLUBES_POR_DIA = 5
export const MAX_CLUBES_SEGUIDOS = 50
export const DIAS_RANKING_CLUB = 90

/* ------------------------------ Texto ------------------------------ */

/** Minúsculas, sin acentos y solo letras/números separados por un espacio (igual que club_normalizar en SQL). */
export function normalizarClub(t: string): string {
  return (t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const PALABRAS_VACIAS = new Set(['club', 'padel', 'de', 'del', 'la', 'el', 'los', 'las', 'real', 'y', 'center', 'centro'])
const claves = (t: string) => normalizarClub(t).split(' ').filter((w) => w && !PALABRAS_VACIAS.has(w))

/** ¿Se parecen dos nombres de club? Iguales, uno dentro del otro o con la mayoría de palabras en común. */
export function nombresParecidos(a: string, b: string): boolean {
  const na = normalizarClub(a)
  const nb = normalizarClub(b)
  if (!na || !nb) return false
  if (na === nb) return true
  const ka = claves(a)
  const kb = claves(b)
  if (ka.length === 0 || kb.length === 0) return false
  const sa = new Set(ka)
  const comunes = kb.filter((w) => sa.has(w)).length
  if (comunes === 0) return false
  // Las palabras clave de uno están todas en el otro («Chamartín» ⊂ «Chamartín Madrid»)
  if (comunes === new Set(kb).size || comunes === sa.size) return true
  if (na.includes(nb) || nb.includes(na)) return true
  return comunes / new Set([...ka, ...kb]).size >= 0.6
}

/** Iniciales para el «logotipo» de un club (sin fotos): dos letras. */
export function inicialesClub(nombre: string): string {
  const p = claves(nombre)
  const base = p.length ? p : normalizarClub(nombre).split(' ').filter(Boolean)
  const letras = base.length === 1 ? base[0].slice(0, 2) : base.slice(0, 2).map((w) => w[0]).join('')
  return (letras || '?').toUpperCase()
}

/** Color estable por club (para la inicial). */
export function colorClub(id: string): string {
  const colores = ['#2a9d8f', '#e76f51', '#6a4c93', '#277da1', '#c9184a', '#43aa8b', '#e9a100', '#577590']
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return colores[h % colores.length]
}

/* ------------------------------ Distancia y orden ------------------------------ */

export interface ClubDist { club: Club; km: number | null }

/** Clubes con su distancia; más cercano primero. Sin ubicación, por nombre. */
export function clubesPorDistancia(clubes: Club[], desde: Coord | null): ClubDist[] {
  const l = clubes.map((club) => ({ club, km: desde ? haversineKm(desde, club) : null }))
  return l.sort((a, b) => (a.km !== null && b.km !== null && a.km !== b.km ? a.km - b.km : a.club.nombre.localeCompare(b.club.nombre, 'es')))
}

/** Búsqueda por nombre, municipio o dirección (sin acentos ni mayúsculas); todas las palabras deben aparecer. */
export function buscarClubes<T extends { club: Club }>(lista: T[], texto: string): T[] {
  const ws = normalizarClub(texto).split(' ').filter(Boolean)
  if (!ws.length) return lista
  return lista.filter(({ club }) => {
    const hay = normalizarClub(`${club.nombre} ${club.municipio} ${club.direccion}`)
    return ws.every((w) => hay.includes(w))
  })
}

/* ------------------------------ Duplicados ------------------------------ */

export interface Duplicado { club: Club; motivo: 'nombre' | 'cerca' | 'ambos'; km: number }

/** Clubes ya existentes con nombre parecido o a menos de 300 m del punto: se sugieren antes de crear uno nuevo. */
export function duplicadosCercanos(clubes: Club[], nuevo: { nombre: string; lat: number; lng: number }, excluirId?: string): Duplicado[] {
  const out: Duplicado[] = []
  for (const c of clubes) {
    if (c.id === excluirId) continue
    const km = haversineKm(nuevo, c)
    const cerca = km < RADIO_DUPLICADO_KM
    // El nombre solo cuenta si no está muy lejos (a 200 km «Club Padel Norte» es otro club)
    const nombre = !!nuevo.nombre.trim() && km < 25 && nombresParecidos(nuevo.nombre, c.nombre)
    if (cerca || nombre) out.push({ club: c, motivo: cerca && nombre ? 'ambos' : cerca ? 'cerca' : 'nombre', km })
  }
  return out.sort((a, b) => a.km - b.km)
}

/** El servidor rechaza el mismo nombre (normalizado) a menos de 300 m. */
export const esDuplicadoExacto = (clubes: Club[], d: { nombre: string; lat: number; lng: number }, excluirId?: string) =>
  clubes.some((c) => c.id !== excluirId && normalizarClub(c.nombre) === normalizarClub(d.nombre) && haversineKm(d, c) < RADIO_DUPLICADO_KM)

/* ------------------------------ Vínculo con partidos ------------------------------ */

/** Id del club del catálogo cuyo nombre coincide (sin mayúsculas ni acentos) con el texto, solo si es único. */
export function resolverClubPorNombre(texto: string | undefined, clubes: Club[]): string | undefined {
  const n = normalizarClub(texto ?? '')
  if (!n) return undefined
  const c = clubes.filter((x) => normalizarClub(x.nombre) === n)
  return c.length === 1 ? c[0].id : undefined
}

/** Club (id) de un partido: el vinculado o, si no lo hay, el que coincide por nombre. */
export const clubIdDe = (o: { clubId?: string; club?: string }, clubes: Club[]): string | undefined => o.clubId ?? resolverClubPorNombre(o.club, clubes)

/* ------------------------------ Partidos abiertos y torneos del club ------------------------------ */

/** Partidos abiertos públicos y futuros en el club (nunca «solo peña»: esos solo los ven sus miembros). */
export function abiertosDelClub(abiertos: OpenMatch[], clubId: string, clubes: Club[], ahora = Date.now(), visibles: (o: OpenMatch) => boolean = () => true): OpenMatch[] {
  return abiertos
    .filter((o) => clubIdDe(o, clubes) === clubId && Date.parse(o.fecha) >= ahora && visibles(o))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
}

/* ------------------------------ Filtros ------------------------------ */

export interface FiltrosClubes {
  /** Distancia máxima en km (null = sin límite; requiere ubicación) */
  maxKm: number | null
  tipo: 'todos' | 'indoor' | 'outdoor'
  conAbiertos: boolean
  favoritos: boolean
}
export const FILTROS_CLUBES_INICIALES: FiltrosClubes = { maxKm: null, tipo: 'todos', conAbiertos: false, favoritos: false }

/** Un club «outdoor» filtra también los mixtos (tienen pistas al aire libre) y lo mismo con indoor. */
const tipoCoincide = (t: TipoClub, f: FiltrosClubes['tipo']) => f === 'todos' || t === f || t === 'mixto'

export function filtrarClubes(
  lista: ClubDist[], f: FiltrosClubes, abiertosPorClub: Map<string, number>, seguidos: Set<string>,
): ClubDist[] {
  return lista.filter(({ club, km }) =>
    (f.maxKm === null || km === null || km <= f.maxKm) &&
    tipoCoincide(club.tipo, f.tipo) &&
    (!f.conAbiertos || (abiertosPorClub.get(club.id) ?? 0) > 0) &&
    (!f.favoritos || seguidos.has(club.id)))
}

export const hayFiltrosClubes = (f: FiltrosClubes) => f.maxKm !== null || f.tipo !== 'todos' || f.conAbiertos || f.favoritos

/** Número de partidos abiertos públicos y futuros por club (para el filtro «con partidos abiertos»). */
export function contarAbiertosPorClub(abiertos: OpenMatch[], clubes: Club[], ahora = Date.now(), visibles: (o: OpenMatch) => boolean = () => true): Map<string, number> {
  const m = new Map<string, number>()
  for (const o of abiertos) {
    if (Date.parse(o.fecha) < ahora || !visibles(o)) continue
    const id = clubIdDe(o, clubes)
    if (id) m.set(id, (m.get(id) ?? 0) + 1)
  }
  return m
}

/* ------------------------------ Ranking del club ------------------------------ */

export interface FilaRankingClub { jugador: string; partidos: number; victorias: number; nivel: number }

const confirmado = (m: Match) => m.estado === 'finalizado' && (m.confirmacion ?? 'confirmado') === 'confirmado' && m.ganador !== null

/** Partidos confirmados jugados en el club en los últimos 90 días. */
export function partidosDelClub(matches: Match[], clubId: string, clubes: Club[], ahora = Date.now(), dias = DIAS_RANKING_CLUB): Match[] {
  const desde = ahora - dias * 86400000
  return matches.filter((m) => confirmado(m) && Date.parse(m.fecha) >= desde && Date.parse(m.fecha) <= ahora + 86400000 && clubIdDe(m, clubes) === clubId)
}

/** Ranking: más partidos confirmados allí en 90 días; desempata por victorias y nivel. Máx. 20 filas. */
export function rankingDelClub(matches: Match[], clubId: string, clubes: Club[], nivelDe: (id: string) => number, ahora = Date.now()): FilaRankingClub[] {
  const por = new Map<string, FilaRankingClub>()
  for (const m of partidosDelClub(matches, clubId, clubes, ahora)) {
    for (const [lado, ids] of [['A', m.parejaA], ['B', m.parejaB]] as const) {
      for (const id of ids) {
        const f = por.get(id) ?? { jugador: id, partidos: 0, victorias: 0, nivel: nivelDe(id) }
        f.partidos++
        if (m.ganador === lado) f.victorias++
        por.set(id, f)
      }
    }
  }
  return [...por.values()].sort((a, b) => b.partidos - a.partidos || b.victorias - a.victorias || b.nivel - a.nivel).slice(0, 20)
}

/** Partidos confirmados este mes natural en el club. */
export function partidosEsteMes(matches: Match[], clubId: string, clubes: Club[], ahora = Date.now()): number {
  const d = new Date(ahora)
  const inicio = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
  return matches.filter((m) => confirmado(m) && Date.parse(m.fecha) >= inicio && Date.parse(m.fecha) <= ahora && clubIdDe(m, clubes) === clubId).length
}

/** Número de clubes distintos del catálogo en los que ha jugado un jugador (partidos confirmados). */
export function clubesDistintosDe(id: string, matches: Match[], clubes: Club[]): number {
  return new Set(matches.filter((m) => confirmado(m) && (m.parejaA.includes(id) || m.parejaB.includes(id))).map((m) => clubIdDe(m, clubes)).filter(Boolean)).size
}

/** Máximo de partidos confirmados de un jugador en un mismo club del catálogo. */
export function maxPartidosEnUnClub(id: string, matches: Match[], clubes: Club[]): number {
  const n = new Map<string, number>()
  for (const m of matches) {
    if (!confirmado(m) || !(m.parejaA.includes(id) || m.parejaB.includes(id))) continue
    const c = clubIdDe(m, clubes)
    if (c) n.set(c, (n.get(c) ?? 0) + 1)
  }
  return Math.max(0, ...n.values())
}

/* ------------------------------ Enlaces ------------------------------ */

const coordTxt = (c: Coord) => `${c.lat.toFixed(6)},${c.lng.toFixed(6)}`

/** Enlaces «Cómo llegar» con las coordenadas del club (no se envía nada del usuario). */
export function enlacesComoLlegar(c: Coord): { google: string; apple: string } {
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${coordTxt(c)}`,
    apple: `https://maps.apple.com/?daddr=${coordTxt(c)}&dirflg=d`,
  }
}

/** Enlace de llamada: solo dígitos y «+». null si el número no es válido. */
export function enlaceTelefono(t?: string): string | null {
  if (!t || !TELEFONO_OK.test(t)) return null
  return `tel:${t.replace(/[^\d+]/g, '')}`
}

/** Web del club: solo http(s). */
export function enlaceWeb(w?: string): string | null {
  if (!w) return null
  try {
    const u = new URL(w)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

/** Nombre corto del dominio para mostrar en el botón «Web». */
export const dominioWeb = (w: string) => { try { return new URL(w).hostname.replace(/^www\./, '') } catch { return w } }

/* ------------------------------ Validación ------------------------------ */

const TELEFONO_OK = /^[0-9 +().-]{6,30}$/
const WEB_OK = /^https?:\/\/[^\s]+$/i

export type ErroresClub = Partial<Record<'nombre' | 'direccion' | 'municipio' | 'ubicacion' | 'pistas' | 'tipo' | 'superficie' | 'web' | 'telefono', string>>

/** Mismas reglas que crear_club() en el servidor. */
export function validarClub(d: Partial<DatosClub> & { lat?: number | null; lng?: number | null }): ErroresClub {
  const e: ErroresClub = {}
  const largo = (s: string | undefined) => (s ?? '').trim().length
  if (largo(d.nombre) < 2 || largo(d.nombre) > 80) e.nombre = 'El nombre debe tener entre 2 y 80 caracteres.'
  if (largo(d.direccion) < 3 || largo(d.direccion) > 200) e.direccion = 'Escribe la dirección (3 a 200 caracteres).'
  if (largo(d.municipio) < 2 || largo(d.municipio) > 80) e.municipio = 'Indica el municipio.'
  if (typeof d.lat !== 'number' || typeof d.lng !== 'number' || !Number.isFinite(d.lat) || !Number.isFinite(d.lng) || Math.abs(d.lat) > 90 || Math.abs(d.lng) > 180) {
    e.ubicacion = 'Elige la ubicación del club en el mapa, con tu ubicación o buscando la dirección.'
  }
  if (!Number.isInteger(d.pistas) || (d.pistas as number) < 1 || (d.pistas as number) > 60) e.pistas = 'El número de pistas debe estar entre 1 y 60.'
  if (!d.tipo || !TIPOS_CLUB.some((t) => t.id === d.tipo)) e.tipo = 'Elige el tipo de pistas.'
  if (d.superficie && (largo(d.superficie) < 2 || largo(d.superficie) > 30)) e.superficie = 'La superficie debe tener entre 2 y 30 caracteres.'
  if (d.web && (d.web.length > 200 || !WEB_OK.test(d.web.trim()))) e.web = 'La web debe empezar por http:// o https://.'
  if (d.telefono && !TELEFONO_OK.test(d.telefono.trim())) e.telefono = 'Teléfono no válido (solo cifras, espacios y + ( ) . -).'
  return e
}

/** Limpia y ordena los datos antes de guardarlos (servicios conocidos y sin repetir, opcionales vacíos fuera). */
export function limpiarDatosClub(d: DatosClub): DatosClub {
  const servicios = [...new Set(d.servicios)].filter((s) => SERVICIOS_CLUB.some((x) => x.id === s)).sort()
  return {
    nombre: d.nombre.trim().replace(/\s+/g, ' '), direccion: d.direccion.trim(), municipio: d.municipio.trim(), lat: d.lat, lng: d.lng,
    pistas: d.pistas, tipo: d.tipo, servicios,
    ...(d.superficie?.trim() ? { superficie: d.superficie.trim() } : {}),
    ...(d.web?.trim() ? { web: d.web.trim() } : {}),
    ...(d.telefono?.trim() ? { telefono: d.telefono.trim() } : {}),
  }
}

/** Mensaje claro para un error devuelto por las funciones del servidor. */
export function traducirErrorClub(msg: string): string {
  const m = msg.toLowerCase()
  const tabla: [RegExp, string][] = [
    [/club_limite/, 'Has propuesto 5 clubes hoy. Vuelve a intentarlo mañana.'],
    [/club_duplicado/, 'Ya existe un club con ese nombre en ese lugar.'],
    [/club_no_editable/, 'Solo puede editarlo quien lo añadió y mientras no esté verificado.'],
    [/club_no_existe/, 'Ese club ya no existe.'],
    [/club_seguidos_limite/, 'Ya sigues 50 clubes: deja de seguir alguno primero.'],
    [/club_nombre/, 'El nombre del club no es válido.'],
    [/club_direccion/, 'La dirección no es válida.'],
    [/club_municipio/, 'El municipio no es válido.'],
    [/club_ubicacion/, 'La ubicación no es válida.'],
    [/club_pistas/, 'El número de pistas no es válido.'],
    [/club_web/, 'La web no es válida.'],
    [/club_telefono/, 'El teléfono no es válido.'],
  ]
  return tabla.find(([r]) => r.test(m))?.[1] ?? 'No se pudo guardar el club. Inténtalo de nuevo.'
}

/** ¿El usuario puede editar el club? Quien lo creó y mientras no esté verificado. */
export const puedeEditarClub = (c: Club, yo: string) => c.creadoPor === yo && !c.verificado

/** ¿Los torneos de este club están exentos de los límites del plan? (plan Club o Club Pro en vigor: sin caducar y verificado, o prueba) */
export const clubExentoDePlan = (c: InfoPlanClub | undefined | null, ahora: number = Date.now()): boolean => clubPlanVigente(c, ahora) !== null
