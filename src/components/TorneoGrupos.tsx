import { useState } from 'react'
import { CuadroSimetrico } from './CuadroSimetrico'
import { Tabs } from './Tabs'
import { Tarjeta } from './Tarjeta'
import { Vacio } from './Comunes'
import { useToast } from './Toast'
import { deshacerParejasTorneo, formarParejasEquilibradasTorneo, generarCuadroFinal, intercambiarJugadoresTorneo, quitarInscrito } from '../data/acciones'
import { useStore } from '../data/store'
import { nombreAbreviado, textoSets } from '../lib/formato'
import { textoProgramacion, type Programacion } from '../lib/horarios'
import { formatoNivel } from '../lib/nivel'
import {
  CRITERIOS_DESEMPATE, campeonAbierto, liguillaCompleta, nombreGrupo, opcionesGrupos, seleccionarClasificados, tablasAbierto,
} from '../lib/torneoAbierto'
import type { PartidoTorneo, Tournament } from '../data/types'

interface VistaProps {
  t: Tournament
  nombreP: (id: string | null) => string | null
  /** Nombre abreviado de la pareja para el cuadro */
  nombreAbr: (id: string) => string
  onElegir?: (p: PartidoTorneo) => void
  programa: Map<string, Programacion>
}

/** Pestañas del formato Abierto / Grupos + cuadro final cuando el torneo ya ha empezado. */
export function TorneoGrupos({ t, nombreP, nombreAbr, onElegir, puedeGestionar, programa }: VistaProps & { puedeGestionar: boolean }) {
  const [tab, setTab] = useState<'parejas' | 'liguilla' | 'cuadro'>(t.cuadroFinal?.length ? 'cuadro' : 'liguilla')
  const nivelDe = (id: string) => t.parejas.find((p) => p.id === id)?.nivel
  return (
    <>
      <Tabs tabs={[{ id: 'parejas', label: 'Parejas' }, { id: 'liguilla', label: 'Todos contra todos' }, { id: 'cuadro', label: 'Cuadro final' }]} value={tab} onChange={setTab} />
      {tab === 'parejas' && <ListaParejas t={t} nombreP={nombreP} nivelDe={nivelDe} />}
      {tab === 'liguilla' && <LiguillaGrupos t={t} nombreP={nombreP} nivelDe={nivelDe} onElegir={onElegir} programa={programa} />}
      {tab === 'cuadro' && <CuadroFinal t={t} nombreAbr={nombreAbr} nivelDe={nivelDe} onElegir={onElegir} programa={programa} puedeGestionar={puedeGestionar} />}
    </>
  )
}

function ListaParejas({ t, nombreP, nivelDe }: { t: Tournament; nombreP: VistaProps['nombreP']; nivelDe: (id: string) => number | undefined }) {
  const grupos = t.grupos?.length ? t.grupos : [t.parejas.map((p) => p.id)]
  return (
    <>
      {grupos.map((ids, gi) => (
        <Tarjeta key={gi} titulo={grupos.length > 1 ? `${nombreGrupo(gi)} · ${ids.length} parejas` : `${ids.length} parejas`}>
          <div className="lista">
            {ids.map((id) => (
              <div className="fila" key={id}><div className="fila-main"><span className="fila-texto"><strong>{nombreP(id)}</strong><small>Nivel medio {formatoNivel(nivelDe(id) ?? 0)}</small></span></div></div>
            ))}
          </div>
        </Tarjeta>
      ))}
      {t.sueltos.length > 0 && <small>Jugador sin pareja: no participa en el torneo.</small>}
    </>
  )
}

function LiguillaGrupos({ t, nombreP, nivelDe, onElegir, programa }: Omit<VistaProps, 'nombreAbr'> & { nivelDe: (id: string) => number | undefined }) {
  const tablas = tablasAbierto(t)
  const clasifican = t.configAbierto?.clasifican ?? 0
  const pasan = new Set(clasifican ? seleccionarClasificados(tablas, clasifican).map((c) => c.id) : [])
  const cerrada = !!t.cuadroFinal?.length
  return (
    <>
      {tablas.map((tabla, gi) => {
        const partidos = t.partidos.filter((p) => (p.grupo ?? 0) === gi)
        const jornadas = [...new Set(partidos.map((p) => p.ronda))].sort((a, b) => a - b)
        return (
          <div key={gi} className="pagina" style={{ padding: 0 }}>
            <Tarjeta className="ancha" titulo={tablas.length > 1 ? `${nombreGrupo(gi)} · clasificación` : 'Clasificación'}>
              <div className="scroll-x">
                <table className="tabla" aria-label={`Clasificación ${tablas.length > 1 ? nombreGrupo(gi) : ''}`}>
                  <thead><tr><th>#</th><th>Pareja</th><th>PJ</th><th>PG</th><th>Sets</th><th>Juegos</th></tr></thead>
                  <tbody>
                    {tabla.map((f) => (
                      <tr key={f.id} className={pasan.has(f.id) ? 'pasa' : ''}>
                        <td>{f.posicion}</td>
                        <td>{nombreP(f.id)}<br /><small>Nivel medio {formatoNivel(nivelDe(f.id) ?? 0)}</small></td>
                        <td>{f.pj}</td><td><strong>{f.pg}</strong></td><td>{f.setsF}-{f.setsC}</td><td>{f.juegosF}-{f.juegosC}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <small>Desempate: {CRITERIOS_DESEMPATE.map((c, i) => `${i + 1}. ${c}`).join(' · ')}.{clasifican > 0 && ' Los resaltados pasan al cuadro final.'}</small>
            </Tarjeta>
            {jornadas.map((j) => (
              <Tarjeta key={j} titulo={`${tablas.length > 1 ? `${nombreGrupo(gi)} · ` : ''}Jornada ${j + 1}`}>
                <div className="lista">
                  {partidos.filter((p) => p.ronda === j).map((p) => (
                    <div className="fila" key={p.id}>
                      <button className="fila-main" disabled={!onElegir || cerrada} onClick={() => onElegir?.(p)} aria-label={`${nombreP(p.a)} contra ${nombreP(p.b)}`}>
                        <span className="fila-texto"><strong>{nombreP(p.a)}</strong><small>vs {nombreP(p.b)}{textoProgramacion(programa.get(p.id)) ? ` · ${textoProgramacion(programa.get(p.id))}` : ''}</small></span>
                        <strong>{p.ganador ? textoSets(p.sets) : 'Añadir'}</strong>
                      </button>
                    </div>
                  ))}
                </div>
              </Tarjeta>
            ))}
          </div>
        )
      })}
    </>
  )
}

function CuadroFinal({ t, nombreAbr, nivelDe, onElegir, programa, puedeGestionar }: Omit<VistaProps, 'nombreP'> & { nivelDe: (id: string) => number | undefined; puedeGestionar: boolean }) {
  const clasifican = t.configAbierto?.clasifican ?? 0
  const pendientes = t.partidos.filter((p) => !p.ganador).length
  if (t.cuadroFinal?.length) {
    const campeon = campeonAbierto(t)
    return (
      <Tarjeta className="ancha">
        <small>{onElegir ? 'Toca un partido para meter el resultado: el ganador avanza solo.' : 'Solo el organizador anota resultados.'}</small>
        <CuadroSimetrico titulo={t.nombre} partidos={t.cuadroFinal} nombre={nombreAbr} nivel={nivelDe} semilla={(id) => t.semillasFinal?.[id]}
          programa={(id) => textoProgramacion(programa.get(id))} onElegir={onElegir} campeon={campeon} />
      </Tarjeta>
    )
  }
  if (clasifican === 0) return <Vacio>Este torneo es solo liguilla: no hay cuadro final.</Vacio>
  return (
    <Tarjeta titulo="Cuadro final">
      {pendientes > 0 ? (
        <small>Faltan {pendientes} {pendientes === 1 ? 'partido' : 'partidos'} de la liguilla. Cuando termine pasarán los mejores {clasifican} al cuadro.</small>
      ) : <small>La liguilla ha terminado. Pasan los mejores {clasifican}{opcionesGrupos(t.parejas.length).length > 1 && (t.grupos?.length ?? 1) > 1 ? ', cruzados entre grupos' : ''}.</small>}
      {puedeGestionar && liguillaCompleta(t.partidos) && <GenerarCuadro id={t.id} />}
    </Tarjeta>
  )
}

function GenerarCuadro({ id }: { id: string }) {
  const toast = useToast()
  return <button className="btn acento" onClick={() => { generarCuadroFinal(id); toast('Cuadro final generado') }}>Generar cuadro final</button>
}

/** Inscripción de los formatos con grupos: parejas, sueltos y emparejado equilibrado del organizador. */
export function InscritosGrupos({ t, puedeGestionar }: { t: Tournament; puedeGestionar: boolean }) {
  const { players } = useStore()
  const toast = useToast()
  const [sel, setSel] = useState<string | null>(null)
  const nombre = (id: string) => nombreAbreviado(players.find((p) => p.id === id))
  const nivel = (id: string) => players.find((p) => p.id === id)?.nivel ?? 0
  const elegir = (id: string) => {
    if (!puedeGestionar) return
    if (!sel) return setSel(id)
    if (sel !== id) intercambiarJugadoresTorneo(t.id, sel, id)
    setSel(null)
  }
  const hayAuto = t.parejas.some((p) => p.auto)
  const chip = (id: string, fijo: boolean) => (
    <button key={id} className={`btn peq ${sel === id ? '' : 'sec'}`} disabled={fijo || !puedeGestionar} onClick={() => elegir(id)}
      aria-pressed={sel === id} aria-label={`${fijo ? '' : 'Intercambiar '}${players.find((p) => p.id === id)?.nombre ?? id}`}>
      {nombre(id)} · {formatoNivel(nivel(id))}
    </button>
  )
  return (
    <>
      <Tarjeta titulo={`Parejas (${t.parejas.length}) y sueltos (${t.sueltos.length})`}>
        {t.parejas.length + t.sueltos.length === 0 && <Vacio>Nadie inscrito todavía.</Vacio>}
        <div className="lista">
          {t.parejas.map((p) => (
            <div className="fila" key={p.id}>
              <div className="fila-main">
                <span className="fila-texto">
                  {p.auto
                    ? <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{p.jugadores.map((j) => chip(j, false))}</span>
                    : <strong>{p.jugadores.map(nombre).join(' / ')}</strong>}
                  <small>Nivel medio {formatoNivel(p.nivel)}{p.auto ? ' · pareja equilibrada' : ''}</small>
                </span>
                {p.auto && puedeGestionar && <button className="btn peq sec" onClick={() => deshacerParejasTorneo(t.id, p.id)} aria-label="Deshacer pareja">Deshacer</button>}
              </div>
            </div>
          ))}
          {t.sueltos.map((s) => (
            <div className="fila" key={s}>
              <div className="fila-main"><span className="fila-texto"><strong>{players.find((p) => p.id === s)?.nombre}</strong><small>Suelto · nivel {formatoNivel(nivel(s))}</small></span>{puedeGestionar && chip(s, false)}{puedeGestionar && <button className="btn peq sec" onClick={() => quitarInscrito(t.id, s)} aria-label={`Quitar a ${players.find((p) => p.id === s)?.nombre}`}>Quitar</button>}</div>
            </div>
          ))}
        </div>
        {sel && <small>Elige al jugador con el que lo intercambias (o pulsa de nuevo para cancelar).</small>}
      </Tarjeta>
      {puedeGestionar && (
        <div className="fila-botones">
          <button className="btn sec" disabled={t.sueltos.length < 2} onClick={() => { formarParejasEquilibradasTorneo(t.id); toast('Parejas equilibradas formadas') }}>Formar parejas equilibradas</button>
          {hayAuto && <button className="btn sec" onClick={() => { deshacerParejasTorneo(t.id); setSel(null) }}>Deshacer parejas formadas</button>}
        </div>
      )}
      {t.sueltos.length % 2 === 1 && t.sueltos.length > 0 && <small role="status">Hay {t.sueltos.length} sueltos (número impar): uno quedará sin pareja.</small>}
      <small>Formar parejas equilibradas ordena a los sueltos por nivel y junta al más alto con el más bajo, el 2º con el penúltimo, etc. Pulsa a dos jugadores para intercambiarlos antes de empezar.</small>
    </>
  )
}
