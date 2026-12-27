/**
 * Clubes de ejemplo del modo demo (sin servidor). Son datos ficticios: nombres de la demo, coordenadas aproximadas de su municipio,
 * direcciones genéricas y sin teléfonos ni webs. Con servidor no se siembra ningún club: los propone la gente.
 */
import { resolverClubPorNombre, type Club } from '../lib/clubes'
import type { AppState } from './types'

const DIRECCION_DEMO = 'Dirección de ejemplo (demo)'

export const CLUBES_DEMO: Club[] = [
  { id: 'club-1', nombre: 'Club Pádel Chamartín', direccion: DIRECCION_DEMO, municipio: 'Madrid', lat: 40.46, lng: -3.68, pistas: 8, tipo: 'mixto',
    superficie: 'Césped artificial', servicios: ['vestuarios', 'duchas', 'parking', 'cafeteria', 'tienda', 'alquiler_palas'], creadoPor: 'me', verificado: true,
    // Club de ejemplo de las reservas (v0.29): lo gestiona la cuenta demo y tiene plan Club
    clubPlan: 'club', planOrigen: 'pago', planDesde: '2026-12-01T00:00:00.000Z' },
  { id: 'club-2', nombre: 'Madrid Padel Indoor', direccion: DIRECCION_DEMO, municipio: 'Madrid', lat: 40.4, lng: -3.72, pistas: 6, tipo: 'indoor',
    superficie: 'Moqueta', servicios: ['vestuarios', 'duchas', 'cafeteria', 'iluminacion'], creadoPor: null, verificado: true },
  { id: 'club-3', nombre: 'Real Club Somosaguas', direccion: DIRECCION_DEMO, municipio: 'Pozuelo de Alarcón', lat: 40.43, lng: -3.8, pistas: 10, tipo: 'outdoor',
    superficie: 'Césped artificial', servicios: ['vestuarios', 'parking', 'cafeteria', 'tienda', 'accesible'], creadoPor: null, verificado: true },
  { id: 'club-4', nombre: 'Padel Getafe Center', direccion: DIRECCION_DEMO, municipio: 'Getafe', lat: 40.31, lng: -3.73, pistas: 5, tipo: 'mixto',
    servicios: ['vestuarios', 'parking', 'alquiler_palas'], creadoPor: null, verificado: true },
  { id: 'club-5', nombre: 'Alcobendas Padel Club', direccion: DIRECCION_DEMO, municipio: 'Alcobendas', lat: 40.54, lng: -3.64, pistas: 4, tipo: 'outdoor',
    servicios: ['vestuarios', 'parking', 'wifi'], creadoPor: 'p5', verificado: false },
  { id: 'club-6', nombre: 'Rivas Padel Arena', direccion: DIRECCION_DEMO, municipio: 'Rivas-Vaciamadrid', lat: 40.33, lng: -3.52, pistas: 3, tipo: 'indoor',
    servicios: ['vestuarios', 'cafeteria'], creadoPor: 'me', verificado: false },
]

/** Vincula por nombre (sin mayúsculas ni acentos, solo si es único) los partidos, abiertos y torneos que aún no tienen clubId. */
export function vincularClubesPorNombre(s: AppState, clubes: Club[] = CLUBES_DEMO): AppState {
  const v = <T extends { club?: string; clubId?: string }>(o: T): T => {
    if (o.clubId) return o
    const id = resolverClubPorNombre(o.club, clubes)
    return id ? { ...o, clubId: id } : o
  }
  return { ...s, matches: s.matches.map(v), abiertos: s.abiertos.map(v), torneos: s.torneos.map(v) }
}
