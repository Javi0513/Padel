import { NavLink } from 'react-router-dom'
import { cuentaActual, useAuth } from '../data/authStore'
import { useStore } from '../data/store'
import { porConfirmar } from '../lib/confirmacion'
import { totalPendientesSociales, useSocial } from '../data/socialEstado'
import { FirmaAutor } from './FirmaAutor'
import { Icono } from './Icono'
import { Logo, Marca } from './Marca'

const ITEMS = [
  { to: '/', label: 'Inicio', icono: 'inicio', end: true },
  { to: '/jugar', label: 'Jugar', icono: 'jugar' },
  { to: '/torneos', label: 'Torneos', icono: 'torneos' },
  { to: '/directo', label: 'Directo', icono: 'directo' },
  { to: '/perfil', label: 'Perfil', icono: 'perfil' },
]

export function BottomNav() {
  const { matches } = useStore()
  const id = cuentaActual(useAuth())?.playerId
  const social = useSocial()
  const pendientes = (id ? porConfirmar(matches, id).length : 0) + (social.disponible ? totalPendientesSociales(social) : 0)
  return (
    <nav className="bottom-nav" aria-label="Navegación principal" data-tour="nav">
      <div className="nav-marca"><Logo size={40} /><Marca /></div>
      <div className="nav-items">
        {ITEMS.map((i) => (
          <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => (isActive ? 'activa' : '')}>
            <Icono n={i.icono} />
            <span>{i.label}</span>
            {i.to === '/' && pendientes > 0 && <b className="nav-badge" aria-label={`${pendientes} ${pendientes === 1 ? 'aviso pendiente' : 'avisos pendientes'}`}>{pendientes}</b>}
          </NavLink>
        ))}
      </div>
      <div className="nav-firma"><FirmaAutor /></div>
    </nav>
  )
}
