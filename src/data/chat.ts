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
import { getSocial, suscribirSocial } from './socialEstado'
import { getCoach, suscribirCoach } from './coach'
import { sembrarChatCoachDemo } from './coachDemoChat'
import { DEMO_ID } from './types'
import { clave } from '../lib/entorno'

export interface SalaEstado { mensajes: MensajeChat[]; cargada: boolean; error: boolean }
export interface EstadoChat {
  /** null = aún sin saber (con servidor). */
  disponible: boolean | null
  salas: Record<string, SalaEstado>
  noLeidos: Record<string, number>
  /** Último mensaje de cada conversación directa (id de conversación -> mensaje), para la lista de «Mensajes». */
  ultimos: Record<string, MensajeChat>
}

const SALA_VACIA: SalaEstado = { mensajes: [], cargada: false, error: false }
const CLAVE_OK = clave('palazo-chat-ok')
const LIMITE_CARGA = 100

let estado: EstadoChat = {
  disponible: modoRemoto ? (() => { try { return localStorage.getItem(CLAVE_OK) === '1' ? true : null } catch { return null } })() : true,
  salas: {},
  noLeidos: {},
  ultimos: {},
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

/** Último mensaje de cada conversación directa. */
export function useUltimos(): Record<string, MensajeChat> {
  return useSyncExternalStore(suscribir, instantanea).ultimos
}

/** Datos sociales para saber quién participa en las salas directas y de peña. */
const datosSala = () => { const { abiertos, torneos } = getState(); const s = getSocial(); return { abiertos, torneos, conversaciones: s.conversaciones, penas: s.penas, gruposClase: getCoach().grupos } }

/** Estado de una sala; al montarse la carga (y en demo la inicializa). */
export function useSala(sala: Sala): SalaEstado {
  const k = claveSala(sala)
  const s = useSyncExternalStore(suscribir, instantanea).salas[k] ?? SALA_VACIA
  useEffect(() => { void cargarSala(sala) }, [sala.tipo, sala.id]) // eslint-disable-line react-hooks/exhaustive-deps
  return s
}

/* ---------- Demo (localStorage) ---------- */

const CLAVE_DEMO = clave('palazo-chat-demo-v1')
interface DatosDemo { mensajes: Record<string, MensajeChat[]>; leido: Record<string, string>; respondido: Record<string, boolean>; social?: boolean; coach?: string[] }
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

/** Mensajes de ejemplo de las conversaciones directas y de la peña de la demo (se añaden una sola vez, cuando ya existen). */
function sembrarSocialDemo(d: DatosDemo): boolean {
  const { conversaciones, penas } = getSocial()
  const pena = penas.find((p) => p.id === 'pena-jueves')
  if (d.social || (conversaciones.length === 0 && !pena)) return false
  const hace = (min: number) => new Date(Date.now() - min * 60000).toISOString()
  const poner = (k: string, autores: string[], lineas: [number, number, string][]) => {
    d.mensajes[k] = lineas.map(([min, i, texto]) => ({ id: uidChat(), autor: autores[i], texto, creadoEn: hace(min), borrado: false }))
  }
  const conv = (otro: string) => conversaciones.find((c) => c.a === otro || c.b === otro)
  const c3 = conv('p3')
  if (c3) poner(claveSala({ tipo: 'd', id: c3.id }), ['p3', DEMO_ID], [[2900, 0, '¿Te apuntas el jueves?'], [2880, 1, 'Sí, a las 20:30 en Chamartín.'], [2870, 0, 'Perfecto, avisa a los demás.'], [25, 0, '¿Revancha este fin de semana?']])
  const c5 = conv('p5')
  if (c5) poner(claveSala({ tipo: 'd', id: c5.id }), ['p5', DEMO_ID], [[300, 1, '¡Buen partido ayer!'], [280, 0, 'Igualmente, la próxima te gano yo 😄']])
  if (pena && pena.miembros.length >= 4) {
    const ms = pena.miembros.map((m) => m.id)
    poner(claveSala({ tipo: 'g', id: pena.id }), [ms[1], ms[2], DEMO_ID, ms[3]], [
      [4300, 0, 'Jueves a las 20:30, ¿quién se apunta?'], [4290, 1, 'Yo voy. Llevo bolas nuevas.'], [4280, 2, 'Reservo pista 3.'], [4270, 3, 'Yo llego un poco tarde'],
      [95, 1, '¿Seguimos con el ranking este mes?'], [60, 0, 'Claro, el que pierda paga las cañas 🍻'],
    ])
    d.leido[claveSala({ tipo: 'g', id: pena.id })] = hace(100)
  }
  d.social = true
  return true
}

function cargarDemo(): DatosDemo {
  if (demo) { if ((!demo.social && sembrarSocialDemo(demo)) || sembrarChatCoachDemo(demo, getCoach().grupos, uidChat)) guardarDemo(); return demo }
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? 'null') as DatosDemo | null
    if (raw && typeof raw === 'object' && raw.mensajes) { demo = { mensajes: raw.mensajes, leido: raw.leido ?? {}, respondido: raw.respondido ?? {}, social: raw.social, coach: raw.coach } }
  } catch { /* se siembra de nuevo */ }
  if (!demo) { demo = sembrarDemo(); guardarDemo() }
  if (sembrarSocialDemo(demo) || sembrarChatCoachDemo(demo, getCoach().grupos, uidChat)) guardarDemo()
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
    const ultimos: Record<string, MensajeChat> = {}
    for (const [k, ms] of Object.entries(d.mensajes)) if (k.startsWith('d:') && ms.length) ultimos[k.slice(2)] = ms[ms.length - 1]
    return { ...e, salas, noLeidos, ultimos }
  })
}

/** Borra el chat de ejemplo (al restablecer los datos de prueba): se vuelve a sembrar con los datos actuales. */
export function restablecerChatDemo() {
  if (modoRemoto) return
  demo = null
  try { localStorage.removeItem(CLAVE_DEMO) } catch { /* idem */ }
  sincronizarDemo()
}

/** Al arrancar en modo demo se publican los no leídos para que se vean en las listas. */
if (!modoRemoto && typeof localStorage !== 'undefined') {
  // El store principal ya está cargado cuando se importa este módulo desde la UI. Los datos sociales de la demo se cargan
  // al iniciar sesión (fijarUsuarioSocial): cuando llegan se vuelven a sembrar los mensajes que falten.
  queueMicrotask(() => { try { sincronizarDemo() } catch { /* sin estado */ } })
  suscribirSocial(() => { try { if (getSocial().cargado) sincronizarDemo() } catch { /* sin estado */ } })
  suscribirCoach(() => { try { if (getCoach().cargado) sincronizarDemo() } catch { /* sin estado */ } })
}

/* ---------- Servidor ---------- */

interface FilaMensaje { id: string; partido_id: string | null; torneo_id: string | null; conversacion_id?: string | null; pena_id?: string | null; grupo_clase_id?: string | null; autor: string; texto: string; borrado: boolean; creado_en: string }
const COLUMNAS = 'id, partido_id, torneo_id, conversacion_id, pena_id, grupo_clase_id, autor, texto, borrado, creado_en'
const deFila = (f: FilaMensaje): MensajeChat => ({ id: f.id, autor: f.autor, texto: f.texto, borrado: f.borrado, creadoEn: f.creado_en })
const claveDeFila = (f: Pick<FilaMensaje, 'partido_id' | 'torneo_id' | 'conversacion_id' | 'pena_id' | 'grupo_clase_id'>) =>
  f.partido_id ? `p:${f.partido_id}` : f.torneo_id ? `t:${f.torneo_id}` : f.conversacion_id ? `d:${f.conversacion_id}` : f.pena_id ? `g:${f.pena_id}` : f.grupo_clase_id ? `c:${f.grupo_clase_id}` : ''
const COLUMNA_SALA: Record<Sala['tipo'], string> = { p: 'partido_id', t: 'torneo_id', d: 'conversacion_id', g: 'pena_id', c: 'grupo_clase_id' }
/** Las salas directas y de peña solo existen si el servidor tiene la migración 0006. */
const salaSocial = (s: Sala) => s.tipo === 'd' || s.tipo === 'g' || s.tipo === 'c'
/** Las salas de grupos de clase solo existen si el servidor tiene la migración 0015. */
const salaCoach = (s: Sala) => s.tipo === 'c'

let usuarioChat: string | null = null
let canalChat: { unsubscribe: () => unknown } | null = null
let yaConectado = false
let quitarSocial: (() => void) | null = null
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
  if (!supabase) return
  if (salaCoach(sala) ? getCoach().disponible === false : salaSocial(sala) ? getSocial().disponible === false : estado.disponible === false) return
  try {
    const col = COLUMNA_SALA[sala.tipo]
    const { data, error } = await supabase.from('chat_mensajes').select(COLUMNAS).eq(col, sala.id).order('creado_en', { ascending: false }).limit(LIMITE_CARGA)
    if (error) throw error
    if (!salaSocial(sala)) marcarDisponible(true)
    const filas = ((data ?? []) as FilaMensaje[]).map(deFila)
    ponerSala(k, (s) => {
      const ids = new Set(filas.map((m) => m.id))
      let lista = filas
      for (const p of pendientes(s)) if (!ids.has(p.id)) lista = fusionarMensaje(lista, p)
      return { mensajes: lista.sort((a, b) => a.creadoEn.localeCompare(b.creadoEn)), cargada: true, error: false }
    })
  } catch (e) {
    if (esChatNoDisponible(e)) { if (!salaSocial(sala)) marcarDisponible(false); return }
    ponerSala(k, (s) => ({ ...s, error: !s.cargada }))
  }
}

/** Último mensaje de cada conversación directa (para la lista de «Mensajes»). Sin servidor se calcula en la demo. */
export async function cargarUltimosDirectos(): Promise<void> {
  if (!modoRemoto) { sincronizarDemo(); return }
  if (!supabase || getSocial().disponible !== true) return
  try {
    const { data, error } = await supabase.from('chat_mensajes').select(COLUMNAS).not('conversacion_id', 'is', null).order('creado_en', { ascending: false }).limit(300)
    if (error) throw error
    const ultimos: Record<string, MensajeChat> = {}
    for (const f of (data ?? []) as FilaMensaje[]) if (f.conversacion_id && !ultimos[f.conversacion_id]) ultimos[f.conversacion_id] = deFila(f)
    poner((e) => ({ ...e, ultimos: { ...e.ultimos, ...ultimos } }))
  } catch { /* sin 0006 o sin red: la lista se queda con lo que haya */ }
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
    // Conversaciones directas y peñas (migración 0006): si no existe, se ignora sin ruido.
    if (getSocial().disponible === true) {
      try {
        const r = await supabase.rpc('chat_no_leidos_social')
        if (r.error) throw r.error
        for (const f of (r.data ?? []) as { conversacion_id: string | null; pena_id: string | null; no_leidos: number }[]) {
          const k = f.conversacion_id ? `d:${f.conversacion_id}` : `g:${f.pena_id}`
          if (f.no_leidos > 0) mapa[k] = f.no_leidos
        }
      } catch { /* sin 0006 */ }
    }
    // Grupos de clase (migración 0015): si no existe, se ignora sin ruido.
    try {
      const r = await supabase.rpc('chat_no_leidos_coach')
      if (r.error) throw r.error
      for (const f of (r.data ?? []) as { grupo_clase_id: string; no_leidos: number }[]) if (f.no_leidos > 0) mapa[`c:${f.grupo_clase_id}`] = f.no_leidos
    } catch { /* sin 0015 */ }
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
  if (fila.conversacion_id) poner((e) => ({ ...e, ultimos: { ...e.ultimos, [fila.conversacion_id!]: deFila(fila) } }))
  if (fila.autor !== usuarioChat) programarNoLeidos()
}

function recargarTodo() {
  void refrescarNoLeidos()
  for (const [k, s] of Object.entries(estado.salas)) {
    if (s.cargada) void cargarSala({ tipo: k[0] as Sala['tipo'], id: k.slice(2) })
  }
  void cargarUltimosDirectos()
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
  // Cuando se sabe que el servidor tiene 0006, se cuentan también los no leídos de directos y peñas.
  let socialContado = false
  quitarSocial = suscribirSocial(() => { if (!socialContado && getSocial().disponible === true) { socialContado = true; void refrescarNoLeidos(); void cargarUltimosDirectos() } })
  window.addEventListener('online', recargarTodo)
  document.addEventListener('visibilitychange', alVolver)
}

function alVolver() { if (document.visibilityState === 'visible') recargarTodo() }

export function detenerChat() {
  canalChat?.unsubscribe()
  canalChat = null
  quitarSocial?.()
  quitarSocial = null
  usuarioChat = null
  window.removeEventListener('online', recargarTodo)
  document.removeEventListener('visibilitychange', alVolver)
  clearTimeout(temporizadorNoLeidos)
  poner((e) => ({ ...e, salas: {}, noLeidos: {}, ultimos: {} }))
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
      .insert({ id: m.id, [COLUMNA_SALA[sala.tipo]]: sala.id, autor: m.autor, texto: m.texto })
      .select(COLUMNAS).single()
    // 23505 = ya estaba guardado (reintento tras un corte): cuenta como enviado.
    if (error && error.code !== '23505') throw error
    ponerSala(k, (s) => ({ ...s, mensajes: fusionarMensaje(s.mensajes.filter((x) => x.id !== m.id), data ? deFila(data as FilaMensaje) : sinEstado(m)) }))
    dispararEnvio()
  } catch (e) {
    if (esChatNoDisponible(e) && !salaSocial(sala)) marcarDisponible(false)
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
  const llamada = salaCoach(sala)
    ? supabase?.rpc('chat_marcar_leido_grupo', { p_grupo: sala.id })
    : salaSocial(sala)
    ? supabase?.rpc('chat_marcar_leido_sala', { p_conversacion: sala.tipo === 'd' ? sala.id : null, p_pena: sala.tipo === 'g' ? sala.id : null })
    : supabase?.rpc('chat_marcar_leido', { p_partido: sala.tipo === 'p' ? sala.id : null, p_torneo: sala.tipo === 't' ? sala.id : null })
  void llamada?.then(() => undefined, () => undefined)
}

function programarRespuestaDemo(sala: Sala, yo: string) {
  const d = cargarDemo()
  const k = claveSala(sala)
  if (d.respondido[k]) return
  const otros = participantesSala(sala, datosSala()).filter((p) => p !== yo)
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
