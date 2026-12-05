import { useSyncExternalStore } from 'react'
import { generarSeed } from './seed'
import { generarSalt, hashPassword, normalizarEmail, verificarPassword } from '../lib/auth'
import { getState, setState } from './store'
import type { Mano, Player, Posicion } from './types'
import { DEMO_ID } from './types'

export const AUTH_KEY = 'padel-auth-v1'
export const DEMO_EMAIL = 'demo@palazo.app'
export const DEMO_PASSWORD = 'Padel2026'

export interface Cuenta {
  id: string
  email: string
  salt: string
  hash: string
  playerId: string
  creada: string
}

export interface AuthState {
  cuentas: Cuenta[]
  sesion: { cuentaId: string } | null
}

/** Cuenta demo precalculada (PBKDF2-SHA256, 100000 it.) vinculada al jugador demo del seed. */
function authSeed(): AuthState {
  return {
    cuentas: [
      {
        id: 'cuenta-demo',
        email: DEMO_EMAIL,
        salt: 'n72mGOMyRt2l/DgnmlYI3w==',
        hash: 'Do+ErIl6TPBMg7/RxNd98dtRBcjN1Sh7TUx+XSQNtDQ=',
        playerId: DEMO_ID,
        creada: '2026-06-01T10:00:00.000Z',
      },
    ],
    sesion: null,
  }
}

function cargar(): AuthState {
  try {
    const raw = localStorage.getItem(AUTH_KEY)
    if (raw) {
      const s = JSON.parse(raw) as AuthState
      if (s && Array.isArray(s.cuentas)) {
        // Migración: la cuenta demo guardada con la marca anterior se sustituye por la actual.
        const demo = authSeed().cuentas[0]
        const cuentas = s.cuentas.map((c) => (c.id === demo.id ? demo : c))
        return { cuentas, sesion: s.sesion ?? null }
      }
    }
  } catch {
    /* corrupto: se regenera */
  }
  const s = authSeed()
  guardar(s)
  return s
}

function guardar(s: AuthState) {
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(s))
  } catch {
    /* sin almacenamiento: seguimos en memoria */
  }
}

let auth: AuthState = cargar()
const listeners = new Set<() => void>()
const getAuth = () => auth
function setAuth(a: AuthState) {
  auth = a
  guardar(a)
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, getAuth, getAuth)
}

/** Cuenta de la sesión activa, solo si su jugador existe en el store. */
export function cuentaActual(a: AuthState = auth): Cuenta | null {
  if (!a.sesion) return null
  const c = a.cuentas.find((x) => x.id === a.sesion!.cuentaId)
  if (!c || !getState().players.some((p) => p.id === c.playerId)) return null
  return c
}

/** Id del jugador de la sesión actual ('' si no hay sesión). */
export const idActual = (): string => cuentaActual()?.playerId ?? ''

export const emailExiste = (email: string) => auth.cuentas.some((c) => c.email === normalizarEmail(email))

export interface DatosRegistro {
  nombre: string
  apellidos: string
  email: string
  password: string
  nivel: number
  posicion: Posicion
  mano: Mano
  ciudad: string
  lat: number
  lng: number
  /** La ubicación se detectó por geolocalización */
  gps?: boolean
}

const COLORES_AVATAR = ['#3B7500', '#2a7d6f', '#277da1', '#7a4cc2', '#b06f00', '#c9184a', '#d2561c', '#577590']

export async function registrar(d: DatosRegistro): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = normalizarEmail(d.email)
  if (emailExiste(email)) return { ok: false, error: 'Ya existe una cuenta con este email.' }
  const salt = generarSalt()
  const hash = await hashPassword(d.password, salt)
  if (emailExiste(email)) return { ok: false, error: 'Ya existe una cuenta con este email.' }
  const sufijo = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36)
  const nombre = `${d.nombre.trim()} ${d.apellidos.trim()}`.replace(/\s+/g, ' ')
  const ini = [d.nombre.trim()[0], d.apellidos.trim()[0]].filter(Boolean).join('').toUpperCase() || '?'
  const player: Player = {
    id: `u${sufijo}`,
    nombre,
    avatar: { iniciales: ini, color: COLORES_AVATAR[auth.cuentas.length % COLORES_AVATAR.length] },
    nivel: d.nivel,
    posicion: d.posicion,
    mano: d.mano,
    ciudad: d.ciudad.trim(),
    lat: d.lat,
    lng: d.lng,
    disponibilidad: '',
    franjas: [],
    fiabilidad: 0,
    historialNivel: [{ fecha: new Date().toISOString(), nivel: d.nivel }],
  }
  setState((s) => ({
    ...s,
    players: [...s.players, player],
    hitos: d.gps ? { ...s.hitos, [player.id]: { ...s.hitos[player.id], ubicacion: true } } : s.hitos,
  }))
  const cuenta: Cuenta = { id: `c${sufijo}`, email, salt, hash, playerId: player.id, creada: new Date().toISOString() }
  setAuth({ cuentas: [...auth.cuentas, cuenta], sesion: { cuentaId: cuenta.id } })
  return { ok: true }
}

export async function iniciarSesion(email: string, password: string): Promise<boolean> {
  const c = auth.cuentas.find((x) => x.email === normalizarEmail(email))
  // Se calcula siempre un hash para no revelar si el email existe por tiempo de respuesta.
  const ok = await verificarPassword(password, c?.salt ?? generarSalt(), c?.hash ?? '')
  if (!c || !ok) return false
  setAuth({ ...auth, sesion: { cuentaId: c.id } })
  return true
}

export function cerrarSesion() {
  setAuth({ ...auth, sesion: null })
}

/** Restablece los datos de prueba conservando las cuentas y los jugadores vinculados a ellas. */
export function restablecerDatos() {
  const propios = new Set(auth.cuentas.map((c) => c.playerId))
  setState((s) => {
    const nuevo = generarSeed()
    const ids = new Set(nuevo.players.map((p) => p.id))
    const extra = s.players.filter((p) => propios.has(p.id) && !ids.has(p.id))
    return { ...nuevo, players: [...nuevo.players, ...extra], hitos: { ...nuevo.hitos, ...s.hitos }, onboarding: s.onboarding }
  })
}
