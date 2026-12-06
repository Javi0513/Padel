import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { DirectoLayout } from '../components/DirectoLayout'
import { Cabecera, Hoja, Vacio } from '../components/Comunes'
import { HojaDetallePunto } from '../components/HojaDetallePunto'
import { CompartirDirecto } from '../components/CompartirDirecto'
import { Icono } from '../components/Icono'
import { Marcador } from '../components/Marcador'
import { SelectorTipo } from '../components/SelectorTipo'
import { Tarjeta } from '../components/Tarjeta'
import { ControlesGrabacion } from '../components/ControlesGrabacion'
import { datosMarcador, guardarArchivo, formatoTiempo, tamanoLegible } from '../lib/grabacion'
import { useGrabacion } from '../lib/useGrabacion'
import { useToast } from '../components/Toast'
import { esReal, type DetallePunto, type Lado } from '../data/types'
import { crearDirecto, deshacerPuntoDirecto, eliminarDirecto, finalizarDirecto, fijarTipoDirecto, sumarPuntoDirecto } from '../data/acciones'
import { CLUBES } from '../data/seed'
import { useStore } from '../data/store'
import { nombreAbreviado, nombrePareja, textoSets } from '../lib/formato'
import { detallesParaRed, enlaceDirecto } from '../lib/directoMensajes'
import { useEmision } from '../lib/directoP2P'
import { reproducir } from '../lib/puntuacion'
import { useYo } from '../hooks'

export function EmitirConfig() {
  const { players } = useStore()
  const yo = useYo()
  const nav = useNavigate()
  const [sel, setSel] = useState<string[]>([yo.id, players[1].id, players[2].id, players[3].id])
  const [oro, setOro] = useState(false)
  const [club, setClub] = useState(CLUBES[0].nombre)
  const unicos = new Set(sel).size === 4
  const etiquetas = ['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2']
  return (
    <>
      <Cabecera titulo="Emitir partido" atras="/directo" />
      <div className="pagina">
        <Tarjeta className="centrada form-emitir">
          {etiquetas.map((e, i) => (
            <label className="campo" key={e}><span>{e}</span>
              <select value={sel[i]} onChange={(ev) => setSel((s) => s.map((x, k) => (k === i ? ev.target.value : x)))}>
                {players.filter(esReal).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select></label>
          ))}
          <label className="campo"><span>Club</span><select value={club} onChange={(e) => setClub(e.target.value)}>{CLUBES.map((c) => <option key={c.nombre}>{c.nombre}</option>)}</select></label>
          <label className="fila-sep" style={{ cursor: 'pointer' }}>
            <span><strong>Punto de oro</strong><br /><small>A 40-40 el siguiente punto decide el juego</small></span>
            <input type="checkbox" checked={oro} onChange={(e) => setOro(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
          </label>
          {!unicos && <small role="alert" style={{ color: 'var(--peligro)' }}>Elige cuatro jugadores distintos.</small>}
          <button className="btn" disabled={!unicos} onClick={() => {
            const m = crearDirecto([sel[0], sel[1]], [sel[2], sel[3]], oro, club)
            nav(`/directo/${m.id}/emitir`, { replace: true })
          }}>Empezar partido</button>
        </Tarjeta>
      </div>
    </>
  )
}

export function EmitirPartido() {
  const { id } = useParams()
  const { matches, players } = useStore()
  const nav = useNavigate()
  const toast = useToast()
  const m = matches.find((x) => x.id === id)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [sonido, setSonido] = useState(false)
  const nA = m ? nombrePareja(m.parejaA, players) : ''
  const nB = m ? nombrePareja(m.parejaB, players) : ''
  const [detallado, setDetallado] = useState(false)
  const [pendiente, setPendiente] = useState<Lado | null>(null)
  const ids = m ? [...m.parejaA, ...m.parejaB] : []
  const puntos = m?.directo?.puntos ?? []
  const detalles = detallesParaRed(ids, m?.directo?.detalles, puntos.length)
  const em = useEmision({
    nombreA: nA || '-', nombreB: nB || '-', puntoOro: m?.directo?.puntoOro ?? false, puntos,
    ...(detalles ? { jugadores: ids.map((i) => nombreAbreviado(players.find((p) => p.id === i))), detalles } : {}),
  })

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = em.stream
  }, [em.stream, em.fase])

  const estadoMarcador = m?.directo ? reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos) : null
  const [preguntarGrabacion, setPreguntarGrabacion] = useState(false)
  const g = useGrabacion({
    origen: em.stream,
    video: videoRef,
    marcador: estadoMarcador ? datosMarcador(estadoMarcador, nA, nB) : null,
  })

  if (!m || !m.directo) return <><Cabecera titulo="Emitir" atras="/directo" /><Vacio>No se encuentra el partido.</Vacio></>
  const estado = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
  const activo = m.estado === 'en_directo'
  const emitiendo = em.fase === 'emitiendo'
  const conVideo = em.stream !== null
  const terminar = () => {
    em.parar()
    finalizarDirecto(m.id)
    toast(estado.ganador ? (m.tipo === 'amistoso' ? 'Amistoso guardado (el nivel no cambia)' : 'Partido guardado y niveles actualizados') : 'Partido cerrado')
    nav(`/partido/${m.id}`, { replace: true })
  }
  /** Con grabación en marcha o sin guardar: se para, se guarda si el usuario quiere y se termina el partido. */
  const terminarConGrabacion = async (guardar: boolean) => {
    const r = g.estado !== 'inactivo' ? await g.parar() : g.terminada
    if (guardar && r) await guardarArchivo(r.blob, r.nombre).catch(() => undefined)
    setPreguntarGrabacion(false)
    terminar()
  }

  return (
    <>
      <Cabecera titulo="Marcador" atras="/directo" accion={activo ? <span className="en-vivo">{emitiendo ? 'EMITIENDO' : 'EN VIVO'}</span> : undefined} />
      <DirectoLayout
        video={conVideo ? (
          <div className="video-caja">
            <video ref={videoRef} autoPlay playsInline muted aria-label="Vista previa de la cámara" />
            <Marcador estado={estado} nombreA={nA} nombreB={nB} overlay />
          </div>
        ) : undefined}
      >
        {!conVideo && <Marcador estado={estado} nombreA={nA} nombreB={nB} />}

        {activo ? (
          <>
            <div className="botones-punto">
              <button className="btn btn-punto" disabled={!!estado.ganador} onClick={() => (detallado ? setPendiente('A') : sumarPuntoDirecto(m.id, 'A'))}>+ Punto<small className="dark-text">{nA}</small></button>
              <button className="btn btn-punto acento" disabled={!!estado.ganador} onClick={() => (detallado ? setPendiente('B') : sumarPuntoDirecto(m.id, 'B'))}>+ Punto<small style={{ color: 'inherit' }}>{nB}</small></button>
            </div>
            <label className="fila-sep" style={{ cursor: 'pointer', minHeight: 44 }}>
              <span><strong>Modo detallado</strong><br /><small>Al sumar un punto, anota quién y con qué golpe</small></span>
              <input type="checkbox" role="switch" aria-label="Modo detallado" checked={detallado} onChange={(e) => setDetallado(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
            </label>
            <div className="fila-botones">
              <button className="btn sec" disabled={m.directo.puntos.length === 0} onClick={() => deshacerPuntoDirecto(m.id)}><Icono n="undo" size={18} /> Deshacer</button>
            </div>

            {emitiendo ? (
              <>
                <CompartirDirecto enlace={enlaceDirecto(location.origin, location.pathname, em.id)} espectadores={em.espectadores} />
                {em.error && <p role="alert" className="aviso error">{em.error}</p>}
                <button className="btn sec" onClick={em.parar}><Icono n="sincamara" size={18} /> Dejar de emitir</button>
              </>
            ) : (
              <Tarjeta titulo="Emitir en directo">
                <small>Tus amigos verán el vídeo de tu cámara trasera y el marcador desde el enlace que te daremos.</small>
                <label className="fila-sep" style={{ cursor: 'pointer' }}>
                  <span><strong>Con sonido</strong><br /><small>Envía también el micrófono</small></span>
                  <input type="checkbox" role="switch" checked={sonido} onChange={(e) => setSonido(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
                </label>
                <button className="btn grande" disabled={em.fase === 'pidiendo'} onClick={() => void em.empezar(sonido)}>
                  {em.fase === 'pidiendo' ? 'Conectando…' : 'Empezar a emitir'}
                </button>
                {em.error && <p role="alert" className="aviso error">{em.error}</p>}
                <small className="nota-directo">Directo entre móviles: funciona mejor con buena conexión y pocos espectadores (hasta ~5)</small>
              </Tarjeta>
            )}

            {estado.ganador && <p><strong>¡Partido terminado! Ganan {estado.ganador === 'A' ? nA : nB}.</strong></p>}
            <SelectorTipo valor={m.tipo ?? 'competitivo'} onChange={(t) => fijarTipoDirecto(m.id, t)} />
            {conVideo && <ControlesGrabacion g={g} />}
            <button className="btn" onClick={() => {
              if (g.estado !== 'inactivo' || g.terminada) setPreguntarGrabacion(true)
              else terminar()
            }}>{estado.ganador ? 'Terminar y guardar' : 'Terminar partido'}</button>
            {m.directo.puntos.length === 0 && <button className="btn peligro" onClick={() => { em.parar(); eliminarDirecto(m.id); nav('/directo') }}>Cancelar partido</button>}
          </>
        ) : (
          <Tarjeta><strong>Partido guardado: {textoSets(m.sets)}</strong><Link className="btn sec" to={`/partido/${m.id}`}>Ver resumen</Link></Tarjeta>
        )}
        {preguntarGrabacion && (
          <Hoja titulo="Guardar la grabación" onCerrar={() => setPreguntarGrabacion(false)}>
            <p>Has grabado el partido{g.terminada ? ` (${formatoTiempo(g.terminada.duracionMs)}, ${tamanoLegible(g.terminada.blob.size)})` : ` (${formatoTiempo(g.duracionMs)})`}. Si sales sin guardarla, se perderá.</p>
            <button className="btn" disabled={g.ocupado} onClick={() => void terminarConGrabacion(true)}>Guardar vídeo y terminar</button>
            <button className="btn peligro" onClick={() => void terminarConGrabacion(false)}>Terminar sin guardar</button>
            <button className="btn sec" onClick={() => setPreguntarGrabacion(false)}>Seguir con el partido</button>
          </Hoja>
        )}
        {pendiente && (
          <HojaDetallePunto
            lado={pendiente}
            nombrePareja={pendiente === 'A' ? nA : nB}
            ganan={(pendiente === 'A' ? m.parejaA : m.parejaB).map((i) => players.find((p) => p.id === i)!)}
            pierden={(pendiente === 'A' ? m.parejaB : m.parejaA).map((i) => players.find((p) => p.id === i)!)}
            onCerrar={() => setPendiente(null)}
            onElegir={(d: DetallePunto | null) => { sumarPuntoDirecto(m.id, pendiente, d); setPendiente(null) }}
          />
        )}
      </DirectoLayout>
    </>
  )
}
