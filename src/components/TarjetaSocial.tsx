import { Link } from 'react-router-dom'
import { Avatar } from './Avatar'
import { ContadorChat } from './BotonChat'
import { Escudo } from './Social'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'
import { aceptarInvitacionLiga, rechazarInvitacionLiga } from '../data/acciones'
import { useMapaNoLeidos } from '../data/chat'
import { responderAmistad, responderInvitacionPartido, responderInvitacionPena } from '../data/social'
import { useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { fechaCorta, hora } from '../lib/formato'
import { invitacionesLiga } from '../lib/liga'

const nombrePila = (n?: string) => n?.split(' ')[0] ?? 'Alguien'

/** Tarjeta de Inicio: lo social que espera respuesta (invitaciones, solicitudes) y accesos a Amigos, Mensajes y Peñas. */
export function TarjetaSocial() {
  const yo = useYo()
  const toast = useToast()
  const social = useSocial()
  const { players, abiertos, ligas } = useStore()
  const noLeidos = useMapaNoLeidos()
  const nombre = (id: string) => nombrePila(players.find((p) => p.id === id)?.nombre)
  const ligasInv = invitacionesLiga(ligas, yo.id)
  const sinLeer = Object.entries(noLeidos).filter(([k]) => k.startsWith('d:')).reduce((a, [, n]) => a + n, 0)

  if (!social.disponible && ligasInv.length === 0) return null

  const resp = async (f: () => Promise<{ ok: true; valor?: unknown } | { ok: false; error: string }>, ok: (v: unknown) => string) => {
    const r = await f()
    toast(r.ok ? ok(r.valor) : r.error)
  }
  const hayPendientes = social.invitacionesPartido.length + social.recibidas.length + social.invitacionesPena.length + ligasInv.length > 0

  return (
    <Tarjeta titulo="Amigos y peñas">
      {social.disponible && social.invitacionesPartido.map((i) => {
        const o = abiertos.find((x) => x.id === i.partidoId)
        if (!o) return null
        return (
          <div className="solicitud solicitud-social" key={i.id}>
            <div className="fila-main">
              <Avatar avatar={players.find((p) => p.id === i.de)?.avatar ?? { iniciales: '?', color: '#555' }} size={36} />
              <span className="fila-texto">
                <strong>Te han invitado a un partido</strong>
                <small>{nombre(i.de)} · {fechaCorta(o.fecha)} {hora(o.fecha)} · {o.club}</small>
              </span>
            </div>
            <div className="fila-botones">
              <button className="btn peq" onClick={() => void resp(() => responderInvitacionPartido(i.id, true), (v) => (v === 'jugador' ? 'Te has apuntado al partido' : 'Solicitud enviada al creador'))}>Aceptar</button>
              <button className="btn sec peq" onClick={() => void resp(() => responderInvitacionPartido(i.id, false), () => 'Invitación rechazada')}>Rechazar</button>
            </div>
          </div>
        )
      })}
      {social.disponible && social.recibidas.map((s) => (
        <div className="solicitud solicitud-social" key={s.id}>
          <div className="fila-main">
            <Avatar avatar={players.find((p) => p.id === s.de)?.avatar ?? { iniciales: '?', color: '#555' }} size={36} />
            <span className="fila-texto"><strong>{nombre(s.de)} quiere ser tu amigo</strong><small>Solicitud de amistad</small></span>
          </div>
          <div className="fila-botones">
            <button className="btn peq" onClick={() => void resp(() => responderAmistad(s.id, true), () => `Ahora sois amigos con ${nombre(s.de)}`)}>Aceptar</button>
            <button className="btn sec peq" onClick={() => void resp(() => responderAmistad(s.id, false), () => 'Solicitud rechazada')}>Rechazar</button>
          </div>
        </div>
      ))}
      {social.disponible && social.invitacionesPena.map((i) => (
        <div className="solicitud solicitud-social" key={i.id}>
          <div className="fila-main">
            <Escudo pena={i} size={36} />
            <span className="fila-texto"><strong>Te invitan a la peña {i.nombre}</strong><small>{nombre(i.de)} · {i.miembros} miembros</small></span>
          </div>
          <div className="fila-botones">
            <button className="btn peq" onClick={() => void resp(() => responderInvitacionPena(i.id, true), () => `Te has unido a ${i.nombre}`)}>Aceptar</button>
            <button className="btn sec peq" onClick={() => void resp(() => responderInvitacionPena(i.id, false), () => 'Invitación rechazada')}>Rechazar</button>
          </div>
        </div>
      ))}
      {ligasInv.map((l) => (
        <div className="solicitud solicitud-social" key={l.id}>
          <div className="fila-main">
            <span className="fila-texto"><strong>Te han invitado a la liga {l.nombre}</strong><small>{nombre(l.invitacion?.de ?? '')} te ha apuntado con él</small></span>
          </div>
          <div className="fila-botones">
            <button className="btn peq" onClick={() => { aceptarInvitacionLiga(l.id); toast('Te has unido a la liga') }}>Aceptar</button>
            <button className="btn sec peq" onClick={() => { rechazarInvitacionLiga(l.id); toast('Invitación rechazada') }}>Rechazar</button>
          </div>
        </div>
      ))}
      {!hayPendientes && social.disponible && <small className="suave">Sin invitaciones pendientes.</small>}
      {social.disponible && (
        <div className="accesos-social" data-tour="inicio-social">
          <Link className="btn sec peq" to="/amigos">Amigos{social.amigos.length > 0 ? ` · ${social.amigos.length}` : ''}</Link>
          <Link className="btn sec peq" to="/mensajes">Mensajes <ContadorChat n={sinLeer} /></Link>
          <Link className="btn sec peq" to="/penas">Peñas{social.penas.length > 0 ? ` · ${social.penas.length}` : ''}</Link>
        </div>
      )}
    </Tarjeta>
  )
}
