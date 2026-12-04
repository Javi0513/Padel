import { useState } from 'react'
import type { SetScore } from '../data/types'
import { ganadorDeSets } from '../lib/torneo'

interface Props {
  nombreA: string
  nombreB: string
  inicial?: SetScore[]
  onGuardar: (sets: SetScore[]) => void
  etiqueta?: string
}

export function EntradaSets({ nombreA, nombreB, inicial = [], onGuardar, etiqueta = 'Guardar resultado' }: Props) {
  const [v, setV] = useState<string[][]>([0, 1, 2].map((i) => (inicial[i] ? [String(inicial[i][0]), String(inicial[i][1])] : ['', ''])))
  const [error, setError] = useState('')
  const cambiar = (i: number, j: number, val: string) =>
    setV((prev) => prev.map((s, k) => (k === i ? s.map((x, l) => (l === j ? val.replace(/\D/g, '').slice(0, 2) : x)) : s)))
  const guardar = () => {
    const sets: SetScore[] = []
    for (const [a, b] of v) {
      if (a === '' && b === '') continue
      if (a === '' || b === '') return setError('Completa los dos valores de cada set.')
      sets.push([Number(a), Number(b)])
    }
    if (sets.length === 0) return setError('Introduce al menos un set.')
    if (sets.some(([a, b]) => a === b)) return setError('Un set no puede acabar en empate.')
    if (!ganadorDeSets(sets)) return setError('El resultado no tiene ganador.')
    setError('')
    onGuardar(sets)
  }
  return (
    <div className="pagina" style={{ padding: 0 }}>
      <table className="tabla" aria-label="Resultado por sets">
        <thead><tr><th></th><th>Pareja</th><th>Set 1</th><th>Set 2</th><th>Set 3</th></tr></thead>
        <tbody>
          {[nombreA, nombreB].map((n, j) => (
            <tr key={j}>
              <td>{j === 0 ? 'A' : 'B'}</td>
              <td>{n}</td>
              {v.map((s, i) => (
                <td key={i}>
                  <input inputMode="numeric" aria-label={`${n}, set ${i + 1}`} value={s[j]} onChange={(e) => cambiar(i, j, e.target.value)} style={{ width: 44, textAlign: 'center', padding: 6 }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {error && <p role="alert" style={{ color: 'var(--peligro)' }}>{error}</p>}
      <button className="btn block" onClick={guardar}>{etiqueta}</button>
    </div>
  )
}
