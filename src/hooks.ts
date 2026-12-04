import { useCallback, useEffect, useState } from 'react'
import { avanzarSimulados } from './data/acciones'
import type { Coord } from './lib/distancia'
import { useAuth, cuentaActual } from './data/authStore'
import { useStore } from './data/store'

export interface Ubicacion extends Coord {
  fuente: 'gps' | 'perfil'
}

/** Ubicación del usuario: GPS si se concede, si no la del perfil. */
export function useUbicacion() {
  const yo = useYo()
  const [gps, setGps] = useState<Coord | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pedir = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setError('Tu navegador no admite geolocalización.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setError(null)
      },
      () => setError('No se pudo obtener tu ubicación; usamos la de tu perfil.'),
      { timeout: 8000 },
    )
  }, [])
  const ubicacion: Ubicacion = gps ? { ...gps, fuente: 'gps' } : { lat: yo.lat, lng: yo.lng, fuente: 'perfil' }
  return { ubicacion, pedir, error }
}

/** Jugador de la sesión actual (solo se usa bajo el guard de sesión). */
export function useYo() {
  const { players } = useStore()
  const a = useAuth()
  const id = cuentaActual(a)?.playerId
  return players.find((p) => p.id === id)!
}

export function usePlayerMap() {
  const { players } = useStore()
  return new Map(players.map((p) => [p.id, p]))
}

/** Hace avanzar los partidos simulados mientras la pantalla está abierta. */
export function useSimulacion(ms = 3000) {
  useEffect(() => {
    const t = setInterval(avanzarSimulados, ms)
    return () => clearInterval(t)
  }, [ms])
}
