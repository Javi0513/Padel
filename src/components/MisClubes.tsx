import '../clubes.css'
import { Link } from 'react-router-dom'
import { InicialClub } from './SelectorClub'
import { Tarjeta } from './Tarjeta'
import { useClubes } from '../data/clubes'
import { clubesDistintosDe } from '../lib/clubes'
import { useStore } from '../data/store'

/** Perfil: clubes que sigo (con acceso a su página) y a todo el catálogo. Se oculta si los clubes no están disponibles. */
export function TarjetaMisClubes({ yo }: { yo: string }) {
  const { clubes, seguidos, disponible } = useClubes()
  const { matches } = useStore()
  if (disponible !== true) return null
  const mios = seguidos.map((id) => clubes.find((c) => c.id === id)).filter((c) => !!c)
  const jugados = clubesDistintosDe(yo, matches, clubes)
  return (
    <Tarjeta titulo="Mis clubes" tour="perfil-clubes" accion={<Link to="/clubes">Ver clubes</Link>}>
      {mios.length === 0 && <small>Aún no sigues ningún club. Síguelos para recibir avisos de partidos y torneos nuevos.</small>}
      <div className="lista">
        {mios.map((c) => (
          <Link key={c.id} to={`/clubes/${c.id}`} className="fila" style={{ color: 'inherit' }}>
            <div className="fila-main">
              <InicialClub club={c} size={36} />
              <span className="fila-texto"><strong>{c.nombre}</strong><small>{c.municipio}</small></span>
            </div>
          </Link>
        ))}
      </div>
      {jugados > 0 && <small>Has jugado en {jugados} {jugados === 1 ? 'club distinto' : 'clubes distintos'}.</small>}
      <div className="accesos-social">
        <Link className="btn sec peq" to="/clubes">Buscar clubes</Link>
        <Link className="btn sec peq" to="/clubes/nuevo">Proponer un club</Link>
      </div>
    </Tarjeta>
  )
}
