import { Link } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { TituloSeccion } from '../components/TituloSeccion'
import { Tarjeta } from '../components/Tarjeta'
import { useStore } from '../data/store'
import { useSimulacion } from '../hooks'
import { fechaCorta, hora, nombrePareja, textoSets } from '../lib/formato'
import { reproducir, textoPuntos } from '../lib/puntuacion'
import type { Match, Player } from '../data/types'

export function resumenDirecto(m: Match) {
  const e = reproducir({ puntoOro: m.directo?.puntoOro ?? false }, m.directo?.puntos ?? [])
  const [pa, pb] = textoPuntos(e)
  const sets = e.sets.map((s) => `${s[0]}-${s[1]}`).join('  ')
  return { e, texto: `${sets ? sets + '  ·  ' : ''}Juegos ${e.juegos[0]}-${e.juegos[1]} · ${pa}-${pb}` }
}

function TarjetaDirecto({ m, players }: { m: Match; players: Player[] }) {
  const { texto } = resumenDirecto(m)
  return (
    <Tarjeta to={`/directo/${m.id}`}>
      <div className="fila-sep"><span className="en-vivo">EN VIVO</span><small>{m.club} · {m.pista ?? ''}</small></div>
      <strong>{nombrePareja(m.parejaA, players)}</strong>
      <strong>{nombrePareja(m.parejaB, players)}</strong>
      <small>{texto}</small>
    </Tarjeta>
  )
}

export function Directo() {
  const { matches, players } = useStore()
  useSimulacion()
  const vivos = matches.filter((m) => m.estado === 'en_directo')
  const programados = matches.filter((m) => m.estado === 'programado').sort((a, b) => a.fecha.localeCompare(b.fecha))
  const recientes = matches.filter((m) => m.estado === 'finalizado' && m.directo).slice(-3).reverse()
  return (
    <>
      <Cabecera titulo="Directo" />
      <div className="pagina">
        <Link to="/directo/emitir" className="btn acento">Emitir partido</Link>
        <TituloSeccion className="sec">En directo</TituloSeccion>
        {vivos.length === 0 && <Vacio>No hay partidos en directo ahora mismo.</Vacio>}
        {vivos.map((m) => <TarjetaDirecto key={m.id} m={m} players={players} />)}
        <TituloSeccion className="sec">Programados</TituloSeccion>
        {programados.length === 0 && <Vacio>Sin partidos programados.</Vacio>}
        {programados.map((m) => (
          <Tarjeta key={m.id}>
            <div className="fila-sep"><span className="etiqueta">Programado</span><small>{fechaCorta(m.fecha)} · {hora(m.fecha)}</small></div>
            <strong>{nombrePareja(m.parejaA, players)}</strong>
            <strong>{nombrePareja(m.parejaB, players)}</strong>
            <small>{m.club} · {m.pista}</small>
          </Tarjeta>
        ))}
        {recientes.length > 0 && <TituloSeccion className="sec">Terminados hace poco</TituloSeccion>}
        {recientes.map((m) => (
          <Tarjeta key={m.id} to={`/directo/${m.id}`}>
            <strong>{nombrePareja(m.parejaA, players)} vs {nombrePareja(m.parejaB, players)}</strong>
            <small>Final: {textoSets(m.sets)}</small>
          </Tarjeta>
        ))}
      </div>
    </>
  )
}
