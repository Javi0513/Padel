import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { actualizarOnboarding } from '../data/acciones'
import { useStore } from '../data/store'
import { primerosPasos } from '../lib/primerosPasos'
import { useYo } from '../hooks'
import { Tarjeta } from './Tarjeta'

/** Tarjeta de onboarding en Inicio: checklist con progreso, «Ocultar» y «¡Todo listo!» una sola vez. */
export function PrimerosPasos() {
  const yo = useYo()
  const s = useStore()
  const { oculto, celebrado } = s.onboarding[yo.id] ?? {}
  const pasos = primerosPasos(s, yo.id)
  const hechos = pasos.filter((p) => p.hecho).length
  const todo = hechos === pasos.length
  const [vistoListo, setVistoListo] = useState(false)

  useEffect(() => {
    if (todo && !celebrado) {
      setVistoListo(true)
      actualizarOnboarding({ celebrado: true }, yo.id)
    }
  }, [todo, celebrado, yo.id])

  if (oculto) return null
  if (todo && celebrado && !vistoListo) return null

  if (todo) {
    return (
      <Tarjeta titulo="¡Todo listo!" className="primeros-pasos">
        <p>Has completado los primeros pasos. ¡A jugar!</p>
        <button className="btn sec peq" onClick={() => { setVistoListo(false); actualizarOnboarding({ oculto: true }, yo.id) }}>Cerrar</button>
      </Tarjeta>
    )
  }
  return (
    <Tarjeta
      titulo="Primeros pasos"
      className="primeros-pasos"
      tour="inicio-primeros"
      accion={<button className="btn sec peq" aria-label="Ocultar primeros pasos" onClick={() => actualizarOnboarding({ oculto: true }, yo.id)}>Ocultar</button>}
    >
      <div className="fila-sep"><small>{hechos} de {pasos.length} completados</small></div>
      <div className="progreso" role="progressbar" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={hechos} aria-label="Progreso de primeros pasos">
        <div style={{ width: `${(hechos / pasos.length) * 100}%` }} />
      </div>
      <ul className="pp-lista">
        {pasos.map((p) => (
          <li key={p.id}>
            <Link to={p.ruta} state={p.state} className={p.hecho ? 'pp-paso hecho' : 'pp-paso'} aria-label={`${p.titulo}${p.hecho ? ' (hecho)' : ''}`}>
              <span className="pp-check" aria-hidden="true">{p.hecho ? '✓' : ''}</span>
              <span className="pp-texto">{p.titulo}</span>
              <span aria-hidden="true" className="pp-flecha">›</span>
            </Link>
          </li>
        ))}
      </ul>
    </Tarjeta>
  )
}
