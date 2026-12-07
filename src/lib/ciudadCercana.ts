import { MUNICIPIOS } from '../data/municipios'
import { haversineKm, type Coord } from './distancia'

/** Radio máximo (km) para considerar que un punto pertenece a un municipio. */
export const RADIO_CIUDAD_KM = 30

/** Municipio más cercano a las coordenadas (≤ 30 km) o null. Sin servicios externos. */
export function ciudadCercana(c: Coord): string | null {
  let mejor: string | null = null
  let dMin = Infinity
  for (const [nombre, lat, lng] of MUNICIPIOS) {
    const d = haversineKm(c, { lat, lng })
    if (d < dMin) { dMin = d; mejor = nombre }
  }
  return dMin <= RADIO_CIUDAD_KM ? mejor : null
}
