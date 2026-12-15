import type { SemanaAdmin } from '../lib/admin'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const etiqueta = (iso: string) => { const [, m, d] = iso.split('-'); return `${Number(d)} ${MESES[Number(m) - 1]}` }

/**
 * Registros por semana: barras finas con el extremo redondeado, una sola serie (sin leyenda), valor encima de cada barra,
 * la semana actual resaltada. Con hover/foco aparece el detalle (title); debajo hay una tabla equivalente para lectores de pantalla.
 */
export function GraficoSemanas({ datos }: { datos: SemanaAdmin[] }) {
  const W = 360, H = 170, m = { t: 20, b: 26, l: 4, r: 4 }
  const max = Math.max(1, ...datos.map((d) => d.registros))
  const paso = (W - m.l - m.r) / Math.max(1, datos.length)
  const ancho = Math.min(18, paso * 0.6)
  const alto = H - m.t - m.b
  return (
    <div className="grafico-semanas">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Registros por semana, últimas ${datos.length} semanas`} data-testid="grafico-semanas">
        <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} className="gs-eje" />
        {datos.map((d, i) => {
          const h = d.registros ? Math.max(3, (d.registros / max) * alto) : 0
          const cx = m.l + paso * i + paso / 2
          const actual = i === datos.length - 1
          return (
            <g key={d.semana}>
              {h > 0 && <rect x={cx - ancho / 2} y={H - m.b - h} width={ancho} height={h} rx="4" className={actual ? 'gs-barra actual' : 'gs-barra'}><title>{`Semana del ${etiqueta(d.semana)}: ${d.registros} registros, ${d.confirmados} confirmados, ${d.pasanAPro} pasan a Pro`}</title></rect>}
              {d.registros > 0 && <text x={cx} y={H - m.b - h - 5} textAnchor="middle" className="gs-valor">{d.registros}</text>}
              {(i % 2 === datos.length % 2 || i === datos.length - 1) && <text x={cx} y={H - 8} textAnchor="middle" className="gs-eti">{etiqueta(d.semana)}</text>}
            </g>
          )
        })}
      </svg>
      <table className="solo-lectores">
        <caption>Registros por semana</caption>
        <thead><tr><th>Semana del</th><th>Registros</th><th>Confirmados</th><th>Pasan a Pro</th></tr></thead>
        <tbody>{datos.map((d) => <tr key={d.semana}><td>{etiqueta(d.semana)}</td><td>{d.registros}</td><td>{d.confirmados}</td><td>{d.pasanAPro}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
