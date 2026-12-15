/**
 * Directo Club Pro por Cloudflare Realtime SFU (cliente). El navegador habla con la Edge Function `directo` (que guarda el
 * token de Cloudflare); el marcador viaja por Supabase Realtime (broadcast). Solo se usa si el emisor es gestor de un club
 * Club Pro verificado y hay servidor; en cualquier otro caso (o si algo falla) se sigue con PeerJS (directoP2P.ts).
 */
import type { RealtimeChannel } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { crearMensajeEstado, MENSAJE_FIN, validarMensaje, type EstadoDirecto } from './directoMensajes'
import type { ConexionVer, Emisor } from './directoP2P'
import {
  ALTO_MAX, ANCHO_MAX, BITRATE_MAX_BPS, canalDirectoCf, esBloqueoCf, esperaReconexionMs, FPS_MAX, LATIDO_ESPECTADOR_MS, leerRespuestaFuncion,
  mensajeBloqueoCf, REINTENTOS_CF_MAX, type CodigoCf, type RespuestaFuncion,
} from './directoCfLogica'
import { supabase } from './supabase'
import { clavePatro, crearMensajePatro, datosDeMensajePatro, paraCanalCf, SIN_PATRO, validarMensajePatro, type DatosPatro } from './patrocinadores'

const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }]
const SONDEO_ESTADO_MS = 15_000
const REENVIO_ESTADO_MS = 5000
const ESPERA_CONEXION_MS = 15_000

/** Error con el motivo (para decidir si se avisa y se cae a PeerJS). */
export class ErrorDirectoCf extends Error {
  constructor(public codigo: CodigoCf | 'red', mensaje = '') { super(mensaje || codigo) }
}

/** Llama a la Edge Function `directo`. Cualquier fallo de red o de despliegue sale como ErrorDirectoCf('red'). */
export async function llamarDirecto(cuerpo: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!supabase) throw new ErrorDirectoCf('red', 'Sin servidor')
  let r: RespuestaFuncion
  try {
    const { data, error } = await supabase.functions.invoke('directo', { body: cuerpo })
    if (error) throw error
    r = leerRespuestaFuncion(data)
  } catch {
    throw new ErrorDirectoCf('red', 'La función de directo no responde')
  }
  if (!r.ok) throw new ErrorDirectoCf(r.codigo, r.mensaje)
  return r.datos
}

export interface ElegibleCf { clubId: string; club: string }

/** ¿Puede este usuario emitir por Cloudflare? (RPC directo_cf_elegible; sin 0011 o sin sesión, null.) */
export async function elegibleCf(): Promise<ElegibleCf | null> {
  if (!supabase) return null
  try {
    const { data, error } = await supabase.rpc('directo_cf_elegible')
    if (error || !data || typeof data !== 'object') return null
    const o = data as { club_id?: unknown; club?: unknown }
    return typeof o.club_id === 'string' ? { clubId: o.club_id, club: typeof o.club === 'string' ? o.club : '' } : null
  } catch {
    return null
  }
}

const sdpDe = (d: Record<string, unknown>): string => {
  if (typeof d.sdp !== 'string' || !d.sdp) throw new ErrorDirectoCf('cf_error', 'Sin SDP')
  return d.sdp
}

function esperarConexion(pc: RTCPeerConnection, ms = ESPERA_CONEXION_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    if (pc.connectionState === 'connected') { resolve(); return }
    const t = setTimeout(() => { pc.removeEventListener('connectionstatechange', c); reject(new ErrorDirectoCf('cf_error', 'Sin conexión con Cloudflare')) }, ms)
    const c = () => {
      if (pc.connectionState === 'connected') { clearTimeout(t); pc.removeEventListener('connectionstatechange', c); resolve() }
      else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') { clearTimeout(t); pc.removeEventListener('connectionstatechange', c); reject(new ErrorDirectoCf('cf_error', 'Conexión rechazada')) }
    }
    pc.addEventListener('connectionstatechange', c)
  })
}

/* ------------------------------ Emisor ------------------------------ */

export interface ResumenCf { espectadores: number; usoSegundos: number; cupoSegundos: number; maxEspectadores: number }

export interface EmisorCf extends Emisor {
  /** Id del directo en el servidor (va en el enlace como ?cf=). */
  cfId: string
}

interface OpcionesEmisorCf {
  stream: MediaStream
  /** Código palazo-xxxx del directo (nombre del canal del marcador y ruta del enlace). */
  idPalazo: string
  estadoInicial: EstadoDirecto
  patroInicial?: DatosPatro
  onResumen(r: ResumenCf): void
  onError(mensaje: string): void
}

/** Limita el vídeo a 720p y ~1,2 Mbps (el coste de Cloudflare va por GB). */
async function limitarCalidad(pc: RTCPeerConnection, stream: MediaStream) {
  await Promise.all(stream.getVideoTracks().map((t) => t.applyConstraints({ width: { max: ANCHO_MAX }, height: { max: ALTO_MAX }, frameRate: { max: FPS_MAX } }).catch(() => undefined)))
  for (const s of pc.getSenders()) {
    if (s.track?.kind !== 'video') continue
    try {
      const p = s.getParameters()
      p.encodings = p.encodings?.length ? p.encodings : [{}]
      p.encodings[0].maxBitrate = BITRATE_MAX_BPS
      p.encodings[0].maxFramerate = FPS_MAX
      await s.setParameters(p)
    } catch { /* algunos navegadores no dejan: el límite de las constraints sigue valiendo */ }
  }
}

/** Publica la cámara en Cloudflare y abre el canal del marcador. Lanza ErrorDirectoCf si no se puede (el llamador cae a PeerJS). */
export async function iniciarEmisorCf(op: OpcionesEmisorCf): Promise<EmisorCf> {
  if (!supabase || typeof RTCPeerConnection === 'undefined') throw new ErrorDirectoCf('red', 'Sin soporte')
  let pc: RTCPeerConnection | null = null
  let cfId = ''
  let cerrado = false
  let estado = op.estadoInicial
  let patro: DatosPatro = paraCanalCf(op.patroInicial ?? SIN_PATRO)
  let reconectando = false
  const canal: RealtimeChannel = supabase.channel(canalDirectoCf(op.idPalazo), { config: { broadcast: { self: false } } })

  /** Crea la conexión, publica las pistas y deja la answer aplicada. Con `cfId` reutiliza el mismo directo (reconexión). */
  const conectar = async () => {
    const nuevo = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })
    const trans: { t: RTCRtpTransceiver; kind: string }[] = []
    for (const track of op.stream.getTracks()) {
      if (track.kind !== 'video' && track.kind !== 'audio') continue
      trans.push({ t: nuevo.addTransceiver(track, { direction: 'sendonly', streams: [op.stream] }), kind: track.kind })
    }
    try {
      await limitarCalidad(nuevo, op.stream)
      await nuevo.setLocalDescription(await nuevo.createOffer())
      const pistas = trans.map(({ t, kind }) => ({ mid: t.mid ?? '', trackName: kind })).filter((p) => p.mid !== '')
      if (!pistas.length) throw new ErrorDirectoCf('cf_error', 'Sin pistas que publicar')
      const r = await llamarDirecto({ accion: 'emitir', sdp: nuevo.localDescription?.sdp, pistas, ...(cfId ? { directo: cfId } : {}) })
      if (typeof r.directo !== 'string') throw new ErrorDirectoCf('cf_error', 'Sin id de directo')
      cfId = r.directo
      await nuevo.setRemoteDescription({ type: 'answer', sdp: sdpDe(r) })
      await esperarConexion(nuevo)
    } catch (e) {
      nuevo.close()
      throw e
    }
    const anterior = pc
    pc = nuevo
    anterior?.close()
    nuevo.addEventListener('connectionstatechange', () => {
      if (cerrado || pc !== nuevo) return
      if (nuevo.connectionState === 'failed') void reconectar()
    })
  }

  /** Reconexión simple: se vuelve a publicar en una sesión nueva de Cloudflare conservando el mismo directo/enlace. */
  const reconectar = async () => {
    if (reconectando || cerrado) return
    reconectando = true
    op.onError('Se ha perdido la conexión con el servidor de directo. Reintentando…')
    for (let i = 1; i <= REINTENTOS_CF_MAX && !cerrado; i++) {
      try { await conectar(); op.onError(''); reconectando = false; return } catch { await new Promise((r) => setTimeout(r, esperaReconexionMs(i))) }
    }
    reconectando = false
    if (!cerrado) op.onError('No se pudo recuperar el directo Club Pro.')
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new ErrorDirectoCf('red', 'El canal del marcador no responde')), 8000)
      canal.subscribe((s) => {
        if (s === 'SUBSCRIBED') { clearTimeout(t); resolve() }
        else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(t); reject(new ErrorDirectoCf('red', 'El canal del marcador falló')) }
      })
    })
    await conectar()
  } catch (e) {
    cerrado = true
    ;(pc as RTCPeerConnection | null)?.close()
    void supabase.removeChannel(canal)
    throw e instanceof ErrorDirectoCf ? e : new ErrorDirectoCf('red', 'No se pudo iniciar el directo')
  }

  const enviarEstado = () => { void canal.send({ type: 'broadcast', event: 'estado', payload: crearMensajeEstado(estado) }) }
  // Logos: por el broadcast solo viajan URLs (las data URLs no caben). Al cambiar se envían enseguida; el reenvío periódico
  // (para quien entra tarde) los repite solo si hay lista, y son unos cientos de bytes.
  const enviarPatro = () => { void canal.send({ type: 'broadcast', event: 'patro', payload: crearMensajePatro(patro) }) }
  enviarEstado()
  if (clavePatro(patro)) enviarPatro()
  const reenvio = setInterval(() => { enviarEstado(); if (clavePatro(patro)) enviarPatro() }, REENVIO_ESTADO_MS) // quien entra tarde recibe el marcador en segundos
  const sondeo = setInterval(() => {
    void llamarDirecto({ accion: 'estado', directo: cfId }).then((r) => {
      const n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : 0)
      op.onResumen({ espectadores: n('espectadores'), usoSegundos: n('usoSegundos'), cupoSegundos: n('cupoSegundos'), maxEspectadores: n('maxEspectadores') })
    }).catch(() => undefined)
  }, SONDEO_ESTADO_MS)
  // primer resumen enseguida
  void llamarDirecto({ accion: 'estado', directo: cfId }).then((r) => {
    const n = (k: string) => (typeof r[k] === 'number' ? (r[k] as number) : 0)
    op.onResumen({ espectadores: n('espectadores'), usoSegundos: n('usoSegundos'), cupoSegundos: n('cupoSegundos'), maxEspectadores: n('maxEspectadores') })
  }).catch(() => undefined)

  const emisor: EmisorCf = {
    id: op.idPalazo,
    cfId,
    publicar(e) { estado = e; enviarEstado() },
    publicarPatro(p) {
      const nuevo = paraCanalCf(p)
      if (clavePatro(nuevo) === clavePatro(patro) && nuevo.mostrar === patro.mostrar) return
      patro = nuevo
      enviarPatro() // incluso vacío/oculto: los espectadores deben dejar de mostrarlos
    },
    publicarRec() { /* sin mandos remotos en modo Cloudflare */ },
    cerrar(final = true) {
      if (cerrado) return
      cerrado = true
      clearInterval(reenvio)
      clearInterval(sondeo)
      if (final) void canal.send({ type: 'broadcast', event: 'fin', payload: MENSAJE_FIN })
      void llamarDirecto({ accion: 'terminar', directo: cfId }).catch(() => undefined)
      setTimeout(() => { (pc as RTCPeerConnection | null)?.close(); if (supabase) void supabase.removeChannel(canal) }, 400)
    },
  }
  return emisor
}

/* ----------------------------- Espectador ----------------------------- */

const SONDEO_NO_ACTIVO_MS = 8000

/** Hook del espectador Cloudflare: misma forma que useEspectador (P2P) más `bloqueo` (lleno / cupo) y `fallo` (caer a PeerJS). */
export function useEspectadorCf(idPalazo: string, cfId: string, activo: boolean) {
  const [conexion, setConexion] = useState<ConexionVer>('conectando')
  const [datos, setDatos] = useState<EstadoDirecto | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [bloqueo, setBloqueo] = useState<string | null>(null)
  const [fallo, setFallo] = useState(false)
  const [patro, setPatro] = useState<DatosPatro>(SIN_PATRO)
  const [agotado, setAgotado] = useState(false)
  const [ronda, setRonda] = useState(0)
  const intentos = useRef(0)

  useEffect(() => {
    if (!activo || !supabase) return
    let vivo = true
    let fin = false
    let pc: RTCPeerConnection | null = null
    let latido: ReturnType<typeof setInterval> | undefined
    let temporizador: ReturnType<typeof setTimeout> | undefined
    setBloqueo(null)
    setConexion((c) => (c === 'fin' ? c : 'conectando'))

    const canal = supabase.channel(canalDirectoCf(idPalazo), { config: { broadcast: { self: false } } })
    canal.on('broadcast', { event: 'estado' }, ({ payload }) => {
      const m = validarMensaje(payload)
      if (!m || m.t !== 'estado' || !vivo) return
      setDatos({ v: m.v, terminado: m.terminado, nombreA: m.nombreA, nombreB: m.nombreB, puntoOro: m.puntoOro, puntos: m.puntos, jugadores: m.jugadores, detalles: m.detalles })
    })
    canal.on('broadcast', { event: 'patro' }, ({ payload }) => {
      const m = validarMensajePatro(payload)
      if (!m || !vivo) return
      const d = datosDeMensajePatro(m)
      setPatro((a) => (clavePatro(a) === clavePatro(d) && a.mostrar === d.mostrar ? a : d))
    })
    canal.on('broadcast', { event: 'fin' }, () => { if (!vivo) return; fin = true; setConexion('fin') })
    canal.subscribe()

    const reintentar = () => {
      if (!vivo || fin) return
      setConexion('perdida')
      clearInterval(latido)
      if (intentos.current >= REINTENTOS_CF_MAX) { setAgotado(true); return }
      intentos.current += 1
      clearTimeout(temporizador)
      temporizador = setTimeout(() => { if (vivo) setRonda((r) => r + 1) }, esperaReconexionMs(intentos.current))
    }

    void (async () => {
      try {
        const r = await llamarDirecto({ accion: 'ver', directo: cfId })
        if (!vivo) return
        const sesion = r.sesion
        if (typeof sesion !== 'string') throw new ErrorDirectoCf('cf_error', 'Sin sesión')
        const recibido = new MediaStream()
        pc = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })
        pc.ontrack = (e) => {
          recibido.addTrack(e.track)
          if (vivo) setStream(new MediaStream(recibido.getTracks()))
        }
        pc.onconnectionstatechange = () => {
          if (!pc || !vivo) return
          if (pc.connectionState === 'connected') { intentos.current = 0; setConexion('conectado') }
          else if (pc.connectionState === 'failed') reintentar()
        }
        await pc.setRemoteDescription({ type: 'offer', sdp: sdpDe(r) })
        await pc.setLocalDescription(await pc.createAnswer())
        await llamarDirecto({ accion: 'responder', directo: cfId, sesion, sdp: pc.localDescription?.sdp })
        latido = setInterval(() => {
          void llamarDirecto({ accion: 'latido', directo: cfId, sesion }).catch((e) => {
            if (!(e instanceof ErrorDirectoCf) || !vivo) return
            if (esBloqueoCf(e.codigo)) { setBloqueo(mensajeBloqueoCf(e.codigo)); setConexion('rechazado'); fin = true; pc?.close(); clearInterval(latido) }
            else if (e.codigo === 'no_activo') { fin = true; setConexion('fin'); clearInterval(latido) }
          })
        }, LATIDO_ESPECTADOR_MS)
      } catch (e) {
        if (!vivo) return
        const c = e instanceof ErrorDirectoCf ? e.codigo : 'cf_error'
        if (esBloqueoCf(c)) { setBloqueo(mensajeBloqueoCf(c)); setConexion('rechazado'); fin = true; return }
        if (c === 'no_activo') {
          setConexion('no-disponible')
          clearTimeout(temporizador)
          temporizador = setTimeout(() => { if (vivo) setRonda((r) => r + 1) }, SONDEO_NO_ACTIVO_MS)
          return
        }
        setFallo(true) // función no desplegada, sin configurar o error de Cloudflare: PeerJS con aviso
      }
    })()

    return () => {
      vivo = false
      clearInterval(latido)
      clearTimeout(temporizador)
      pc?.close()
      if (supabase) void supabase.removeChannel(canal)
    }
  }, [idPalazo, cfId, activo, ronda])

  const reintentarAhora = useCallback(() => {
    intentos.current = 0
    setAgotado(false)
    setConexion('conectando')
    setRonda((r) => r + 1)
  }, [])

  return { conexion, datos, stream, reintentarAhora, agotado, bloqueo, fallo, patro }
}
