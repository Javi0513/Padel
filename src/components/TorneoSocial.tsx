import { useState } from 'react'
import { Hoja, HojaConfirmar } from './Comunes'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'
import { registrarResultadoSocial, siguienteRondaSocial, terminarSocial } from '../data/acciones'
import type { PartidoSocial, RondaSocial, Tournament } from '../data/types'
import { claveSocial, textoProgramacion, type Programacion } from '../lib/horarios'
import { clasificacionSocial, esFormatoSocial, podio, rondaCompleta } from '../lib/formatosSociales'

interface Props {
  t: Tournament
  /** Nombre legible de un participante (jugador, o pareja en rey) */
  nombre: (id: string) => string
  /** Con servidor, solo el organizador anota resultados y avanza rondas (por defecto, sí) */
  puedeGestionar?: boolean
  /** Torneos con categorías: pista y hora de cada partido en las pistas compartidas */
  programa?: Map<string, Programacion>
}

const nombres = (ids: string[], nombre: (id: string) => string) => ids.map(nombre).join(' / ')

/** Vista de un torneo social en curso o terminado: ronda actual por pista, clasificación en vivo y podio. */
export function TorneoSocial({ t, nombre, puedeGestionar = true, programa }: Props) {
  const toast = useToast()
  const [editando, setEditando] = useState<{ ronda: number; partido: PartidoSocial } | null>(null)
  const [confirmarFin, setConfirmarFin] = useState(false)
  if (!esFormatoSocial(t.formato) || !t.configSocial) return null
  const config = t.configSocial
  const rondas = t.rondasSociales ?? []
  const actual = rondas[rondas.length - 1] as RondaSocial | undefined
  const participantes = t.participantesSociales ?? []
  const tabla = clasificacionSocial(t.formato, participantes, rondas)
  const finalizado = t.estado === 'finalizado'
  const completa = !!actual && rondaCompleta(actual)
  const ultimaRonda = rondas.length >= config.rondas
  const etiquetaPuntos = t.formato === 'rey' ? 'Pts' : 'Pts'
  // En un torneo con categorías las rondas comparten las pistas del torneo: se muestra su pista y hora asignadas
  const lugar = (ronda: number, pista: number) => textoProgramacion(programa?.get(claveSocial(t.id, ronda, pista))) ?? `Pista ${pista}`

  return (
    <>
      {finalizado && <Podio ids={podio(tabla).map((f) => f.id)} puntos={podio(tabla).map((f) => f.puntos)} nombre={nombre} />}

      {actual && (
        <Tarjeta titulo={finalizado ? `Última ronda (${actual.numero} de ${config.rondas})` : `Ronda ${actual.numero} de ${config.rondas}`}>
          {!finalizado && (puedeGestionar
            ? <small>Pulsa un partido para introducir el resultado (a {config.puntos} puntos).</small>
            : <small>Solo el organizador puede anotar resultados.</small>)}
          <div className="lista">
            {actual.partidos.map((p) => (
              <button key={p.pista} className="pista-partido" disabled={finalizado || !puedeGestionar} onClick={() => setEditando({ ronda: actual.numero, partido: p })}
                aria-label={`${lugar(actual.numero, p.pista)}: ${nombres(p.a, nombre)} contra ${nombres(p.b, nombre)}`}>
                <span className="pista-num">{lugar(actual.numero, p.pista)}</span>
                <span className={`pista-lado${p.pa !== null && p.pb !== null && p.pa > p.pb ? ' gana' : ''}`}><span>{nombres(p.a, nombre)}</span><em>{p.pa ?? '–'}</em></span>
                <span className={`pista-lado${p.pa !== null && p.pb !== null && p.pb > p.pa ? ' gana' : ''}`}><span>{nombres(p.b, nombre)}</span><em>{p.pb ?? '–'}</em></span>
              </button>
            ))}
          </div>
          {actual.descansan.length > 0 && <p className="descansan"><strong>Descansan:</strong> {nombres(actual.descansan, nombre)}</p>}
          {!finalizado && puedeGestionar && (
            <div className="fila-botones">
              {ultimaRonda ? (
                <button className="btn acento" disabled={!completa} onClick={() => { terminarSocial(t.id); toast('Torneo terminado') }}>Terminar torneo</button>
              ) : (
                <>
                  <button className="btn" disabled={!completa} onClick={() => { siguienteRondaSocial(t.id); toast('Nueva ronda generada') }}>Siguiente ronda</button>
                  <button className="btn sec" onClick={() => setConfirmarFin(true)}>Terminar ya</button>
                </>
              )}
            </div>
          )}
          {!finalizado && puedeGestionar && !completa && <small>Faltan resultados para pasar a la siguiente ronda.</small>}
        </Tarjeta>
      )}

      <Tarjeta titulo="Clasificación en vivo">
        <div className="scroll-x">
          <table className="tabla" aria-label="Clasificación en vivo">
            <thead><tr><th>#</th><th>{t.formato === 'rey' ? 'Pareja' : 'Jugador'}</th><th>{etiquetaPuntos}</th><th>PJ</th><th>Dif</th></tr></thead>
            <tbody>
              {tabla.map((f) => (
                <tr key={f.id}><td>{f.posicion}</td><td>{nombre(f.id)}</td><td><strong>{f.puntos}</strong></td><td>{f.pj}</td><td>{f.diferencia > 0 ? `+${f.diferencia}` : f.diferencia}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {t.formato === 'rey' && <small>Cada equipo suma según la pista (la 1 vale más) y 2 puntos extra por ganar.</small>}
      </Tarjeta>

      {rondas.length > 1 && (
        <Tarjeta titulo="Rondas anteriores">
          {[...rondas].slice(0, -1).reverse().map((r) => (
            <details key={r.numero}>
              <summary>Ronda {r.numero}</summary>
              <div className="lista">
                {r.partidos.map((p) => (
                  <div className="fila" key={p.pista}><div className="fila-main"><span className="fila-texto"><strong>{lugar(r.numero, p.pista)}: {nombres(p.a, nombre)}</strong><small>{p.pa ?? '–'} – {p.pb ?? '–'} · {nombres(p.b, nombre)}</small></span></div></div>
                ))}
              </div>
              {r.descansan.length > 0 && <small>Descansan: {nombres(r.descansan, nombre)}</small>}
            </details>
          ))}
        </Tarjeta>
      )}

      {editando && (
        <ResultadoSocial
          partido={editando.partido}
          puntos={config.puntos}
          nombreA={nombres(editando.partido.a, nombre)}
          nombreB={nombres(editando.partido.b, nombre)}
          onGuardar={(pa, pb) => {
            const error = registrarResultadoSocial(t.id, editando.ronda, editando.partido.pista, pa, pb)
            if (!error) { setEditando(null); toast('Resultado guardado') }
            return error
          }}
          onCerrar={() => setEditando(null)}
        />
      )}
      {confirmarFin && (
        <HojaConfirmar titulo="Terminar torneo" confirmar="Terminar" texto="Se cerrará el torneo con la clasificación actual. Los partidos sin resultado no puntúan."
          onConfirmar={() => { terminarSocial(t.id); setConfirmarFin(false); toast('Torneo terminado') }} onCerrar={() => setConfirmarFin(false)} />
      )}
    </>
  )
}

function ResultadoSocial({ partido, puntos, nombreA, nombreB, onGuardar, onCerrar }: {
  partido: PartidoSocial; puntos: number; nombreA: string; nombreB: string; onGuardar: (pa: number, pb: number) => string | null; onCerrar: () => void
}) {
  const [a, setA] = useState(partido.pa === null ? '' : String(partido.pa))
  const [b, setB] = useState(partido.pb === null ? '' : String(partido.pb))
  const [error, setError] = useState('')
  const limpio = (v: string) => v.replace(/\D/g, '').slice(0, 2)
  // al escribir un lado se propone el otro hasta sumar los puntos del partido
  const cambiar = (lado: 'a' | 'b', v: string) => {
    const x = limpio(v)
    const otro = x === '' ? '' : String(Math.max(0, puntos - Number(x)))
    if (lado === 'a') { setA(x); setB(otro) } else { setB(x); setA(otro) }
  }
  return (
    <Hoja titulo={`Pista ${partido.pista}`} onCerrar={onCerrar}>
      <div className="dos">
        <label className="campo"><span>{nombreA}</span><input inputMode="numeric" value={a} onChange={(e) => cambiar('a', e.target.value)} aria-label={`Puntos de ${nombreA}`} /></label>
        <label className="campo"><span>{nombreB}</span><input inputMode="numeric" value={b} onChange={(e) => cambiar('b', e.target.value)} aria-label={`Puntos de ${nombreB}`} /></label>
      </div>
      <small>Partido a {puntos} puntos: al escribir un resultado se rellena el otro; puedes corregirlo.</small>
      {error && <p role="alert" className="aviso error">{error}</p>}
      <button className="btn" onClick={() => {
        if (a === '' || b === '') return setError('Introduce los puntos de los dos equipos.')
        setError(onGuardar(Number(a), Number(b)) ?? '')
      }}>Guardar resultado</button>
    </Hoja>
  )
}

function Podio({ ids, puntos, nombre }: { ids: string[]; puntos: number[]; nombre: (id: string) => string }) {
  const medallas = ['1º', '2º', '3º']
  return (
    <Tarjeta titulo="Podio" className="podio-tarjeta">
      <ol className="podio" aria-label="Podio">
        {ids.map((id, i) => (
          <li key={id} className={`podio-${i + 1}`}><span className="podio-pos">{medallas[i]}</span><strong>{nombre(id)}</strong><small>{puntos[i]} puntos</small></li>
        ))}
      </ol>
    </Tarjeta>
  )
}
