import { NavLink } from 'react-router-dom'
import { Icono } from './Icono'

const ITEMS = [
  { to: '/', label: 'Inicio', icono: 'inicio', end: true },
  { to: '/jugar', label: 'Jugar', icono: 'jugar' },
  { to: '/torneos', label: 'Torneos', icono: 'torneos' },
  { to: '/directo', label: 'Directo', icono: 'directo' },
  { to: '/perfil', label: 'Perfil', icono: 'perfil' },
]

export function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      {ITEMS.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'activa' : '')}>
          <Icono n={i.icono} />
          <span>{i.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
