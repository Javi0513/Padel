import { useNavigate } from 'react-router-dom'
import { Icono } from './Icono'
import { useChatDisponible, useNoLeidos } from '../data/chat'
import { useStore } from '../data/store'
import { useSocial } from '../data/socialEstado'
import { useCoach } from '../data/coach'
import { useYo } from '../hooks'
import { esParticipante, rutaChat, textoContador, type Sala } from '../lib/chat'
import { modoRemoto } from '../lib/supabase'

/** Contador de mensajes sin leer (insignia). */
export function ContadorChat({ n }: { n: number }) {
  if (n <= 0) return null
  return <span className="contador-chat" role="img" aria-label={`${n} ${n === 1 ? 'mensaje sin leer' : 'mensajes sin leer'}`}>{textoContador(n)}</span>
}

/** Punto de «hay mensajes sin leer» para las tarjetas de las listas. */
export function PuntoChat({ n }: { n: number }) {
  if (n <= 0) return null
  return <span className="punto-chat" role="img" aria-label="Mensajes sin leer en el chat" title="Mensajes sin leer" />
}

/**
 * Botón «Chat» del detalle de un partido abierto o de un torneo, con el contador de no leídos.
 * No aparece si no participas o si el servidor aún no tiene el chat (migración 0005).
 */
export function BotonChat({ sala }: { sala: Sala }) {
  const nav = useNavigate()
  const yo = useYo()
  const chatOk = useChatDisponible()
  const social = useSocial()
  const { abiertos, torneos } = useStore()
  const n = useNoLeidos(sala)
  const coach = useCoach()
  const disponible = sala.tipo === 'c' ? coach.disponible === true : sala.tipo === 'd' || sala.tipo === 'g' ? social.disponible === true : chatOk
  if (!disponible || !esParticipante(sala, yo.id, { abiertos, torneos, conversaciones: social.conversaciones, penas: social.penas, gruposClase: coach.grupos }, !modoRemoto)) return null
  return (
    <button className="btn sec btn-chat" onClick={() => nav(rutaChat(sala))} aria-label={n > 0 ? `Chat, ${n} sin leer` : 'Chat'}>
      <Icono n="chat" size={18} /> Chat <ContadorChat n={n} />
    </button>
  )
}
