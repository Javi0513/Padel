/**
 * Chat: lógica pura (se prueba en chat.test.ts). Sin red ni React.
 * Una «sala» es un partido abierto ('p'), un torneo ('t'), una conversación directa entre dos amigos ('d') o una peña ('g') o un grupo de clase de un coach ('c').
 */
import { esErrorNoDisponible } from './push'
import { jugadoresDeTorneo } from './categorias'
import { esErrorDeRed } from './errores'
import type { OpenMatch, Tournament } from '../data/types'
import type { Conversacion } from './conversaciones'
import type { Pena } from './penas'

export type TipoSala = 'p' | 't' | 'd' | 'g' | 'c'
export interface Sala { tipo: TipoSala; id: string }

export const claveSala = (s: Sala) => `${s.tipo}:${s.id}`
export const rutaChat = (s: Sala) => `/chat/${s.tipo}/${s.id}`
export const salaDeRuta = (tipo: string | undefined, id: string | undefined): Sala | null =>
  (tipo === 'p' || tipo === 't' || tipo === 'd' || tipo === 'g' || tipo === 'c') && id ? { tipo, id } : null

export const MAX_TEXTO = 500

export interface MensajeChat {
  id: string
  autor: string
  texto: string
  /** ISO */
  creadoEn: string
  borrado: boolean
  /** Solo en el cliente: mensaje propio aún sin confirmar por el servidor. */
  estado?: 'enviando' | 'error'
  /** Solo con estado 'error': motivo para mostrar. */
  error?: string
}

export const RESPUESTAS_RAPIDAS = ['Llevo bolas', 'Llego 5 min tarde', '¿Qué pista?', '¡Allí estoy!']

/* ---------- Texto ---------- */

export type ValidacionTexto = { ok: true; texto: string } | { ok: false; motivo: 'vacio' | 'largo' }

/** Recorta espacios y comprueba 1–500 caracteres. */
export function validarTexto(raw: string): ValidacionTexto {
  const texto = raw.trim()
  if (texto.length === 0) return { ok: false, motivo: 'vacio' }
  if ([...texto].length > MAX_TEXTO) return { ok: false, motivo: 'largo' }
  return { ok: true, texto }
}

/** Texto del aviso push: una sola línea y recortado con «…» (igual que el trigger del servidor). */
export function recortarAviso(texto: string, max = 140): string {
  const t = texto.replace(/\s+/g, ' ').trim()
  const cp = [...t]
  return cp.length > max ? `${cp.slice(0, max - 1).join('')}…` : t
}

/* ---------- Agrupar por día ---------- */

export interface ItemChat { mensaje: MensajeChat; /** primero de una racha del mismo autor (se muestra el nombre) */ primero: boolean }
export interface GrupoDia { clave: string; etiqueta: string; items: ItemChat[] }

const pad = (n: number) => String(n).padStart(2, '0')
const claveDia = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** «Hoy», «Ayer» o «sáb 7 dic» (con el año si no es el actual). */
export function etiquetaDia(iso: string, ahora: Date = new Date()): string {
  const d = new Date(iso)
  const k = claveDia(d)
  if (k === claveDia(ahora)) return 'Hoy'
  const ayer = new Date(ahora)
  ayer.setDate(ayer.getDate() - 1)
  if (k === claveDia(ayer)) return 'Ayer'
  const base = `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`
  return d.getFullYear() === ahora.getFullYear() ? base : `${base} ${d.getFullYear()}`
}

/** Ordena por fecha y agrupa por día natural (hora local). */
export function agruparPorDia(mensajes: MensajeChat[], ahora: Date = new Date()): GrupoDia[] {
  const orden = [...mensajes].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id))
  const grupos: GrupoDia[] = []
  for (const m of orden) {
    const k = claveDia(new Date(m.creadoEn))
    let g = grupos[grupos.length - 1]
    if (!g || g.clave !== k) {
      g = { clave: k, etiqueta: etiquetaDia(m.creadoEn, ahora), items: [] }
      grupos.push(g)
    }
    const previo = g.items[g.items.length - 1]
    g.items.push({ mensaje: m, primero: !previo || previo.mensaje.autor !== m.autor })
  }
  return grupos
}

/** Inserta o actualiza un mensaje por id (para el eco de realtime) y devuelve la lista ordenada. */
export function fusionarMensaje(lista: MensajeChat[], nuevo: MensajeChat): MensajeChat[] {
  const i = lista.findIndex((m) => m.id === nuevo.id)
  const out = i >= 0 ? lista.map((m, j) => (j === i ? { ...nuevo } : m)) : [...lista, nuevo]
  return out.sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id))
}

/* ---------- No leídos ---------- */

/** Mensajes de otros, no borrados y posteriores a `leidoHasta` (ISO o null = nunca leído). */
export function contarNoLeidos(mensajes: MensajeChat[], yo: string, leidoHasta: string | null): number {
  return mensajes.filter((m) => m.autor !== yo && !m.borrado && !m.estado && (leidoHasta === null || m.creadoEn > leidoHasta)).length
}

export const totalNoLeidos = (mapa: Record<string, number>): number => Object.values(mapa).reduce((a, n) => a + n, 0)

/** «9», «99+» para las insignias. */
export const textoContador = (n: number) => (n > 99 ? '99+' : String(n))

/* ---------- Participantes ---------- */

/** Datos necesarios para saber quién participa en cada tipo de sala. */
export interface DatosSala {
  abiertos: OpenMatch[]
  torneos: Tournament[]
  conversaciones?: Conversacion[]
  penas?: Pena[]
  /** Grupos de clase de un coach (v0.24): el coach y sus miembros */
  gruposClase?: { id: string; coach: string; miembros: string[] }[]
}

/**
 * ¿Participa `yo` en la sala? Partido abierto: creador + jugadores apuntados (no los que solo han pedido plaza).
 * Torneo: organizador + inscritos. Directo: uno de los dos. Peña: miembro. Con `permisivo` (modo local/demo, donde no hay
 * permisos reales) cualquier torneo no finalizado cuenta, para poder probar el chat.
 */
export function esParticipante(sala: Sala, yo: string, datos: DatosSala, permisivo = false): boolean {
  if (sala.tipo === 'p') {
    const o = datos.abiertos.find((x) => x.id === sala.id)
    return !!o && (o.creador === yo || o.jugadores.includes(yo))
  }
  if (sala.tipo === 'd') {
    const c = datos.conversaciones?.find((x) => x.id === sala.id)
    return !!c && (c.a === yo || c.b === yo)
  }
  if (sala.tipo === 'g') return !!datos.penas?.find((x) => x.id === sala.id)?.miembros.some((m) => m.id === yo)
  if (sala.tipo === 'c') { const g = datos.gruposClase?.find((x) => x.id === sala.id); return !!g && (g.coach === yo || g.miembros.includes(yo)) }
  const t = datos.torneos.find((x) => x.id === sala.id)
  if (!t) return false
  if (permisivo && t.estado !== 'finalizado') return true
  return participantesTorneo(t).includes(yo)
}

export function participantesTorneo(t: Tournament): string[] {
  return [...new Set([...(t.creador ? [t.creador] : []), ...jugadoresDeTorneo(t)])]
}

export function participantesSala(sala: Sala, datos: DatosSala): string[] {
  if (sala.tipo === 'p') {
    const o = datos.abiertos.find((x) => x.id === sala.id)
    return o ? [...new Set([o.creador, ...o.jugadores])] : []
  }
  if (sala.tipo === 'd') {
    const c = datos.conversaciones?.find((x) => x.id === sala.id)
    return c ? [c.a, c.b] : []
  }
  if (sala.tipo === 'g') return datos.penas?.find((x) => x.id === sala.id)?.miembros.map((m) => m.id) ?? []
  if (sala.tipo === 'c') { const g = datos.gruposClase?.find((x) => x.id === sala.id); return g ? [g.coach, ...g.miembros] : [] }
  const t = datos.torneos.find((x) => x.id === sala.id)
  return t ? participantesTorneo(t) : []
}

/** El creador del partido / organizador del torneo / admin de la peña puede borrar cualquier mensaje. En un directo, nadie modera. */
export function esModeradorSala(sala: Sala, yo: string, datos: DatosSala): boolean {
  if (sala.tipo === 'd') return false
  if (sala.tipo === 'c') return datos.gruposClase?.find((x) => x.id === sala.id)?.coach === yo
  if (sala.tipo === 'g') return !!datos.penas?.find((x) => x.id === sala.id)?.miembros.some((m) => m.id === yo && m.rol === 'admin')
  return sala.tipo === 'p' ? datos.abiertos.find((x) => x.id === sala.id)?.creador === yo : datos.torneos.find((x) => x.id === sala.id)?.creador === yo
}

/* ---------- Errores ---------- */

/** El servidor aún no tiene el chat (0005 sin ejecutar): el botón no debe aparecer. */
export const esChatNoDisponible = esErrorNoDisponible

/** Traduce los errores del servidor (códigos propios de 0005_chat.sql) a mensajes claros. */
export function traducirErrorChat(e: unknown): string {
  const o = (typeof e === 'object' && e !== null ? e : { message: String(e) }) as { code?: string | number; message?: string }
  const code = String(o.code ?? '')
  const msg = o.message ?? ''
  if (code === 'CH429' || msg.includes('chat_limite')) return 'Vas demasiado rápido: espera un momento antes de enviar más mensajes.'
  if (code === 'CH422' || msg.includes('chat_vacio')) return 'El mensaje está vacío.'
  if (code === 'CH413' || msg.includes('chat_largo')) return `El mensaje es demasiado largo (máximo ${MAX_TEXTO} caracteres).`
  if (code === '42501' || /row-level security|permission denied|sin_permiso/i.test(msg)) return 'Ya no puedes escribir en este chat.'
  if (esErrorDeRed(e)) return 'Sin conexión. Reinténtalo cuando vuelvas a tener red.'
  return 'No se pudo enviar el mensaje.'
}

/** ¿Merece la pena reintentar el envío? (no si el servidor lo rechaza de forma definitiva) */
export const esErrorReintentable = (e: unknown): boolean => {
  const code = String((e as { code?: string | number } | null)?.code ?? '')
  return !['CH422', 'CH413', '42501'].includes(code)
}
