/** Mensajes de ejemplo del chat de los grupos de clase de la demo (se añaden una sola vez por grupo, cuando ya existen). */
import type { GrupoClase } from '../lib/coach'
import type { MensajeChat } from '../lib/chat'
import { DEMO_ID } from './types'

interface DatosChatDemo { mensajes: Record<string, MensajeChat[]>; leido: Record<string, string>; coach?: string[] }

export function sembrarChatCoachDemo(d: DatosChatDemo, grupos: GrupoClase[], uid: () => string): boolean {
  const hechos = new Set(d.coach ?? [])
  const hace = (min: number) => new Date(Date.now() - min * 60000).toISOString()
  let cambio = false
  for (const g of grupos) {
    if (hechos.has(g.id) || g.miembros.length < 2) continue
    const soyCoach = g.coach === DEMO_ID
    const coach = g.coach
    const otros = g.miembros.filter((m) => m !== DEMO_ID)
    const a = otros[0]
    const b = otros[1] ?? otros[0]
    const lineas: [number, string, string][] = soyCoach
      ? [[2900, coach, 'Bienvenidos al grupo. Aquí os aviso de cambios de pista y horario.'], [2880, a, '¡Gracias! ¿Llevamos pelotas nuevas?'], [2870, coach, 'Yo llevo un bote. Traed agua.'], [120, b, 'Hoy llego 5 minutos tarde.'], [90, coach, 'Sin problema. Empezamos con calentamiento.']]
      : [[2900, coach, 'Recordad traer las palas de repuesto para el ejercicio de pared.'], [2880, a, 'Perfecto, nos vemos el jueves.'], [100, coach, 'Si llueve avisaré por aquí con tiempo.']]
    d.mensajes[`c:${g.id}`] = lineas.map(([min, autor, texto]) => ({ id: uid(), autor, texto, creadoEn: hace(min), borrado: false }))
    if (soyCoach) d.leido[`c:${g.id}`] = hace(60)
    hechos.add(g.id)
    cambio = true
  }
  if (cambio) d.coach = [...hechos]
  return cambio
}
