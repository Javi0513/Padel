import { useParams } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { esIdEmision, RE_TOKEN } from '../lib/directoMensajes'
import { VerRemoto } from './VerRemoto'

/** Enlace de equipo: `#/directo/equipo/<peerId>/<token>`. Sin cuenta; el host valida el token. */
export function VerEquipo() {
  const { id, token } = useParams()
  if (!esIdEmision(id) || !token || !RE_TOKEN.test(token)) {
    return <><Cabecera titulo="Directo" atras="/directo" /><Vacio>El enlace de equipo no es válido.</Vacio></>
  }
  return <VerRemoto id={id.toLowerCase()} rol="equipo" token={token} />
}
