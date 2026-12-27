/**
 * «Descargar mis datos» (portabilidad RGPD, v0.28.0). Lógica pura y testeable: nombre del archivo, exportación local,
 * CSV de partidos y traducción de errores. La descarga real (Blob + enlace) está al final y es lo único que toca el DOM.
 *
 * Con servidor, los datos salen de la RPC `exportar_mis_datos()` (supabase/migrations/0017_exportar_datos.sql).
 * Sin servidor (modo local y demo), salen de localStorage con la misma forma aproximada.
 */

import { PREFIJO_DEMO } from './entorno'

export const VERSION_ESQUEMA_EXPORTACION = 1

/** Datos exportados: un objeto JSON con `exportado_en` y `version_esquema` y una sección por tema. */
export type Exportacion = Record<string, unknown>

export type ResultadoExportacion = { ok: true; datos: Exportacion } | { ok: false; error: string }

const dos = (n: number) => String(n).padStart(2, '0')

/** `AAAA-MM-DD` en hora local. */
export const fechaArchivo = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`

/** `palazo-mis-datos-AAAA-MM-DD.json` (o `.csv`). */
export const nombreArchivo = (d: Date, ext: 'json' | 'csv' = 'json'): string => `palazo-mis-datos-${fechaArchivo(d)}.${ext}`

/** Nombre del CSV de partidos: `palazo-mis-partidos-AAAA-MM-DD.csv`. */
export const nombreArchivoPartidos = (d: Date): string => `palazo-mis-partidos-${fechaArchivo(d)}.csv`

/** JSON legible (indentado con 2 espacios). */
export const aJson = (datos: Exportacion): string => JSON.stringify(datos, null, 2)

// ---------------------------------------------------------------------------------------------------------------------
// Errores
// ---------------------------------------------------------------------------------------------------------------------

interface ErrorLike { message?: string; code?: string | number; status?: number }
const aObj = (e: unknown): ErrorLike => (typeof e === 'object' && e !== null ? (e as ErrorLike) : { message: String(e) })

/** La función `exportar_mis_datos` no existe en el servidor (migración 0017 sin ejecutar). */
export function esFuncionAusente(e: unknown): boolean {
  const o = aObj(e)
  const code = String(o.code ?? '')
  return code === 'PGRST202' || code === '42883' || /could not find the function|function .*exportar_mis_datos.* does not exist/i.test(o.message ?? '')
}

/** Mensaje claro en español para un fallo al descargar los datos. */
export function traducirErrorExportacion(e: unknown): string {
  const o = aObj(e)
  const msg = o.message ?? ''
  const code = String(o.code ?? '')
  if (esFuncionAusente(e)) return 'La descarga de datos aún no está en el servidor. Inténtalo más adelante.'
  if (/failed to fetch|networkerror|network request failed|load failed|timeout|timed out|offline/i.test(msg)) return 'Sin conexión con el servidor. Comprueba tu red e inténtalo de nuevo.'
  if (code === '28000' || /no_autenticado|jwt expired|invalid jwt|not authenticated/i.test(msg) || o.status === 401) return 'Tu sesión ha caducado. Vuelve a entrar e inténtalo de nuevo.'
  if (code === '57014' || /statement timeout/i.test(msg)) return 'La descarga ha tardado demasiado. Inténtalo de nuevo en un rato.'
  return 'No se pudieron descargar tus datos. Inténtalo de nuevo.'
}

// ---------------------------------------------------------------------------------------------------------------------
// Exportación local (sin servidor)
// ---------------------------------------------------------------------------------------------------------------------

/** Claves del almacenamiento que nunca se exportan: sesión, cola de sincronización y avisos push. */
// Las reservas de la demo se exportan aparte (solo las tuyas y sin los datos de cobro de los clubes).
const EXCLUIDAS = /auth|outbox|push|vapid|dispositivo|reservas-demo/i

/** ¿Es una clave de datos de Palazo de esta compilación? (con `demo`, solo las de la demo pública; sin él, nunca las de la demo.) */
export function esClaveExportable(k: string, demo: boolean): boolean {
  if (demo ? !k.startsWith(PREFIJO_DEMO) : k.startsWith(PREFIJO_DEMO)) return false
  const base = demo ? k.slice(PREFIJO_DEMO.length) : k
  return /^(padel|palazo)[-.]/.test(base) && !EXCLUIDAS.test(base) && !/^palazo\.(tutorial|inicio|version|novedades)/.test(base)
}

interface PartidoLocal {
  id: string
  fecha: string
  parejaA: [string, string]
  parejaB: [string, string]
  sets: [number, number][]
  ganador: 'A' | 'B' | null
  tipo?: string
  club?: string
  pista?: string
  confirmacion?: string
  [k: string]: unknown
}
interface EstadoLocal { players?: { id: string; nombre: string; [k: string]: unknown }[]; matches?: PartidoLocal[]; [k: string]: unknown }

/**
 * Datos del almacenamiento local con la misma forma aproximada que la exportación del servidor.
 * `claveEstado` es la clave del estado principal (STORAGE_KEY); el resto de claves de Palazo van en `datos_locales`.
 */
export function exportarLocal(almacen: Pick<Storage, 'length' | 'key' | 'getItem'>, opciones: { claveEstado: string; demo: boolean; yoId: string; ahora: Date }): Exportacion {
  const { claveEstado, demo, yoId, ahora } = opciones
  const crudos: Record<string, unknown> = {}
  const claves: string[] = []
  for (let i = 0; i < almacen.length; i++) { const k = almacen.key(i); if (k) claves.push(k) }
  for (const k of claves.sort()) {
    if (k !== claveEstado && !esClaveExportable(k, demo)) continue
    const raw = almacen.getItem(k)
    if (raw === null) continue
    try { crudos[k] = JSON.parse(raw) } catch { crudos[k] = raw }
  }
  const estado = (crudos[claveEstado] ?? {}) as EstadoLocal
  delete crudos[claveEstado]
  let reservas: unknown[] = []
  try {
    const r = JSON.parse(almacen.getItem((demo ? PREFIJO_DEMO : '') + 'palazo-reservas-demo-v1') ?? 'null') as { reservas?: Record<string, unknown>[] } | null
    reservas = (r?.reservas ?? []).filter((x) => x.jugador === yoId).map(({ jugador: _j, cancelada_por: _c, ...x }) => x)
  } catch { /* sin reservas */ }
  const jugadores = estado.players ?? []
  const nombre = (id: string) => (id === yoId ? 'tú' : jugadores.find((p) => p.id === id)?.nombre ?? 'Jugador eliminado')
  const mios = (estado.matches ?? []).filter((m) => [...m.parejaA, ...m.parejaB].includes(yoId))
  return {
    exportado_en: ahora.toISOString(),
    version_esquema: VERSION_ESQUEMA_EXPORTACION,
    origen: 'local',
    usuario_id: yoId,
    perfil: jugadores.find((p) => p.id === yoId) ?? null,
    partidos: mios.map((m) => {
      const { parejaA, parejaB, ...otros } = m
      return { ...otros, pareja_a: parejaA.map(nombre), pareja_b: parejaB.map(nombre), tu_lado: parejaA.includes(yoId) ? 'A' : 'B' }
    }),
    partidos_abiertos: estado.abiertos ?? [],
    torneos: estado.torneos ?? [],
    ligas: estado.ligas ?? [],
    reservas,
    datos_locales: crudos,
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// CSV de partidos
// ---------------------------------------------------------------------------------------------------------------------

const celda = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const COLUMNAS_CSV = ['fecha', 'tipo', 'club', 'pista', 'pareja_a', 'pareja_b', 'resultado', 'ganador', 'tu_lado', 'estado'] as const

/** CSV (con BOM para Excel) con los partidos de una exportación (`partidos` con `pareja_a`, `pareja_b`, `sets`). */
export function partidosCsv(datos: Exportacion): string {
  const lista = Array.isArray(datos.partidos) ? (datos.partidos as Record<string, unknown>[]) : []
  const filas = lista.map((p) => {
    const sets = Array.isArray(p.sets) ? (p.sets as unknown[]) : []
    const resultado = sets.map((s) => (Array.isArray(s) ? s.join('-') : String(s))).join(' ')
    const pareja = (v: unknown) => (Array.isArray(v) ? v.join(' y ') : '')
    return [p.fecha, p.tipo, p.club, p.pista, pareja(p.pareja_a), pareja(p.pareja_b), resultado, p.ganador, p.tu_lado, p.estado_confirmacion ?? p.confirmacion ?? p.estado]
  })
  return '\uFEFF' + [COLUMNAS_CSV.join(','), ...filas.map((f) => f.map(celda).join(','))].join('\r\n') + '\r\n'
}

// ---------------------------------------------------------------------------------------------------------------------
// Obtener datos y descargar
// ---------------------------------------------------------------------------------------------------------------------

interface ClienteRpc { rpc: (fn: string) => PromiseLike<{ data: unknown; error: unknown }> }

/** Con servidor llama a la RPC; sin él, `local()` genera la exportación del almacenamiento. Nunca lanza: devuelve el error traducido. */
export async function obtenerExportacion(opciones: { cliente: ClienteRpc | null; local: () => Exportacion }): Promise<ResultadoExportacion> {
  try {
    if (!opciones.cliente) return { ok: true, datos: opciones.local() }
    const { data, error } = await opciones.cliente.rpc('exportar_mis_datos')
    if (error) return { ok: false, error: traducirErrorExportacion(error) }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, error: traducirErrorExportacion(null) }
    return { ok: true, datos: data as Exportacion }
  } catch (e) {
    return { ok: false, error: traducirErrorExportacion(e) }
  }
}

/** Descarga un texto como archivo (Blob + enlace temporal). */
export function descargarTexto(nombre: string, contenido: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([contenido], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
