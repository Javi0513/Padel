/** Contador de jugadas de 15 s guardadas por partido (en este dispositivo; el límite del plan Gratis está en lib/planes.ts). */
import { clave } from './entorno'
const CLAVE = clave('palazo-jugadas-v1')

type Mapa = Record<string, number>
const leer = (): Mapa => { try { const r = JSON.parse(localStorage.getItem(CLAVE) ?? '{}'); return r && typeof r === 'object' ? (r as Mapa) : {} } catch { return {} } }

export const jugadasGuardadas = (clave: string): number => Math.max(0, Math.floor(leer()[clave] ?? 0))

export function sumarJugada(clave: string): number {
  const m = leer()
  m[clave] = jugadasGuardadas(clave) + 1
  // Se conservan las 200 emisiones más recientes (las claves se insertan al final)
  const claves = Object.keys(m)
  for (const k of claves.slice(0, Math.max(0, claves.length - 200))) delete m[k]
  try { localStorage.setItem(CLAVE, JSON.stringify(m)) } catch { /* sin almacenamiento */ }
  return m[clave]
}
