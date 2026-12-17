import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { useStore } from '../data/store'
import { APP_NAME, FIRMA } from '../brand'
import { fechaCorta, nombreAbreviado } from '../lib/formato'
import { datosImprimibles, type BloqueImp, type CategoriaImp, type PartidoImp, type TablaImp } from '../lib/imprimirTorneo'
import '../imprimir.css'

/** Casillas vacías para anotar a mano el resultado de un partido sin jugar. */
function Casillas({ tipo }: { tipo: PartidoImp['anota'] }) {
  const n = tipo === 'sets' ? 3 : 1
  return (
    <span className="imp-casillas" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <span key={i} className="imp-set"><i /><b>-</b><i /></span>)}
    </span>
  )
}

const Resultado = ({ p }: { p: PartidoImp }) => (p.jugado ? <strong className="imp-res">{p.resultado}</strong> : p.porDeterminar ? <span className="imp-res vacio">por jugar</span> : <Casillas tipo={p.anota} />)

function CajaPartido({ p }: { p: PartidoImp }) {
  return (
    <div className={`imp-caja${p.jugado ? ' jugado' : ''}`}>
      <span className="imp-eq">{p.a}</span>
      <span className="imp-eq">{p.b}</span>
      <Resultado p={p} />
    </div>
  )
}

function Bloque({ b }: { b: BloqueImp }) {
  if (!b.rondas.some((r) => r.partidos.length)) return null
  return (
    <div className="imp-bloque">
      <h3>{b.titulo}</h3>
      {b.tipo === 'cuadro' ? (
        <div className="imp-cuadro">
          {b.rondas.map((r) => (
            <div className="imp-col" key={r.titulo}>
              <h4>{r.titulo}</h4>
              <div className="imp-col-partidos">{r.partidos.map((p) => <CajaPartido key={p.id} p={p} />)}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="imp-rondas">
          {b.rondas.map((r) => (
            <div className={`imp-ronda${r.partidos.length <= 8 ? ' corta' : ''}`} key={r.titulo}>
              <h4>{r.titulo}</h4>
              {r.partidos.map((p) => <CajaPartido key={p.id} p={p} />)}
              {r.descansan && <small>Descansan: {r.descansan}</small>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const Tabla = ({ t }: { t: TablaImp }) => (
  <div className="imp-tabla">
    <h4>{t.titulo}</h4>
    <table>
      <thead><tr>{t.columnas.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{t.filas.map((f, i) => <tr key={i}>{f.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
)

function Categoria({ c, conNombre }: { c: CategoriaImp; conNombre: boolean }) {
  return (
    <section className="imp-cat">
      <h2>{conNombre ? `${c.nombre} · ${c.formato}` : 'Cuadro y clasificación'}</h2>
      {c.campeon && <p className="imp-campeon">Campeones: <strong>{c.campeon}</strong></p>}
      {c.inscritos.length > 0 && (
        <div className="imp-parejas">
          <h3>{c.estado === 'inscripcion' ? 'Inscritos' : c.formato === 'Americano' || c.formato === 'Mexicano' ? 'Jugadores' : 'Parejas'} ({c.inscritos.length})</h3>
          <ol>{c.inscritos.map((n, i) => <li key={i}>{n}</li>)}</ol>
        </div>
      )}
      {c.estado === 'inscripcion' && <p className="imp-nota">La inscripción sigue abierta: el cuadro y los horarios se generan al iniciar el torneo.</p>}
      {c.bloques.map((b) => <Bloque key={b.titulo} b={b} />)}
      {c.tablas.length > 0 && <div className="imp-tablas">{c.tablas.map((t) => <Tabla key={t.titulo} t={t} />)}</div>}
    </section>
  )
}

/** #/torneos/:id/imprimir: hoja A4 con el cuadro, la clasificación y el calendario de partidos con casillas para anotar resultados. */
export function ImprimirTorneo() {
  const { id } = useParams()
  const { torneos, players } = useStore()
  const t = torneos.find((x) => x.id === id)
  const datos = useMemo(() => {
    if (!t) return null
    return datosImprimibles(t, { nombreJugador: (pid) => nombreAbreviado(players.find((p) => p.id === pid)), fecha: fechaCorta(t.fecha) })
  }, [t, players])
  if (!t || !datos) return <><Cabecera titulo="Imprimir" atras="/torneos" /><Vacio>Torneo no encontrado.</Vacio></>
  const multi = datos.categorias.length > 1
  return (
    <>
      <Cabecera titulo="Imprimir torneo" atras={`/torneos/${t.id}`} />
      <div className="pagina imp-pagina">
        <div className="imp-barra">
          <small>Vista previa de la hoja A4. Úsala como plan B en papel: imprímela la víspera y anota a mano los resultados.</small>
          <button className="btn" data-tour="imprimir-boton" onClick={() => window.print()}>Imprimir o guardar PDF</button>
        </div>
        <article className="imp-hoja" data-testid="hoja-imprimible">
          <header className="imp-cab">
            <h1>{datos.nombre}</h1>
            <p>{[datos.club, datos.fecha, datos.formato].filter(Boolean).join(' · ')}</p>
            <p className="imp-resumen">{datos.jugados} {datos.jugados === 1 ? 'partido jugado' : 'partidos jugados'} · {datos.pendientes} por jugar</p>
          </header>
          {datos.categorias.map((c, i) => <Categoria key={c.nombre || i} c={c} conNombre={multi} />)}
          {datos.calendario.length > 0 && (
            <section className="imp-cal">
              <h2>Calendario de partidos</h2>
              <p className="imp-nota">{datos.conHorario ? 'Por turno y pista. ' : 'Por ronda. '}Anota el resultado en las casillas de los partidos sin jugar.</p>
              {datos.calendario.map((turno) => (
                <div className={`imp-turno${turno.partidos.length <= 10 ? ' corta' : ''}`} key={turno.titulo}>
                  <h3>{turno.titulo}</h3>
                  {turno.partidos.map((p) => (
                    <div className="imp-fila" key={p.id}>
                      <span className="imp-pista">{p.pista !== undefined ? `Pista ${p.pista}` : 'Pista ___'}</span>
                      <span className="imp-vs">
                        <span><strong>{p.a}</strong> <em>vs</em> <strong>{p.b}</strong></span>
                        <small>{[multi ? p.categoria : '', p.ronda].filter(Boolean).join(' · ')}</small>
                      </span>
                      <Resultado p={p} />
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )}
          <footer className="imp-pie">{APP_NAME} {FIRMA}</footer>
        </article>
      </div>
    </>
  )
}
