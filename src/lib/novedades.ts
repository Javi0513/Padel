import { NOVEDADES, type Novedad } from '../data/novedades'
import { esRutaSinSplash } from './inicio'
import { arranqueDeNovedades, fusionarArranque, guardarArranque, leerArranque } from './tutorial'
import { clave, DEMO_PUBLICA, esClaveDemo } from './entorno'

/**
 * Lógica de la pantalla de novedades al actualizar. Lo que toca el navegador está aislado en
 * `leerContexto` / `guardarVersionVista`; el resto es puro y testeable.
 *
 * Heurística de «usuario antiguo»: la clave de versión vista no existía antes de la 0.9.2. Si no
 * hay versión vista pero sí cualquier otro dato propio de la app en localStorage (store local
 * `padel-*`, sesión `padel-auth-*`, cola de sync `padel-outbox-*`, programados/partidos en curso
 * `palazo-*`/`palazo.*`, ajustes de inicio `palazo.inicio.*`, o sesión de Supabase `sb-*`), el
 * usuario ya usaba la app: se trata la versión vista como `VERSION_BASE_ANTIGUA` (0.9.1) y verá
 * solo lo posterior. Si no hay nada, es un usuario nuevo: solo se registra la versión actual.
 * IMPORTANTE: esta lectura debe hacerse ANTES de que el store cree sus datos (ver novedadesArranque.ts).
 */

export const CLAVE_VERSION_VISTA = clave('palazo.version.vista')
export const CLAVE_MOSTRAR_NOVEDADES = clave('palazo.novedades.mostrar')
export const VERSION_BASE_ANTIGUA = '0.9.1'
export const MAX_VERSIONES = 3
const PREFIJOS_APP = ['padel-', 'palazo-', 'palazo.', 'sb-']

/** Rutas donde se está emitiendo / arrancando una emisión: no se interrumpe. */
const RUTAS_EMISION = [/^#\/directo\/emitir(\/|$)/, /^#\/directo\/[^/]+\/emitir(\/|$)/, /^#\/directo\/programado(\/|$)/]

export function parseVersion(v: string): [number, number, number] | null {
  const m = /^\s*v?(\d+)\.(\d+)\.(\d+)/.exec(v)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/** Comparación semver (mayor.menor.parche). Versiones ilegibles cuentan como 0.0.0. */
export function compararVersiones(a: string, b: string): number {
  const x = parseVersion(a) ?? [0, 0, 0], y = parseVersion(b) ?? [0, 0, 0]
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}

/** Parte semver de `__APP_VERSION__` ("0.9.2 · abc1234"). */
export function versionActual(texto: string): string {
  return parseVersion(texto) ? texto.trim().split(/\s/)[0].replace(/^v/, '') : '0.0.0'
}

/** Entradas con vista < versión ≤ actual, de la más nueva a la más antigua, máx. `max`; `hayMas` si se recortaron. */
export function seleccionarNovedades(vista: string, actual: string, todas: Novedad[] = NOVEDADES, max = MAX_VERSIONES): { entradas: Novedad[]; hayMas: boolean } {
  const nuevas = todas
    .filter((n) => compararVersiones(n.version, vista) > 0 && compararVersiones(n.version, actual) <= 0)
    .sort((a, b) => compararVersiones(b.version, a.version))
  return { entradas: nuevas.slice(0, max), hayMas: nuevas.length > max }
}

/** Historial completo (todas las versiones), de la más nueva a la más antigua. */
export function historialCompleto(todas: Novedad[] = NOVEDADES): Novedad[] {
  return [...todas].sort((a, b) => compararVersiones(b.version, a.version))
}

export function esRutaEmision(hash: string): boolean {
  const h = hash.split('?')[0]
  return RUTAS_EMISION.some((r) => r.test(h))
}

/** Rutas donde no se muestran: enlaces públicos de directo (como el splash) y emisión. */
export function esRutaSinNovedades(hash: string): boolean {
  return esRutaSinSplash(hash) || esRutaEmision(hash)
}

/** ¿Hay datos previos de la app (usuario que ya la usaba antes de existir la clave de versión)? */
export function esUsuarioAntiguo(claves: readonly string[]): boolean {
  // Misma origen que la demo pública: cada entorno solo mira sus propias claves (las `palazo-demo.*` no son de la app real).
  return claves.some((k) => esClaveDemo(k) === DEMO_PUBLICA && k !== CLAVE_VERSION_VISTA && k !== CLAVE_MOSTRAR_NOVEDADES && PREFIJOS_APP.some((p) => k.startsWith(p)))
}

export interface EntradaNovedades {
  hash: string
  /** Valor de CLAVE_VERSION_VISTA o null. */
  vista: string | null
  actual: string
  /** Claves presentes en localStorage al arrancar (antes de crear datos). */
  claves: readonly string[]
  /** Ajuste «Mostrar novedades al actualizar». */
  activado: boolean
}

export type DecisionNovedades =
  | { accion: 'nada'; guardar: string | null }
  | { accion: 'mostrar'; entradas: Novedad[]; hayMas: boolean; guardar: null }

/**
 * `guardar`: versión a persistir ya (sin mostrar nada); null = no tocar (se guarda al cerrar, o se espera a otra ruta).
 */
export function decidirNovedades(e: EntradaNovedades, todas: Novedad[] = NOVEDADES): DecisionNovedades {
  const vistaValida = e.vista && parseVersion(e.vista) ? e.vista : null
  if (!vistaValida) {
    if (!esUsuarioAntiguo(e.claves)) return { accion: 'nada', guardar: e.actual } // usuario nuevo
  }
  const vista = vistaValida ?? VERSION_BASE_ANTIGUA
  if (compararVersiones(vista, e.actual) >= 0) return { accion: 'nada', guardar: vistaValida ? null : e.actual }
  if (!e.activado) return { accion: 'nada', guardar: e.actual }
  if (esRutaSinNovedades(e.hash)) return { accion: 'nada', guardar: null } // se enseñan en el próximo arranque normal
  const { entradas, hayMas } = seleccionarNovedades(vista, e.actual, todas)
  if (!entradas.length) return { accion: 'nada', guardar: e.actual }
  return { accion: 'mostrar', entradas, hayMas, guardar: null }
}

// ---- Acceso al navegador (tolerante a fallos) ----

function ls(): Storage | undefined { try { return globalThis.localStorage } catch { return undefined } }

export function mostrarNovedadesActivado(): boolean {
  try { return ls()?.getItem(CLAVE_MOSTRAR_NOVEDADES) !== '0' } catch { return true }
}
export function guardarMostrarNovedades(v: boolean): void {
  try { ls()?.setItem(CLAVE_MOSTRAR_NOVEDADES, v ? '1' : '0') } catch { /* sin almacenamiento */ }
}
export function guardarVersionVista(v: string): void {
  try { ls()?.setItem(CLAVE_VERSION_VISTA, v) } catch { /* sin almacenamiento */ }
}
export function versionDeLaApp(): string {
  return versionActual(typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '')
}

let desdeArranque: string | null = null
/** Versión de la que se viene al actualizar en este arranque (null si no hay actualización). */
export function versionDesdeArranque(): string | null { return desdeArranque }

/** Lee el estado de arranque. Debe llamarse antes de que se cree el store local. */
export function decidirNovedadesArranque(): DecisionNovedades {
  const almacen = ls()
  let claves: string[] = []
  let vista: string | null = null
  try {
    if (almacen) {
      for (let i = 0; i < almacen.length; i++) { const k = almacen.key(i); if (k) claves.push(k) }
      vista = almacen.getItem(CLAVE_VERSION_VISTA)
    }
  } catch { claves = [] }
  const actual = versionDeLaApp()
  const d = decidirNovedades({ hash: globalThis.location?.hash ?? '', vista, actual, claves, activado: mostrarNovedadesActivado() })
  // Para los tutoriales: instalación nueva o versión de la que se viene (se consume al ver al primer usuario).
  const info = arranqueDeNovedades({ vista, antiguo: esUsuarioAntiguo(claves), actual })
  desdeArranque = info?.desde ?? null
  if (info) guardarArranque(fusionarArranque(leerArranque(), info))
  if (d.guardar) guardarVersionVista(d.guardar)
  return d
}
