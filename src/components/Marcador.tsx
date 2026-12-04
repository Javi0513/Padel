import { textoPuntos, type EstadoMarcador } from '../lib/puntuacion'

interface Props {
  estado: EstadoMarcador
  nombreA: string
  nombreB: string
  overlay?: boolean
}

/** Marcador grande estilo televisión. */
export function Marcador({ estado, nombreA, nombreB, overlay }: Props) {
  const [pa, pb] = textoPuntos(estado)
  const filas = [
    { nombre: nombreA, juegos: estado.juegos[0], puntos: pa, idx: 0 },
    { nombre: nombreB, juegos: estado.juegos[1], puntos: pb, idx: 1 },
  ]
  return (
    <div className={`marcador${overlay ? ' overlay' : ''}`} role="group" aria-label="Marcador">
      {filas.map((f) => (
        <div className="marcador-fila" key={f.idx}>
          <span className="m-nombre">{f.nombre}</span>
          {estado.sets.map((s, i) => (
            <span className="m-set" key={i}>{s[f.idx]}</span>
          ))}
          <span className="m-juegos">{f.juegos}</span>
          <span className="m-puntos">{f.puntos}</span>
        </div>
      ))}
      {estado.ganador ? (
        <div className="m-estado">Fin del partido</div>
      ) : estado.tieBreak ? (
        <div className="m-estado">Tie-break</div>
      ) : null}
    </div>
  )
}
