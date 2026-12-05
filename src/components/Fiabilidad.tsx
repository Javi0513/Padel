import { useState } from 'react'
import { Hoja } from './Comunes'
import { FIABILIDAD_MIN_RANKING, PARTIDOS_REHACER, etiquetaFiabilidad } from '../lib/fiabilidad'

/** Barra pequeña + % de fiabilidad del nivel, con acceso a «¿Cómo funciona el nivel?». */
export function Fiabilidad({ valor, info = true }: { valor: number; info?: boolean }) {
  const [abierta, setAbierta] = useState(false)
  const v = Math.round(Math.min(100, Math.max(0, valor)))
  return (
    <div className="fiabilidad">
      <div className="fiab-linea">
        <small>Fiabilidad del nivel</small>
        <strong aria-label={`Fiabilidad ${v} por ciento, ${etiquetaFiabilidad(v)}`}>{v} %</strong>
      </div>
      <div className="fiab-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label="Fiabilidad del nivel"><i style={{ width: `${v}%` }} /></div>
      {info && <button type="button" className="enlace-btn" onClick={() => setAbierta(true)}>¿Cómo funciona el nivel?</button>}
      {abierta && (
        <Hoja titulo="¿Cómo funciona el nivel?" onCerrar={() => setAbierta(false)}>
          <p>Tu nivel va de <strong>1.0 a 7.0</strong>. Empiezas con el que sale del cuestionario y después lo ajustan tus resultados.</p>
          <p><strong>Fiabilidad.</strong> Indica cuánto nos fiamos de tu nivel. Crece con los partidos <strong>competitivos</strong> que juegas (y un poco con la variedad de rivales). Con fiabilidad baja tu nivel cambia mucho tras cada partido; con fiabilidad alta se mueve poco y con más precisión.</p>
          <p><strong>Amistosos y competitivos.</strong> Solo los partidos competitivos cambian tu nivel y tu fiabilidad. Los amistosos no.</p>
          <p><strong>Ranking.</strong> Entras en los rankings cuando tu fiabilidad llega al {FIABILIDAD_MIN_RANKING} %.</p>
          <p><strong>Rehacer el cuestionario.</strong> Puedes hacerlo mientras tengas menos de {PARTIDOS_REHACER} partidos competitivos. Después, tu nivel solo cambia jugando.</p>
        </Hoja>
      )}
    </div>
  )
}
