/**
 * Chat de partidos abiertos y torneos. Con Supabase usa la tabla chat_mensajes (0005_chat.sql) y Realtime; sin él
 * (modo local/demo) funciona con un chat simulado en localStorage, con mensajes de ejemplo y una respuesta automática.
 * Si el servidor aún no tiene la migración, `disponible` queda en false y el botón Chat no aparece (sin errores).
 */
import { useEffect, useSyncExternalStore } from 'react'
import { dispararEnvio } from '../lib/push'
import { modoRemoto, supabase } from '../lib/supabase'
import {
  claveSala, contarNoLeidos, esChatNoDisponible, fusionarMensaje, participantesSala, traducirErrorChat, validarTexto,
  type MensajeChat, type Sala,
} from '../lib/chat'
import { getState } from './store'
import { DEMO_ID } from './types'

export interface SalaEstado { mensajes: MensajeChat[]; cargada: boolean; error: boolean }
export interface EstadoChat {
  /** null = aún sin saber (con servidor). */
  disponible: boolean | null
  salas: Record<string, SalaEstado>
  noLeidos: Record<string, number>
}

const SALA_VACIA: SalaEstado = { mensajes: [], cargada: false, error: false }
const CLAVE_OK = 'palazo-chat-ok'
const LIMITE_CARGA = 100

let estado: EstadoChat = {
  disponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_OK) === '1' ? true : null } catch { return null } })() : true,
  salas: {},
  noLeidos: {},
}
const oyentes = new Set<() => void>()
const emitir = () => oyentes.forEach((o) => o())
function poner(f: (e: EstadoChat) => EstadoChat) { estado = f(estado); emitir() }
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
const instantanea = () => estado

const ponerSala = (clave: string, f: (s: SalaEstado) => SalaEstado) =>
  poner((e) => ({ ...e, salas: { ...e.salas, [clave]: f(e.salas[clave] ?? SALA_VACIA) } }))

/* ---------- Hooks ---------- */

/** ¿Se puede mostrar el botón Chat? (con servidor, solo si la migración 0005 está aplicada) */
export function useChatDisponible(): boolean {
  return useSyncExternalStore(suscribir, instantanea).disponible === true
}

/** Mensajes sin leer de una sala (0 si no hay). */
export function useNoLeidos(sala: Sala): number {
  const k = claveSala(sala)
  return useSyncExternalStore(suscribir, instantanea).noLeidos[k] ?? 0
}

/** Mapa clave de sala → no leídos (para las listas). */
export function useMapaNoLeidos(): Record<string, number> {
  return useSyncExternalStore(suscribir, instantanea).noLeidos
}

/** Estado de una sala; al montarse la carga (y en demo la inicializa). */
export function useSala(sala: Sala): SalaEstado {
  const k = claveSala(sala)
  const s = useSyncExternalStore(suscribir, instantanea).salas[k] ?? SALA_VACIA
  useEffect(() => { void cargarSala(sala) }, [sala.tipo, sala.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return s
}

/* ---------- Demo (localStorage) ---------- */

const CLAVE_DEMO = 'palazo-chat-demo-v1'
interface DatosDemo { mensajes: Record<string, MensajeChat[]>; leido: Record<string, string>; respondido: Record<string, boolean> }
let demo: DatosDemo | null = null
const FRASES_RESPUESTA = ['Genial, yo llevo bolas nuevas.', '¡Perfecto! Nos vemos allí.', 'Guay, ¿quedamos 10 min antes para calentar?']

function guardarDemo() { try { localStorage.setItem(CLAVE_DEMO, JSON.stringify(demo)) } catch { /* sin almacenamiento */ } }
const uidChat = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `m${Date.now()}${Math.random().toString(16).slice(2)}`)

function sembrarDemo(): DatosDemo {
  const { abiertos, torneos } = getState()
  const ahora = Date.now()
  const hace = (min: number) => new Date(ahora - min * 60000).toISOString()
  const d: DatosDemo = { mensajes: {}, leido: {}, respondido: {} }
  const guion = (autores: string[], lineas: [number, number, string][]): MensajeChat[] =>
    lineas.filter(([, i]) => autores[i % autores.length]).map(([min, i, texto]) => ({ id: uidChat(), autor: autores[i % autores.length], texto, creadoEn: hace(min), borrado: false }))
  const mias = abiertos.filter((o) => o.creador === DEMO_ID || o.jugadores.includes(DEMO_ID))
  for (const o of mias.slice(0, 2)) {
    const otros = o.jugadores.filter((j) => j !== DEMO_ID)
    if (otros.length === 0) continue
    d.mensajes[claveSala({ tipo: 'p', id: o.id })] = guion([otros[0], DEMO_ID], [
      [1560, 0, '¡Buenas! ¿Seguimos a las 19:00?'], [1550, 1, 'Sí, he reservado pista.'], [1545, 0, 'Perfecto, yo llevo las bolas.'], [40, 0, '¿Alguien trae agua de sobra?'],
    ])
  }
  const t = torneos.find((x) => x.estado !== 'finalizado' && x.id === 't2') ?? torneos.find((x) => x.estado !== 'finalizado')
  if (t) {
    const par = participantesSala({ tipo: 't', id: t.id }, { abiertos, torneos })
    if (par.length >= 2) {
      d.mensajes[claveSala({ tipo: 't', id: t.id })] = guion(par.slice(0, 3), [
        [2900, 0, 'Ya está abierta la inscripción, ¡animaos!'], [2880, 1, '¿Cuántas parejas hay ya?'], [2870, 0, 'Vamos por 5, faltan 3.'], [30, 2, 'Recordad llevar dos botes de bolas por pareja.'],
      ])
    }
  }
  return d
}

function cargarDemo(): DatosDemo {
  if (demo) return demo
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? 'null') as DatosDemo | null
    if (raw && typeof raw === 'object' && raw.mensajes) { demo = { mensajes: raw.mensajes, leido: raw.leido ?? {}, respondido: raw.respondido ?? {} } }
  } catch { /* se siembra de nuevo */ }
  if (!demo) { demo = sembrarDemo(); guardarDemo() }
  return demo
}

/** Publica en el estado la sala de demo y recalcula los no leídos de todas. */
function sincronizarDemo() {
  const d = cargarDemo()
  poner((e) => {
    const salas: Record<string, SalaEstado> = { ...e.salas }
    const noLeidos: Record<string, number> = {}
    for (const [k, ms] of Object.entries(d.mensajes)) {
      salas[k] = { mensajes: ms, cargada: true, error: false }
      const n = contarNoLeidos(ms, DEMO_ID, d.leido[k] ?? null)
      if (n > 0) noLeidos[k] = n
    }
    return { ...e, salas, noLeidos }
  })
}

/** Al arrancar en modo demo se publican los no leídos para que se vean en las listas. */
if (!modoRemoto && typeof localStorage !== 'undefined') {
  // El store principal ya está cargado cuando se importa este módulo desde la UI.
  queueMicrotask(() => { try { sincronizarDemo() } catch { /* sin estado */ } })
}

/* ---------- Servidor ---------- */

interface FilaMensaje { id: string; partido_id: string | null; torneo_id: string | null; autor: string; texto: string; borrado: boolean; creado_en: string }
const COLUMNAS = 'id, partido_id, torneo_id, autor, texto, borrado, creado_en'
const deFila = (f: FilaMensaje): MensajeChat => ({ id: f.id, autor: f.autor, texto: f.texto, borrado: f.borrado, creadoEn: f.creado_en })
const claveDeFila = (f: Pick<FilaMensaje, 'partido_id' | 'torneo_id'>) => (f.partido_id ? `p:${f.partido_id}` : f.torneo_id ? `t:${f.torneo_id}` : '')

let usuarioChat: string | null = null
let canalChat: { unsubscribe: () => unknown } | null = null
let yaConectado = false
let temporizadorNoLeidos: ReturnType<typeof setTimeout> | undefined

function marcarDisponible(v: boolean) {
  if (v) { try { localStorage.setItem(CLAVE_OK, '1') } catch { /* idem */ } } else { try { localStorage.removeItem(CLAVE_OK) } catch { /* idem */ } }
  if (estado.disponible !== v) poner((e) => ({ ...e, disponible: v }))
}

/** Pendientes locales (enviando / error) que el servidor aún no conoce: se conservan al recargar la sala. */
const pendientes = (s: SalaEstado) => s.mensajes.filter((m) => m.estado)

export async function cargarSala(sala: Sala): Promise<void> {
  const k = claveSala(sala)
  if (!modoRemoto) { sincronizarDemo(); return }
  if (!supabase || estado.disponible === false) return
  try {
    const col = sala.tipo === 'p' ? 'partido_id' : 'torneo_id'
    const { data, error } = await supabase.from('chat_mensajes').select(COLUMNAS).eq(col, sala.id).order('creado_en', { ascending: false }).limit(LIMITE_CARGA)
    if (error) throw error
    marcarDisponible(true)
    const filas = ((data ?? []) as FilaMensaje[]).map(deFila)
    ponerSala(k, (s) => {
      const ids = new Set(filas.map((m) => m.id))
      let lista = filas
      for (const p of pendientes(s)) if (!ids.has(p.id)) lista = fusionarMensaje(lista, p)
      return { mensajes: lista.sort((a, b) => a.creadoEn.localeCompare(b.creadoEn)), cargada: true, error: false }
    })
  } catch (e) {
    if (esChatNoDisponible(e)) { marcarDisponible(false); return }
    ponerSala(k, (s) => ({ ...s, error: !s.cargada }))
  }
}

async function refrescarNoLeidos() {
  if (!supabase || !usuarioChat) return
  try {
    const { data, error } = await supabase.rpc('chat_no_leidos')
    if (error) throw error
    marcarDisponible(true)
    const mapa: Record<string, number> = {}
    for (const f of (data ?? []) as { partido_id: string | null; torneo_id: string | null; no_leidos: number }[]) {
      const k = f.partido_id ? `p:${f.partido_id}` : `t:${f.torneo_id}`
      if (f.no_leidos > 0) mapa[k] = f.no_leidos
    }
    poner((e) => ({ ...e, noLeidos: mapa }))
  } catch (e) {
    if (esChatNoDisponible(e)) marcarDisponible(false)
  }
}

const programarNoLeidos = () => { clearTimeout(temporizadorNoLeidos); temporizadorNoLeidos = setTimeout(() => void refrescarNoLeidos(), 500) }

function alLlegarFila(fila: FilaMensaje) {
  const k = claveDeFila(fila)
  if (!k) return
  const s = estado.salas[k]
  if (s?.cargada) ponerSala(k, (x) => ({ ...x, mensajes: fusionarMensaje(x.mensajes, deFila(fila)) }))
  if (fila.autor !== usuarioChat) programarNoLeidos()
}

function recargarTodo() {
  void refrescarNoLeidos()
  for (const [k, s] of Object.entries(estado.salas)) {
    if (s.cargada) void cargarSala({ tipo: k[0] as Sala['tipo'], id: k.slice(2) })
  }
}

/** Arranca el chat con servidor: sondea si la migración existe, cuenta no leídos y escucha Realtime. */
export function iniciarChat(usuarioId: string) {
  if (!supabase || usuarioChat === usuarioId) return
  detenerChat()
  usuarioChat = usuarioId
  void refrescarNoLeidos()
  yaConectado = false
  const c = supabase.channel('palazo-chat')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_mensajes' }, (p) => alLlegarFila(p.new as FilaMensaje))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_mensajes' }, (p) => alLlegarFila(p.new as FilaMensaje))
  c.subscribe((st) => {
    if (st !== 'SUBSCRIBED') return
    // Al reconectar se recarga lo que falte.
    if (yaConectado) recargarTodo()
    yaConectado = true
  })
  canalChat = c
  window.addEventListener('online', recargarTodo)
  document.addEventListener('visibilitychange', alVolver)
}

function alVolver() { if (document.visibilityState === 'visible') recargarTodo() }

export function detenerChat() {
  canalChat?.unsubscribe()
  canalChat = null
  usuarioChat = null
  window.removeEventListener('online', recargarTodo)
  document.removeEventListener('visibilitychange', alVolver)
  clearTimeout(temporizadorNoLeidos)
  poner((e) => ({ ...e, salas: {}, noLeidos: {} }))
}

/* ---------- Acciones ---------- */

/** Envía un mensaje (optimista). Devuelve false si el texto no es válido. */
export function enviarMensaje(sala: Sala, raw: string, yo: string): boolean {
  const v = validarTexto(raw)
  if (!v.ok) return false
  const k = claveSala(sala)
  const m: MensajeChat = { id: uidChat(), autor: yo, texto: v.texto, creadoEn: new Date().toISOString(), borrado: false }
  if (!modoRemoto) {
    const d = cargarDemo()
    d.mensajes[k] = [...(d.mensajes[k] ?? []), m]
    d.leido[k] = m.creadoEn
    guardarDemo()
    sincronizarDemo()
    programarRespuestaDemo(sala, yo)
    return true
  }
  ponerSala(k, (s) => ({ ...s, mensajes: fusionarMensaje(s.mensajes, { ...m, estado: 'enviando' }) }))
  void subirMensaje(sala, m)
  return true
}

async function subirMensaje(sala: Sala, m: MensajeChat) {
  const k = claveSala(sala)
  const cambiar = (parche: Partial<MensajeChat> | null) =>
    ponerSala(k, (s) => ({ ...s, mensajes: s.mensajes.map((x) => (x.id === m.id ? (parche === null ? sinEstado(x) : { ...x, ...parche }) : x)) }))
  try {
    if (!supabase) throw new Error('sin servidor')
    cambiar({ estado: 'enviando', error: undefined })
    const { data, error } = await supabase.from('chat_mensajes')
      .insert({ id: m.id, partido_id: sala.tipo === 'p' ? sala.id : null, torneo_id: sala.tipo === 't' ? sala.id : null, autor: m.autor, texto: m.texto })
      .select(COLUMNAS).single()
    // 23505 = ya estaba guardado (reintento tras un corte): cuenta como enviado.
    if (error && error.code !== '23505') throw error
    ponerSala(k, (s) => ({ ...s, mensajes: fusionarMensaje(s.mensajes.filter((x) => x.id !== m.id), data ? deFila(data as FilaMensaje) : sinEstado(m)) }))
    dispararEnvio()
  } catch (e) {
    if (esChatNoDisponible(e)) marcarDisponible(false)
    cambiar({ estado: 'error', error: traducirErrorChat(e) })
  }
}

function sinEstado(m: MensajeChat): MensajeChat {
  const r = { ...m }
  delete r.estado
  delete r.error
  return r
}

export function reintentarMensaje(sala: Sala, id: string) {
  const m = estado.salas[claveSala(sala)]?.mensajes.find((x) => x.id === id)
  if (m && m.estado === 'error') void subirMensaje(sala, m)
}

/** Descarta un mensaje propio que no se pudo enviar. */
export function descartarMensaje(sala: Sala, id: string) {
  ponerSala(claveSala(sala), (s) => ({ ...s, mensajes: s.mensajes.filter((x) => x.id !== id || !x.estado) }))
}

export async function borrarMensaje(sala: Sala, id: string): Promise<boolean> {
  const k = claveSala(sala)
  const marcar = () => ponerSala(k, (s) => ({ ...s, mensajes: s.mensajes.map((x) => (x.id === id ? { ...x, borrado: true, texto: '' } : x)) }))
  if (!modoRemoto) {
    const d = cargarDemo()
    d.mensajes[k] = (d.mensajes[k] ?? []).map((x) => (x.id === id ? { ...x, borrado: true, texto: '' } : x))
    guardarDemo()
    sincronizarDemo()
    return true
  }
  try {
    const { error } = await supabase!.rpc('chat_borrar', { p_mensaje: id })
    if (error) throw error
    marcar()
    return true
  } catch {
    return false
  }
}

/** Marca la sala como leída (contador a 0 al instante). */
export function marcarLeido(sala: Sala) {
  const k = claveSala(sala)
  if (!modoRemoto) {
    const d = cargarDemo()
    d.leido[k] = new Date().toISOString()
    guardarDemo()
    sincronizarDemo()
    return
  }
  if ((estado.noLeidos[k] ?? 0) > 0) poner((e) => { const n = { ...e.noLeidos }; delete n[k]; return { ...e, noLeidos: n } })
  void supabase?.rpc('chat_marcar_leido', { p_partido: sala.tipo === 'p' ? sala.id : null, p_torneo: sala.tipo === 't' ? sala.id : null }).then(() => undefined, () => undefined)
}

function programarRespuestaDemo(sala: Sala, yo: string) {
  const d = cargarDemo()
  const k = claveSala(sala)
  if (d.respondido[k]) return
  const { abiertos, torneos } = getState()
  const otros = participantesSala(sala, { abiertos, torneos }).filter((p) => p !== yo)
  if (otros.length === 0) return
  d.respondido[k] = true
  guardarDemo()
  setTimeout(() => {
    const dd = cargarDemo()
    const autor = otros[Math.floor(Math.random() * otros.length)]
    const texto = FRASES_RESPUESTA[Math.floor(Math.random() * FRASES_RESPUESTA.length)]
    dd.mensajes[k] = [...(dd.mensajes[k] ?? []), { id: uidChat(), autor, texto, creadoEn: new Date().toISOString(), borrado: false }]
    guardarDemo()
    sincronizarDemo()
  }, 3000)
}
