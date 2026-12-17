import { Link } from 'react-router-dom'
import { ENLACE_AVISO_GARANTIA, GARANTIA_TORNEO } from '../lib/planes'

/** Lista de la garantía de torneo (texto único en `lib/planes.ts`). */
export function GarantiaLista() {
  return (
    <>
      <ol className="garantia-lista">
        {GARANTIA_TORNEO.puntos.map((p) => <li key={p.destacado}><strong>{p.destacado}:</strong> {p.texto}</li>)}
      </ol>
      <a className="btn sec peq" href={ENLACE_AVISO_GARANTIA}>Avisar de mi torneo</a>
    </>
  )
}

/** Tarjeta plegable de la pantalla de planes, junto a Club y Club Pro. */
export function GarantiaTorneo() {
  return (
    <details className="tarjeta garantia" data-tour="planes-garantia">
      <summary><strong>{GARANTIA_TORNEO.titulo}</strong><small>{GARANTIA_TORNEO.resumen}</small></summary>
      <GarantiaLista />
      <small className="suave"><Link to="/quien-hay-detras">Quién hay detrás de Palazo</Link></small>
    </details>
  )
}
