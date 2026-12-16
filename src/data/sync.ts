/**
 * Sincronización con Supabase. El store local (localStorage) hace de caché: las acciones lo modifican al
 * instante (optimista), se encolan como operaciones y se envían al servidor; después se refresca desde remoto.
 * Con errores de red las operaciones se conservan (también al recargar) y se reintentan; con errores
 * permanentes (permisos, validación) se descartan, se avisa y el refresco deshace el cambio optimista.
 * En modo local (sin variables) todo esto es no-op.
 */
import { esErrorDeRed, etiquetaError } from '../lib/errores'
import { modoRemoto, supabase } from '../lib/supabase'
import { dispararEnvio } from '../lib/push'
import { avisar } from './avisos'
import { mostrarLimite } from './limites'
import { limiteDeError } from '../lib/planes'
import { detenerChat, iniciarChat } from './chat'
import { aplicarSesionRemota, marcarRemoto } from './authStore'
import {
  anularPartidoRemoto, apuntarseRemoto, cancelarSolicitudRemoto, cargarTodo, confirmarPartidoRemoto, confirmarVencidosRemoto, corregirPartidoRemoto, disputarPartidoRemoto, crearAbiertoRemoto, crearTorneoRemoto, empujarTorneoRemoto,
  fijarNivelInicial, guardarPerfil, inscribirRemoto, moverInscritoRemoto, marcarEliminado, playerAParche, quitarInscritoRemoto,
  purgarPapeleraRemota, registrarPartidoRemoto, resolverRemoto, salirRemoto, solicitarRemoto, votarMvpRemoto, type DatosRemotos,
} from './remoto'
import { estadoVacio, getState, setState } from './store'
import type { Lado, Match, OpenMatch, Player, SetScore, Tournament } from './types'
import { clave } from '../lib/entorno'

export type Op =
  | { t: 'perfil'; id: string; parche: Record<string, unknown> }
  | { t: 'nivel'; nivel: number }
  | { t: 'abierto.crear'; abierto: OpenMatch }
  | { t: 'abierto.apuntarse'; id: string }
  | { t: 'abierto.salir'; id: string }
  | { t: 'abierto.solicitar'; id: string; jugador: string }
  | { t: 'abierto.cancelarSolicitud'; id: string; jugador: string }
  | { t: 'abierto.resolver'; id: string; jugador: string; aceptar: boolean }
  | { t: 'eliminado'; tipo: 'abierto' | 'partido' | 'torneo'; id: string; eliminado: boolean }
  | { t: 'partido.registrar'; partido: Match }
  | { t: 'partido.confirmar'; id: string }
  | { t: 'partido.disputar'; id: string; motivo: string }
  | { t: 'partido.corregir'; id: string; sets: SetScore[]; ganador: Lado }
  | { t: 'partido.anular'; id: string }
  | { t: 'partido.mvp'; id: string; jugador: string }
  | { t: 'torneo.crear'; torneo: Tournament }
  | { t: 'torneo.inscribir'; id: string; jugador: string; companero: string | null; categoria?: string }
  | { t: 'torneo.quitar'; id: string; jugador: string; categoria?: string }
  | { t: 'torneo.mover'; id: string; jugadores: string[]; desde: string; hasta: string }
  | { t: 'torneo.empujar'; id: string }

/** Operaciones tras las que el servidor encola avisos push: se avisa a la función `push` para enviarlos al instante. */
const OPS_CON_AVISO = new Set<Op['t']>(['partido.registrar', 'partido.disputar', 'partido.confirmar', 'partido.corregir', 'abierto.apuntarse', 'abierto.salir', 'abierto.solicitar', 'abierto.resolver'])

export const OUTBOX_KEY = clave('padel-outbox-v1')
const REINTENTO_MS = 15000

let outbox: Op[] = cargarOutbox()
let vaciando = false
let repetir = false
let avisadoSinRed = false
let temporizadorReintento: ReturnType<typeof setTimeout> | undefined
let temporizadorRefresco: ReturnType<typeof setTimeout> | undefined
let perfilPendiente: { id: string; patch: Partial<Player> } | null = null
let temporizadorPerfil: ReturnType<typeof setTimeout> | undefined
let usuarioId: string | null = null
let canal: { unsubscribe: () => unknown } | null = null

function cargarOutbox(): Op[] {
  if (!modoRemoto) return []
  try {
    const raw = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]')
    return Array.isArray(raw) ? (raw as Op[]) : []
  } catch {
    return []
  }
}

function guardarOutbox() {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(outbox))
  } catch {
    /* sin almacenamiento: queda en memoria */
  }
}

/** ¿Hay cambios locales aún sin enviar? (mientras los haya, no se sobrescribe la caché con datos remotos) */
export const hayPendientes = () => outbox.length > 0 || perfilPendiente !== null

/** Ids de partidos locales aún no confirmados por el servidor. */
const partidosPendientes = () => new Set(outbox.flatMap((o) => (o.t === 'partido.registrar' ? [o.partido.id] : [])))

export async function ejecutar(op: Op): Promise<void> {
  switch (op.t) {
    case 'perfil': return guardarPerfil(op.id, op.parche)
    case 'nivel': return fijarNivelInicial(op.nivel)
    case 'abierto.crear': return crearAbiertoRemoto(op.abierto)
    case 'abierto.apuntarse': return apuntarseRemoto(op.id)
    case 'abierto.salir': return salirRemoto(op.id)
    case 'abierto.solicitar': return solicitarRemoto(op.id, op.jugador)
    case 'abierto.cancelarSolicitud': return cancelarSolicitudRemoto(op.id, op.jugador)
    case 'abierto.resolver': return resolverRemoto(op.id, op.jugador, op.aceptar)
    case 'eliminado':
      return marcarEliminado(op.tipo === 'abierto' ? 'open_matches' : op.tipo === 'partido' ? 'matches' : 'tournaments', op.id, op.eliminado)
    case 'partido.registrar': return registrarPartidoRemoto(op.partido)
    case 'partido.confirmar': return confirmarPartidoRemoto(op.id)
    case 'partido.disputar': return disputarPartidoRemoto(op.id, op.motivo)
    case 'partido.corregir': return corregirPartidoRemoto(op.id, op.sets, op.ganador)
    case 'partido.anular': return anularPartidoRemoto(op.id)
    case 'partido.mvp': return votarMvpRemoto(op.id, op.jugador)
    case 'torneo.crear': return crearTorneoRemoto(op.torneo)
    case 'torneo.inscribir': return inscribirRemoto(op.id, op.jugador, op.companero, op.categoria)
    case 'torneo.quitar': return quitarInscritoRemoto(op.id, op.jugador, op.categoria)
    case 'torneo.mover': return moverInscritoRemoto(op.id, op.jugadores, op.desde, op.hasta)
    case 'torneo.empujar': {
      // Se sube el estado actual del torneo (idempotente); si ya no existe en local no hay nada que subir.
      const t = getState().torneos.find((x) => x.id === op.id)
      if (t) await empujarTorneoRemoto(t)
    }
  }
}

/** Encola una operación y la intenta enviar. No hace nada en modo local. */
export function encolar(op: Op) {
  if (!modoRemoto) return
  outbox.push(op)
  guardarOutbox()
  void vaciar()
}

/** Cambios de perfil: se agrupan (se escribe en cada tecla) y se envían tras una pausa. */
export function encolarPerfil(id: string, patch: Partial<Player>) {
  if (!modoRemoto) return
  perfilPendiente = { id, patch: { ...(perfilPendiente?.id === id ? perfilPendiente.patch : {}), ...patch } }
  clearTimeout(temporizadorPerfil)
  temporizadorPerfil = setTimeout(volcarPerfil, 800)
}

function volcarPerfil() {
  if (!perfilPendiente) return
  const { id, patch } = perfilPendiente
  perfilPendiente = null
  const actual = getState().players.find((p) => p.id === id)
  if (!actual) return
  encolar({ t: 'perfil', id, parche: playerAParche(patch, actual) })
}

async function vaciar(): Promise<void> {
  if (vaciando) { repetir = true; return }
  vaciando = true
  let hubo = false
  let descartado = false
  try {
    do {
      repetir = false
      while (outbox.length) {
        const op = outbox[0]
        try {
          await ejecutar(op)
          if (OPS_CON_AVISO.has(op.t)) dispararEnvio()
          hubo = true
          avisadoSinRed = false
        } catch (e) {
          if (esErrorDeRed(e)) {
            if (!avisadoSinRed) avisar(etiquetaError(e))
            avisadoSinRed = true
            clearTimeout(temporizadorReintento)
            temporizadorReintento = setTimeout(() => void vaciar(), REINTENTO_MS)
            return
          }
          descartado = true
          const lim = limiteDeError(e)
          if (lim) mostrarLimite(lim)
          else avisar(etiquetaError(e))
        }
        outbox.shift()
        guardarOutbox()
      }
    } while (repetir)
  } finally {
    vaciando = false
  }
  if (hubo || descartado) programarRefresco(descartado ? 0 : 250)
}

/** Fusiona los datos remotos en la caché local conservando lo que solo existe en el dispositivo. */
export function aplicarRemoto(d: DatosRemotos) {
  setState((s) => {
    const enPapelera = new Set(s.papelera.map((e) => e.id))
    const ids = new Set(d.matches.map((m) => m.id))
    const pend = partidosPendientes()
    // Partidos en directo (solo locales) y finalizados aún sin confirmar se mantienen.
    const locales = s.matches.filter((m) => !ids.has(m.id) && (m.estado === 'en_directo' || pend.has(m.id)))
    return {
      ...s,
      players: d.players,
      matches: [...d.matches.filter((m) => !enPapelera.has(`partido:${m.id}`)), ...locales],
      abiertos: d.abiertos.filter((o) => !enPapelera.has(`abierto:${o.id}`)),
      torneos: d.torneos.filter((t) => !enPapelera.has(`torneo:${t.id}`)),
      ligas: [],
    }
  })
}

let refrescando: Promise<void> | null = null
let ultimoVencidos = 0
const INTERVALO_VENCIDOS_MS = 60000

/** Trae el estado remoto a la caché. Devuelve false si falla (se sigue con la caché). */
export async function refrescar(): Promise<boolean> {
  if (!supabase || !usuarioId) return false
  if (outbox.length || perfilPendiente) {
    await vaciar()
    if (hayPendientes()) return false
  }
  if (refrescando) { await refrescando; return true }
  let ok = true
  refrescando = (async () => {
    try {
      // Confirma en el servidor los resultados pendientes con más de 72 h (como mucho una vez por minuto; si falla, no importa).
      if (Date.now() - ultimoVencidos > INTERVALO_VENCIDOS_MS) {
        ultimoVencidos = Date.now()
        await confirmarVencidosRemoto().catch(() => 0)
      }
      aplicarRemoto(await cargarTodo())
    } catch (e) {
      ok = false
      if (!esErrorDeRed(e)) avisar('No se pudieron cargar los datos del servidor.')
    } finally {
      refrescando = null
    }
  })()
  await refrescando
  return ok
}

export function programarRefresco(ms = 400) {
  if (!modoRemoto) return
  clearTimeout(temporizadorRefresco)
  temporizadorRefresco = setTimeout(() => void refrescar(), ms)
}

const TABLAS_REALTIME = ['open_matches', 'open_match_players', 'tournaments', 'tournament_entries', 'tournament_rounds', 'matches']

function suscribirRealtime() {
  if (!supabase || canal) return
  let c = supabase.channel('palazo-datos')
  for (const table of TABLAS_REALTIME) c = c.on('postgres_changes', { event: '*', schema: 'public', table }, () => programarRefresco())
  c.subscribe()
  canal = c
  if (usuarioId) iniciarChat(usuarioId)
}

function cancelarRealtime() {
  canal?.unsubscribe()
  canal = null
  detenerChat()
}

async function alCambiarSesion(user: { id: string; email?: string; new_email?: string; created_at?: string } | null) {
  if (!user) {
    usuarioId = null
    ultimoVencidos = 0
    cancelarRealtime()
    outbox = []
    guardarOutbox()
    perfilPendiente = null
    setState(() => estadoVacio())
    aplicarSesionRemota(null)
    marcarRemoto({ listo: true })
    return
  }
  // Misma persona (p. ej. USER_UPDATED tras cambiar el correo): solo se refresca la cuenta, sin recargar datos
  if (usuarioId === user.id) { aplicarSesionRemota(user); return }
  usuarioId = user.id
  aplicarSesionRemota(user)
  await refrescar()
  marcarRemoto({ listo: true })
  suscribirRealtime()
  // Limpieza de la papelera propia (>24 h); si falla no importa, se reintenta en la próxima sesión.
  purgarPapeleraRemota().catch(() => {})
}

/** Arranca la sesión de Supabase, el refresco y el tiempo real. Llamar una vez al iniciar la app. */
export function iniciarSync() {
  if (!supabase) return
  supabase.auth.onAuthStateChange((evento, sesion) => {
    if (evento === 'PASSWORD_RECOVERY') marcarRemoto({ recuperando: true })
    if (evento === 'TOKEN_REFRESHED') return
    // No se esperan llamadas a Supabase dentro del callback (podría bloquear el cliente).
    setTimeout(() => void alCambiarSesion(sesion?.user ?? null), 0)
  })
  const reactivar = () => { if (usuarioId) { void vaciar(); programarRefresco(0) } }
  window.addEventListener('online', reactivar)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reactivar() })
}
