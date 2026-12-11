import { Link } from 'react-router-dom'
import { Avatar } from './Avatar'
import { Logo, Marca } from './Marca'
import { NivelBadge } from './NivelBadge'
import type { Player } from '../data/types'

/** Cabecera de marca de Inicio: logo + nombre y avatar/nivel del usuario. */
export function CabeceraMarca({ yo }: { yo: Player }) {
  return (
    <header className="cabecera-marca">
      <div className="cm-marca">
        <Logo size={44} />
        <Marca />
      </div>
      <Link to="/guia" className="icono-btn cm-ayuda" aria-label="Guía de uso" data-tour="inicio-ayuda">?</Link>
      <Link to="/perfil" className="cm-usuario" aria-label={`Mi perfil, ${yo.nombre}, nivel ${yo.nivel.toFixed(1)}`}>
        <NivelBadge nivel={yo.nivel} />
        <Avatar avatar={yo.avatar} size={36} />
      </Link>
    </header>
  )
}
