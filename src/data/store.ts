import { useSyncExternalStore } from 'react'
import { generarSeed } from './seed'
import { migrarEstado } from './migracion'
import type { AppState } from './types'

export const STORAGE_KEY = 'padel-v1'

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
  const s = generarSeed()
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
