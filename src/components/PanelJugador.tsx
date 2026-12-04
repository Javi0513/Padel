import { Estadistica, Racha } from './Comunes'
import { GraficoLinea } from './GraficoLinea'
import { Tarjeta } from './Tarjeta'
import { useStore } from '../data/store'
import { estadisticasJugador, resultadosDeJugador } from '../lib/estadisticas'
import { fechaCorta, nombrePareja, pct, textoSets } from '../lib/formato'
import type { Player } from '../data/types'

export function PanelJugador({ player, historial = 8 }: { player: Player; historial?: number }) {
  const { matches, players } = useStore()
  const e = estadisticasJugador(player, matches)
  const nom = (id: string) => players.find((p) => p.id === id)?.nombre ?? '—'
  const res = resultadosDeJugador(player.id, matches).slice(-historial).reverse()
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
      <Tarjeta titulo="Historial de partidos">
        {res.length === 0 && <p className="vacio">Sin partidos todavía.</p>}
        <div className="lista">
          {res.map((r) => (
            <div className="fila" key={r.match.id}>
              <div className="fila-main">
                <Racha items={[r.gana ? 'V' : 'D']} />
                <span className="fila-texto">
                  <strong>con {nom(r.companero).split(' ')[0]}</strong>
                  <small>{fechaCorta(r.match.fecha)} · vs {nombrePareja(r.rivales, players)}</small>
                </span>
                <small>{textoSets(r.match.sets.map(([a, b]) => (r.match.parejaA.includes(player.id) ? [a, b] : [b, a])))}</small>
              </div>
            </div>
          ))}
        </div>
      </Tarjeta>
    </>
  )
}
