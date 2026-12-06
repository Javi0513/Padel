import { Tarjeta } from './Tarjeta'
import { ETIQUETA_GOLPE } from '../lib/golpes'
import { estadisticasVivo } from '../lib/partidoEnCurso'
import type { EstadoDirecto } from '../lib/directoMensajes'

/** Estadísticas en vivo del partido (rol equipo y anotador): puntos por pareja, rachas y golpes si hay detalle. */
export function EstadisticasVivo({ datos }: { datos: EstadoDirecto }) {
  const s = estadisticasVivo(datos)
  const pct = (n: number) => (s.total ? Math.round((n / s.total) * 100) : 0)
  return (
    <Tarjeta titulo="Estadísticas en vivo">
      <div className="stats-vivo" role="table" aria-label="Puntos por pareja">
        <div role="row"><span role="columnheader">Pareja</span><span role="columnheader">Puntos</span><span role="columnheader">Mejor racha</span></div>
        <div role="row"><span role="cell">{datos.nombreA}</span><span role="cell"><strong>{s.puntosA}</strong> ({pct(s.puntosA)} %)</span><span role="cell">{s.mejorRachaA}</span></div>
        <div role="row"><span role="cell">{datos.nombreB}</span><span role="cell"><strong>{s.puntosB}</strong> ({pct(s.puntosB)} %)</span><span role="cell">{s.mejorRachaB}</span></div>
      </div>
      <small>
        {s.racha.lado
          ? `Racha actual: ${s.racha.n} ${s.racha.n === 1 ? 'punto' : 'puntos'} seguido${s.racha.n === 1 ? '' : 's'} de ${s.racha.lado === 'A' ? datos.nombreA : datos.nombreB}`
          : 'Aún no hay puntos.'}
      </small>
      {s.golpes ? (
        <div className="stats-golpes">
          <strong>Golpes</strong>
          {s.golpes.jugadores.map((j) => (
            <div key={j.nombre} className="fila-sep">
              <span>{j.nombre}</span>
              <small>{j.ganadores} ganadores · {j.errores} errores</small>
            </div>
          ))}
          <small>{s.golpes.ganadoresPorGolpe.map((g) => `${ETIQUETA_GOLPE[g.golpe]}: ${g.ganadores}${g.errores ? ` (+${g.errores} err.)` : ''}`).join(' · ')}</small>
        </div>
      ) : (
        <small>Los golpes aparecen cuando el anotador usa el modo detallado.</small>
      )}
    </Tarjeta>
  )
}
