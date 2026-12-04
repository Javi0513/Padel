import { useSyncExternalStore } from 'react'
import { generarSeed } from './seed'
import type { AppState } from './types'

export const STORAGE_KEY = 'padel-v1'

function cargar(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const s = JSON.parse(raw) as AppState
      if (s && Array.isArray(s.players) && Array.isArray(s.matches)) return s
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

export function restablecerDatos() {
  setState(() => generarSeed())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Hook principal: devuelve el estado completo de la app. */
export function useStore(): AppState {
  return useSyncExternalStore(subscribe, getState, getState)
}
