import { useState } from 'react'
import { PREGUNTAS, cuestionarioCompleto, nivelDesdeCuestionario, rangoDe, RANGOS, type Respuestas } from '../lib/cuestionario'

/** Resultado del cuestionario: nivel con su rango. */
export function ResultadoNivel({ nivel }: { nivel: number }) {
  const rango = rangoDe(nivel)
  return (
    <div className="resultado-nivel" aria-live="polite">
      <small>Tu nivel inicial</small>
      <output className="nivel-valor cromo" aria-label={`Nivel ${nivel.toFixed(1)}`}>{nivel.toFixed(1)}</output>
      <p className="nivel-desc"><strong>{rango.nombre} ({rango.min}–{rango.max}).</strong> {rango.desc}</p>
      <ul className="rangos">
        {RANGOS.map((r) => (
          <li key={r.min} className={r === rango ? 'activa' : ''}><b>{r.min}–{r.max}</b> {r.nombre}</li>
        ))}
      </ul>
    </div>
  )
}

interface Props {
  /** Se llama con el nivel al terminar y con null si el usuario vuelve a cambiar respuestas. */
  onNivel: (nivel: number | null) => void
  /** Acción del botón «Atrás» de la primera pregunta (si no se da, no se muestra) */
  onAtras?: () => void
  /** Contenido bajo el resultado (p. ej. el resto del formulario) */
  children?: React.ReactNode
}

/**
 * Cuestionario de nivel: una pregunta por pantalla (al elegir una opción avanza), con «Atrás» para cambiar respuestas.
 * Al terminar muestra el nivel resultante (no editable) y permite volver a las preguntas.
 */
export function CuestionarioNivel({ onNivel, onAtras, children }: Props) {
  const [resp, setResp] = useState<Partial<Respuestas>>({})
  const [q, setQ] = useState(0)
  const fin = q >= PREGUNTAS.length
  const nivel = fin && cuestionarioCompleto(resp) ? nivelDesdeCuestionario(resp) : null

  const elegir = (idx: number) => {
    const p = PREGUNTAS[q]
    const nueva = { ...resp, [p.id]: idx }
    setResp(nueva)
    if (q + 1 >= PREGUNTAS.length) onNivel(nivelDesdeCuestionario(nueva))
    setQ(q + 1)
  }
  const volver = () => {
    if (fin) onNivel(null)
    setQ(Math.max(0, q - 1))
  }

  if (fin && nivel !== null) {
    return (
      <>
        <ResultadoNivel nivel={nivel} />
        <button type="button" className="btn sec block" onClick={() => { onNivel(null); setQ(0) }}>Cambiar mis respuestas</button>
        {children}
      </>
    )
  }

  const p = PREGUNTAS[q]
  return (
    <div className="cuestionario">
      <div className="cuest-prog" role="progressbar" aria-valuemin={1} aria-valuemax={PREGUNTAS.length} aria-valuenow={q + 1} aria-label={`Pregunta ${q + 1} de ${PREGUNTAS.length}`}>
        {PREGUNTAS.map((x, i) => <span key={x.id} className={i <= q ? 'on' : ''} />)}
      </div>
      <small>Pregunta {q + 1} de {PREGUNTAS.length} · Calcula tu nivel inicial</small>
      <h2 className="cuest-pregunta">{p.texto}</h2>
      <div className="cuest-opciones" role="radiogroup" aria-label={p.texto}>
        {p.opciones.map((o, i) => (
          <button key={o.texto} type="button" role="radio" aria-checked={resp[p.id] === i} className={`opcion-q${resp[p.id] === i ? ' sel' : ''}`} onClick={() => elegir(i)}>
            {o.texto}
          </button>
        ))}
      </div>
      {(q > 0 || onAtras) && (
        <button type="button" className="btn sec" onClick={q > 0 ? volver : onAtras}>Atrás</button>
      )}
    </div>
  )
}
