/**
 * Patrocinadores en el directo (v0.21.0): lógica pura. Logos (URL del servidor o data URL pequeña en local), validación de
 * archivos, redimensionado, herencia club → torneo → directo, rotación en pantalla y mensaje del canal del marcador.
 * Sin React ni red (salvo `redimensionarLogo`, que usa canvas del navegador y se puede sustituir en los tests).
 * Los límites se repiten en supabase/migrations/0012_patrocinadores.sql (`patrocinadores_validos`).
 */
import type { IdPlan, InfoPlanClub } from './planes'
import { clubPlanVigente, limitesDe } from './planes'

export interface Patrocinador {
  /** Identificador estable dentro de la lista */
  id: string
  /** https (Supabase Storage) o data URL de imagen (modo local/demo) */
  url: string
  nombre?: string
}

export const MAX_PATROCINADORES = 8
export const MAX_LADO_LOGO = 400
export const MAX_BYTES_LOGO = 150 * 1024
export const MAX_BYTES_ENTRADA = 15 * 1024 * 1024
export const MAX_NOMBRE_PATRO = 40
/** Tipos que se aceptan al elegir el archivo (SVG queda fuera: no se rasteriza). */
export const TIPOS_LOGO = ['image/png', 'image/jpeg', 'image/webp'] as const
/** Una data URL de 150 KB ocupa ~200 000 caracteres en base64. */
export const MAX_URL_DATOS = 210_000
export const MAX_URL_HTTPS = 500
/** Cambio de logos en pantalla */
export const PERIODO_ROTACION_MS = 6000
export const BUCKET_PATROCINADORES = 'patrocinadores'

const RE_DATA = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/
const RE_ID = /^[A-Za-z0-9_-]{1,40}$/

/* ------------------------------ Archivo ------------------------------ */

/** Motivo por el que un archivo no sirve como logo (null = vale). Solo mira tipo y tamaño de entrada. */
export function validarArchivoLogo(f: { type: string; size: number }): string | null {
  if (!(TIPOS_LOGO as readonly string[]).includes(f.type)) return f.type === 'image/svg+xml' ? 'Los SVG no se admiten: sube un PNG, JPG o WebP.' : 'Elige una imagen PNG, JPG o WebP.'
  if (f.size <= 0) return 'El archivo está vacío.'
  if (f.size > MAX_BYTES_ENTRADA) return 'La imagen es demasiado grande (máximo 15 MB).'
  return null
}

/** Tamaño que cabe en un cuadrado de `max` px sin deformar ni ampliar. */
export function dimensionesLogo(ancho: number, alto: number, max = MAX_LADO_LOGO): { ancho: number; alto: number } {
  if (!(ancho > 0) || !(alto > 0)) return { ancho: 1, alto: 1 }
  const k = Math.min(1, max / Math.max(ancho, alto))
  return { ancho: Math.max(1, Math.round(ancho * k)), alto: Math.max(1, Math.round(alto * k)) }
}

/** Calidades que se prueban (de mayor a menor) y factores de reducción si aún pesa demasiado. */
export const CALIDADES_LOGO = [0.9, 0.8, 0.7, 0.55, 0.4] as const
export const ESCALAS_LOGO = [1, 0.8, 0.6, 0.45] as const

/**
 * Busca la mejor compresión que quepa en `maxBytes`. `codificar(escala, calidad)` devuelve el archivo resultante (lo da el
 * llamador: en el navegador, un canvas; en los tests, un simulador). Lanza si ni con la mínima calidad y escala cabe.
 */
export async function comprimirLogo<B extends { size: number }>(codificar: (escala: number, calidad: number) => Promise<B>, maxBytes = MAX_BYTES_LOGO): Promise<B> {
  for (const escala of ESCALAS_LOGO) {
    for (const calidad of CALIDADES_LOGO) {
      const b = await codificar(escala, calidad)
      if (b.size <= maxBytes) return b
    }
  }
  throw new Error('No se pudo reducir la imagen a 150 KB. Prueba con otra más sencilla.')
}

export interface LogoProcesado { blob: Blob; tipo: 'image/webp' | 'image/png'; extension: 'webp' | 'png' }

/** Carga el archivo, lo reduce a 400 px de lado y lo comprime a ≤ 150 KB (WebP; PNG si el navegador no codifica WebP). */
export async function redimensionarLogo(archivo: File): Promise<LogoProcesado> {
  const error = validarArchivoLogo(archivo)
  if (error) throw new Error(error)
  let origen: ImageBitmap | HTMLImageElement
  try {
    origen = typeof createImageBitmap === 'function' ? await createImageBitmap(archivo) : await cargarImagen(archivo)
  } catch {
    throw new Error('No se pudo leer la imagen. Prueba con otro archivo.')
  }
  const w = 'naturalWidth' in origen ? origen.naturalWidth : origen.width
  const h = 'naturalHeight' in origen ? origen.naturalHeight : origen.height
  const base = dimensionesLogo(w, h)
  const canvas = document.createElement('canvas')
  const codificar = (escala: number, calidad: number, tipo: string) => new Promise<Blob | null>((resolve) => {
    canvas.width = Math.max(1, Math.round(base.ancho * escala))
    canvas.height = Math.max(1, Math.round(base.alto * escala))
    const ctx = canvas.getContext('2d')
    if (!ctx) { resolve(null); return }
    ctx.clearRect(0, 0, canvas.width, canvas.height) // fondo transparente (PNG/WebP con alfa)
    ctx.drawImage(origen, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((b) => resolve(b), tipo, calidad)
  })
  // ¿Codifica WebP este navegador? (si no, toBlob devuelve PNG)
  const prueba = await codificar(1, 0.9, 'image/webp')
  if (!prueba) throw new Error('No se pudo procesar la imagen.')
  const tipo: 'image/webp' | 'image/png' = prueba.type === 'image/webp' ? 'image/webp' : 'image/png'
  const blob = await comprimirLogo(async (escala, calidad) => {
    const b = await codificar(escala, calidad, tipo)
    if (!b) throw new Error('No se pudo procesar la imagen.')
    return b
  })
  if ('close' in origen && typeof origen.close === 'function') origen.close()
  return { blob, tipo, extension: tipo === 'image/webp' ? 'webp' : 'png' }
}

function cargarImagen(f: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagen no válida')) }
    img.src = url
  })
}

/** Blob → data URL (modo local/demo). */
export function blobADataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    r.readAsDataURL(b)
  })
}

/* ------------------------------ Validación de la lista ------------------------------ */

const limpiarNombre = (v: unknown): string | undefined => {
  if (typeof v !== 'string') return undefined
  // eslint-disable-next-line no-control-regex
  const n = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, '').trim()
  return n ? n.slice(0, MAX_NOMBRE_PATRO) : undefined
}

/** ¿La URL es de un logo aceptable? https corto o data URL de imagen pequeña. */
export function urlLogoValida(u: unknown, permitirDatos = true): u is string {
  if (typeof u !== 'string') return false
  if (u.startsWith('https://')) return u.length <= MAX_URL_HTTPS && !/\s/.test(u)
  return permitirDatos && u.length <= MAX_URL_DATOS && RE_DATA.test(u)
}

/** Lista de patrocinadores fiable a partir de datos desconocidos (red, servidor o localStorage). Descarta lo inválido y recorta a 8. */
export function normalizarPatrocinadores(raw: unknown, permitirDatos = true): Patrocinador[] {
  if (!Array.isArray(raw)) return []
  const out: Patrocinador[] = []
  const vistos = new Set<string>()
  for (const x of raw) {
    if (out.length >= MAX_PATROCINADORES) break
    if (typeof x !== 'object' || x === null || Array.isArray(x)) continue
    const o = x as Record<string, unknown>
    if (!urlLogoValida(o.url, permitirDatos)) continue
    const id = typeof o.id === 'string' && RE_ID.test(o.id) && !vistos.has(o.id) ? o.id : `p${out.length + 1}-${out.length}`
    vistos.add(id)
    const nombre = limpiarNombre(o.nombre)
    out.push({ id, url: o.url, ...(nombre ? { nombre } : {}) })
  }
  return out
}

/** Añade un logo al final (respeta el máximo). */
export const anadirPatrocinador = (lista: readonly Patrocinador[], p: Patrocinador): Patrocinador[] => (lista.length >= MAX_PATROCINADORES ? [...lista] : [...lista, p])
export const quitarPatrocinador = (lista: readonly Patrocinador[], id: string): Patrocinador[] => lista.filter((p) => p.id !== id)
/** Mueve un logo `delta` posiciones (−1 sube, +1 baja). */
export function moverPatrocinador(lista: readonly Patrocinador[], id: string, delta: number): Patrocinador[] {
  const i = lista.findIndex((p) => p.id === id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= lista.length) return [...lista]
  const l = [...lista]
  ;[l[i], l[j]] = [l[j], l[i]]
  return l
}
export const renombrarPatrocinador = (lista: readonly Patrocinador[], id: string, nombre: string): Patrocinador[] =>
  lista.map((p) => { if (p.id !== id) return p; const n = limpiarNombre(nombre); const { nombre: _x, ...resto } = p; void _x; return n ? { ...resto, nombre: n } : resto })

/* ------------------------------ Herencia ------------------------------ */

/**
 * Qué logos salen en un directo. Cada nivel puede ser `undefined` (hereda del superior) o una lista (incluida la vacía =
 * «ninguno» a propósito): directo → torneo → club.
 */
export function patrocinadoresEfectivos(niveles: { directo?: readonly Patrocinador[]; torneo?: readonly Patrocinador[]; club?: readonly Patrocinador[] }): Patrocinador[] {
  const l = niveles.directo ?? niveles.torneo ?? niveles.club ?? []
  return [...l]
}

/** De dónde sale la lista efectiva (para decirlo en pantalla). */
export type OrigenPatro = 'directo' | 'torneo' | 'club' | 'ninguno'
export function origenPatrocinadores(niveles: { directo?: readonly Patrocinador[]; torneo?: readonly Patrocinador[]; club?: readonly Patrocinador[] }): OrigenPatro {
  if (niveles.directo) return 'directo'
  if (niveles.torneo) return 'torneo'
  if (niveles.club) return 'club'
  return 'ninguno'
}

/** Ajustes de un directo (ver data/patrocinadores.ts) y de dónde heredan. */
export interface FuenteDirecto { fuente: 'heredado' | 'propios'; torneoId?: string; propios: readonly Patrocinador[] }

/**
 * Lista final de un directo: `propios` (subidos para este directo) o heredados. Heredados = los del torneo elegido (que a su vez
 * heredan los de su club si no tiene propios) o, sin torneo, los del club del partido.
 */
export function resolverPatrocinadoresDirecto(
  a: FuenteDirecto,
  contexto: { club?: { patrocinadores?: readonly Patrocinador[] } | null; torneo?: { patrocinadores?: readonly Patrocinador[]; club?: { patrocinadores?: readonly Patrocinador[] } | null } | null },
): Patrocinador[] {
  if (a.fuente === 'propios') return patrocinadoresEfectivos({ directo: a.propios })
  if (a.torneoId && contexto.torneo) return patrocinadoresEfectivos({ torneo: contexto.torneo.patrocinadores, club: contexto.torneo.club?.patrocinadores })
  return patrocinadoresEfectivos({ club: contexto.club?.patrocinadores })
}

/* ------------------------------ Plan ------------------------------ */

/** ¿Puede usar patrocinadores? Pro, o un club con plan Club/Club Pro en vigor (el gestor del club; la prueba cuenta mientras no caduque). */
export function puedePatrocinadores(plan: IdPlan, club?: InfoPlanClub | null, ahora: number = Date.now()): boolean {
  return limitesDe(plan).patrocinadores || clubPlanVigente(club, ahora) !== null
}

/* ------------------------------ Rotación ------------------------------ */

/** Cuántos logos caben a la vez según el ancho (px) de la propia franja (cada logo necesita ~100 px). */
export function logosSimultaneos(anchoPx: number): number {
  if (!(anchoPx > 0) || anchoPx < 200) return 1
  if (anchoPx < 330) return 2
  if (anchoPx < 560) return 3
  return 4
}

/** Alto de los logos (px) según el ancho de la franja: legibles pero discretos (de 20 a 60 px). */
export const altoLogos = (anchoPx: number): number => Math.round(Math.max(20, Math.min(60, anchoPx * 0.13)))

/** Agrupa la lista en páginas de `porVista` logos (la última puede quedar más corta; si todo cabe, una sola página). */
export function paginasLogos<T>(lista: readonly T[], porVista: number): T[][] {
  const n = Math.max(1, Math.floor(porVista))
  const out: T[][] = []
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n))
  return out
}

/** Índice de página en el instante `ahora`: depende solo del reloj, así todos los espectadores y la grabación van a la vez. */
export function indicePagina(paginas: number, ahora: number, periodo = PERIODO_ROTACION_MS): number {
  return paginas <= 1 ? 0 : Math.floor(ahora / periodo) % paginas
}

/** Milisegundos hasta el próximo cambio. */
export const msHastaCambio = (ahora: number, periodo = PERIODO_ROTACION_MS): number => periodo - (ahora % periodo)

/** Logos que se ven en el instante `ahora`. */
export function logosVisibles(lista: readonly Patrocinador[], porVista: number, ahora: number): Patrocinador[] {
  const pag = paginasLogos(lista, porVista)
  return pag.length ? pag[indicePagina(pag.length, ahora)] : []
}

/** Logo suelto en el instante `ahora` (grabaciones: uno cada vez). */
export function logoActual(lista: readonly Patrocinador[], ahora: number): Patrocinador | null {
  return lista.length ? lista[indicePagina(lista.length, ahora)] : null
}

/* ------------------------------ Canal del marcador ------------------------------ */

export interface DatosPatro {
  /** Interruptor del emisor: false oculta la franja a los espectadores */
  mostrar: boolean
  lista: Patrocinador[]
}

export const SIN_PATRO: DatosPatro = { mostrar: false, lista: [] }

/** Clave corta de contenido: sirve para no reenviar ni repintar si no ha cambiado nada. */
export function clavePatro(d: DatosPatro | null | undefined): string {
  if (!d || !d.mostrar || d.lista.length === 0) return ''
  return d.lista.map((p) => `${p.id}|${p.nombre ?? ''}|${p.url.length}|${p.url.slice(-24)}`).join(';')
}

/** Lo que se manda por Supabase Realtime: solo URLs (una data URL no cabe en un broadcast). */
export const paraCanalCf = (d: DatosPatro): DatosPatro => ({ mostrar: d.mostrar, lista: d.lista.filter((p) => p.url.startsWith('https://')) })

/** Mensaje del canal (P2P y broadcast). */
export type MensajePatro = { t: 'patro'; mostrar: boolean; lista: Patrocinador[] }

export const crearMensajePatro = (d: DatosPatro): MensajePatro => ({ t: 'patro', mostrar: d.mostrar, lista: d.lista.map((p) => ({ ...p })) })

/** Valida el mensaje recibido (nunca se confía en el otro extremo). null = descartado. */
export function validarMensajePatro(x: unknown): MensajePatro | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  if (o.t !== 'patro' || typeof o.mostrar !== 'boolean' || !Array.isArray(o.lista)) return null
  if (o.lista.length > MAX_PATROCINADORES) return null
  return { t: 'patro', mostrar: o.mostrar, lista: normalizarPatrocinadores(o.lista) }
}

export const datosDeMensajePatro = (m: MensajePatro): DatosPatro => ({ mostrar: m.mostrar, lista: m.lista })

/** Id nuevo para un logo (no hace falta que sea secreto). */
export const idPatrocinador = (aleatorio: () => number = Math.random): string => `p${Math.floor(aleatorio() * 36 ** 6).toString(36).padStart(6, '0')}${Date.now().toString(36).slice(-4)}`
