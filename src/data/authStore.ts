import { useSyncExternalStore } from 'react'
import { generarSeed } from './seed'
import { generarSalt, hashPassword, normalizarEmail, verificarPassword } from '../lib/auth'
import { modoRemoto, supabase, urlBase } from '../lib/supabase'
import { traducirErrorAuth } from '../lib/errores'
import { esReautenticacion, traducirErrorCuenta } from '../lib/cuenta'
import { borrarCuentaRemoto, redondear2 } from './remoto'
import { liberarEsteDispositivo, olvidarDispositivo } from './dispositivos'
import { getState, setState } from './store'
import type { Mano, Player, Posicion } from './types'
import { DEMO_ID } from './types'
import { clave, DEMO_PUBLICA } from '../lib/entorno'

export const AUTH_KEY = clave('padel-auth-v1')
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
  if (modoRemoto) return { cuentas: [], sesion: null } // la sesión la gestiona Supabase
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
  if (modoRemoto) return
  try {
    localStorage.setItem(AUTH_KEY, JSON.stringify(s))
  } catch {
    /* sin almacenamiento: seguimos en memoria */
  }
}

/** Demo pública: entra directamente como el usuario demo, sin pantalla de login. */
const conSesionDemo = (a: AuthState): AuthState => (DEMO_PUBLICA ? { ...a, sesion: { cuentaId: authSeed().cuentas[0].id } } : a)
let auth: AuthState = conSesionDemo(cargar())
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

/* ---------- Estado de la sesión con servidor ---------- */

export interface EstadoRemoto {
  /** Ya se conoce la sesión (y se cargó el perfil); en modo local siempre true */
  listo: boolean
  /** Se llegó desde el enlace «recuperar contraseña» y falta fijar la nueva */
  recuperando: boolean
  /** Correo nuevo pendiente de confirmar ('' si no hay cambio en curso) */
  emailPendiente: string
}
let remoto: EstadoRemoto = { listo: !modoRemoto, recuperando: false, emailPendiente: '' }
export const useRemoto = (): EstadoRemoto => useSyncExternalStore(subscribe, () => remoto, () => remoto)
export function marcarRemoto(patch: Partial<EstadoRemoto>) {
  remoto = { ...remoto, ...patch }
  listeners.forEach((l) => l())
}

/** Refleja la sesión de Supabase en el estado de auth (null = sin sesión). */
export function aplicarSesionRemota(user: { id: string; email?: string; new_email?: string; created_at?: string } | null) {
  marcarRemoto({ emailPendiente: user?.new_email ?? '' })
  setAuth(
    user
      ? {
          cuentas: [{ id: user.id, email: user.email ?? '', salt: '', hash: '', playerId: user.id, creada: user.created_at ?? new Date().toISOString() }],
          sesion: { cuentaId: user.id },
        }
      : { cuentas: [], sesion: null },
  )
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

export type ResultadoRegistro = { ok: true; confirmar?: boolean } | { ok: false; error: string }

async function registrarRemoto(d: DatosRegistro): Promise<ResultadoRegistro> {
  const color = COLORES_AVATAR[Math.floor(Math.random() * COLORES_AVATAR.length)]
  const { data, error } = await supabase!.auth.signUp({
    email: d.email.trim(),
    password: d.password,
    options: {
      emailRedirectTo: urlBase(),
      data: {
        nombre: d.nombre.trim(), apellidos: d.apellidos.trim(), ciudad: d.ciudad.trim(),
        lat: redondear2(d.lat), lon: redondear2(d.lng), nivel: d.nivel, posicion: d.posicion, mano: d.mano, avatar_color: color,
      },
    },
  })
  if (error) return { ok: false, error: traducirErrorAuth(error) }
  // Con la confirmación por correo activada, un email ya registrado devuelve un usuario sin identidades.
  if (data.user && (data.user.identities?.length ?? 1) === 0) return { ok: false, error: 'Ya existe una cuenta con este email.' }
  if (data.user && d.gps) setState((s) => ({ ...s, hitos: { ...s.hitos, [data.user!.id]: { ...s.hitos[data.user!.id], ubicacion: true } } }))
  return data.session ? { ok: true } : { ok: true, confirmar: true }
}

export async function registrar(d: DatosRegistro): Promise<ResultadoRegistro> {
  if (modoRemoto) return registrarRemoto(d)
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

/** Entrar con email y contraseña (Supabase o cuentas locales) con el motivo del fallo. */
export async function entrar(email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (modoRemoto) {
    const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password })
    return error ? { ok: false, error: traducirErrorAuth(error) } : { ok: true }
  }
  return (await iniciarSesion(email, password)) ? { ok: true } : { ok: false, error: 'Email o contraseña incorrectos.' }
}

export async function iniciarSesion(email: string, password: string): Promise<boolean> {
  const c = auth.cuentas.find((x) => x.email === normalizarEmail(email))
  // Se calcula siempre un hash para no revelar si el email existe por tiempo de respuesta.
  const ok = await verificarPassword(password, c?.salt ?? generarSalt(), c?.hash ?? '')
  if (!c || !ok) return false
  setAuth({ ...auth, sesion: { cuentaId: c.id } })
  return true
}

/** Envía el enlace para restablecer la contraseña (solo con servidor). */
export async function recuperarPassword(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'No disponible sin servidor.' }
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: urlBase() })
  return error ? { ok: false, error: traducirErrorAuth(error) } : { ok: true }
}

/** Fija la nueva contraseña tras abrir el enlace de recuperación. */
export async function cambiarPassword(nueva: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'No disponible sin servidor.' }
  const { error } = await supabase.auth.updateUser({ password: nueva })
  if (error) return { ok: false, error: traducirErrorAuth(error) }
  marcarRemoto({ recuperando: false })
  return { ok: true }
}

export type ResultadoCuenta = { ok: true } | { ok: false; error: string; reautenticar?: boolean }

/** Cambia la contraseña desde Cuenta. Si el servidor exige reautenticar, devuelve `reautenticar` (y con `nonce` se completa). */
export async function cambiarPasswordCuenta(nueva: string, nonce?: string): Promise<ResultadoCuenta> {
  if (!supabase) return { ok: true } // demo/local: se simula el éxito
  const { error } = await supabase.auth.updateUser(nonce ? { password: nueva, nonce } : { password: nueva })
  if (!error) return { ok: true }
  return { ok: false, error: traducirErrorCuenta(error), reautenticar: esReautenticacion(error) }
}

/** Envía al correo de la cuenta el código de reautenticación (plantilla «Reauthentication»). */
export async function pedirCodigoReautenticacion(): Promise<ResultadoCuenta> {
  if (!supabase) return { ok: true }
  const { error } = await supabase.auth.reauthenticate()
  return error ? { ok: false, error: traducirErrorCuenta(error) } : { ok: true }
}

/** Pide el cambio de correo: Supabase envía un enlace al correo nuevo. El id de usuario (y todo lo ligado a él) no cambia. */
export async function cambiarEmailCuenta(nuevo: string): Promise<ResultadoCuenta> {
  const email = nuevo.trim()
  if (!supabase) { marcarRemoto({ emailPendiente: email }); return { ok: true } }
  const { data, error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: urlBase() })
  if (error) return { ok: false, error: traducirErrorCuenta(error) }
  marcarRemoto({ emailPendiente: data.user?.new_email ?? email })
  return { ok: true }
}

/** Reenvía el enlace de confirmación del correo nuevo. */
export async function reenviarCambioEmail(nuevo: string): Promise<ResultadoCuenta> {
  if (!supabase) return { ok: true }
  const { error } = await supabase.auth.resend({ type: 'email_change', email: nuevo, options: { emailRedirectTo: urlBase() } })
  return error ? { ok: false, error: traducirErrorCuenta(error) } : { ok: true }
}

export function cerrarSesion() {
  if (DEMO_PUBLICA) return // la demo pública siempre está dentro
  if (modoRemoto) {
    marcarRemoto({ recuperando: false })
    // Primero se libera la plaza de este dispositivo (necesita la sesión) y después se cierra
    void liberarEsteDispositivo().finally(() => { void supabase!.auth.signOut() })
    return
  }
  void liberarEsteDispositivo()
  marcarRemoto({ emailPendiente: '' })
  setAuth({ ...auth, sesion: null })
}

/** Cierre de sesión forzado desde otro dispositivo (ya revocado): no hace falta liberar nada. */
export function cerrarSesionRevocada() {
  olvidarDispositivo()
  if (modoRemoto) { marcarRemoto({ recuperando: false }); void supabase!.auth.signOut(); return }
  setAuth({ ...auth, sesion: null })
}

/** Borra la cuenta y todos sus datos en el servidor (función SQL borrar_mi_cuenta) y cierra la sesión. */
export async function borrarCuenta(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!supabase) return { ok: false, error: 'No disponible sin servidor.' }
  try {
    await borrarCuentaRemoto()
  } catch (e) {
    return { ok: false, error: traducirErrorAuth(e) }
  }
  await supabase.auth.signOut({ scope: 'local' })
  return { ok: true }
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
