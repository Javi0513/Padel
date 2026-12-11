import { useState } from 'react'
import { NombreClub } from '../components/NombreClub'
import { Link, useNavigate } from 'react-router-dom'
import { Cabecera, Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { EnlacesPartido } from '../components/EnlacesPartido'
import { TituloSeccion } from '../components/TituloSeccion'
import { Tarjeta } from '../components/Tarjeta'
import { useStore } from '../data/store'
import { eliminarProgramado, useProgramados, type Programado } from '../data/programados'
import { enlacesPartido, nombresPareja } from '../lib/partidoProgramado'
import { useSimulacion } from '../hooks'
import { extraerCodigoDirecto } from '../lib/directoMensajes'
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

function TengoEnlace() {
  const nav = useNavigate()
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const ver = () => {
    const c = extraerCodigoDirecto(texto)
    if (!c) { setError('Pega un enlace de directo o un código tipo palazo-x7k2m9.'); return }
    nav(`/directo/ver/${c}`)
  }
  return (
    <Tarjeta titulo="¿Tienes un enlace de directo?" tour="directo-enlace">
      <form className="fila-enlace" onSubmit={(e) => { e.preventDefault(); ver() }}>
        <input value={texto} onChange={(e) => { setTexto(e.target.value); setError('') }} placeholder="Enlace o código palazo-xxxx" aria-label="Enlace o código del directo" aria-invalid={!!error} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        <button type="submit" className="btn">Ver</button>
      </form>
      {error && <small role="alert" style={{ color: 'var(--peligro)' }}>{error}</small>}
    </Tarjeta>
  )
}

/** Partido programado: «Próximo», con sus enlaces y «Empezar». */
function TarjetaProximo({ p, primero }: { p: Programado; primero?: boolean }) {
  const [enlaces, setEnlaces] = useState(false)
  const [borrar, setBorrar] = useState(false)
  const [nA, nB] = nombresPareja(p.jugadores)
  return (
    <Tarjeta tour={primero ? 'directo-proximo' : undefined}>
      <div className="fila-sep"><span className="etiqueta">Próximo</span><small>{fechaCorta(p.fecha)} · {hora(p.fecha)}</small></div>
      <strong>{nA}</strong>
      <strong>{nB}</strong>
      <small>{p.club ? <NombreClub o={p} /> : null}{p.club && p.pista ? ' · ' : ''}{p.pista}{p.oro ? ' · Punto de oro' : ''}</small>
      <div className="fila-botones">
        <Link className="btn acento peq" to={`/directo/programado/${p.id}`}>Empezar</Link>
        <button className="btn sec peq" onClick={() => setEnlaces(true)}>Enlaces</button>
        <button className="btn peligro peq" onClick={() => setBorrar(true)}>Eliminar</button>
      </div>
      {enlaces && (
        <Hoja titulo="Enlaces del partido" onCerrar={() => setEnlaces(false)}>
          <EnlacesPartido enlaces={enlacesPartido(location.origin, location.pathname, p, p.tokenA, p.tokenE)} nombres={`${nA} vs ${nB}`} />
        </Hoja>
      )}
      {borrar && <HojaConfirmar titulo="Eliminar partido programado" texto="Los enlaces dejarán de estar disponibles en este dispositivo." onConfirmar={() => { eliminarProgramado(p.id); setBorrar(false) }} onCerrar={() => setBorrar(false)} />}
    </Tarjeta>
  )
}

export function Directo() {
  const { matches, players } = useStore()
  useSimulacion()
  const vivos = matches.filter((m) => m.estado === 'en_directo')
  const programados = matches.filter((m) => m.estado === 'programado').sort((a, b) => a.fecha.localeCompare(b.fecha))
  const proximos = useProgramados().filter((p) => p.estado === 'programado').sort((a, b) => a.fecha.localeCompare(b.fecha))
  const terminadosLocales = useProgramados().filter((p) => p.estado === 'terminado' && !p.matchId && p.final)
  const recientes = matches.filter((m) => m.estado === 'finalizado' && m.directo).slice(-3).reverse()
  return (
    <>
      <Cabecera titulo="Directo" />
      <div className="pagina">
        <Link to="/directo/emitir" className="btn acento" data-tour="directo-emitir">Emitir partido</Link>
        <Link to="/directo/programar" className="btn sec" data-tour="directo-programar">Programar partido</Link>
        <TengoEnlace />
        {proximos.length > 0 && <TituloSeccion className="sec">Próximo</TituloSeccion>}
        {proximos.map((p, i) => <TarjetaProximo key={p.id} p={p} primero={i === 0} />)}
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
        {terminadosLocales.map((p) => (
          <Tarjeta key={p.id}>
            <strong>{nombresPareja(p.jugadores).join(' vs ')}</strong>
            <small>Final: {p.final?.sets} · guardado solo en este dispositivo</small>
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
