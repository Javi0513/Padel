interface Props {
  datos: { etiqueta: string; valor: number }[]
  resaltar?: string
}

export function GraficoBarras({ datos, resaltar }: Props) {
  const W = 320
  const H = 160
  const m = { t: 16, b: 24 }
  const max = Math.max(1, ...datos.map((d) => d.valor))
  const ancho = W / datos.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="grafico" role="img" aria-label="Distribución de niveles">
      {datos.map((d, i) => {
        const h = (d.valor / max) * (H - m.t - m.b)
        const bx = i * ancho + ancho * 0.18
        return (
          <g key={d.etiqueta}>
            <rect x={bx} y={H - m.b - h} width={ancho * 0.64} height={h} rx="4" className={d.etiqueta === resaltar ? 'g-barra resaltada' : 'g-barra'}>
              <title>{`${d.etiqueta}: ${d.valor}`}</title>
            </rect>
            <text x={bx + ancho * 0.32} y={H - m.b - h - 4} textAnchor="middle" className="g-texto">{d.valor}</text>
            <text x={bx + ancho * 0.32} y={H - 8} textAnchor="middle" className="g-texto">{d.etiqueta}</text>
          </g>
        )
      })}
    </svg>
  )
}
