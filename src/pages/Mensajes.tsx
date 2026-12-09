import { useMemo } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { ContadorChat } from '../components/BotonChat'
import { Cabecera, EstadoVacio } from '../components/Comunes'
import { Escudo } from '../components/Social'
import { useMapaNoLeidos, useUltimos } from '../data/chat'
import { useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { fechaCorta, hora } from '../lib/formato'
import { ordenarConversaciones, vistaPrevia } from '../lib/conversaciones'
import { etiquetaDia } from '../lib/chat'

/** Lista de conversaciones: las directas con amigos y los chats de mis peñas. */
export function Mensajes() {
  const yo = useYo()
  const social = useSocial()
  const { players } = useStore()
  const ultimos = useUltimos()
  const noLeidos = useMapaNoLeidos()
  const items = useMemo(() => {
    const u: Record<string, (typeof ultimos)[string]> = {}
    const n: Record<string, number> = {}
    for (const c of social.conversaciones) { u[c.id] = ultimos[`d:${c.id}`]; n[c.id] = noLeidos[`d:${c.id}`] ?? 0 }
    return ordenarConversaciones(social.conversaciones, yo.id, u, n)
  }, [social.conversaciones, ultimos, noLeidos, yo.id])

  if (social.disponible === false) return <Navigate to="/" replace />

  const cuando = (iso: string) => (etiquetaDia(iso) === 'Hoy' ? hora(iso) : fechaCorta(iso))

  return (
    <>
      <Cabecera titulo="Mensajes" atras="/" />
      <div className="pagina">
        {social.penas.length > 0 && <h2 className="subtitulo">Peñas</h2>}
        <div className="lista">
          {social.penas.map((p) => {
            const u = ultimos[`g:${p.id}`]
            const n = noLeidos[`g:${p.id}`] ?? 0
            return (
              <Link key={p.id} className="fila" to={`/chat/g/${p.id}`} style={{ color: 'inherit' }}>
                <span className="fila-main">
                  <Escudo pena={p} size={40} />
                  <span className="fila-texto"><strong>{p.nombre}</strong><small>{u ? vistaPrevia(u, yo.id) : 'Chat de la peña'}</small></span>
                </span>
                <ContadorChat n={n} />
              </Link>
            )
          })}
        </div>
        <h2 className="subtitulo">Amigos</h2>
        {items.length === 0 && <EstadoVacio titulo="Sin conversaciones" texto="Escribe a un amigo desde su ficha o desde la lista de amigos." accion={<Link className="btn" to="/amigos">Ir a Amigos</Link>} />}
        <div className="lista">
          {items.map(({ conversacion: c, otro, ultimo, noLeidos: n }) => {
            const p = players.find((x) => x.id === otro)
            if (!p) return null
            return (
              <Link key={c.id} className="fila" to={`/chat/d/${c.id}`} style={{ color: 'inherit' }}>
                <span className="fila-main">
                  <Avatar avatar={p.avatar} />
                  <span className="fila-texto"><strong>{p.nombre}</strong><small>{vistaPrevia(ultimo, yo.id)}</small></span>
                </span>
                <span className="fila-derecha">{ultimo && <small>{cuando(ultimo.creadoEn)}</small>}<ContadorChat n={n} /></span>
              </Link>
            )
          })}
        </div>
      </div>
    </>
  )
}
