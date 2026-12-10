import '../clubes.css'
import { Link } from 'react-router-dom'
import { useClubes } from '../data/clubes'
import { clubIdDe } from '../lib/clubes'

/** Nombre del club; si pertenece al catálogo, enlaza a su página. No usar dentro de otro enlace. */
export function NombreClub({ o, className }: { o: { club?: string; clubId?: string }; className?: string }) {
  const { clubes, disponible } = useClubes()
  const texto = o.club ?? clubes.find((c) => c.id === o.clubId)?.nombre ?? ''
  const id = disponible === true ? clubIdDe(o, clubes) : undefined
  if (!texto) return null
  return id ? <Link to={`/clubes/${id}`} className={`enlace-club ${className ?? ''}`.trim()}>{texto}</Link> : <>{texto}</>
}
