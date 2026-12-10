/**
 * Búsqueda de direcciones con Nominatim (OpenStreetMap). Política de uso: https://operations.osmfoundation.org/policies/nominatim/
 *   - Solo se llama al pulsar «Buscar» (nada de autocompletar por tecla).
 *   - Como mucho 1 petición por segundo (esperamos si hace falta) y sin reintentos automáticos.
 *   - Solo viaja el texto buscado (la dirección); nunca datos del usuario. El navegador no envía cookies.
 */
export interface ResultadoDireccion {
  nombre: string
  lat: number
  lng: number
  municipio: string
  direccion: string
}

export const URL_NOMINATIM = 'https://nominatim.openstreetmap.org/search'
export const INTERVALO_NOMINATIM_MS = 1100

interface FilaNominatim {
  lat?: string
  lon?: string
  display_name?: string
  name?: string
  address?: Record<string, string | undefined>
}

/** URL de búsqueda (limitada a 5 resultados, en español, y a España salvo que se indique otro país). */
export function urlBusqueda(texto: string, paises = 'es'): string {
  const p = new URLSearchParams({ q: texto.trim(), format: 'jsonv2', addressdetails: '1', limit: '5', 'accept-language': 'es', countrycodes: paises })
  return `${URL_NOMINATIM}?${p.toString()}`
}

/** Convierte la respuesta de Nominatim en resultados limpios (descarta lo que no tenga coordenadas válidas). */
export function parsearRespuesta(raw: unknown): ResultadoDireccion[] {
  if (!Array.isArray(raw)) return []
  const out: ResultadoDireccion[] = []
  for (const f of raw as FilaNominatim[]) {
    const lat = Number(f?.lat)
    const lng = Number(f?.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue
    const a = f.address ?? {}
    const municipio = a.city ?? a.town ?? a.village ?? a.municipality ?? a.suburb ?? a.county ?? ''
    const calle = [a.road, a.house_number].filter(Boolean).join(' ')
    const direccion = [calle, municipio].filter(Boolean).join(', ') || (f.display_name ?? '').split(',').slice(0, 2).join(',').trim()
    out.push({ nombre: f.display_name ?? direccion, lat, lng, municipio, direccion })
  }
  return out
}

let ultima = 0

/** Espera lo necesario para no pasar de 1 petición por segundo. */
export async function esperarTurno(ahora: () => number = Date.now, dormir: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<void> {
  const falta = ultima + INTERVALO_NOMINATIM_MS - ahora()
  ultima = ahora() + Math.max(0, falta)
  if (falta > 0) await dormir(falta)
}

export function reiniciarTurnoNominatim() { ultima = 0 }

export class ErrorBusqueda extends Error {}

/** Busca una dirección. Lanza ErrorBusqueda con un mensaje en español si falla la red. */
export async function buscarDireccion(texto: string, fetcher: typeof fetch = fetch): Promise<ResultadoDireccion[]> {
  const q = texto.trim()
  if (q.length < 3) throw new ErrorBusqueda('Escribe al menos 3 caracteres.')
  await esperarTurno()
  try {
    const r = await fetcher(urlBusqueda(q), { credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin', headers: { Accept: 'application/json' } })
    if (!r.ok) throw new Error(String(r.status))
    return parsearRespuesta(await r.json())
  } catch {
    throw new ErrorBusqueda('No se pudo buscar la dirección. Comprueba tu conexión o elige el punto en el mapa.')
  }
}
