import { useCallback, useEffect, useState } from 'react'
import { avanzarSimulados, confirmarVencidosLocal, eliminar, marcarHito, restaurarDePapelera, simularRivalesConfirman } from './data/acciones'
import { useToast } from './components/Toast'
import type { TipoPapelera } from './data/types'
import type { Coord } from './lib/distancia'
import { useAuth, cuentaActual } from './data/authStore'
import { useStore } from './data/store'
import { usePlanDe } from './data/planEstado'
import { MSG_GEO_NO_DISPONIBLE, mensajeErrorGeo } from './lib/geoloc'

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
      setError(`${MSG_GEO_NO_DISPONIBLE} Usamos la ubicación de tu perfil.`)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        marcarHito('ubicacion')
        setError(null)
      },
      (err) => setError(`${mensajeErrorGeo(err)} Usamos la ubicación de tu perfil.`),
      { timeout: 10000, maximumAge: 60000 },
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

/** Como `useYo`, pero devuelve undefined sin sesión (pantallas públicas: espectador, equipo, anotador). */
export function useYoOpcional() {
  const { players } = useStore()
  const a = useAuth()
  const id = cuentaActual(a)?.playerId
  return players.find((p) => p.id === id)
}

/** Plan, límites y estado del usuario de la sesión (fuente: lib/planes.ts). */
export function usePlan() {
  return usePlanDe(useYo())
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

/** Elimina (a la papelera) y avisa con un toast de 5 s con «Deshacer». */
export function useEliminar() {
  const toast = useToast()
  return useCallback((tipo: TipoPapelera, id: string, etiqueta: string) => {
    eliminar(tipo, id)
    toast(`${etiqueta} eliminado`, {
      ms: 5000,
      accion: { texto: 'Deshacer', onClick: () => { restaurarDePapelera(`${tipo}:${id}`); toast('Restaurado') } },
    })
  }, [toast])
}

/**
 * Modo local/demo: confirma los pendientes vencidos (72 h) y simula que la pareja rival demo confirma a los ~5 s.
 * Con servidor no hace nada (confirmar_vencidos se llama en sync.ts y los rivales son personas reales).
 */
export function useConfirmacionLocal(ms = 1000) {
  useEffect(() => {
    const tick = () => { confirmarVencidosLocal(); simularRivalesConfirman() }
    tick()
    const t = setInterval(tick, ms)
    return () => clearInterval(t)
  }, [ms])
}
