import type { ReactNode } from 'react'
import { APP_SLOGAN } from '../brand'
import { Isotipo, Marca } from './Marca'

/** Panel de marca (logo, eslogan y beneficios): visible junto al formulario en pantallas anchas. */
export function PanelMarca({ titulo = false }: { titulo?: boolean }) {
  return (
    <>
      <div className="bienvenida-logo"><Isotipo size={168} /></div>
      {titulo ? <h1 className="bienvenida-titulo"><Marca className="grande" /></h1> : <p className="bienvenida-titulo"><Marca className="grande" /></p>}
      <p className="bienvenida-slogan">{APP_SLOGAN}</p>
      <ul className="bienvenida-lista">
        <li>Encuentra jugadores de tu nivel</li>
        <li>Organiza partidos, ligas y torneos</li>
        <li>Marcador en directo estilo TV</li>
      </ul>
    </>
  )
}

/**
 * Disposición de las pantallas sin sesión. En estrecho (<900 px) solo se ve el contenido (o, en Bienvenida,
 * todo apilado); en ancho o apaisado, dos paneles: marca a la izquierda y formulario en tarjeta a la derecha.
 */
export function AuthSplit({ children, bienvenida = false }: { children: ReactNode; bienvenida?: boolean }) {
  return (
    <div className={`auth-split${bienvenida ? ' bienv bienvenida' : ''}`}>
      <aside className="auth-aside"><PanelMarca titulo={bienvenida} /></aside>
      <div className="auth-panel">{children}</div>
    </div>
  )
}
