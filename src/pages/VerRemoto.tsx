import { useEffect, useRef, useState } from 'react'
import { DirectoLayout } from '../components/DirectoLayout'
import { Cabecera, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { Marcador } from '../components/Marcador'
import { Tarjeta } from '../components/Tarjeta'
import { ControlesGrabacion } from '../components/ControlesGrabacion'
import { datosMarcador } from '../lib/grabacion'
import { useGrabacion } from '../lib/useGrabacion'
import { useSearchParams } from 'react-router-dom'
import { useEspectador } from '../lib/directoP2P'
import { useEspectadorCf } from '../lib/directoCf'
import { cfDeBusqueda, modoVision } from '../lib/directoCfLogica'
import { modoRemoto } from '../lib/supabase'
import { BandaPatrocinadores } from '../components/BandaPatrocinadores'
import { EstadisticasVivo } from '../components/EstadisticasVivo'
import { useRegistroProgramado } from '../data/registroProgramado'
import type { EstadoDirecto, RolDirecto } from '../lib/directoMensajes'
import { textoDetalle } from '../lib/golpes'
import { registroPuntos, reproducir } from '../lib/puntuacion'

type VideoIOS = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

/**
 * Directo real: vídeo WebRTC + marcador recibido del emisor. Con rol «equipo» (enlace con token) añade las
 * estadísticas en vivo y el registro con el detalle de cada punto; el host valida el token, no esta pantalla.
 */
export function VerRemoto({ id, rol = 'espectador', token }: { id: string; rol?: RolDirecto; token?: string }) {
  // Enlace Club Pro (?cf=): Cloudflare. Si la función falla o no está configurada, se cae a PeerJS con aviso.
  const [busqueda] = useSearchParams()
  const cf = rol === 'espectador' ? cfDeBusqueda(busqueda.toString()) : null
  const usaCf = modoVision(cf, modoRemoto) === 'cf'
  const vCf = useEspectadorCf(id, cf ?? '', usaCf)
  const p2p = useEspectador(id, { rol, token, activo: !usaCf || vCf.fallo })
  const { conexion, datos, stream, reintentarAhora, agotado, patro } = usaCf && !vCf.fallo ? vCf : p2p
  const bloqueo = usaCf && !vCf.fallo ? vCf.bloqueo : null
  const avisoCf = usaCf && vCf.fallo ? 'No se pudo conectar con el directo Club Pro; probamos con el modo normal.' : ''
  const caja = useRef<HTMLDivElement>(null)
  const video = useRef<VideoIOS>(null)
  const [silenciado, setSilenciado] = useState(true)
  const [tocar, setTocar] = useState(false)

  useEffect(() => {
    const v = video.current
    if (!v) return
    v.srcObject = stream
    if (!stream) return
    setTocar(false)
    v.play().catch(() => setTocar(true))
  }, [stream])

  const reproducirAhora = () => { void video.current?.play().then(() => setTocar(false)).catch(() => setTocar(true)) }
  const alternarSonido = () => {
    const v = video.current
    if (!v) return
    v.muted = !v.muted
    setSilenciado(v.muted)
    if (v.paused) reproducirAhora()
  }
  const pantallaCompleta = () => {
    const c = caja.current
    const v = video.current
    if (c && typeof c.requestFullscreen === 'function') void c.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.())
    else v?.webkitEnterFullscreen?.()
  }

  const terminado = conexion === 'fin'
  // Si este dispositivo es el del organizador (tiene el partido programado), lo registra al terminar, con cualquier rol
  useRegistroProgramado(id, datos, terminado && !!datos?.terminado)
  const conVideo = stream !== null && !terminado
  const estado = datos ? reproducir({ puntoOro: datos.puntoOro }, datos.puntos) : null
  const registro = datos ? registroPuntos({ puntoOro: datos.puntoOro }, datos.puntos).reverse() : []
  const nA = datos?.nombreA ?? 'Pareja A'
  const nB = datos?.nombreB ?? 'Pareja B'

  const g = useGrabacion({
    origen: conVideo ? stream : null,
    video,
    marcador: estado ? datosMarcador(estado, nA, nB) : null,
    clavePartido: `directo:${id}`,
    patrocinadores: patro.mostrar ? patro.lista : [],
  })

  let mensaje = ''
  if (bloqueo) mensaje = bloqueo
  else if (conexion === 'conectando') mensaje = 'Conectando…'
  else if (conexion === 'rechazado') mensaje = 'Este enlace no es válido o ha dejado de serlo. Pide uno nuevo al organizador.'
  else if (conexion === 'no-disponible') mensaje = 'El directo aún no ha empezado o ya ha terminado. Seguimos buscándolo…'
  else if (conexion === 'perdida') mensaje = agotado ? 'Conexión perdida' : 'Conexión perdida, reintentando…'
  else if (terminado) mensaje = 'La emisión ha terminado'
  else if (conexion === 'conectado' && !stream) mensaje = 'Esperando el vídeo del emisor…'

  return (
    <>
      <Cabecera titulo={rol === 'equipo' ? 'Directo · Equipo' : 'Directo'} atras="/directo" />
      <DirectoLayout video={
        <div className="video-caja ver" ref={caja}>
          <video ref={video} autoPlay muted playsInline aria-label="Vídeo del partido en directo" style={{ visibility: conVideo ? 'visible' : 'hidden' }} />
          {!conVideo && (
            <div className="video-vacio" role="status">
              <Icono n={terminado || conexion === 'no-disponible' || conexion === 'rechazado' ? 'sincamara' : 'directo'} size={34} />
              <strong>{mensaje}</strong>
            </div>
          )}
          {estado && <Marcador estado={estado} nombreA={nA} nombreB={nB} overlay />}
          {!terminado && patro.mostrar && <BandaPatrocinadores lista={patro.lista} />}
          {conexion === 'conectado' && !terminado && <span className="en-vivo video-badge">EN VIVO</span>}
          {conVideo && (
            <div className="video-controles">
              <button className="icono-btn" onClick={alternarSonido} aria-label={silenciado ? 'Activar sonido' : 'Silenciar'}>
                <Icono n={silenciado ? 'silencio' : 'volumen'} />
              </button>
              <button className="icono-btn" onClick={pantallaCompleta} aria-label="Pantalla completa"><Icono n="expandir" /></button>
            </div>
          )}
          {conVideo && tocar && <button className="btn video-tocar" onClick={reproducirAhora}>Tocar para ver</button>}
        </div>
      }>

        {(conexion === 'no-disponible' || agotado) && (
          <div className="fila-botones"><button className="btn sec" onClick={reintentarAhora}>Reintentar</button></div>
        )}
        {avisoCf && <p role="status" className="aviso">{avisoCf}</p>}
        {mensaje && conVideo === false && conexion !== 'conectando' && <p role="alert" className={`aviso${terminado ? '' : ' error'}`}>{mensaje}</p>}

        {conVideo && <ControlesGrabacion g={g} titulo="Grabar lo que ves" />}

        {estado && (
          <>
            <Marcador estado={estado} nombreA={nA} nombreB={nB} />
            <small>{datos?.puntoOro ? 'Punto de oro' : 'Con ventajas'}</small>
            {rol === 'equipo' && datos && <EstadisticasVivo datos={datos} />}
            <Tarjeta titulo="Registro de puntos">
              {registro.length === 0 && <Vacio>El partido aún no ha empezado.</Vacio>}
              <div className="registro">
                {registro.slice(0, 40).map((r, i) => (
                  <div key={registro.length - i}><span className="lado">{r.lado}</span><span className="reg-texto">{textoRegistro(datos, registro.length - i - 1, r.lado === 'A' ? nA : nB)}</span><small>{r.marcador}</small></div>
                ))}
              </div>
            </Tarjeta>
          </>
        )}
      </DirectoLayout>
    </>
  )
}

/** «Remate ganador de Hugo M.» si el emisor envió detalle del punto; si no, «Punto para …». */
function textoRegistro(datos: EstadoDirecto | null, idx: number, nombreLado: string): string {
  const d = datos?.detalles?.[idx]
  const jugador = d && datos?.jugadores?.[d.j]
  return d && jugador ? textoDetalle(d.tipo, d.golpe, jugador) : `Punto para ${nombreLado}`
}
