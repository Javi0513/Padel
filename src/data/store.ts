import { useSyncExternalStore } from 'react'
import { generarSeed } from './seed'
import { migrarEstado } from './migracion'
import { modoRemoto } from '../lib/supabase'
import { VERSION_ESQUEMA, type AppState } from './types'
import { clave } from '../lib/entorno'

/** Con servidor se usa otra clave: así los datos demo de una versión local anterior no se mezclan. */
export const STORAGE_KEY = clave(modoRemoto ? 'padel-remoto-v1' : 'padel-v1')

/** Estado sin datos (modo con servidor: nada de datos demo). */
export const estadoVacio = (): AppState => ({
  version: VERSION_ESQUEMA, players: [], matches: [], abiertos: [], torneos: [], ligas: [], papelera: [], hitos: {}, onboarding: {},
})

function cargar(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const s = migrarEstado(JSON.parse(raw))
      if (s) {
        guardar(s)
        return s
      }
    }
  } catch {
    /* datos corruptos: se regenera el seed */
  }
  const s = modoRemoto ? estadoVacio() : generarSeed()
  guardar(s)
  return s
}

function guardar(s: AppState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s))
  } catch {
    /* sin espacio o modo privado: seguimos en memoria */
  }
}

let state: AppState = cargar()
const listeners = new Set<() => void>()

export const getState = () => state

export function setState(fn: (s: AppState) => AppState) {
  state = fn(state)
  guardar(state)
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Hook principal: devuelve el estado completo de la app. */
export function useStore(): AppState {
  return useSyncExternalStore(subscribe, getState, getState)
}
