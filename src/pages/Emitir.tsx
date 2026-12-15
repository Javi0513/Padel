import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BarraEmision, Interruptor, PantallaEmision } from '../components/ControlesEmision'
import { Cabecera, Hoja, Vacio } from '../components/Comunes'
import { HojaDetallePunto } from '../components/HojaDetallePunto'
import { CompartirDirecto } from '../components/CompartirDirecto'
import { Icono } from '../components/Icono'
import { Marcador } from '../components/Marcador'
import { SelectorTipo } from '../components/SelectorTipo'
import { Tarjeta } from '../components/Tarjeta'
import { datosMarcador, guardarArchivo, formatoTiempo, tamanoLegible } from '../lib/grabacion'
import { useGrabacion } from '../lib/useGrabacion'
import { BandaPatrocinadores } from '../components/BandaPatrocinadores'
import { SeccionPatroDirecto } from '../components/SeccionPatroDirecto'
import { AJUSTES_PATRO_INICIALES, guardarAjustesPatro, type AjustesPatroDirecto } from '../data/patrocinadores'
import { calcularPatroDirecto, usePatroDirecto } from '../lib/usePatroDirecto'
import { useToast } from '../components/Toast'
import { esReal, type DetallePunto, type Lado } from '../data/types'
import { crearDirecto, marcarHito, deshacerPuntoDirecto, eliminarDirecto, finalizarDirecto, fijarTipoDirecto, sumarPuntoDirecto } from '../data/acciones'
import { useStore } from '../data/store'
import { nombreAbreviado, nombrePareja, textoSets } from '../lib/formato'
import { detallesParaRed, enlaceDirecto, type AccionRec } from '../lib/directoMensajes'
import { useEmision } from '../lib/directoP2P'
import { enlaceDirectoCf, textoUsoMes } from '../lib/directoCfLogica'
import { reproducir } from '../lib/puntuacion'
import { usePlan, useUbicacion, useYo } from '../hooks'
import { useClubes } from '../data/clubes'
import { resolverValorClub, SelectorClub, SIN_CLUB, type ValorClub } from '../components/SelectorClub'

export function EmitirConfig() {
  const { players } = useStore()
  const yo = useYo()
  const nav = useNavigate()
  const [sel, setSel] = useState<string[]>([yo.id, players[1].id, players[2].id, players[3].id])
  const [oro, setOro] = useState(false)
  const { clubes, seguidos } = useClubes()
  const { ubicacion } = useUbicacion()
  const [club, setClub] = useState<ValorClub>(() => { const c = clubes.find((x) => x.id === seguidos[0]); return c ? { clubId: c.id, texto: c.nombre } : SIN_CLUB })
  const unicos = new Set(sel).size === 4
  const { torneos } = useStore()
  const { plan } = usePlan()
  const [patro, setPatro] = useState<AjustesPatroDirecto>(AJUSTES_PATRO_INICIALES)
  const clubElegido = resolverValorClub(club, clubes).club || undefined
  const calc = calcularPatroDirecto({ ajustes: patro, clubes, torneos, uid: yo.id, plan, clubTexto: clubElegido })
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
          <SelectorClub valor={club} onChange={setClub} ubicacion={ubicacion} opcional />
          <label className="fila-sep" style={{ cursor: 'pointer' }}>
            <span><strong>Punto de oro</strong><br /><small>A 40-40 el siguiente punto decide el juego</small></span>
            <input type="checkbox" checked={oro} onChange={(e) => setOro(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
          </label>
          <SeccionPatroDirecto ajustes={patro} onChange={setPatro} permitido={calc.permitido} club={calc.club} torneos={calc.torneos} efectivos={calc.efectivos} />
          {!unicos && <small role="alert" style={{ color: 'var(--peligro)' }}>Elige cuatro jugadores distintos.</small>}
          <button className="btn" disabled={!unicos} onClick={() => {
            const m = crearDirecto([sel[0], sel[1]], [sel[2], sel[3]], oro, clubElegido)
            guardarAjustesPatro(m.id, patro)
            nav(`/directo/${m.id}/emitir`, { replace: true })
          }} data-tour="emitir-empezar">Empezar partido</button>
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
  const [ajustes, setAjustes] = useState(false)
  const [compartir, setCompartir] = useState(false)
  const ids = m ? [...m.parejaA, ...m.parejaB] : []
  const puntos = m?.directo?.puntos ?? []
  const detalles = detallesParaRed(ids, m?.directo?.detalles, puntos.length)
  const patro = usePatroDirecto(m?.id ?? '', m?.club, m?.clubId)
  const em = useEmision({
    nombreA: nA || '-', nombreB: nB || '-', puntoOro: m?.directo?.puntoOro ?? false, puntos,
    ...(detalles ? { jugadores: ids.map((i) => nombreAbreviado(players.find((p) => p.id === i))), detalles } : {}),
  }, { patrocinadores: patro.emitir })

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = em.stream
  }, [em.stream, em.fase])

  const estadoMarcador = m?.directo ? reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos) : null
  const [preguntarGrabacion, setPreguntarGrabacion] = useState(false)
  const g = useGrabacion({
    origen: em.stream,
    video: videoRef,
    marcador: estadoMarcador ? datosMarcador(estadoMarcador, nA, nB) : null,
    clavePartido: m?.id ? `partido:${m.id}` : undefined,
    patrocinadores: patro.emitir.lista,
  })
  useEffect(() => { if (em.fase === 'emitiendo') marcarHito('emitido') }, [em.fase])
  useEffect(() => { if (g.aviso) toast(g.aviso) }, [g.aviso, toast])
  useEffect(() => { if (g.error) toast(g.error) }, [g.error, toast])

  if (!m || !m.directo) return <><Cabecera titulo="Emitir" atras="/directo" /><Vacio>No se encuentra el partido.</Vacio></>
  const estado = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
  const activo = m.estado === 'en_directo'
  const emitiendo = em.fase === 'emitiendo'
  const conVideo = em.stream !== null
  const terminar = () => {
    em.parar()
    finalizarDirecto(m.id)
    toast(estado.ganador ? (m.tipo === 'amistoso' ? 'Amistoso guardado (el nivel no cambia)' : 'Partido guardado. Tu nivel cambiará cuando la otra pareja confirme el resultado') : 'Partido cerrado')
    nav(`/partido/${m.id}`, { replace: true })
  }
  /** Con grabación en marcha o sin guardar: se para, se guarda si el usuario quiere y se termina el partido. */
  const terminarConGrabacion = async (guardar: boolean) => {
    const r = g.estado !== 'inactivo' ? await g.parar() : g.terminada
    if (guardar && r) await guardarArchivo(r.blob, r.nombre).catch(() => undefined)
    setPreguntarGrabacion(false)
    terminar()
  }
  const pedirTerminar = () => {
    if (g.estado !== 'inactivo' || g.terminada) setPreguntarGrabacion(true)
    else terminar()
  }
  const punto = (l: Lado) => (detallado ? setPendiente(l) : sumarPuntoDirecto(m.id, l))
  const accionRec = (a: AccionRec) => {
    if (a === 'grabar') g.empezar()
    else if (a === 'pausar') g.pausar()
    else if (a === 'reanudar') g.reanudar()
    else if (a === 'parar') void g.parar()
    else if (a === 'guardar') void g.guardarAhora()
    else if (!g.clipsActivos) { g.activarClips(true); toast('Jugadas de 15 s activadas: espera unos segundos y vuelve a pulsar') } else void g.guardarJugada()
  }

  if (!activo) {
    return (
      <>
        <Cabecera titulo="Marcador" atras="/directo" />
        <div className="pagina">
          <Tarjeta><strong>Partido guardado: {textoSets(m.sets)}</strong><Link className="btn sec" to={`/partido/${m.id}`}>Ver resumen</Link></Tarjeta>
        </div>
      </>
    )
  }

  return (
    <PantallaEmision
      video={conVideo ? <video ref={videoRef} autoPlay playsInline muted aria-label="Vista previa de la cámara" /> : null}
      vacio={(
        <>
          <Icono n="directo" size={30} />
          <strong>Emite tu cámara a quien quieras</strong>
          <small>Verán el vídeo y el marcador desde un enlace. También puedes solo anotar puntos.</small>
          <Interruptor titulo="Con sonido" valor={sonido} onChange={setSonido} />
          <button className="btn" disabled={em.fase === 'pidiendo'} onClick={() => void em.empezar(sonido)}>
            {em.fase === 'pidiendo' ? 'Conectando…' : 'Empezar a emitir'}
          </button>
          {em.error && <p role="alert" className="aviso error">{em.error}</p>}
        </>
      )}
      marcador={<Marcador estado={estado} nombreA={nA} nombreB={nB} overlay />}
      patrocinadores={patro.emitir.lista.length ? <BandaPatrocinadores lista={patro.emitir.lista} variante="emisor" /> : null}
      insignia={(
        <>
          <span className="en-vivo">{emitiendo ? 'EMITIENDO' : 'EN VIVO'}</span>
          {emitiendo && em.modo === 'cf'
            ? <span className="eb-rec" role="status" data-testid="directo-club-pro">Directo Club Pro · {em.espectadores} {em.espectadores === 1 ? 'espectador' : 'espectadores'}{em.resumenCf ? ` · ${textoUsoMes(em.resumenCf.usoSegundos)} este mes` : ''}</span>
            : emitiendo && <span className="eb-rec" role="status">{em.espectadores} {em.espectadores === 1 ? 'espectador' : 'espectadores'}</span>}
          {emitiendo && em.avisoCf && <span role="status" className="aviso">{em.avisoCf}</span>}
          {g.terminada && g.estado === 'inactivo' && <button className="eb" aria-label="Guardar vídeo" onClick={() => void g.guardarTerminada()}><Icono n="compartir" size={20} /><span className="eb-txt">Guardar vídeo</span></button>}
          {emitiendo && em.error && <span role="alert" className="aviso error">{em.error}</span>}
        </>
      )}
      cortoA={nA}
      cortoB={nB}
      puntosDeshabilitados={!!estado.ganador}
      onPunto={punto}
      barra={(
        <BarraEmision
          rec={conVideo ? { estado: g.estado, ms: g.duracionMs, clipsActivos: g.clipsActivos } : null}
          recOcupado={g.ocupado}
          onRec={accionRec}
          onDeshacer={() => deshacerPuntoDirecto(m.id)}
          deshacerDeshabilitado={m.directo.puntos.length === 0}
          onCompartir={() => setCompartir(true)}
          onAjustes={() => setAjustes(true)}
          onTerminar={pedirTerminar}
        />
      )}
    >
      {estado.ganador && <p className="emision-ganador" role="status"><strong>¡Partido terminado! Ganan {estado.ganador === 'A' ? nA : nB}.</strong></p>}
      {ajustes && (
        <Hoja titulo="Ajustes del partido" onCerrar={() => setAjustes(false)}>
          <Interruptor titulo="Modo detallado" ayuda="Al sumar un punto, anota quién y con qué golpe" valor={detallado} onChange={setDetallado} />
          <SelectorTipo valor={m.tipo ?? 'competitivo'} onChange={(t) => fijarTipoDirecto(m.id, t)} />
          <SeccionPatroDirecto ajustes={patro.ajustes} onChange={patro.setAjustes} permitido={patro.permitido} club={patro.club} torneos={patro.torneos} efectivos={patro.efectivos} />
          {conVideo && (
            <>
              <Interruptor titulo="Jugadas de 15 s" ayuda="Mantiene en memoria los últimos segundos para guardar una jugada" valor={g.clipsActivos} onChange={g.activarClips} />
              <Interruptor titulo="Sin marcador en la grabación" valor={!g.conMarcador} disabled={g.estado !== 'inactivo'} onChange={(v) => g.fijarMarcador(!v)} />
              {g.estado !== 'inactivo' && <button className="btn sec" disabled={g.ocupado} onClick={() => void g.guardarAhora()}>Guardar lo grabado hasta ahora</button>}
              {!g.soportado && <p className="aviso" role="status">{g.mensajeSinSoporte}</p>}
              <small>La grabación se guarda en tu dispositivo (mp4 o webm según el navegador). Mantén la pantalla encendida mientras grabas.</small>
            </>
          )}
          {emitiendo && <button className="btn sec" onClick={() => { em.parar(); setAjustes(false) }}><Icono n="sincamara" size={18} /> Dejar de emitir</button>}
          {m.directo.puntos.length === 0 && <button className="btn peligro" onClick={() => { em.parar(); eliminarDirecto(m.id); nav('/directo') }}>Cancelar partido</button>}
          <small className="nota-directo">{em.modo === 'cf' ? 'Directo Club Pro: hasta 300 espectadores a la vez. Funciona mejor con buena conexión de subida.' : 'Directo entre móviles: funciona mejor con buena conexión y pocos espectadores (hasta ~5)'}</small>
        </Hoja>
      )}
      {compartir && (
        <Hoja titulo="Compartir el directo" onCerrar={() => setCompartir(false)}>
          {emitiendo
            ? <CompartirDirecto
                enlace={em.modo === 'cf' && em.cfId ? enlaceDirectoCf(location.origin, location.pathname, em.id, em.cfId) : enlaceDirecto(location.origin, location.pathname, em.id)}
                espectadores={em.espectadores}
                clubPro={em.modo === 'cf' ? (em.resumenCf ? textoUsoMes(em.resumenCf.usoSegundos) : '') : undefined}
              />
            : <p>Empieza a emitir para obtener el enlace y el código QR.</p>}
        </Hoja>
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
          ganan={(pendiente === 'A' ? m.parejaA : m.parejaB).map((i) => ({ id: i, nombre: nombreAbreviado(players.find((p) => p.id === i)) }))}
          pierden={(pendiente === 'A' ? m.parejaB : m.parejaA).map((i) => ({ id: i, nombre: nombreAbreviado(players.find((p) => p.id === i)) }))}
          onCerrar={() => setPendiente(null)}
          onElegir={(d: DetallePunto | null) => { sumarPuntoDirecto(m.id, pendiente, d); setPendiente(null) }}
        />
      )}
    </PantallaEmision>
  )
}
