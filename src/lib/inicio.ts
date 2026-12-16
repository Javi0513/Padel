/**
 * Lógica de la animación de inicio (splash): cuándo se muestra y qué ajustes del usuario aplican.
 * Todo lo que toca el navegador está aislado en `decidirInicio` / `leerAjustes`; el resto es puro y testeable.
 */
import { clave } from './entorno'

export const CLAVE_ANIMACION = clave('palazo.inicio.animacion')
export const CLAVE_SONIDO = clave('palazo.inicio.sonido')
export const CLAVE_VISTO = clave('palazo.inicio.visto')

/** Rutas públicas de enlaces de directo: no se retrasa a familia ni al anotador. */
export const RUTAS_SIN_SPLASH = ['#/directo/ver', '#/directo/equipo', '#/directo/anotar', '#/directo/resultado'] as const

export interface AjustesInicio {
  /** Mostrar la animación de inicio. */
  animacion: boolean
  /** Reproducir el sonido de inicio. */
  sonido: boolean
}

export interface EntradaInicio {
  /** location.hash en el arranque (p. ej. "#/directo/ver/abc"). */
  hash: string
  /** Ya se decidió/mostró el splash en esta sesión del navegador (sessionStorage). */
  vistoEnSesion: boolean
  /** La carga es una recarga (p. ej. por actualizar el service worker). */
  esRecarga: boolean
  ajustes: AjustesInicio
}

export function esRutaSinSplash(hash: string): boolean {
  const h = hash.split('?')[0]
  return RUTAS_SIN_SPLASH.some((r) => h === r || h.startsWith(r + '/'))
}

/** ¿Se muestra el splash? Solo en arranque en frío, una vez por sesión, con el ajuste activo y fuera de rutas públicas. */
export function debeMostrarSplash(e: EntradaInicio): boolean {
  if (!e.ajustes.animacion) return false
  if (e.vistoEnSesion || e.esRecarga) return false
  if (esRutaSinSplash(e.hash)) return false
  return true
}

/**
 * Valores guardados -> ajustes efectivos. Animación: activa salvo "0".
 * Sonido: activo salvo "0"; con movimiento reducido solo suena si el usuario lo activó explícitamente ("1").
 */
export function resolverAjustes(animacion: string | null, sonido: string | null, movimientoReducido: boolean): AjustesInicio {
  return {
    animacion: animacion !== '0',
    sonido: movimientoReducido ? sonido === '1' : sonido !== '0',
  }
}

// ---- Acceso al navegador (tolerante a fallos: modo privado, almacenamiento bloqueado, SSR/tests) ----

function leer(s: Pick<Storage, 'getItem'> | undefined, k: string): string | null {
  try { return s?.getItem(k) ?? null } catch { return null }
}
function ls(): Storage | undefined { try { return globalThis.localStorage } catch { return undefined } }
function ss(): Storage | undefined { try { return globalThis.sessionStorage } catch { return undefined } }

export function movimientoReducido(): boolean {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

export function leerAjustes(): AjustesInicio {
  return resolverAjustes(leer(ls(), CLAVE_ANIMACION), leer(ls(), CLAVE_SONIDO), movimientoReducido())
}

export function guardarAjuste(clave: typeof CLAVE_ANIMACION | typeof CLAVE_SONIDO, valor: boolean): void {
  try { ls()?.setItem(clave, valor ? '1' : '0') } catch { /* sin almacenamiento: no se persiste */ }
}

function esRecargaNavegacion(): boolean {
  try {
    const n = globalThis.performance?.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined
    return n?.type === 'reload'
  } catch { return false }
}

/** Decide una sola vez al arrancar y deja marcada la sesión (también si no se muestra: ya no es un arranque en frío). */
export function decidirInicio(): { mostrar: boolean; ajustes: AjustesInicio; reducido: boolean } {
  const ajustes = leerAjustes()
  const almacen = ss()
  const mostrar = debeMostrarSplash({
    hash: globalThis.location?.hash ?? '',
    vistoEnSesion: leer(almacen, CLAVE_VISTO) === '1',
    esRecarga: esRecargaNavegacion(),
    ajustes,
  })
  try { almacen?.setItem(CLAVE_VISTO, '1') } catch { /* ignorar */ }
  return { mostrar, ajustes, reducido: movimientoReducido() }
}
