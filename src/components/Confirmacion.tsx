import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EntradaSets } from './EntradaSets'
import { Hoja } from './Comunes'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'
import { anularPartido, confirmarPartido, corregirPartido, disputarPartido } from '../data/acciones'
import { useStore } from '../data/store'
import type { Match, Player } from '../data/types'
import { useYo } from '../hooks'
import {
  ETIQUETA_ESTADO, MAX_MOTIVO, esperandoRespuesta, estadoDe, porConfirmar, puedeAnular, puedeConfirmar, puedeCorregir, puedeDisputar, textoPlazo,
} from '../lib/confirmacion'
import { fechaCorta, nombreAbreviado, nombrePareja, textoSets } from '../lib/formato'

/** Chip del estado de confirmación. En los amistosos confirmados no se muestra (ya llevan la etiqueta «Amistoso»). */
export function ChipEstado({ m, siempre = false }: { m: Match; siempre?: boolean }) {
  const e = estadoDe(m)
  if (e === 'confirmado' && !siempre && m.tipo === 'amistoso') return null
  return <span className={`etiqueta estado-${e}`} data-estado={e}>{ETIQUETA_ESTADO[e]}</span>
}

/** Resultado desde el punto de vista de `id`: «6-3  6-4» y si gana o pierde su pareja. */
function resultadoPara(m: Match, id: string) {
  const enA = m.parejaA.includes(id)
  const sets = m.sets.map(([a, b]) => (enA ? [a, b] : [b, a]) as [number, number])
  return { texto: textoSets(sets), gana: m.ganador === (enA ? 'A' : 'B') }
}

function HojaDisputa({ m, onCerrar }: { m: Match; onCerrar: () => void }) {
  const toast = useToast()
  const [motivo, setMotivo] = useState('')
  const enviar = () => {
    if (disputarPartido(m.id, motivo)) toast('Resultado en disputa: el nivel no cambia hasta que se aclare')
    onCerrar()
  }
  return (
    <Hoja titulo="No es correcto" onCerrar={onCerrar}>
      <p>El resultado quedará «En disputa» y no cambiará el nivel de nadie. Quien lo registró podrá corregirlo o anularlo.</p>
      <div className="campo">
        <label htmlFor="motivo-disputa"><span>Motivo (opcional)</span></label>
        <textarea id="motivo-disputa" rows={3} maxLength={MAX_MOTIVO} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Por ejemplo: el segundo set fue 6-4 para nosotros" />
        <small className="contador-motivo">{motivo.length}/{MAX_MOTIVO}</small>
      </div>
      <div className="fila-botones">
        <button className="btn peligro" onClick={enviar}>Disputar resultado</button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}

function HojaCorregir({ m, players, onCerrar }: { m: Match; players: Player[]; onCerrar: () => void }) {
  const toast = useToast()
  return (
    <Hoja titulo="Corregir resultado" onCerrar={onCerrar}>
      <p>Al corregirlo, la otra pareja tendrá que confirmarlo de nuevo.</p>
      <EntradaSets
        nombreA={nombrePareja(m.parejaA, players)} nombreB={nombrePareja(m.parejaB, players)} inicial={m.sets} etiqueta="Guardar y volver a enviar"
        onGuardar={(sets) => { if (corregirPartido(m.id, sets)) toast('Resultado corregido: pendiente de confirmar'); onCerrar() }}
      />
    </Hoja>
  )
}

type Hojas = 'disputa' | 'corregir' | 'anular' | null

/**
 * Botones de un resultado según quién mira: la pareja rival ve «Confirmar» y «No es correcto»;
 * quien lo registró ve «Corregir resultado» y «Anular» (si está en disputa, o siempre con `registrador`).
 */
export function AccionesResultado({ m, registrador = 'disputa' }: { m: Match; registrador?: 'disputa' | 'siempre' | 'nunca' }) {
  const yo = useYo()
  const { players } = useStore()
  const toast = useToast()
  const [hoja, setHoja] = useState<Hojas>(null)
  const e = estadoDe(m)
  const rival = puedeConfirmar(m, yo.id)
  const mio = (e === 'disputado' && registrador !== 'nunca') || (registrador === 'siempre' && (puedeCorregir(m, yo.id) || puedeAnular(m, yo.id)))
  const cerrar = () => setHoja(null)
  return (
    <>
      {rival && (
        <div className="dos">
          <button className="btn" onClick={() => { if (confirmarPartido(m.id)) toast('Resultado confirmado: se actualiza el nivel de los cuatro') }}>Confirmar</button>
          {puedeDisputar(m, yo.id) && <button className="btn sec" onClick={() => setHoja('disputa')}>No es correcto</button>}
        </div>
      )}
      {mio && puedeCorregir(m, yo.id) && (
        <div className="dos">
          <button className="btn" onClick={() => setHoja('corregir')}>Corregir resultado</button>
          <button className="btn sec" onClick={() => setHoja('anular')}>Anular</button>
        </div>
      )}
      {hoja === 'disputa' && <HojaDisputa m={m} onCerrar={cerrar} />}
      {hoja === 'corregir' && <HojaCorregir m={m} players={players} onCerrar={cerrar} />}
      {hoja === 'anular' && (
        <Hoja titulo="Anular partido" onCerrar={cerrar}>
          <p>El partido quedará anulado: no cuenta para el nivel ni las estadísticas.</p>
          <div className="fila-botones">
            <button className="btn peligro" onClick={() => { if (anularPartido(m.id)) toast('Partido anulado'); cerrar() }}>Anular partido</button>
            <button className="btn sec" onClick={cerrar}>Cancelar</button>
          </div>
        </Hoja>
      )}
    </>
  )
}

/** Tarjetas de Inicio: «Pendientes de confirmar» (te toca) y «Esperando confirmación» (los que registraste tú). */
export function TarjetasConfirmacion() {
  const { matches, players } = useStore()
  const yo = useYo()
  const toConfirm = porConfirmar(matches, yo.id)
  const esperando = esperandoRespuesta(matches, yo.id)
  const get = (id?: string) => players.find((p) => p.id === id)
  if (!toConfirm.length && !esperando.length) return null
  return (
    <>
      {toConfirm.length > 0 && (
        <Tarjeta className="confirmacion" tour="inicio-confirmar" titulo={`Pendientes de confirmar (${toConfirm.length})`}>
          <small>Otros jugadores han registrado estos resultados contra ti. Tu nivel solo cambia cuando los confirmas.</small>
          <div className="lista-confirmar">
            {toConfirm.map((m) => {
              const r = resultadoPara(m, yo.id)
              return (
                <div key={m.id} className="item-confirmar" data-partido={m.id}>
                  <Link to={`/partido/${m.id}`} className="item-confirmar-cab">
                    <span className="fila-texto">
                      <strong>{r.gana ? 'Ganáis' : 'Perdéis'} {r.texto}</strong>
                      <small>con {nombrePareja(m.parejaA.includes(yo.id) ? m.parejaA.filter((i) => i !== yo.id) : m.parejaB.filter((i) => i !== yo.id), players)} · vs {nombrePareja(m.parejaA.includes(yo.id) ? m.parejaB : m.parejaA, players)}</small>
                    </span>
                    <ChipEstado m={m} />
                  </Link>
                  <small>{fechaCorta(m.fecha)} · lo registró {nombreAbreviado(get(m.registradoPor))}; si nadie responde, se confirma solo en {textoPlazo(m)}.</small>
                  <AccionesResultado m={m} />
                </div>
              )
            })}
          </div>
        </Tarjeta>
      )}
      {esperando.length > 0 && (
        <Tarjeta className="confirmacion" tour={toConfirm.length ? undefined : 'inicio-confirmar'} titulo="Esperando confirmación">
          <div className="lista-confirmar">
            {esperando.map((m) => {
              const r = resultadoPara(m, yo.id)
              const rivales = m.parejaA.includes(yo.id) ? m.parejaB : m.parejaA
              const disputado = estadoDe(m) === 'disputado'
              return (
                <div key={m.id} className={`item-confirmar${disputado ? ' disputado' : ''}`} data-partido={m.id}>
                  <Link to={`/partido/${m.id}`} className="item-confirmar-cab">
                    <span className="fila-texto">
                      <strong>{r.gana ? 'Ganasteis' : 'Perdisteis'} {r.texto}</strong>
                      <small>vs {nombrePareja(rivales, players)}</small>
                    </span>
                    <ChipEstado m={m} />
                  </Link>
                  {disputado ? (
                    <p className="aviso-disputa" role="status">
                      {nombreAbreviado(get(m.disputadoPor))} dice que el resultado no es correcto{m.disputaMotivo ? `: «${m.disputaMotivo}».` : '.'} El nivel no cambia hasta que lo corrijas o lo anules.
                    </p>
                  ) : (
                    <small>Esperando a {nombrePareja(rivales, players)}; tu nivel cambiará cuando la otra pareja confirme el resultado. Si nadie responde, se confirma solo en {textoPlazo(m)}.</small>
                  )}
                  {disputado && <AccionesResultado m={m} />}
                </div>
              )
            })}
          </div>
        </Tarjeta>
      )}
    </>
  )
}
