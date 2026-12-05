import type { Posicion } from '../data/types'
import { haversineKm, type Coord } from './distancia'

export const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const
export const DIAS_LARGO = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']
export const FRANJAS = [
  { id: 'man', nombre: 'Mañana' },
  { id: 'med', nombre: 'Mediodía' },
  { id: 'tar', nombre: 'Tarde' },
  { id: 'noc', nombre: 'Noche' },
] as const

/** Clave de una celda de la rejilla: día (0 = lunes … 6 = domingo) y franja. */
export const claveFranja = (dia: number, franja: string) => `${dia}-${franja}`

/** Convierte el texto libre de disponibilidad (datos antiguos) en franjas de la rejilla. */
export function franjasDesdeTexto(texto: string): string[] {
  const t = texto.toLowerCase()
  const dias = new Set<number>()
  if (/entre semana|laborables/.test(t)) [0, 1, 2, 3, 4].forEach((d) => dias.add(d))
  if (/fin(es)? de semana/.test(t)) [5, 6].forEach((d) => dias.add(d))
  if (/s[aá]bado/.test(t)) dias.add(5)
  if (/domingo/.test(t)) dias.add(6)
  const franjas = new Set<string>()
  if (/ma[ñn]ana/.test(t)) franjas.add('man')
  if (/mediod[ií]a/.test(t)) franjas.add('med')
  if (/tarde/.test(t)) franjas.add('tar')
  if (/noche/.test(t)) franjas.add('noc')
  if (dias.size === 0 && franjas.size === 0 && !/flexible/.test(t)) return []
  const ds = dias.size ? [...dias] : [0, 1, 2, 3, 4, 5, 6]
  const fs = franjas.size ? [...franjas] : FRANJAS.map((f) => f.id)
  return ds.flatMap((d) => fs.map((f) => claveFranja(d, f)))
}

/** Fracción de franjas en común sobre la lista más corta (0–1). Sin datos en alguno de los dos: neutro (0.5). */
export function solapamientoDisponibilidad(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0.5
  const sb = new Set(b)
  const comunes = a.filter((x) => sb.has(x)).length
  return comunes / Math.min(a.length, b.length)
}

export type RelacionLado = 'complementario' | 'mismo' | 'neutro'

export function relacionLado(a: Posicion, b: Posicion): RelacionLado {
  if (a === 'indiferente' || b === 'indiferente') return 'neutro'
  return a === b ? 'mismo' : 'complementario'
}

export interface PerfilCompat extends Coord {
  id: string
  nivel: number
  posicion: Posicion
  franjas: string[]
}

export type EtiquetaCompat = 'Compañero ideal' | 'Rival ideal'

export interface Compatibilidad {
  /** 0–100 */
  puntuacion: number
  difNivel: number
  distanciaKm: number
  solapamiento: number
  lado: RelacionLado
  etiqueta: EtiquetaCompat | null
}

const PESOS = { nivel: 0.4, distancia: 0.2, disponibilidad: 0.25, lado: 0.15 }
const VALOR_LADO: Record<RelacionLado, number> = { complementario: 1, neutro: 0.6, mismo: 0.3 }

/** Puntuación de compatibilidad (0–100) entre dos jugadores. */
export function compatibilidad(yo: PerfilCompat, otro: PerfilCompat): Compatibilidad {
  const difNivel = Math.abs(yo.nivel - otro.nivel)
  const distanciaKm = haversineKm(yo, otro)
  const solapamiento = solapamientoDisponibilidad(yo.franjas, otro.franjas)
  const lado = relacionLado(yo.posicion, otro.posicion)
  const sNivel = Math.max(0, 1 - difNivel / 2)
  const sDist = Math.max(0, 1 - distanciaKm / 40)
  const total = PESOS.nivel * sNivel + PESOS.distancia * sDist + PESOS.disponibilidad * solapamiento + PESOS.lado * VALOR_LADO[lado]
  const puntuacion = Math.round(Math.min(1, Math.max(0, total)) * 100)
  let etiqueta: EtiquetaCompat | null = null
  if (lado === 'complementario' && difNivel <= 0.7) etiqueta = 'Compañero ideal'
  else if (difNivel <= 0.5 && puntuacion >= 55) etiqueta = 'Rival ideal'
  return { puntuacion, difNivel, distanciaKm, solapamiento, lado, etiqueta }
}

/** Los `n` candidatos más compatibles con `yo`, de mayor a menor puntuación. */
export function sugerirCompatibles<T extends PerfilCompat>(yo: PerfilCompat, candidatos: T[], n: number): { jugador: T; compat: Compatibilidad }[] {
  return candidatos
    .filter((c) => c.id !== yo.id)
    .map((jugador) => ({ jugador, compat: compatibilidad(yo, jugador) }))
    .sort((a, b) => b.compat.puntuacion - a.compat.puntuacion || a.jugador.id.localeCompare(b.jugador.id))
    .slice(0, n)
}

/** ¿Tiene la franja? `dia` y `franja` opcionales: cualquier día / cualquier franja. */
export function disponibleEn(franjas: string[], dia: number | null, franja: string | null): boolean {
  if (dia === null && franja === null) return true
  return franjas.some((k) => {
    const [d, f] = k.split('-')
    return (dia === null || Number(d) === dia) && (franja === null || f === franja)
  })
}
