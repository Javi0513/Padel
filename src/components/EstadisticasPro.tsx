import { Link } from 'react-router-dom'
import { Estadistica, Racha } from './Comunes'
import { GraficoLinea } from './GraficoLinea'
import { InsigniaPro } from './InsigniaPro'
import { Tarjeta } from './Tarjeta'
import { useStore } from '../data/store'
import { usePlan } from '../hooks'
import { estadisticasPro, type FilaPct } from '../lib/estadisticasPro'
import { pct } from '../lib/formato'
import type { Player } from '../data/types'

const signo = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2).replace('.', ',')}`

function Barra({ f, nombre }: { f: FilaPct; nombre: string }) {
  return (
    <div className="fila-pct" role="listitem">
      <span className="fp-nombre">{nombre}</span>
      <span className="fp-barra" aria-hidden="true"><i style={{ width: `${Math.round(f.pct * 100)}%` }} /></span>
      <small>{pct(f.pct)} · {f.victorias}/{f.partidos}</small>
    </div>
  )
}

/** Perfil → estadísticas avanzadas (plan Pro): evolución del nivel, % de victorias por compañero y club, y rachas. */
export function EstadisticasPro({ player }: { player: Player }) {
  const plan = usePlan()
  const { matches, players } = useStore()
  if (!plan.limites.estadisticasAvanzadas) {
    return (
      <Tarjeta titulo={<>Estadísticas Pro <InsigniaPro pro /></>} tour="perfil-stats-pro">
        <small>Evolución de tu nivel, % de victorias por compañero y por club y tus rachas. Disponible con el plan Pro.</small>
        <Link className="btn sec peq" to="/planes">Ver planes</Link>
      </Tarjeta>
    )
  }
  const e = estadisticasPro(player, matches)
  const nom = (id: string) => players.find((p) => p.id === id)?.nombre ?? '—'
  return (
    <Tarjeta titulo={<>Estadísticas Pro <InsigniaPro pro /></>} tour="perfil-stats-pro">
      <GraficoLinea datos={e.evolucion.puntos} />
      <div className="grid-est">
        <Estadistica valor={e.evolucion.actual.toFixed(2).replace('.', ',')} etiqueta="Nivel actual" />
        <Estadistica valor={signo(e.evolucion.cambio)} etiqueta="Desde el inicio" />
        <Estadistica valor={e.evolucion.cambio30 === null ? '—' : signo(e.evolucion.cambio30)} etiqueta="Últimos 30 días" />
      </div>
      <strong>Victorias por compañero</strong>
      {e.porCompanero.length === 0 ? <small className="suave">Aún no hay partidos confirmados.</small> : (
        <div className="lista" role="list">{e.porCompanero.slice(0, 6).map((f) => <Barra key={f.clave} f={f} nombre={nom(f.clave)} />)}</div>
      )}
      <strong>Victorias por club</strong>
      {e.porClub.length === 0 ? <small className="suave">Aún no hay partidos con club.</small> : (
        <div className="lista" role="list">{e.porClub.slice(0, 6).map((f) => <Barra key={f.clave} f={f} nombre={f.clave} />)}</div>
      )}
      <strong>Rachas</strong>
      <div className="grid-est">
        <Estadistica valor={e.rachas.mejorVictorias} etiqueta="Mejor racha de victorias" />
        <Estadistica valor={e.rachas.peorDerrotas} etiqueta="Peor racha de derrotas" />
        <Estadistica valor={e.rachas.actual.tipo ? `${e.rachas.actual.n}${e.rachas.actual.tipo}` : '—'} etiqueta="Racha actual" />
      </div>
      {e.rachas.ultimos.length > 0 && <div className="fila-sep"><small>Últimos {e.rachas.ultimos.length}</small><Racha items={e.rachas.ultimos} /></div>}
    </Tarjeta>
  )
}
