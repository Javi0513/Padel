export interface Coord {
  lat: number
  lng: number
}

const R = 6371

const rad = (g: number) => (g * Math.PI) / 180

/** Distancia en km entre dos coordenadas (fórmula de haversine). */
export function haversineKm(a: Coord, b: Coord): number {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}
