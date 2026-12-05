import { Link } from 'react-router-dom'
import { APP_SLOGAN } from '../brand'
import { FirmaAutor } from '../components/FirmaAutor'
import { Isotipo, Marca } from '../components/Marca'

export function Bienvenida() {
  return (
    <div className="auth-pagina bienvenida">
      <div className="bienvenida-logo">
        <Isotipo size={168} />
      </div>
      <h1 className="bienvenida-titulo"><Marca className="grande" /></h1>
      <p className="bienvenida-slogan">{APP_SLOGAN}</p>
      <ul className="bienvenida-lista">
        <li>Encuentra jugadores de tu nivel</li>
        <li>Organiza partidos, ligas y torneos</li>
        <li>Marcador en directo estilo TV</li>
      </ul>
      <div className="auth-botones">
        <Link className="btn block grande" to="/registro">Crear cuenta</Link>
        <Link className="btn sec block grande" to="/entrar">Ya tengo cuenta</Link>
      </div>
      <FirmaAutor />
    </div>
  )
}
