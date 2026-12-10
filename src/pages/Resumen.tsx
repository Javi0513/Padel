import { useState } from 'react'
import { NombreClub } from '../components/NombreClub'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Cabecera, HojaConfirmar, Vacio } from '../components/Comunes'
import { CompartirHistoria } from '../components/CompartirHistoria'
import { AccionesResultado, ChipEstado } from '../components/Confirmacion'
import { EtiquetaTipo } from '../components/SelectorTipo'
import { Tarjeta } from '../components/Tarjeta'
import { TarjetaCompartir } from '../components/TarjetaCompartir'
import { useToast } from '../components/Toast'
import { votarMvp } from '../data/acciones'
import { useStore } from '../data/store'
import type { Match, Player } from '../data/types'
import { useEliminar, useYo } from '../hooks'
import { estadoDe, esRival, registro, textoPlazo } from '../lib/confirmacion'
import { mvpDe } from '../lib/estadisticas'
import { fechaLarga, nombreAbreviado } from '../lib/formato'
import { distribucionGolpes, ETIQUETA_GOLPE, golpesDePartido, tieneDetalle } from '../lib/golpes'
import { datosHistoriaPartido } from '../lib/historia'
import { formatoNivel } from '../lib/nivel'

/** Pantalla /partido/:id: resumen del partido, cambio de nivel, votación MVP, golpes y tarjeta para compartir. */
export function Resumen() {
  const { id } = useParams()
  const { matches, players } = useStore()
  const m = matches.find((x) => x.id === id)
  if (!m) return <><Cabecera titulo="Resumen" atras /><div className="pagina"><Vacio>No se encuentra el partido. Si lo eliminaste, puedes restaurarlo desde la papelera del Perfil.</Vacio></div></>
  if (m.estado !== 'finalizado') return <><Cabecera titulo="Resumen" atras /><div className="pagina"><Vacio>El partido aún no ha terminado.</Vacio></div></>
  return <ResumenPartido m={m} players={players} />
}

function ResumenPartido({ m, players }: { m: Match; players: Player[] }) {
  const yo = useYo()
  const nav = useNavigate()
  const toast = useToast()
  const eliminar = useEliminar()
  const [confirmar, setConfirmar] = useState(false)
  const get = (id: string) => players.find((p) => p.id === id)
  const ids = [...m.parejaA, ...m.parejaB]
  const jugadores = ids.map(get).filter((p): p is Player => !!p)
  const nom = (id: string) => nombreAbreviado(get(id))
  const mvp = mvpDe(m)
  const miVoto = m.votosMvp?.[yo.id]
  const participo = ids.includes(yo.id)
  const detalle = tieneDetalle(m)
  const golpes = detalle ? golpesDePartido(m) : null
  const dist = detalle ? distribucionGolpes(m) : []
  const maxBarra = Math.max(1, ...dist.map((d) => d.ganadores + d.errores))
  const nombreA = m.parejaA.map(nom).join(' / ')
  const nombreB = m.parejaB.map(nom).join(' / ')
  const estado = estadoDe(m)
  const nombreRegistrador = m.registradoPor ? nom(m.registradoPor) : ''
  const cambios = m.cambioNivel ? ids.filter((i) => m.cambioNivel![i] !== undefined) : []

  return (
    <>
      <Cabecera titulo="Resumen" atras />
      <div className="pagina detalle">
        <Tarjeta>
          <div className="fila-sep">
            <small>{fechaLarga(m.fecha)}{m.club ? <> · <NombreClub o={m} /></> : ''}</small>
            <span className="fila-botones" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <EtiquetaTipo tipo={m.tipo} />
              <ChipEstado m={m} />
              {m.duracionMin && <span className="etiqueta">{m.duracionMin} min</span>}
            </span>
          </div>
          {[{ lado: 'A', nombres: nombreA, sets: m.sets.map((s) => s[0]), otro: m.sets.map((s) => s[1]) }, { lado: 'B', nombres: nombreB, sets: m.sets.map((s) => s[1]), otro: m.sets.map((s) => s[0]) }].map((f) => (
            <div key={f.lado} className={`resumen-fila${m.ganador === f.lado ? ' gana' : ''}`}>
              <span className="resumen-nombres">{f.nombres}{m.ganador === f.lado && <small> · Ganan</small>}</span>
              <span className="resumen-sets" aria-label={`Sets de ${f.nombres}`}>
                {f.sets.map((n, i) => <b key={i} className={n > f.otro[i] ? 'g' : ''}>{n}</b>)}
              </span>
            </div>
          ))}
        </Tarjeta>

        <CompartirHistoria datos={datosHistoriaPartido(m, players, yo.id, fechaLarga(m.fecha))} className="btn" />

        {estado === 'pendiente' && (
          <Tarjeta className="confirmacion" titulo="Pendiente de confirmar">
            <div className="card-estado-resultado">
              {esRival(m, yo.id) ? (
                <small>{nombreRegistrador} registró este resultado. Si es correcto, confírmalo; si no, díselo con «No es correcto». Si nadie responde, se confirma solo en {textoPlazo(m)}.</small>
              ) : registro(m, yo.id) ? (
                <small>Tu nivel cambiará cuando la otra pareja confirme el resultado. Si nadie responde, se confirma solo en {textoPlazo(m)}.</small>
              ) : (
                <small>El nivel de los cuatro cambiará cuando la pareja rival de quien lo registró confirme el resultado (o en {textoPlazo(m)}).</small>
              )}
              <AccionesResultado m={m} registrador="siempre" />
            </div>
          </Tarjeta>
        )}
        {estado === 'disputado' && (
          <Tarjeta className="confirmacion" titulo="Resultado en disputa">
            <div className="card-estado-resultado">
              <p className="aviso-disputa" role="status">
                {nom(m.disputadoPor ?? '')} dice que el resultado no es correcto{m.disputaMotivo ? `: «${m.disputaMotivo}».` : '.'} El nivel no cambia hasta que se aclare.
              </p>
              {registro(m, yo.id) ? <AccionesResultado m={m} registrador="siempre" /> : <small>{nombreRegistrador} puede corregirlo o anularlo.</small>}
              {esRival(m, yo.id) && !registro(m, yo.id) && <small>Si te equivocaste al disputarlo, también puedes confirmarlo.</small>}
            </div>
          </Tarjeta>
        )}
        {estado === 'anulado' && (
          <Tarjeta titulo="Partido anulado"><small>Este resultado se anuló: no cuenta para el nivel ni las estadísticas.</small></Tarjeta>
        )}

        <Tarjeta titulo="MVP del partido">
          {mvp && <div className="fila-sep"><span className="insignia-mvp" aria-label="MVP">MVP</span><strong>{nom(mvp)}</strong></div>}
          <small>{miVoto ? 'Tu voto está guardado; puedes cambiarlo.' : 'Elige al mejor jugador del partido (un voto por persona).'}</small>
          <div className="dos">
            {jugadores.map((p) => (
              <button key={p.id} className={`opcion-grande jugador${miVoto === p.id ? ' sel' : ''}`} aria-pressed={miVoto === p.id}
                onClick={() => { votarMvp(m.id, p.id); toast(`Has votado a ${nombreAbreviado(p)}`) }}>
                <Avatar avatar={p.avatar} size={28} /> <span>{nombreAbreviado(p)}</span>
              </button>
            ))}
          </div>
        </Tarjeta>

        {cambios.length > 0 && (
          <Tarjeta titulo="Cambio de nivel">
            <div className="lista">
              {cambios.map((i) => {
                const c = m.cambioNivel![i]
                const p = get(i)
                return (
                  <div key={i} className="fila-sep fila">
                    <span>{nom(i)}{p && <small> · nivel {formatoNivel(p.nivel)}</small>}</span>
                    <strong className={c >= 0 ? 'sube' : 'baja'}>{c >= 0 ? '+' : '−'}{Math.abs(c).toFixed(2)}</strong>
                  </div>
                )
              })}
            </div>
          </Tarjeta>
        )}

        {m.tipo === 'amistoso' && (
          <Tarjeta titulo="Partido amistoso">
            <small>Los partidos amistosos no cambian el nivel ni la fiabilidad de los jugadores y no necesitan confirmación.</small>
          </Tarjeta>
        )}

        {golpes && (
          <>
            <Tarjeta titulo="Golpes por jugador">
              <div className="tabla-golpes" role="table" aria-label="Golpes por jugador">
                <div className="cab" role="row"><span role="columnheader">Jugador</span><span role="columnheader">Gan.</span><span role="columnheader">Err.</span><span role="columnheader">% pareja</span><span role="columnheader">Estrella</span></div>
                {ids.map((i) => (
                  <div key={i} role="row">
                    <span role="cell" className="nom">{nom(i)}</span>
                    <span role="cell">{golpes[i].ganadores}</span>
                    <span role="cell">{golpes[i].errores}</span>
                    <span role="cell">{Math.round(golpes[i].pctGanadores * 100)} %</span>
                    <span role="cell">{golpes[i].golpeEstrella ? ETIQUETA_GOLPE[golpes[i].golpeEstrella!] : '—'}</span>
                  </div>
                ))}
              </div>
              <small>«% pareja»: puntos de su pareja que vinieron de sus golpes ganadores.</small>
            </Tarjeta>
            <Tarjeta titulo="Golpes del partido">
              <div className="barras-golpes" role="img" aria-label="Gráfico de barras de golpes: ganadores y errores por tipo de golpe">
                {dist.map((d) => (
                  <div key={d.golpe} className="barra-fila">
                    <span>{ETIQUETA_GOLPE[d.golpe]}</span>
                    <div className="barra-pista">
                      <i className="gan" style={{ width: `${(d.ganadores / maxBarra) * 100}%` }} />
                      <i className="err" style={{ width: `${(d.errores / maxBarra) * 100}%` }} />
                    </div>
                    <b>{d.ganadores + d.errores}</b>
                  </div>
                ))}
              </div>
              <div className="leyenda"><span><i className="gan" /> Ganadores</span><span><i className="err" /> Errores</span></div>
            </Tarjeta>
          </>
        )}

        <TarjetaCompartir
          datos={{
            parejaA: [nom(m.parejaA[0]), nom(m.parejaA[1])],
            parejaB: [nom(m.parejaB[0]), nom(m.parejaB[1])],
            sets: m.sets,
            ganador: m.ganador,
            mvp: mvp ? nom(mvp) : null,
            fecha: fechaLarga(m.fecha),
            club: m.club,
            duracionMin: m.duracionMin,
          }}
        />

        {participo && <button className="btn peligro" onClick={() => setConfirmar(true)}>Eliminar partido</button>}
        <Link className="btn sec" to="/perfil">Ir a mi perfil</Link>
      </div>
      {confirmar && (
        <HojaConfirmar
          titulo="Eliminar partido"
          texto="Se quitará de tu historial y de las estadísticas y irá a la papelera 24 h. Los niveles no se recalculan: se quedan como están."
          onConfirmar={() => { eliminar('partido', m.id, 'Partido'); nav('/perfil', { replace: true }) }}
          onCerrar={() => setConfirmar(false)}
        />
      )}
    </>
  )
}
