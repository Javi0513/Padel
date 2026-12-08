import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Estadistica, HojaConfirmar, Racha } from './Comunes'
import { ChipEstado } from './Confirmacion'
import { Icono } from './Icono'
import { GraficoLinea } from './GraficoLinea'
import { Tarjeta } from './Tarjeta'
import { useStore } from '../data/store'
import { useEliminar, useYo } from '../hooks'
import { estadoDe } from '../lib/confirmacion'
import { estadisticasJugador, mvpDe, resultadosDeJugador } from '../lib/estadisticas'
import { ETIQUETA_GOLPE, golpesPorJugador } from '../lib/golpes'
import { fechaCorta, nombrePareja, pct, textoSets } from '../lib/formato'
import type { Player } from '../data/types'

export function PanelJugador({ player, historial = 8 }: { player: Player; historial?: number }) {
  const { matches, players } = useStore()
  const yo = useYo()
  const eliminar = useEliminar()
  const [aEliminar, setAEliminar] = useState<string | null>(null)
  const e = estadisticasJugador(player, matches)
  const gp = golpesPorJugador(player.id, matches)
  const nom = (id: string) => players.find((p) => p.id === id)?.nombre ?? '—'
  const res = resultadosDeJugador(player.id, matches, true).slice(-historial).reverse()
  return (
    <>
      <Tarjeta titulo="Evolución del nivel">
        <GraficoLinea datos={player.historialNivel} />
      </Tarjeta>
      <Tarjeta titulo="Estadísticas">
        <div className="grid-est">
          <Estadistica valor={e.partidos} etiqueta="Partidos" />
          <Estadistica valor={e.victorias} etiqueta="Victorias" />
          <Estadistica valor={pct(e.pctVictorias)} etiqueta="% victorias" />
          <Estadistica valor={e.rachaActual.tipo ? `${e.rachaActual.n}${e.rachaActual.tipo}` : '—'} etiqueta="Racha actual" />
          <Estadistica valor={e.mejorRacha} etiqueta="Mejor racha" />
          <Estadistica valor={e.mvps} etiqueta="MVP" />
          <Estadistica valor={`${e.setsGanados}/${e.setsPerdidos}`} etiqueta="Sets G/P" />
          <Estadistica valor={`${e.juegosGanados}/${e.juegosPerdidos}`} etiqueta="Juegos G/P" />
        </div>
        {e.ultimos.length > 0 && <div className="fila-sep"><small>Últimos partidos</small><Racha items={e.ultimos} /></div>}
        <div className="lista">
          {e.companeroHabitual && <div className="fila-sep fila"><small>Compañero habitual</small><strong>{nom(e.companeroHabitual.id)} ({e.companeroHabitual.partidos})</strong></div>}
          {e.mejorCompanero && <div className="fila-sep fila"><small>Mejor compañero</small><strong>{nom(e.mejorCompanero.id)} ({pct(e.mejorCompanero.pct)})</strong></div>}
          {e.rivalFrecuente && <div className="fila-sep fila"><small>Rival más frecuente</small><strong>{nom(e.rivalFrecuente.id)} ({e.rivalFrecuente.partidos})</strong></div>}
        </div>
      </Tarjeta>
      {gp.partidos > 0 && (
        <Tarjeta titulo="Golpes">
          <div className="grid-est">
            <Estadistica valor={gp.ganadores} etiqueta="Ganadores" />
            <Estadistica valor={gp.errores} etiqueta="Errores" />
            <Estadistica valor={pct(gp.pctGanadores)} etiqueta="% de puntos" />
          </div>
          <small>{gp.golpeEstrella ? `Golpe estrella: ${ETIQUETA_GOLPE[gp.golpeEstrella]}. ` : ''}En {gp.partidos} {gp.partidos === 1 ? 'partido' : 'partidos'} con detalle.</small>
        </Tarjeta>
      )}
      <Tarjeta titulo="Historial de partidos">
        {res.length === 0 && <p className="vacio">Sin partidos todavía.</p>}
        <div className="lista">
          {res.map((r) => (
            <div className="fila" key={r.match.id}>
              <Link to={`/partido/${r.match.id}`} className="fila-main fila-enlace-partido" aria-label={`Ver resumen del partido del ${fechaCorta(r.match.fecha)}`}>
                <Racha items={[r.gana ? 'V' : 'D']} />
                <span className="fila-texto">
                  <strong>con {nom(r.companero).split(' ')[0]}{mvpDe(r.match) === player.id && <span className="insignia-mvp peq" aria-label="MVP">MVP</span>}</strong>
                  <small>{fechaCorta(r.match.fecha)}{r.match.tipo === 'amistoso' ? ' · Amistoso' : ''} · vs {nombrePareja(r.rivales, players)}</small>
                  {estadoDe(r.match) !== 'confirmado' && <span><ChipEstado m={r.match} /></span>}
                </span>
                <small>{textoSets(r.match.sets.map(([a, b]) => (r.match.parejaA.includes(player.id) ? [a, b] : [b, a])))}</small>
              </Link>
              {player.id === yo.id && (
                <button className="icono-btn" aria-label={`Eliminar el partido del ${fechaCorta(r.match.fecha)}`} onClick={() => setAEliminar(r.match.id)}><Icono n="papelera" size={20} /></button>
              )}
            </div>
          ))}
        </div>
      </Tarjeta>
      {aEliminar && (
        <HojaConfirmar
          titulo="Eliminar partido"
          texto="Se quitará de tu historial y de las estadísticas y irá a la papelera 24 h. Los niveles no se recalculan: se quedan como están."
          onConfirmar={() => { eliminar('partido', aEliminar, 'Partido'); setAEliminar(null) }}
          onCerrar={() => setAEliminar(null)}
        />
      )}
    </>
  )
}
