import { Link } from 'react-router-dom'
import { EstadoVacio, Racha } from '../components/Comunes'
import { CabeceraMarca } from '../components/CabeceraMarca'
import { PrimerosPasos } from '../components/PrimerosPasos'
import { AvisoTutorial } from '../components/AvisoTutorial'
import { TarjetasConfirmacion } from '../components/Confirmacion'
import { InvitarAvisos } from '../components/AvisosMovil'
import { TarjetaSocial } from '../components/TarjetaSocial'
import { TarjetaRetos } from '../components/Retos'
import { TarjetaProximasClases } from '../components/TarjetaCoach'
import { useSocial } from '../data/socialEstado'
import { useClubesDisponible } from '../data/clubes'
import { idsPenasDe, visibleParaMi } from '../lib/penas'
import { Tarjeta } from '../components/Tarjeta'
import { Avatar } from '../components/Avatar'
import { Icono } from '../components/Icono'
import { useStore } from '../data/store'
import { useUbicacion, usePlayerMap, useYo } from '../hooks'
import { clasificacionLiga, ligaDeJugador, proximoPartidoLiga, rivalDe } from '../lib/liga'
import { haversineKm } from '../lib/distancia'
import { fechaCorta, fechaLarga, hora, km, nombrePareja, textoSets } from '../lib/formato'
import { resultadosDeJugador } from '../lib/estadisticas'

const ordinal = (n: number) => `${n}º`

export function Inicio() {
  const { ligas, abiertos, matches } = useStore()
  const yo = useYo()
  const players = usePlayerMap()
  const { ubicacion } = useUbicacion()
  const social = useSocial()
  const clubesOk = useClubesDisponible()
  const misPenas = idsPenasDe(social.penas, yo.id)
  const liga = ligaDeJugador(ligas, yo.id)
  const proximo = liga ? proximoPartidoLiga(liga, liga.miEquipoId) : undefined
  const tabla = liga ? clasificacionLiga(liga) : []
  const miFila = tabla.find((f) => f.id === liga?.miEquipoId)
  const rival = liga && proximo ? liga.equipos.find((e) => e.id === rivalDe(proximo, liga.miEquipoId)) : undefined
  const compatibles = abiertos
    .filter((o) => visibleParaMi(o, misPenas) && !o.jugadores.includes(yo.id) && o.jugadores.length < 4 && yo.nivel >= o.nivelMin && yo.nivel <= o.nivelMax)
    .map((o) => ({ o, d: haversineKm(ubicacion, o) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3)
  const ultimo = resultadosDeJugador(yo.id, matches).at(-1)

  return (
    <>
      <CabeceraMarca yo={yo} />
      <div className="pagina inicio">
        <section className="saludo" aria-label="Saludo">
          <small>Bienvenido de nuevo</small>
          <h1>Hola, <span className="cromo">{yo.nombre.split(' ')[0]}</span></h1>
        </section>
        <AvisoTutorial />
        <TarjetasConfirmacion />
        <TarjetaSocial />
        <TarjetaRetos />
        <TarjetaProximasClases />
        <InvitarAvisos />
        <PrimerosPasos />
        {!liga && (
          <Tarjeta className="hero" titulo="Tu temporada empieza aquí">
            <EstadoVacio
              titulo="Aún no juegas ninguna liga"
              texto="Apúntate a un torneo o busca jugadores de tu nivel para empezar a competir."
              accion={<Link className="btn" to="/torneos">Ver torneos</Link>}
            />
          </Tarjeta>
        )}
        {liga && (
          <Tarjeta className="hero" titulo="Tu próximo partido de liga">
            {proximo && rival ? (
              <>
                <div>
                  <strong style={{ fontSize: 20 }}>vs {rival.nombre}</strong>
                  <div><small>{rival.jugadores.map((j) => players.get(j)?.nombre).join(' y ')}</small></div>
                </div>
                <div className="fila-sep">
                  <span><Icono n="reloj" size={16} /> {fechaLarga(proximo.fecha)}, {hora(proximo.fecha)}</span>
                </div>
                <span><Icono n="pin" size={16} /> {proximo.club} · {proximo.pista}</span>
                {miFila && <small>Tu equipo va {ordinal(miFila.posicion)} con {miFila.puntos} puntos</small>}
              </>
            ) : (
              <p>No tienes más partidos pendientes en {liga.nombre}.</p>
            )}
            <Link className="btn" to={`/liga/${liga.id}`}>Ver competición</Link>
          </Tarjeta>
        )}

        <Tarjeta titulo="Partidos abiertos para ti" accion={<Link to="/jugar" state={{ tab: 'abiertos' }}>Ver todos</Link>}>
          {compatibles.length === 0 && <EstadoVacio titulo="Sin partidos abiertos de tu nivel" texto="Crea uno y deja que otros jugadores se apunten." accion={<Link className="btn sec peq" to="/jugar" state={{ tab: 'abiertos' }}>Crear partido abierto</Link>} />}
          <div className="lista">
            {compatibles.map(({ o, d }) => {
              const c = players.get(o.creador)!
              return (
                <Link key={o.id} to="/jugar" state={{ tab: 'abiertos' }} className="fila" style={{ color: 'inherit' }}>
                  <div className="fila-main">
                    <Avatar avatar={c.avatar} />
                    <span className="fila-texto">
                      <strong>{fechaCorta(o.fecha)} · {hora(o.fecha)}</strong>
                      <small>{o.club} · {km(d)} · {4 - o.jugadores.length === 1 ? "1 plaza" : `${4 - o.jugadores.length} plazas`}</small>
                    </span>
                  </div>
                </Link>
              )
            })}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Último resultado">
          {ultimo ? (
            <div className="fila-sep">
              <div>
                <strong>{ultimo.gana ? 'Victoria' : 'Derrota'}</strong>
                <div><small>{fechaCorta(ultimo.match.fecha)} · con {nombrePareja([ultimo.companero], [...players.values()])}</small></div>
                <small>vs {nombrePareja(ultimo.rivales, [...players.values()])}</small>
              </div>
              <div style={{ textAlign: 'right' }}>
                <Racha items={[ultimo.gana ? 'V' : 'D']} />
                <div><small>{textoSets(ultimo.match.sets.map(([a, b]) => (ultimo.match.parejaA.includes(yo.id) ? [a, b] : [b, a])))}</small></div>
              </div>
            </div>
          ) : (
            <EstadoVacio titulo="Juega tu primer partido" texto="Tus resultados y tu evolución de nivel aparecerán aquí." accion={<Link className="btn sec peq" to="/jugar">Buscar jugadores</Link>} />
          )}
        </Tarjeta>

        <Tarjeta titulo="Accesos rápidos">
          <div className="dos">
            <Link className="btn sec" to="/jugar">Buscar jugadores</Link>
            <Link className="btn sec" to="/jugar" state={{ tab: 'emparejar' }}>Emparejar</Link>
            <Link className="btn sec" to="/torneos">Torneos</Link>
            {clubesOk && <Link className="btn sec" to="/clubes">Clubes</Link>}
            {clubesOk && <Link className="btn sec" to="/reservas" data-tour="inicio-reservas">Mis reservas</Link>}
            <Link className="btn sec" to="/directo/emitir">Emitir partido</Link>
          </div>
        </Tarjeta>
      </div>
    </>
  )
}
