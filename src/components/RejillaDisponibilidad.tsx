import { DIAS, DIAS_LARGO, FRANJAS, claveFranja } from '../lib/compatibilidad'

interface Props {
  valor: string[]
  /** Sin onChange la rejilla es de solo lectura */
  onChange?: (v: string[]) => void
}

/** Rejilla días (L–D) × franjas (Mañana / Mediodía / Tarde / Noche), seleccionable con toques. */
export function RejillaDisponibilidad({ valor, onChange }: Props) {
  const sel = new Set(valor)
  const alternar = (k: string) => {
    if (!onChange) return
    onChange(sel.has(k) ? valor.filter((x) => x !== k) : [...valor, k])
  }
  return (
    <div className={`rejilla-disp${onChange ? '' : ' lectura'}`} role="group" aria-label="Disponibilidad semanal">
      <span />
      {DIAS.map((d, i) => <b key={d} title={DIAS_LARGO[i]}>{d}</b>)}
      {FRANJAS.map((f) => (
        <div key={f.id} className="rejilla-fila">
          <small>{f.nombre}</small>
          {DIAS.map((_, d) => {
            const k = claveFranja(d, f.id)
            const on = sel.has(k)
            const etq = `${DIAS_LARGO[d]} ${f.nombre.toLowerCase()}`
            return onChange ? (
              <button key={k} type="button" className={on ? 'on' : ''} aria-pressed={on} aria-label={etq} data-clave={k} onClick={() => alternar(k)} />
            ) : (
              <span key={k} className={on ? 'on' : ''} role="img" aria-label={`${etq}: ${on ? 'disponible' : 'no disponible'}`} />
            )
          })}
        </div>
      ))}
    </div>
  )
}
