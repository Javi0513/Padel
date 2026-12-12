import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarraEmision, Interruptor, PantallaEmision } from '../components/ControlesEmision'
import { Cabecera } from '../components/Comunes'
import { Hoja } from '../components/Comunes'
import { EnlaceCompartible, EnlacesPartido } from '../components/EnlacesPartido'
import { EstadisticasVivo } from '../components/EstadisticasVivo'
import { HojaDetallePunto } from '../components/HojaDetallePunto'
import { Icono } from '../components/Icono'
import { Marcador } from '../components/Marcador'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { useProgramados, type Programado } from '../data/programados'
import { useRegistroProgramado } from '../data/registroProgramado'
import type { DetallePunto, Lado } from '../data/types'
import { useEmision, useEspectador, useWakeLock } from '../lib/directoP2P'
import type { AccionRec, DetalleRed, EstadoDirecto, OrdenDirecto } from '../lib/directoMensajes'
import { datosMarcador, formatoTiempo, tamanoLegible } from '../lib/grabacion'
import { textoSets } from '../lib/formato'
import {
  aEstadoDirecto, cargarPartido, deshacerPartido, desdeEstadoDirecto, guardarPartido, marcadorDe, sumarPuntoPartido, terminarPartido,
  type PartidoEstado,
} from '../lib/partidoEnCurso'
import {
  codificarResultado, enlaceFamilia, enlacesPartido, nombresPareja, parejaCorta, type ConfigPartido,
} from '../lib/partidoProgramado'
import { setsFinales } from '../lib/puntuacion'
import { useGrabacion } from '../lib/useGrabacion'

type Modo = 'sondeo' | 'mando' | 'libre' | 'host'

interface Props {
  config: ConfigPartido
  /** Token de anotador: con él el host reconoce a este dispositivo como anotador */
  tokenA: string
  /** El programado guardado en este dispositivo (solo en el del creador) */
  prog?: Programado
}

/**
 * Pantalla del anotador / creador de un partido programado.
 *
 * - Al abrirla intenta conectar con el host (peer id fijo `palazo-<id>`). Si ya hay host emitiendo, este dispositivo
 *   es un MANDO: sus puntos, deshacer, terminar y órdenes de grabación se envían al host (el vídeo se graba y se guarda
 *   en el dispositivo del host) y ve el vídeo.
 * - Si no hay host, puede «Iniciar emisión» con su cámara, o «Anotar sin vídeo» (marcador en directo para familia y
 *   equipo); en ambos casos pasa a ser el host.
 * - El host guarda el estado (con contador de versión) en localStorage: si se cae y vuelve no se pierde el marcador.
 *   El mando conserva el último estado confirmado y, si al reconectar el host tiene una versión menor, se lo reenvía.
 */
export function PartidoProgramado({ config, tokenA, prog }: Props) {
  const toast = useToast()
  const [nA, nB] = nombresPareja(config.jugadores)
  const cortoA = parejaCorta(config.jugadores[0], config.jugadores[1])
  const cortoB = parejaCorta(config.jugadores[2], config.jugadores[3])
  const videoRef = useRef<HTMLVideoElement>(null)

  /* ---- estado persistente del partido ---- */
  const [local, setLocal] = useState<PartidoEstado>(() => cargarPartido(config.id))
  const localRef = useRef(local)
  const fijar = useCallback((e: PartidoEstado) => {
    localRef.current = e
    guardarPartido(config.id, e)
    setLocal(e)
  }, [config.id])
  const aplicar = useCallback((fn: (e: PartidoEstado) => PartidoEstado | null) => {
    const nuevo = fn(localRef.current)
    if (nuevo) fijar(nuevo)
    return nuevo
  }, [fijar])
  const aRed = useCallback((e: PartidoEstado): EstadoDirecto => aEstadoDirecto(e, config.jugadores, config.oro), [config.jugadores, config.oro])

  /* ---- conexión / modo ---- */
  const [modo, setModo] = useState<Modo>('sondeo')
  const [sonido, setSonido] = useState(false)
  const acc = useRef<{ orden(o: OrdenDirecto): void; remoto(d: EstadoDirecto): void }>({ orden: () => undefined, remoto: () => undefined })
  const em = useEmision(aRed(local), {
    idFijo: config.id,
    roles: { hA: config.hA, hE: config.hE },
    alOrden: (o) => acc.current.orden(o),
    alEstadoRemoto: (d) => acc.current.remoto(d),
  })
  const sondeando = modo !== 'host' && em.fase !== 'pidiendo' && em.fase !== 'emitiendo'
  const cliente = useEspectador(config.id, { rol: 'anotador', token: tokenA, activo: sondeando })
  useWakeLock(modo === 'mando')

  useEffect(() => {
    if (em.fase === 'emitiendo') setModo('host')
  }, [em.fase])
  useEffect(() => {
    if (modo === 'host') return
    if (cliente.conexion === 'conectado' && cliente.rolConcedido === 'anotador') setModo('mando')
    else if (cliente.conexion === 'no-disponible' && modo !== 'libre') {
      if (modo === 'mando') toast('El emisor se ha desconectado: puedes tomar la emisión')
      setModo('libre')
    }
  }, [cliente.conexion, cliente.rolConcedido, modo, toast])

  /* ---- mando: adopta el estado del host o le reenvía el suyo si es más reciente ---- */
  const datosHost = cliente.datos
  useEffect(() => {
    if (modo !== 'mando' || !datosHost) return
    const dv = datosHost.v ?? 0
    if (dv > localRef.current.v) fijar(desdeEstadoDirecto(datosHost))
    else if (dv < localRef.current.v) cliente.enviar({ t: 'estado', ...aRed(localRef.current) })
  }, [datosHost, modo, fijar, aRed, cliente])

  const vista: PartidoEstado = modo === 'mando' && datosHost ? desdeEstadoDirecto(datosHost) : local
  const estado = marcadorDe(vista, config.oro)
  const terminado = vista.terminado || cliente.conexion === 'fin'
  const datosVista = useMemo(() => aRed(vista), [aRed, vista])
  // El dispositivo del creador registra el partido al terminar aunque solo estuviera conectado (cualquier rol)
  useRegistroProgramado(config.id, datosVista, terminado)

  /* ---- vídeo ---- */
  const origenVideo = modo === 'host' ? em.stream : cliente.stream
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.srcObject = origenVideo
    if (origenVideo) void v.play().catch(() => undefined)
  }, [origenVideo, terminado])

  /* ---- grabación (solo el host tiene origen) ---- */
  const g = useGrabacion({ origen: modo === 'host' ? em.stream : null, video: videoRef, marcador: datosMarcador(estado, nA, nB), clavePartido: `programado:${config.id}` })
  useEffect(() => { if (g.aviso) toast(g.aviso) }, [g.aviso, toast])
  useEffect(() => { if (g.error) toast(g.error) }, [g.error, toast])
  useEffect(() => {
    if (modo === 'host') em.publicarRec(g.estado, g.duracionMs)
  }, [modo, g.estado, Math.floor(g.duracionMs / 1000), g.clipsActivos]) // eslint-disable-line react-hooks/exhaustive-deps

  const accionRecHost = (a: AccionRec) => {
    if (a === 'grabar') g.empezar()
    else if (a === 'pausar') g.pausar()
    else if (a === 'reanudar') g.reanudar()
    else if (a === 'parar') void g.parar()
    else if (a === 'guardar') void g.guardarAhora()
    else if (!g.clipsActivos) { g.activarClips(true); toast('Jugadas de 15 s activadas: espera unos segundos y vuelve a pulsar') } else void g.guardarJugada()
  }

  /** Termina el partido en el host: para la grabación (se conserva para guardarla), difunde el resultado y cierra. */
  const terminarHost = async () => {
    if (g.estado !== 'inactivo') await g.parar()
    const nuevo = aplicar(terminarPartido)
    if (nuevo && em.fase === 'emitiendo') {
      em.publicar(aRed(nuevo)) // el resultado final llega a todos antes del «fin»
      em.parar(true)
    }
  }
  acc.current = {
    remoto: (d) => { if ((d.v ?? 0) > localRef.current.v) fijar(desdeEstadoDirecto(d)) },
    orden: (o) => {
      if (o.o === 'punto') aplicar((e) => sumarPuntoPartido(e, config.oro, o.lado, o.detalle))
      else if (o.o === 'deshacer') aplicar(deshacerPartido)
      else if (o.o === 'terminar') void terminarHost()
      else accionRecHost(o.a)
    },
  }

  /* ---- acciones del usuario ---- */
  const [detallado, setDetallado] = useState(false)
  const [pendiente, setPendiente] = useState<Lado | null>(null)
  const [ajustes, setAjustes] = useState(false)
  const [compartir, setCompartir] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const conectadoMando = modo === 'mando' && cliente.conexion === 'conectado'

  const mandar = (orden: OrdenDirecto): boolean => {
    const ok = cliente.enviar({ t: 'orden', orden })
    if (!ok) toast('Sin conexión con el emisor: reconectando…')
    return ok
  }
  const enviarPunto = (lado: Lado, detalle?: DetalleRed | null) => {
    if (modo === 'host') aplicar((e) => sumarPuntoPartido(e, config.oro, lado, detalle))
    else if (modo === 'mando') mandar({ o: 'punto', lado, ...(detalle ? { detalle } : {}) })
  }
  const punto = (l: Lado) => (detallado ? setPendiente(l) : enviarPunto(l))
  const deshacer = () => { if (modo === 'host') aplicar(deshacerPartido); else if (modo === 'mando') mandar({ o: 'deshacer' }) }
  const recAccion = (a: AccionRec) => { if (modo === 'host') accionRecHost(a); else mandar({ o: 'rec', a }) }
  const terminarAhora = async () => {
    setConfirmar(false)
    if (modo === 'mando') mandar({ o: 'terminar' })
    else await terminarHost()
  }
  const empezarEmision = (sinVideo: boolean) => { void em.empezar(sonido, sinVideo) }
  const detenerEmision = () => { em.parar(false); setModo('libre'); setAjustes(false) }
  const jugadoresHoja = (lado: Lado) => {
    const idx = lado === 'A' ? [0, 1] : [2, 3]
    return idx.map((i) => ({ id: String(i), nombre: abreviar(config.jugadores[i]) }))
  }
  const elegirDetalle = (lado: Lado, d: DetallePunto | null) => {
    const j = d ? Number(d.jugadorId) : 0
    enviarPunto(lado, d ? { tipo: d.tipo, j: j as 0 | 1 | 2 | 3, golpe: d.golpe } : null)
    setPendiente(null)
  }

  /* ---- pantalla de partido terminado ---- */
  const programados = useProgramados()
  if (terminado) {
    return <Resumen config={config} estado={estado} datos={datosVista} vista={vista} tokenA={tokenA} prog={programados.find((p) => p.id === config.id) ?? prog} g={g} />
  }

  const rec = modo === 'host' && em.stream
    ? { estado: g.estado, ms: g.duracionMs, clipsActivos: g.clipsActivos }
    : modo === 'mando' && cliente.stream
      ? { estado: cliente.rec.estado, ms: cliente.rec.ms, clipsActivos: true }
      : null
  const puedePuntuar = (modo === 'host' || conectadoMando) && !estado.ganador
  const enlaces = prog ? enlacesPartido(location.origin, location.pathname, config, tokenA, prog.tokenE) : null

  return (
    <PantallaEmision
      video={origenVideo ? <video ref={videoRef} autoPlay playsInline muted aria-label="Vídeo del partido" /> : null}
      vacio={(
        <>
          <Icono n="directo" size={30} />
          {modo === 'sondeo' && <strong role="status">Buscando si ya hay alguien emitiendo…</strong>}
          {modo === 'mando' && <strong role="status">Mando conectado · sin vídeo</strong>}
          {modo === 'host' && <strong role="status">Anotando sin vídeo · la familia y el equipo ven el marcador</strong>}
          {modo === 'libre' && (
            <>
              <strong>Nadie está emitiendo este partido</strong>
              <small>Emite con la cámara de este móvil o anota sin vídeo. Quien tenga los enlaces verá el marcador en directo.</small>
              <Interruptor titulo="Con sonido" valor={sonido} onChange={setSonido} />
              <div className="fila-botones">
                <button className="btn" disabled={em.fase === 'pidiendo'} onClick={() => empezarEmision(false)}>{em.fase === 'pidiendo' ? 'Conectando…' : 'Iniciar emisión'}</button>
                <button className="btn sec" disabled={em.fase === 'pidiendo'} onClick={() => empezarEmision(true)}>Anotar sin vídeo</button>
              </div>
              {em.error && <p role="alert" className="aviso error">{em.error}</p>}
            </>
          )}
        </>
      )}
      marcador={<Marcador estado={estado} nombreA={nA} nombreB={nB} overlay />}
      insignia={(
        <>
          {modo === 'host' && <span className="en-vivo">{em.stream ? 'EMITIENDO' : 'EN VIVO'}</span>}
          {modo === 'host' && <span className="eb-rec" role="status">{em.espectadores} {em.espectadores === 1 ? 'conectado' : 'conectados'}</span>}
          {modo === 'mando' && <span className="eb-rec" role="status">{conectadoMando ? 'MANDO · conectado' : 'MANDO · reconectando…'}</span>}
          {modo === 'host' && g.terminada && g.estado === 'inactivo' && <button className="eb" aria-label="Guardar vídeo" onClick={() => void g.guardarTerminada()}><Icono n="compartir" size={20} /><span className="eb-txt">Guardar vídeo</span></button>}
          {modo === 'host' && em.error && <span role="alert" className="aviso error">{em.error}</span>}
        </>
      )}
      cortoA={cortoA}
      cortoB={cortoB}
      puntosDeshabilitados={!puedePuntuar}
      onPunto={punto}
      barra={(
        <BarraEmision
          rec={rec}
          recOcupado={modo === 'host' && g.ocupado}
          onRec={recAccion}
          onDeshacer={deshacer}
          deshacerDeshabilitado={!(modo === 'host' || conectadoMando) || vista.puntos.length === 0}
          onCompartir={() => setCompartir(true)}
          onAjustes={() => setAjustes(true)}
          onTerminar={() => setConfirmar(true)}
        />
      )}
    >
      {estado.ganador && <p className="emision-ganador" role="status"><strong>¡Partido terminado! Ganan {estado.ganador === 'A' ? nA : nB}.</strong></p>}
      {ajustes && (
        <Hoja titulo="Ajustes del partido" onCerrar={() => setAjustes(false)}>
          <Interruptor titulo="Modo detallado" ayuda="Al sumar un punto, anota quién y con qué golpe" valor={detallado} onChange={setDetallado} />
          {modo === 'host' && em.stream && (
            <>
              <Interruptor titulo="Jugadas de 15 s" ayuda="Mantiene en memoria los últimos segundos para guardar una jugada" valor={g.clipsActivos} onChange={g.activarClips} />
              <Interruptor titulo="Sin marcador en la grabación" valor={!g.conMarcador} disabled={g.estado !== 'inactivo'} onChange={(v) => g.fijarMarcador(!v)} />
              {g.estado !== 'inactivo' && <button className="btn sec" disabled={g.ocupado} onClick={() => void g.guardarAhora()}>Guardar lo grabado hasta ahora</button>}
              {!g.soportado && <p className="aviso" role="status">{g.mensajeSinSoporte}</p>}
              <small>La grabación se guarda en este dispositivo. Si anotas desde otro móvil, el archivo queda en el que emite.</small>
            </>
          )}
          {modo === 'host' && <button className="btn sec" onClick={detenerEmision}><Icono n="sincamara" size={18} /> Dejar de emitir (el marcador se conserva)</button>}
          {modo === 'mando' && <button className="btn sec" onClick={() => { setModo('libre'); setAjustes(false) }}>Tomar la emisión en este móvil</button>}
          <small className="nota-directo">Directo entre móviles: funciona mejor con buena conexión y pocos espectadores (hasta ~5)</small>
        </Hoja>
      )}
      {compartir && (
        <Hoja titulo="Compartir el directo" onCerrar={() => setCompartir(false)}>
          {enlaces ? (
            <EnlacesPartido enlaces={enlaces} nombres={`${nA} vs ${nB}`} />
          ) : (
            <>
              <EnlaceCompartible titulo="Familia y espectadores" explicacion="Ven el directo (vídeo y marcador) sin cuenta." url={enlaceFamilia(location.origin, location.pathname, config.id)} textoCompartir={`Mira en directo: ${nA} vs ${nB}`} />
              <small>El enlace de equipo lo comparte el organizador.</small>
            </>
          )}
        </Hoja>
      )}
      {confirmar && (
        <Hoja titulo="Terminar el partido" onCerrar={() => setConfirmar(false)}>
          <p>{estado.ganador ? 'El partido ha terminado.' : 'El partido aún no tiene ganador.'} Se difundirá el resultado final y no se podrán añadir más puntos.</p>
          {modo === 'host' && (g.estado !== 'inactivo' || g.terminada) && <p className="aviso" role="status">La grabación se parará; podrás guardar el vídeo en la pantalla siguiente.</p>}
          {modo === 'mando' && <p className="aviso" role="status">La orden se envía al emisor. El vídeo, si se grabó, queda en su dispositivo.</p>}
          <button className="btn" onClick={() => void terminarAhora()}>Terminar partido</button>
          <button className="btn sec" onClick={() => setConfirmar(false)}>Seguir jugando</button>
        </Hoja>
      )}
      {pendiente && (
        <HojaDetallePunto
          lado={pendiente}
          nombrePareja={pendiente === 'A' ? nA : nB}
          ganan={jugadoresHoja(pendiente)}
          pierden={jugadoresHoja(pendiente === 'A' ? 'B' : 'A')}
          onCerrar={() => setPendiente(null)}
          onElegir={(d) => elegirDetalle(pendiente, d)}
        />
      )}
    </PantallaEmision>
  )
}

const abreviar = (n: string) => {
  const [a, b] = n.split(' ')
  return b && b.length > 2 ? `${a} ${b[0]}.` : n
}

interface PropsResumen {
  config: ConfigPartido
  estado: ReturnType<typeof marcadorDe>
  datos: EstadoDirecto
  vista: PartidoEstado
  tokenA: string
  prog?: Programado
  g: ReturnType<typeof useGrabacion>
}

/**
 * Resumen al terminar. Si el creador estaba conectado (con cualquier rol) o era el host, su dispositivo ya ha
 * registrado el partido (useRegistroProgramado). Si NO estaba conectado, el resultado queda en el dispositivo
 * del anotador: este botón comparte un enlace de resultado codificado que el creador puede importar en Directo
 * (se comprueba con el hash del token de anotador que viene de él).
 */
function Resumen({ config, estado, datos, vista, tokenA, prog, g }: PropsResumen) {
  const toast = useToast()
  const [nA, nB] = nombresPareja(config.jugadores)
  const sets = textoSets(setsFinales(estado))
  const enlace = `${location.origin}${location.pathname}#/directo/resultado/${codificarResultado(config, tokenA, vista.puntos, vista.detalles)}`
  const compartirResultado = async () => {
    const texto = `Resultado: ${nA} vs ${nB}: ${sets}${estado.ganador ? ` (ganan ${estado.ganador === 'A' ? nA : nB})` : ''}`
    try {
      if (typeof navigator.share === 'function') await navigator.share({ title: 'Resultado del partido', text: texto, url: enlace })
      else { await navigator.clipboard.writeText(`${texto}\n${enlace}`); toast('Resultado copiado') }
    } catch { /* cancelado */ }
  }
  return (
    <>
      <Cabecera titulo="Partido terminado" atras={prog ? '/directo' : undefined} />
      <div className="pagina">
        <Marcador estado={estado} nombreA={nA} nombreB={nB} />
        <Tarjeta>
          <strong>Final: {sets || 'sin puntos'}</strong>
          {estado.ganador && <small>Ganan {estado.ganador === 'A' ? nA : nB}</small>}
          {prog?.estado === 'terminado' && prog.matchId && <Link className="btn" to={`/partido/${prog.matchId}`}>Ver el partido registrado</Link>}
          {prog?.estado === 'terminado' && !prog.matchId && <small>Resultado guardado en este dispositivo (hay jugadores sin cuenta, no se registra en la app).</small>}
        </Tarjeta>
        {g.terminada && (
          <Tarjeta titulo="Grabación">
            <small>{formatoTiempo(g.terminada.duracionMs)} · {tamanoLegible(g.terminada.blob.size)}. Si quien anotaba desde otro móvil quiere el vídeo, compártelo desde aquí.</small>
            <button className="btn" onClick={() => void g.guardarTerminada()}>Guardar o compartir vídeo</button>
          </Tarjeta>
        )}
        <EstadisticasVivo datos={datos} />
        <Tarjeta titulo={prog ? 'Compartir resultado' : 'Enviar resultado al organizador'}>
          {!prog && <small>Si el organizador estaba conectado al terminar, ya lo ha recibido. Si no, envíale este enlace: lo abre en su app y registra el partido.</small>}
          <button className="btn sec" onClick={() => void compartirResultado()}><Icono n="compartir" size={18} /> {prog ? 'Compartir resultado' : 'Enviar resultado al organizador'}</button>
        </Tarjeta>
      </div>
    </>
  )
}
