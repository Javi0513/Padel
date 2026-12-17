import { Link } from 'react-router-dom'
import { AuthSplit } from '../components/AuthSplit'
import { FirmaAutor } from '../components/FirmaAutor'
import { ENLACE_DEMO } from '../lib/entorno'

export function Bienvenida() {
  return (
    <AuthSplit bienvenida>
      <div className="solo-split">
        <h2 className="bienvenida-cab">Empieza a jugar</h2>
        <p className="bienvenida-texto">Crea tu cuenta en un minuto, calcula tu nivel y encuentra partido esta misma semana.</p>
      </div>
      <div className="auth-botones">
        <Link className="btn block grande" to="/registro">Crear cuenta</Link>
        <Link className="btn sec block grande" to="/entrar">Ya tengo cuenta</Link>
        <a className="btn sec block grande" href={ENLACE_DEMO} data-tour="ver-demo">Ver la demo sin registrarme</a>
      </div>
      <FirmaAutor />
      <p className="auth-pie"><Link to="/quien-hay-detras">Quién hay detrás de Palazo</Link></p>
    </AuthSplit>
  )
}
