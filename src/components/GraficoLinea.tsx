import { diaMes } from '../lib/formato'

interface Props {
  datos: { fecha: string; nivel: number }[]
}

export function GraficoLinea({ datos }: Props) {
  const W = 320
  const H = 150
  const m = { l: 28, r: 12, t: 12, b: 24 }
  if (datos.length < 2) return <p className="suave">Aún no hay evolución suficiente.</p>
  const niv = datos.map((d) => d.nivel)
  const min = Math.floor(Math.min(...niv) * 2) / 2 - 0.5
  const max = Math.ceil(Math.max(...niv) * 2) / 2 + 0.5
  const x = (i: number) => m.l + (i / (datos.length - 1)) * (W - m.l - m.r)
  const y = (v: number) => m.t + (1 - (v - min) / (max - min)) * (H - m.t - m.b)
  const linea = datos.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.nivel).toFixed(1)}`).join(' ')
  const area = `${linea} L${x(datos.length - 1)},${H - m.b} L${x(0)},${H - m.b} Z`
  const ticks = [min, (min + max) / 2, max]
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="grafico" role="img" aria-label={`Evolución del nivel de ${datos[0].nivel.toFixed(1)} a ${datos[datos.length - 1].nivel.toFixed(1)}`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className="g-rejilla" />
          <text x={m.l - 4} y={y(t) + 3} textAnchor="end" className="g-texto">{t.toFixed(1)}</text>
        </g>
      ))}
      <defs>
        <linearGradient id="g-area-grad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" className="g-area-top" />
          <stop offset="1" className="g-area-bot" />
        </linearGradient>
      </defs>
      <path d={area} className="g-area" />
      <path d={linea} className="g-linea" />
      {datos.map((d, i) => (
        <circle key={i} cx={x(i)} cy={y(d.nivel)} r={i === datos.length - 1 ? 4.5 : 3} className="g-punto">
          <title>{`${diaMes(d.fecha)}: ${d.nivel.toFixed(2)}`}</title>
        </circle>
      ))}
      <text x={x(0)} y={H - 6} textAnchor="start" className="g-texto">{diaMes(datos[0].fecha)}</text>
      <text x={x(datos.length - 1)} y={H - 6} textAnchor="end" className="g-texto">{diaMes(datos[datos.length - 1].fecha)}</text>
    </svg>
  )
}
