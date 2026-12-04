import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

interface Props {
  titulo?: ReactNode
  accion?: ReactNode
  children?: ReactNode
  to?: string
  className?: string
}

export function Tarjeta({ titulo, accion, children, to, className = '' }: Props) {
  const cabecera = titulo || accion ? (
    <div className="tarjeta-cab">
      {titulo && <h2>{titulo}</h2>}
      {accion}
    </div>
  ) : null
  if (to) {
    return (
      <Link to={to} className={`tarjeta enlace ${className}`}>
        {cabecera}
        {children}
      </Link>
    )
  }
  return (
    <section className={`tarjeta ${className}`}>
      {cabecera}
      {children}
    </section>
  )
}
