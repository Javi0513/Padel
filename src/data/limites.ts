import { useSyncExternalStore } from 'react'
import type { TipoLimite } from '../lib/planes'

/** Aviso de límite de plan emitido fuera de React (acciones, sincronización): lo pinta `GestorLimite` con `AvisoLimite`. */
let actual: TipoLimite | null = null
const oyentes = new Set<() => void>()
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
const emitir = () => oyentes.forEach((o) => o())

export function mostrarLimite(tipo: TipoLimite) { actual = tipo; emitir() }
export function cerrarLimite() { actual = null; emitir() }
export const useLimiteMostrado = (): TipoLimite | null => useSyncExternalStore(suscribir, () => actual, () => actual)
