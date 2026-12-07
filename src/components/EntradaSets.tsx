import { useState } from 'react'
import type { ReglasPartido, SetScore } from '../data/types'
import { maxSets, textoReglas, validarSets } from '../lib/reglasPartido'

interface Props {
  nombreA: string
  nombreB: string
  inicial?: SetScore[]
  onGuardar: (sets: SetScore[]) => void
  etiqueta?: string
  /** Reglas del torneo: limita las casillas y valida el resultado (sin reglas, solo se exige un ganador) */
  reglas?: ReglasPartido
  /** Error devuelto por quien guarda (p. ej. al rechazar el resultado) */
  errorExterno?: string | null
}

export function EntradaSets({ nombreA, nombreB, inicial = [], onGuardar, etiqueta = 'Guardar resultado', reglas, errorExterno }: Props) {
  const n = maxSets(reglas)
  const titulo = (i: number) => (reglas?.formato === 'juegos' ? 'Juegos' : reglas?.formato === 'mejor3_stb' && i === 2 ? 'Super TB' : `Set ${i + 1}`)
  const [v, setV] = useState<string[][]>(Array.from({ length: n }, (_, i) => i).map((i) => (inicial[i] ? [String(inicial[i][0]), String(inicial[i][1])] : ['', ''])))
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
    const err = validarSets(sets, reglas)
    if (err) return setError(err)
    setError('')
    onGuardar(sets)
  }
  return (
    <div className="pagina" style={{ padding: 0 }}>
      <table className="tabla" aria-label="Resultado por sets">
        <thead><tr><th></th><th>Pareja</th>{v.map((_, i) => <th key={i}>{titulo(i)}</th>)}</tr></thead>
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
      {reglas && <small>{textoReglas(reglas)}</small>}
      {(error || errorExterno) && <p role="alert" style={{ color: 'var(--peligro)' }}>{error || errorExterno}</p>}
      <button className="btn block" onClick={guardar}>{etiqueta}</button>
    </div>
  )
}
