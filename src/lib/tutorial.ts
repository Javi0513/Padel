/**
 * Motor de tutoriales (v0.16.0): tipos, lógica pura y persistencia. La interfaz está en components/Tutorial.tsx
 * y el contenido en data/tutoriales.ts (allí se explica cómo añadir el tutorial de una versión nueva).
 *
 * Todo lo que toca el navegador (`localStorage`, DOM) está aislado en las funciones marcadas como tal; el resto es puro.
 */
import { compararVersiones, parseVersion, esRutaSinNovedades } from './novedades'
import { clave } from './entorno'

// ---------------------------------------------------------------------------------------------
// Tipos
// ---------------------------------------------------------------------------------------------

export type PosicionTarjeta = 'auto' | 'arriba' | 'abajo' | 'centro'

/** Qué hay disponible para este usuario: decide qué pasos y tutoriales aplican. */
export interface ContextoTutorial {
  /** El servidor tiene amigos, peñas, mensajes y retos. */
  social: boolean
  /** El servidor tiene el catálogo de clubes. */
  clubes: boolean
  /** El servidor tiene Coach (migración 0015). */
  coach: boolean
  /** Es un iPhone/iPad (los avisos piden añadir Palazo a la pantalla de inicio). */
  iphone: boolean
}

/**
 * Acción de un paso: abre algo (una hoja, otra pestaña…) para enseñar lo de dentro y lo cierra al salir.
 * Los pasos consecutivos con la misma `clave` no la cierran ni la reabren. `abrir` puede devolver `false` para
 * que se reintente (p. ej. si el botón aún no está pintado).
 */
export interface AccionPaso {
  clave: string
  abrir(): boolean | void
  cerrar(): void
}

export interface PasoTutorial {
  id: string
  /** Ruta a la que se navega si hace falta (p. ej. `/jugar`). */
  ruta?: string
  /** Estado de navegación para esa ruta. */
  estado?: unknown
  /** Selector del elemento a resaltar: `[data-tour="..."]`. Sin objetivo, el paso se muestra centrado. */
  objetivo?: string
  titulo: string
  texto: string
  posicion?: PosicionTarjeta
  /** Nombre de un icono de `Icono`. */
  icono?: string
  accion?: AccionPaso
  /** Si devuelve false, el paso se omite. */
  requiere?(ctx: ContextoTutorial): boolean
  /** El objetivo puede no existir (p. ej. no hay nada pendiente): se muestra centrado sin que sea un fallo. */
  opcional?: boolean
}

export type TipoTutorial = 'bienvenida' | 'guia' | 'version'

export interface Tutorial {
  id: string
  tipo: TipoTutorial
  titulo: string
  /** Una frase para la Guía de uso. */
  resumen: string
  /** Solo en los de versión: «0.13.0». */
  version?: string
  /** Ids del catálogo de pasos. */
  pasos: string[]
  /** Si devuelve false, el tutorial no aparece en la Guía ni se encadena. */
  requiere?(ctx: ContextoTutorial): boolean
}

export type CatalogoPasos = Record<string, PasoTutorial>

/** Pasos aplicables de un tutorial (resuelve los ids y quita los que no tocan en este contexto). */
export function pasosDe(t: Tutorial, catalogo: CatalogoPasos, ctx: ContextoTutorial): PasoTutorial[] {
  const r: PasoTutorial[] = []
  for (const id of t.pasos) {
    const p = catalogo[id]
    if (p && (!p.requiere || p.requiere(ctx))) r.push(p)
  }
  return r
}

export const aplica = (t: Tutorial, ctx: ContextoTutorial): boolean => !t.requiere || t.requiere(ctx)

// ---------------------------------------------------------------------------------------------
// Qué tutoriales de versión hay y cuáles faltan por ver
// ---------------------------------------------------------------------------------------------

/** Tutoriales de versión con `desde < versión ≤ hasta`, de la más antigua a la más nueva (orden de encadenado). */
export function tutorialesDeVersiones(desde: string, hasta: string, tutoriales: Tutorial[], ctx?: ContextoTutorial): Tutorial[] {
  return tutoriales
    .filter((t) => t.tipo === 'version' && !!t.version && compararVersiones(t.version, desde) > 0 && compararVersiones(t.version, hasta) <= 0 && (!ctx || aplica(t, ctx)))
    .sort((a, b) => compararVersiones(a.version!, b.version!))
}

export type EstadoVisto = 'visto' | 'saltado'

export interface Progreso {
  /** Tutoriales completados o saltados. */
  t: Record<string, EstadoVisto>
  /** Versión de la app cuando este usuario se registró en el sistema de tutoriales: solo cuentan los tutoriales posteriores. */
  desde?: string
  /** Oferta pendiente de responder (tarjeta «¿Te enseñamos…?»). */
  oferta?: 'bienvenida' | 'actualizacion'
}

export const progresoVacio = (): Progreso => ({ t: {} })

/** Marca un tutorial. Un «saltado» nunca rebaja un «visto». */
export function marcar(p: Progreso, id: string, estado: EstadoVisto): Progreso {
  if (estado === 'saltado' && p.t[id] === 'visto') return p
  if (p.t[id] === estado) return p
  return { ...p, t: { ...p.t, [id]: estado } }
}

export function marcarVarios(p: Progreso, ids: string[], estado: EstadoVisto): Progreso {
  return ids.reduce((acc, id) => marcar(acc, id, estado), p)
}

/** Tutoriales de versión sin ver (ni saltar) desde la versión en que el usuario entró en el sistema, hasta la actual. */
export function pendientes(p: Progreso, actual: string, tutoriales: Tutorial[], ctx?: ContextoTutorial): Tutorial[] {
  if (!p.desde) return []
  return tutorialesDeVersiones(p.desde, actual, tutoriales, ctx).filter((t) => !p.t[t.id])
}

/** Estado del primer arranque en este dispositivo, antes de saber qué usuario será. */
export interface Arranque {
  /** Instalación nueva (no había ningún dato de la app). */
  nuevo?: boolean
  /** Versión de la que se viene al actualizar. */
  desde?: string
}

/** Combina dos arranques sin consumir: «nuevo» manda; entre dos «desde» se queda el más antiguo. */
export function fusionarArranque(previo: Arranque | null, nuevo: Arranque | null): Arranque | null {
  if (!previo) return nuevo
  if (!nuevo) return previo
  const r: Arranque = {}
  if (previo.nuevo || nuevo.nuevo) r.nuevo = true
  const a = previo.desde, b = nuevo.desde
  const d = a && b ? (compararVersiones(a, b) <= 0 ? a : b) : (a ?? b)
  if (d) r.desde = d
  return r
}

/** Arranque que corresponde a lo decidido en el arranque de las novedades (ver lib/novedades.ts). */
export function arranqueDeNovedades(e: { vista: string | null; antiguo: boolean; actual: string }): Arranque | null {
  const valida = e.vista && parseVersion(e.vista) ? e.vista : null
  if (!valida && !e.antiguo) return { nuevo: true }
  const vista = valida ?? '0.9.1'
  return compararVersiones(vista, e.actual) < 0 ? { desde: vista } : null
}

/**
 * Primera vez que se ve a un usuario: fija su `desde` y decide qué se le ofrece.
 * - Instalación nueva: se ofrece la Bienvenida y todas las versiones actuales cuentan como vistas.
 * - Actualiza desde una versión anterior: se le ofrecen las novedades (y la guía completa) una sola vez.
 * - Cualquier otro caso (otra cuenta en un dispositivo ya usado, etc.): sin oferta, solo verá las novedades futuras.
 */
export function inicializarProgreso(p: Progreso, arranque: Arranque | null, actual: string, tutoriales: Tutorial[]): { progreso: Progreso; consumeArranque: boolean } {
  if (p.desde) return { progreso: p, consumeArranque: false }
  if (arranque?.nuevo) return { progreso: { ...p, desde: actual, oferta: 'bienvenida' }, consumeArranque: true }
  if (arranque?.desde) {
    const hay = tutorialesDeVersiones(arranque.desde, actual, tutoriales).length > 0
    return { progreso: { ...p, desde: arranque.desde, ...(hay ? { oferta: 'actualizacion' as const } : {}) }, consumeArranque: true }
  }
  return { progreso: { ...p, desde: actual }, consumeArranque: false }
}

/** Qué tutoriales se lanzan al aceptar «Novedades» (todos los de versión sin ver, o los del rango pedido). */
export function cadenaNovedades(p: Progreso, actual: string, tutoriales: Tutorial[], ctx: ContextoTutorial, desdePedido?: string): Tutorial[] {
  const pend = pendientes(p, actual, tutoriales, ctx)
  if (pend.length) return pend
  return desdePedido ? tutorialesDeVersiones(desdePedido, actual, tutoriales, ctx) : []
}

/** Texto del aviso de Inicio: «Novedades de la 0.16: ver tutorial» o «Novedades de la 0.14 a la 0.16…». */
export function textoAviso(pend: Tutorial[]): string {
  const corta = (v: string) => v.replace(/\.0$/, '')
  if (!pend.length) return ''
  const vs = pend.map((t) => corta(t.version ?? '')).filter(Boolean)
  const ultima = vs[vs.length - 1]
  return vs.length === 1 ? `Novedades de la ${ultima}: ver tutorial` : `Novedades de la ${vs[0]} a la ${ultima}: ver tutoriales`
}

/** Resultado de una ejecución: ids completados y ids saltados. */
export interface ResultadoTutorial { vistos: string[]; saltados: string[] }

export function aplicarResultado(p: Progreso, r: ResultadoTutorial): Progreso {
  return marcarVarios(marcarVarios(p, r.vistos, 'visto'), r.saltados, 'saltado')
}

// ---------------------------------------------------------------------------------------------
// Cuándo se puede mostrar algo
// ---------------------------------------------------------------------------------------------

/** Rutas donde nunca se interrumpe: enlaces públicos (espectador, equipo, anotador), emisión y partido programado en curso. */
const RUTAS_PROHIBIDAS = [/^#\/directo\/ver(\/|$)/, /^#\/directo\/equipo(\/|$)/, /^#\/directo\/anotar(\/|$)/, /^#\/directo\/resultado(\/|$)/, /^#\/directo\/programado(\/|$)/, /^#\/directo\/[^/]+\/emitir(\/|$)/]

export function tutorialPermitido(e: { hash: string; escribiendo: boolean }): boolean {
  if (e.escribiendo) return false // teclado abierto (chat, formularios)
  const h = e.hash.split('?')[0]
  if (RUTAS_PROHIBIDAS.some((r) => r.test(h))) return false
  return !esRutaSinNovedades(h) || /^#\/directo\/emitir\/?$/.test(h) // la configuración de emisión (aún sin emitir) sí vale
}

// ---------------------------------------------------------------------------------------------
// Posición de la tarjeta junto al elemento resaltado
// ---------------------------------------------------------------------------------------------

export interface Rect { x: number; y: number; w: number; h: number }
export interface Margenes { t: number; r: number; b: number; l: number }
export type Lado = 'arriba' | 'abajo' | 'izquierda' | 'derecha' | 'centro'

export interface EntradaPosicion {
  /** Ventana visible. */
  vp: { w: number; h: number }
  /** Zonas que la tarjeta no debe ocupar: áreas seguras, barra de navegación, teclado. */
  seguro: Margenes
  tarjeta: { w: number; h: number }
  /** Rectángulo del objetivo en coordenadas de pantalla, o null para centrar. */
  objetivo: Rect | null
  pref?: PosicionTarjeta
  /** Separación entre objetivo y tarjeta. */
  hueco?: number
  /** Separación mínima con los bordes. */
  margen?: number
}

export interface Colocacion {
  x: number
  y: number
  /** Ancho que se le da a la tarjeta. */
  w: number
  /** Alto máximo (la tarjeta hace scroll por dentro si no cabe). */
  maxAlto: number
  lado: Lado
  /** La tarjeta tapa el objetivo (solo si no queda sitio en ningún lado). */
  tapa: boolean
  /** Parte del objetivo que se resalta: el objetivo recortado a la pantalla (o a su parte de arriba si es más alto de lo que cabe junto a la tarjeta). */
  foco: Rect | null
}

const ALTO_MIN_FOCO = 80

/**
 * Coloca la tarjeta arriba o abajo del objetivo según haya sitio (a la derecha o izquierda si es alto y no cabe),
 * siempre dentro del área libre y sin taparlo. Sin objetivo (o con `centro`), la centra. Si el objetivo es tan alto que
 * la tarjeta no cabe junto a él, se resalta solo su parte de arriba (`foco`) y la tarjeta va debajo.
 */
export function calcularPosicion(e: EntradaPosicion): Colocacion {
  const m = e.margen ?? 12, hueco = e.hueco ?? 14
  const A = { l: e.seguro.l + m, t: e.seguro.t + m, r: e.vp.w - e.seguro.r - m, b: e.vp.h - e.seguro.b - m }
  const aw = Math.max(0, A.r - A.l), ah = Math.max(0, A.b - A.t)
  const w = Math.min(e.tarjeta.w, aw)
  const h = Math.min(e.tarjeta.h, ah)
  const centrar = (): Colocacion => ({ x: A.l + (aw - w) / 2, y: A.t + (ah - h) / 2, w, maxAlto: ah, lado: 'centro', tapa: false, foco: null })
  if (!e.objetivo || e.pref === 'centro') return centrar()

  // Objetivo recortado a la pantalla (si está medio fuera, lo que cuenta es lo visible).
  const x0 = Math.max(0, e.objetivo.x), y0 = Math.max(0, e.objetivo.y)
  const x1 = Math.min(e.vp.w, e.objetivo.x + e.objetivo.w), y1 = Math.min(e.vp.h, e.objetivo.y + e.objetivo.h)
  if (x1 <= x0 || y1 <= y0) return centrar()
  const o: Rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }

  const libre = {
    arriba: o.y - hueco - A.t,
    abajo: A.b - (o.y + o.h + hueco),
    izquierda: o.x - hueco - A.l,
    derecha: A.r - (o.x + o.w + hueco),
  }
  const cabe = (l: Exclude<Lado, 'centro'>) => (l === 'arriba' || l === 'abajo' ? libre[l] >= h : libre[l] >= w)
  const orden: Exclude<Lado, 'centro'>[] =
    e.pref === 'arriba' ? ['arriba', 'abajo', 'derecha', 'izquierda']
      : e.pref === 'abajo' ? ['abajo', 'arriba', 'derecha', 'izquierda']
        : libre.arriba > libre.abajo ? ['arriba', 'abajo', 'derecha', 'izquierda'] : ['abajo', 'arriba', 'derecha', 'izquierda']
  const lado = orden.find(cabe)

  const clampX = (x: number) => Math.min(Math.max(x, A.l), A.r - w)
  const clampY = (y: number) => Math.min(Math.max(y, A.t), A.b - h)
  const cx = o.x + o.w / 2 - w / 2, cy = o.y + o.h / 2 - h / 2

  if (lado === 'arriba') return { x: clampX(cx), y: o.y - hueco - h, w, maxAlto: ah, lado, tapa: false, foco: o }
  if (lado === 'abajo') return { x: clampX(cx), y: o.y + o.h + hueco, w, maxAlto: ah, lado, tapa: false, foco: o }
  if (lado === 'derecha') return { x: o.x + o.w + hueco, y: clampY(cy), w, maxAlto: ah, lado, tapa: false, foco: o }
  if (lado === 'izquierda') return { x: o.x - hueco - w, y: clampY(cy), w, maxAlto: ah, lado, tapa: false, foco: o }

  // No cabe la tarjeta entera en ningún lado: se resalta solo la parte de arriba del objetivo y la tarjeta va debajo.
  const yc = Math.max(o.y, A.t)
  const hc = Math.min(o.h - (yc - o.y), A.b - h - 2 * hueco - yc)
  if (hc >= ALTO_MIN_FOCO) {
    const foco: Rect = { x: o.x, y: yc, w: o.w, h: hc }
    return { x: clampX(cx), y: foco.y + foco.h + hueco, w, maxAlto: ah, lado: 'abajo', tapa: false, foco }
  }
  // Ni así: la tarjeta va abajo, encima del objetivo, dentro del área libre.
  return { x: clampX(cx), y: A.t + ah - h, w, maxAlto: ah, lado: 'abajo', tapa: true, foco: o }
}

// ---------------------------------------------------------------------------------------------
// Persistencia (navegador)
// ---------------------------------------------------------------------------------------------

export const CLAVE_PROGRESO = clave('palazo.tutorial.v1.')
export const CLAVE_ARRANQUE = clave('palazo.tutorial.arranque')

function ls(): Storage | undefined { try { return globalThis.localStorage } catch { return undefined } }

export function parsearProgreso(raw: string | null): Progreso {
  if (!raw) return progresoVacio()
  try {
    const o = JSON.parse(raw) as Partial<Progreso> | null
    if (!o || typeof o !== 'object') return progresoVacio()
    const t: Record<string, EstadoVisto> = {}
    for (const [k, v] of Object.entries(o.t ?? {})) if (v === 'visto' || v === 'saltado') t[k] = v
    const p: Progreso = { t }
    if (typeof o.desde === 'string' && parseVersion(o.desde)) p.desde = o.desde
    if (o.oferta === 'bienvenida' || o.oferta === 'actualizacion') p.oferta = o.oferta
    return p
  } catch { return progresoVacio() }
}

export function cargarProgreso(playerId: string): Progreso {
  try { return parsearProgreso(ls()?.getItem(CLAVE_PROGRESO + playerId) ?? null) } catch { return progresoVacio() }
}
export function guardarProgreso(playerId: string, p: Progreso): void {
  try { ls()?.setItem(CLAVE_PROGRESO + playerId, JSON.stringify(p)) } catch { /* sin almacenamiento */ }
}

export function leerArranque(): Arranque | null {
  try {
    const raw = ls()?.getItem(CLAVE_ARRANQUE)
    if (!raw) return null
    const o = JSON.parse(raw) as Arranque
    const r: Arranque = {}
    if (o?.nuevo) r.nuevo = true
    if (typeof o?.desde === 'string' && parseVersion(o.desde)) r.desde = o.desde
    return r.nuevo || r.desde ? r : null
  } catch { return null }
}
export function guardarArranque(a: Arranque | null): void {
  try { if (a) ls()?.setItem(CLAVE_ARRANQUE, JSON.stringify(a)); else ls()?.removeItem(CLAVE_ARRANQUE) } catch { /* idem */ }
}

// ---------------------------------------------------------------------------------------------
// DOM (navegador)
// ---------------------------------------------------------------------------------------------

/** Busca el objetivo visible de un selector `[data-tour="..."]`. */
export function localizar(selector: string): HTMLElement | null {
  try {
    const el = document.querySelector<HTMLElement>(selector)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0 ? el : null
  } catch { return null }
}

/** Pulsa un elemento por su `data-tour` (para abrir hojas o cambiar de pestaña en una acción). Devuelve false si no está. */
export function pulsar(tour: string): boolean {
  const el = document.querySelector<HTMLElement>(`[data-tour="${tour}"]`)
  if (!el) return false
  el.click()
  return true
}

/** ¿El usuario está escribiendo en un campo (teclado abierto)? */
export function estaEscribiendo(): boolean {
  const a = document.activeElement as HTMLElement | null
  if (!a) return false
  return a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/i.test((a as HTMLInputElement).type))
}

export function esIphone(ua: string = globalThis.navigator?.userAgent ?? '', maxTouch: number = globalThis.navigator?.maxTouchPoints ?? 0, plataforma: string = globalThis.navigator?.platform ?? ''): boolean {
  return /iPhone|iPad|iPod/i.test(ua) || (plataforma === 'MacIntel' && maxTouch > 1)
}
