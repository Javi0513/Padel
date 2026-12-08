import type { TipoPartido } from '../data/types'

/** Elección Amistoso / Competitivo con explicación de lo que implica. */
export function SelectorTipo({ valor, onChange }: { valor: TipoPartido; onChange: (t: TipoPartido) => void }) {
  return (
    <div className="campo">
      <span>Tipo de partido</span>
      <div className="dos" role="radiogroup" aria-label="Tipo de partido">
        {(['competitivo', 'amistoso'] as const).map((t) => (
          <button key={t} type="button" role="radio" aria-checked={valor === t} className={`opcion-grande${valor === t ? ' sel' : ''}`} onClick={() => onChange(t)}>
            {t === 'competitivo' ? 'Competitivo' : 'Amistoso'}
          </button>
        ))}
      </div>
      <small>{valor === 'competitivo' ? 'Cambia el nivel y la fiabilidad cuando la otra pareja confirma el resultado.' : 'No cambia el nivel ni la fiabilidad.'}</small>
    </div>
  )
}

export const EtiquetaTipo = ({ tipo }: { tipo?: TipoPartido }) => (
  <span className={`etiqueta${tipo === 'amistoso' ? ' amarilla' : ''}`}>{tipo === 'amistoso' ? 'Amistoso' : 'Competitivo'}</span>
)
