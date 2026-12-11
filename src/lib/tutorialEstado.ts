import { useSyncExternalStore } from 'react'
import {
  aplicarResultado, cargarProgreso, guardarProgreso, marcarVarios, type Progreso, type ResultadoTutorial, type EstadoVisto,
} from './tutorial'

/**
 * Estado compartido de los tutoriales (fuera de React para que lo toquen la animación de inicio y la de novedades,
 * que se montan aparte):
 * - superposiciones: la animación de inicio y las novedades «bloquean»; los tutoriales y sus ofertas esperan.
 * - pedido de novedades: el botón «Ver cómo funciona» de la tarjeta de novedades.
 * - ejecución: ids de tutoriales en marcha.
 * - progreso por usuario (localStorage).
 */
interface Estado {
  bloqueos: number
  pedidoDesde: string | null
  ejecutando: string[] | null
  /** Se incrementa al cambiar cualquier progreso, para releer. */
  rev: number
}

let estado: Estado = { bloqueos: 0, pedidoDesde: null, ejecutando: null, rev: 0 }
const oyentes = new Set<() => void>()
const emitir = (parcial: Partial<Estado>) => { estado = { ...estado, ...parcial }; oyentes.forEach((o) => o()) }
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
const instantanea = () => estado

export const useEstadoTutorial = (): Estado => useSyncExternalStore(suscribir, instantanea, instantanea)
export const estadoTutorial = (): Estado => estado

/** Marca una superposición (splash, novedades) como activa; devuelve la función que la libera. */
export function bloquearSuperposicion(): () => void {
  emitir({ bloqueos: estado.bloqueos + 1 })
  let liberado = false
  return () => { if (liberado) return; liberado = true; emitir({ bloqueos: Math.max(0, estado.bloqueos - 1) }) }
}

/** «Ver cómo funciona» de las novedades: lanza los tutoriales de versión cuando se pueda. */
export const pedirTutorialNovedades = (desde: string) => emitir({ pedidoDesde: desde })
export const limpiarPedido = () => emitir({ pedidoDesde: null })
export const lanzarTutoriales = (ids: string[]) => emitir({ ejecutando: ids.length ? ids : null })
export const terminarEjecucion = () => emitir({ ejecutando: null })

// ---- Progreso por usuario ----

const cache = new Map<string, Progreso>()

export function progresoDe(playerId: string): Progreso {
  let p = cache.get(playerId)
  if (!p) { p = cargarProgreso(playerId); cache.set(playerId, p) }
  return p
}

export function actualizarProgreso(playerId: string, f: (p: Progreso) => Progreso): void {
  const previo = progresoDe(playerId)
  const nuevo = f(previo)
  if (nuevo === previo) return
  cache.set(playerId, nuevo)
  guardarProgreso(playerId, nuevo)
  emitir({ rev: estado.rev + 1 })
}

export const registrarResultado = (playerId: string, r: ResultadoTutorial) => actualizarProgreso(playerId, (p) => aplicarResultado(p, r))
export const marcarTutoriales = (playerId: string, ids: string[], e: EstadoVisto) => actualizarProgreso(playerId, (p) => marcarVarios(p, ids, e))

export function useProgreso(playerId: string): Progreso {
  useEstadoTutorial() // se vuelve a pintar cuando cambia `rev`
  return progresoDe(playerId)
}

/** Solo para pruebas. */
export function reiniciarEstadoTutorial(): void { cache.clear(); estado = { bloqueos: 0, pedidoDesde: null, ejecutando: null, rev: 0 } }
