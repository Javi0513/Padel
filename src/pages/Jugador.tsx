import { InsigniaPro } from '../components/InsigniaPro'
import { modoRemoto } from '../lib/supabase'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { AccionesAmistad } from '../components/Social'
import { BotonRetar, TarjetaCaraACara } from '../components/Retos'
import { FilaMedallas } from '../components/Logros'
import { useMedallasDe } from '../data/logrosEstado'
import { useSocialDisponible } from '../data/socialEstado'
import { Avatar } from '../components/Avatar'
import { Cabecera, Vacio } from '../components/Comunes'
import { Fiabilidad } from '../components/Fiabilidad'
import { RejillaDisponibilidad } from '../components/RejillaDisponibilidad'
import { NivelBadge } from '../components/NivelBadge'
import { PanelJugador } from '../components/PanelJugador'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { useStore } from '../data/store'
import { useUbicacion, useYo } from '../hooks'
import { haversineKm } from '../lib/distancia'
import { km } from '../lib/formato'

export function JugadorPagina() {
  const { id } = useParams()
  const { players } = useStore()
  const toast = useToast()
  const { ubicacion } = useUbicacion()
  const yo = useYo()
  const [params] = useSearchParams()
  const socialOk = useSocialDisponible()
  const medallas = useMedallasDe(id ?? '')
  const p = players.find((x) => x.id === id)
  if (!p) return <><Cabecera titulo="Jugador" atras /><Vacio>Jugador no encontrado.</Vacio></>
  const esYo = p.id === yo.id
  return (
    <>
      <Cabecera titulo={esYo ? 'Mi ficha pública' : 'Jugador'} atras />
      <div className="pagina detalle">
        <Tarjeta>
          <div className="fila-sep">
            <div className="fila-main"><Avatar avatar={p.avatar} size={56} />
              <span className="fila-texto"><strong style={{ fontSize: 18 }}>{p.nombre}<InsigniaPro id={p.id} /></strong><small>{p.ciudad}{!esYo && ` · a ${km(haversineKm(ubicacion, p))}`}</small></span></div>
            <NivelBadge nivel={p.nivel} grande />
          </div>
          <small>Posición: {p.posicion} · Mano: {p.mano}</small>
          <Fiabilidad valor={p.fiabilidad} />
          <div className="campo">
            <span>Disponibilidad</span>
            {p.franjas.length > 0 ? <RejillaDisponibilidad valor={p.franjas} /> : <small>Sin indicar.</small>}
            {p.disponibilidad && <small>Nota: {p.disponibilidad}</small>}
          </div>
          {esYo ? <Link className="btn sec" to="/perfil">Editar perfil</Link> : socialOk ? <><AccionesAmistad jugador={p} proponer={params.get('add') === '1'} /><BotonRetar jugador={p} className="btn acento" /></> : (
            <button className="btn" onClick={() => toast(modoRemoto ? 'Comparte el enlace de la app con esta persona para quedar.' : `Invitación enviada a ${p.nombre.split(' ')[0]} (simulada)`)}>Invitar a jugar</button>
          )}
        </Tarjeta>
        <Tarjeta titulo="Medallas"><FilaMedallas medallas={medallas} propio={esYo} /></Tarjeta>
        {!esYo && <TarjetaCaraACara jugador={p} />}
        <PanelJugador player={p} />
      </div>
    </>
  )
}
