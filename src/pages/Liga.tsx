import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Cabecera, FilaJugador, Hoja, Racha, Vacio } from '../components/Comunes'
import { Tarjeta } from '../components/Tarjeta'
import { useStore } from '../data/store'
import { usePlayerMap, useYo } from '../hooks'
import { clasificacionLiga, ganoEquipo, partidosDeEquipo, rivalDe } from '../lib/liga'
import { fechaCorta, hora, textoSets } from '../lib/formato'
import { nivelPareja } from '../lib/nivel'
import { NivelBadge } from '../components/NivelBadge'
import { useNavigate } from 'react-router-dom'
import { aceptarInvitacionLiga, rechazarInvitacionLiga, salirDeLiga } from '../data/acciones'
import { HojaConfirmar } from '../components/Comunes'
import { useToast } from '../components/Toast'

export function Liga() {
  const { id } = useParams()
  return <LigaVista key={id} id={id} />
}

function LigaVista({ id }: { id?: string }) {
  const { ligas } = useStore()
  const players = usePlayerMap()
  const yo = useYo()
  const nav = useNavigate()
  const toast = useToast()
  const [equipoSel, setEquipoSel] = useState<string | null>(null)
  const [salir, setSalir] = useState(false)
  const liga = ligas.find((l) => l.id === id)
  if (!liga) return <><Cabecera titulo="Competición" atras="/" /><Vacio>No existe esta competición.</Vacio></>
  const eq = (eid: string) => liga.equipos.find((e) => e.id === eid)!
  const tabla = clasificacionLiga(liga)
  const invitado = !!liga.invitacion
  const participo = !invitado && (eq(liga.miEquipoId)?.jugadores.includes(yo.id) ?? false)
  const quien = liga.invitacion ? players.get(liga.invitacion.de)?.nombre.split(' ')[0] ?? 'Un jugador' : ''
  const futuros = participo ? partidosDeEquipo(liga, liga.miEquipoId).filter((p) => !p.ganador) : []
  const pasados = participo ? [...partidosDeEquipo(liga, liga.miEquipoId)].filter((p) => p.ganador).reverse() : []
  const sel = equipoSel ? eq(equipoSel) : null
  const rachaSel = sel
    ? partidosDeEquipo(liga, sel.id).filter((p) => p.ganador).slice(-5).map((p) => (ganoEquipo(p, sel.id) ? ('V' as const) : ('D' as const)))
    : []

  return (
    <>
      <Cabecera titulo={liga.nombre} atras />
      <div className="pagina">
        <small className="suave">Temporada {liga.temporada}</small>
        {invitado && (
          <Tarjeta className="hero" titulo="Te han invitado a esta liga">
            <p>{quien} te ha apuntado con él a {liga.nombre}. ¿Quieres participar?</p>
            <div className="fila-botones">
              <button className="btn" onClick={() => { aceptarInvitacionLiga(liga.id); toast('Te has unido a la liga') }}>Aceptar</button>
              <button className="btn sec" onClick={() => { rechazarInvitacionLiga(liga.id); toast('Invitación rechazada'); nav('/', { replace: true }) }}>Rechazar</button>
            </div>
          </Tarjeta>
        )}
        <Tarjeta titulo="Clasificación">
          <div className="scroll-x">
            <table className="tabla">
              <thead>
                <tr><th>#</th><th>Equipo</th><th>PJ</th><th>PG</th><th>PP</th><th>Sets</th><th>Juegos</th><th>Pts</th></tr>
              </thead>
              <tbody>
                {tabla.map((f) => (
                  <tr key={f.id} className={participo && f.id === liga.miEquipoId ? 'yo' : ''}>
                    <td>{f.posicion}</td>
                    <td><button onClick={() => setEquipoSel(f.id)} aria-label={`Ver equipo ${eq(f.id).nombre}`}>{eq(f.id).nombre}</button></td>
                    <td>{f.pj}</td><td>{f.pg}</td><td>{f.pp}</td>
                    <td>{f.setsF}-{f.setsC}</td><td>{f.juegosF}-{f.juegosC}</td>
                    <td><strong>{f.puntos}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>Victoria 3 puntos, derrota 1. Desempate: diferencia de sets y de juegos.</small>
        </Tarjeta>

        {!participo && !invitado && (
          <Tarjeta className="hero" titulo="Aún no juegas esta liga">
            <p className="suave">Estás viendo la clasificación como espectador. Busca jugadores y juega partidos para entrar en competiciones.</p>
            <Link className="btn" to="/jugar">Buscar jugadores</Link>
          </Tarjeta>
        )}

        {participo && <Tarjeta titulo="Próximas jornadas">
          {futuros.length === 0 && <Vacio>No quedan jornadas por jugar.</Vacio>}
          <div className="lista">
            {futuros.map((p) => {
              const r = eq(rivalDe(p, liga.miEquipoId))
              return (
                <div className="fila" key={p.id}>
                  <button className="fila-main" onClick={() => setEquipoSel(r.id)}>
                    <span className="etiqueta">J{p.jornada}</span>
                    <span className="fila-texto">
                      <strong>vs {r.nombre}</strong>
                      <small>{fechaCorta(p.fecha)} · {hora(p.fecha)} · {p.club} · {p.pista}</small>
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        </Tarjeta>}

        {participo && <Tarjeta titulo="Resultados">
          {pasados.length === 0 && <Vacio>Todavía no hay resultados.</Vacio>}
          <div className="lista">
            {pasados.map((p) => {
              const gano = ganoEquipo(p, liga.miEquipoId)
              const miLadoA = p.equipoA === liga.miEquipoId
              const sets = p.sets.map(([a, b]) => (miLadoA ? [a, b] : [b, a]) as [number, number])
              return (
                <div className="fila" key={p.id}>
                  <div className="fila-main">
                    <Racha items={[gano ? 'V' : 'D']} />
                    <span className="fila-texto">
                      <strong>vs {eq(rivalDe(p, liga.miEquipoId)).nombre}</strong>
                      <small>J{p.jornada} · {fechaCorta(p.fecha)}</small>
                    </span>
                    <strong>{textoSets(sets)}</strong>
                  </div>
                </div>
              )
            })}
          </div>
        </Tarjeta>}

        {participo && <button className="btn sec" onClick={() => setSalir(true)}>Salir de la liga</button>}
      </div>

      {salir && <HojaConfirmar titulo="Salir de la liga" texto={`Tu equipo se retirará de ${liga.nombre} y sus partidos desaparecerán de la competición.`} confirmar="Salir" onConfirmar={() => { salirDeLiga(liga.id); setSalir(false); toast('Has salido de la liga') }} onCerrar={() => setSalir(false)} />}

      {sel && (
        <Hoja titulo={sel.nombre} onCerrar={() => setEquipoSel(null)}>
          <div className="fila-sep">
            <span>Nivel medio del equipo</span>
            <NivelBadge nivel={nivelPareja(...(sel.jugadores.map((j) => players.get(j)!.nivel) as [number, number]))} />
          </div>
          <div className="lista">
            {sel.jugadores.map((j) => (
              <FilaJugador key={j} player={players.get(j)!} sub={players.get(j)!.ciudad} onClick={() => nav(`/jugador/${j}`)} />
            ))}
          </div>
          <div className="fila-sep">
            <span>Últimos 5 partidos</span>
            {rachaSel.length ? <Racha items={rachaSel} /> : <small>Sin partidos</small>}
          </div>
        </Hoja>
      )}
    </>
  )
}
