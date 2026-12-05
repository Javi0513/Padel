import type { AppState } from '../data/types'

export type IdPaso = 'perfil' | 'ubicacion' | 'abierto' | 'partido' | 'marcador' | 'torneo'

export interface Paso {
  id: IdPaso
  titulo: string
  ruta: string
  /** Estado de navegación para abrir la pestaña correcta */
  state?: { tab: string }
  hecho: boolean
}

/** Todos los pasos de «Primeros pasos» con su estado, calculados con los datos reales del store. */
export function primerosPasos(s: Pick<AppState, 'players' | 'matches' | 'abiertos' | 'torneos' | 'hitos'>, yoId: string): Paso[] {
  const yo = s.players.find((p) => p.id === yoId)
  const hitos = s.hitos[yoId] ?? {}
  const jugados = s.matches.some((m) => m.estado === 'finalizado' && (m.parejaA.includes(yoId) || m.parejaB.includes(yoId)))
  return [
    { id: 'perfil', titulo: 'Completa tu perfil', ruta: '/perfil', hecho: !!yo && yo.ciudad.trim() !== '' && yo.posicion !== 'indiferente' },
    { id: 'ubicacion', titulo: 'Activa tu ubicación', ruta: '/perfil', hecho: !!hitos.ubicacion },
    { id: 'abierto', titulo: 'Apúntate a un partido abierto', ruta: '/jugar', state: { tab: 'abiertos' }, hecho: s.abiertos.some((o) => o.jugadores.includes(yoId)) },
    { id: 'partido', titulo: 'Registra tu primer partido', ruta: '/jugar', state: { tab: 'emparejar' }, hecho: jugados },
    { id: 'marcador', titulo: 'Prueba el marcador en directo', ruta: '/directo/emitir', hecho: !!hitos.marcador },
    {
      id: 'torneo', titulo: 'Inscríbete en un torneo', ruta: '/torneos',
      hecho: s.torneos.some((t) => t.sueltos.includes(yoId) || t.parejas.some((p) => p.jugadores.includes(yoId))),
    },
  ]
}

/** Pasos que aún no se han completado. */
export const pasosPendientes = (s: Parameters<typeof primerosPasos>[0], yoId: string): Paso[] =>
  primerosPasos(s, yoId).filter((p) => !p.hecho)
