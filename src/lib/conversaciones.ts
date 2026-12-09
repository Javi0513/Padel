/** Conversaciones directas entre dos amigos: lógica pura (conversaciones.test.ts). */
import type { MensajeChat } from './chat'

export interface Conversacion { id: string; a: string; b: string; creadaEn: string }

/** Pareja ordenada (menor, mayor): clave estable de una conversación entre dos usuarios, sea quien sea el que la abra. */
export const parOrdenado = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x])
export const claveConversacion = (x: string, y: string) => parOrdenado(x, y).join('|')

/** El otro participante de la conversación (null si yo no participo). */
export const otroDe = (c: Conversacion, yo: string): string | null => (c.a === yo ? c.b : c.b === yo ? c.a : null)

export interface ItemConversacion { conversacion: Conversacion; otro: string; ultimo: MensajeChat | null; noLeidos: number }

/**
 * Arma la lista de «Mensajes»: la conversación con mensajes más recientes arriba; las que aún no tienen mensajes, al final
 * (por fecha de creación). `ultimos` y `noLeidos` se indexan por id de conversación.
 */
export function ordenarConversaciones(
  conversaciones: Conversacion[], yo: string, ultimos: Record<string, MensajeChat | undefined>, noLeidos: Record<string, number>,
): ItemConversacion[] {
  const items: ItemConversacion[] = []
  for (const c of conversaciones) {
    const otro = otroDe(c, yo)
    if (otro) items.push({ conversacion: c, otro, ultimo: ultimos[c.id] ?? null, noLeidos: noLeidos[c.id] ?? 0 })
  }
  const fecha = (i: ItemConversacion) => i.ultimo?.creadoEn ?? ''
  return items.sort((x, y) => {
    if (!x.ultimo !== !y.ultimo) return x.ultimo ? -1 : 1
    return fecha(y).localeCompare(fecha(x)) || y.conversacion.creadaEn.localeCompare(x.conversacion.creadaEn) || x.conversacion.id.localeCompare(y.conversacion.id)
  })
}

/** Vista previa del último mensaje: «Tú: hola», «Mensaje borrado» o la invitación a escribir. */
export function vistaPrevia(m: MensajeChat | null, yo: string, max = 60): string {
  if (!m) return 'Escribe el primer mensaje'
  if (m.borrado) return 'Mensaje borrado'
  const t = m.texto.replace(/\s+/g, ' ').trim()
  const corto = [...t].length > max ? `${[...t].slice(0, max - 1).join('')}…` : t
  return m.autor === yo ? `Tú: ${corto}` : corto
}
