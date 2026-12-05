/**
 * Directo entre móviles con WebRTC (PeerJS). No hay servidor propio: se usa el servidor
 * de señalización público de PeerJS (o el de VITE_PEER_*) y STUN de Google.
 * El vídeo va del emisor a cada espectador; el marcador, por un canal de datos.
 */
import Peer, { type DataConnection, type MediaConnection, type PeerOptions } from 'peerjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  crearMensajeEstado, generarIdEmision, MENSAJE_FIN, servidorDesdeEntorno, validarMensaje,
  type EstadoDirecto,
} from './directoMensajes'

export const MAX_ESPECTADORES = 8
export const REINTENTOS_MAX = 6
export const REINTENTO_MS = 5000

export function opcionesPeer(): PeerOptions {
  return {
    ...servidorDesdeEntorno(import.meta.env),
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] },
  }
}

const aleatorio = (n: number) => {
  const b = new Uint32Array(1)
  crypto.getRandomValues(b)
  return b[0] % n
}

/* ------------------------------ Emisor ------------------------------ */

export interface Emisor {
  id: string
  publicar(estado: EstadoDirecto): void
  cerrar(): void
}

interface OpcionesEmisor {
  stream: MediaStream
  estadoInicial: EstadoDirecto
  onEspectadores(n: number): void
  onError(mensaje: string): void
}

export function iniciarEmisor(op: OpcionesEmisor): Promise<Emisor> {
  return new Promise((resolve, reject) => {
    let intentos = 0
    let estado = op.estadoInicial
    const conexiones = new Map<string, DataConnection>()
    const llamadas = new Map<string, MediaConnection>()
    let peer: Peer
    let cerrado = false

    const avisar = () => op.onEspectadores([...conexiones.values()].filter((c) => c.open).length)
    const quitar = (id: string) => {
      conexiones.delete(id)
      llamadas.get(id)?.close()
      llamadas.delete(id)
      avisar()
    }

    const emisor: Emisor = {
      id: '',
      publicar(e) {
        estado = e
        const m = crearMensajeEstado(e)
        conexiones.forEach((c) => c.open && c.send(m))
      },
      cerrar() {
        if (cerrado) return
        cerrado = true
        conexiones.forEach((c) => { if (c.open) c.send(MENSAJE_FIN) })
        const p = peer
        // pequeño margen para que el mensaje de fin salga antes de cerrar
        setTimeout(() => {
          llamadas.forEach((l) => l.close())
          conexiones.forEach((c) => c.close())
          p.destroy()
        }, 400)
        llamadas.clear()
        conexiones.clear()
      },
    }

    const crear = () => {
      const id = generarIdEmision(aleatorio)
      peer = new Peer(id, opcionesPeer())
      peer.on('open', (abierto) => {
        emisor.id = abierto
        resolve(emisor)
      })
      peer.on('connection', (conn) => {
        if (conexiones.size >= MAX_ESPECTADORES) {
          conn.on('open', () => conn.close())
          return
        }
        conexiones.set(conn.peer, conn)
        conn.on('open', () => {
          conn.send(crearMensajeEstado(estado))
          const l = peer.call(conn.peer, op.stream)
          llamadas.set(conn.peer, l)
          l.on('close', () => llamadas.delete(conn.peer))
          avisar()
        })
        conn.on('close', () => quitar(conn.peer))
        conn.on('error', () => quitar(conn.peer))
      })
      peer.on('disconnected', () => { if (!cerrado && !peer.destroyed) peer.reconnect() })
      peer.on('error', (e) => {
        if (e.type === 'unavailable-id' && !emisor.id && intentos++ < 3) {
          peer.destroy()
          crear()
          return
        }
        if (!emisor.id) { reject(new Error('No se pudo conectar con el servidor de directo.')); return }
        if (e.type === 'peer-unavailable') return // un espectador se fue antes de tiempo
        op.onError('Se ha perdido la conexión con el servidor de directo. Reintentando…')
      })
    }
    crear()
  })
}

/** Mantiene la pantalla encendida mientras `activo` (Screen Wake Lock, si existe). */
export function useWakeLock(activo: boolean) {
  useEffect(() => {
    if (!activo || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let fin = false
    const pedir = async () => {
      try {
        const l = await navigator.wakeLock.request('screen')
        if (fin) void l.release()
        else lock = l
      } catch { /* sin permiso o sin batería: se ignora */ }
    }
    const alVolver = () => { if (document.visibilityState === 'visible') void pedir() }
    void pedir()
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      fin = true
      document.removeEventListener('visibilitychange', alVolver)
      void lock?.release().catch(() => undefined)
    }
  }, [activo])
}

export type FaseEmision = 'inactivo' | 'pidiendo' | 'emitiendo' | 'error'

/** Hook del emisor: cámara + peer + difusión del marcador. */
export function useEmision(estado: EstadoDirecto) {
  const [fase, setFase] = useState<FaseEmision>('inactivo')
  const [error, setError] = useState('')
  const [id, setId] = useState('')
  const [espectadores, setEspectadores] = useState(0)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const emisorRef = useRef<Emisor | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const estadoRef = useRef(estado)
  estadoRef.current = estado

  const parar = useCallback(() => {
    emisorRef.current?.cerrar()
    emisorRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setStream(null)
    setId('')
    setEspectadores(0)
    setFase('inactivo')
  }, [])

  const empezar = useCallback(async (conSonido: boolean) => {
    setError('')
    setFase('pidiendo')
    let s: MediaStream | null = null
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin soporte')
      try {
        s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: conSonido,
        })
      } catch (e) {
        if (e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e
        s = await navigator.mediaDevices.getUserMedia({ video: true, audio: conSonido })
      }
    } catch {
      setError('No se pudo acceder a la cámara. Revisa los permisos del navegador (necesita HTTPS o localhost).')
      setFase('error')
      return
    }
    streamRef.current = s
    setStream(s)
    try {
      const e = await iniciarEmisor({
        stream: s,
        estadoInicial: estadoRef.current,
        onEspectadores: setEspectadores,
        onError: (m) => setError(m),
      })
      emisorRef.current = e
      setId(e.id)
      setFase('emitiendo')
    } catch (err) {
      s.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setStream(null)
      setError(err instanceof Error ? err.message : 'No se pudo iniciar la emisión.')
      setFase('error')
    }
  }, [])

  const clave = JSON.stringify(estado)
  useEffect(() => { emisorRef.current?.publicar(estadoRef.current) }, [clave])
  useEffect(() => () => {
    emisorRef.current?.cerrar()
    streamRef.current?.getTracks().forEach((t) => t.stop())
  }, [])
  useWakeLock(fase === 'emitiendo')

  return { fase, error, id, espectadores, stream, empezar, parar }
}

/* ----------------------------- Espectador ----------------------------- */

export type ConexionVer = 'conectando' | 'conectado' | 'no-disponible' | 'perdida' | 'fin'

/** Hook del espectador: conecta con el emisor, recibe el marcador y el vídeo. */
export function useEspectador(idEmisor: string) {
  const [conexion, setConexion] = useState<ConexionVer>('conectando')
  const [datos, setDatos] = useState<EstadoDirecto | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [ronda, setRonda] = useState(0)
  const [agotado, setAgotado] = useState(false)
  const intentos = useRef(0)

  useEffect(() => {
    let vivo = true
    let fin = false
    let temporizador: ReturnType<typeof setTimeout> | undefined
    setConexion((c) => (c === 'fin' ? c : 'conectando'))
    const peer = new Peer(opcionesPeer())
    const reintentar = () => {
      if (!vivo || fin) return
      setConexion('perdida')
      if (intentos.current >= REINTENTOS_MAX) { setAgotado(true); return }
      intentos.current += 1
      clearTimeout(temporizador)
      temporizador = setTimeout(() => { if (vivo) setRonda((r) => r + 1) }, REINTENTO_MS)
    }
    peer.on('open', () => {
      const conn = peer.connect(idEmisor, { reliable: true })
      conn.on('open', () => { if (vivo) { intentos.current = 0; setConexion('conectado') } })
      conn.on('data', (raw) => {
        const m = validarMensaje(raw)
        if (!m || !vivo) return
        if (m.t === 'fin') { fin = true; setConexion('fin'); return }
        setDatos({ nombreA: m.nombreA, nombreB: m.nombreB, puntoOro: m.puntoOro, puntos: m.puntos, jugadores: m.jugadores, detalles: m.detalles })
      })
      conn.on('close', reintentar)
      conn.on('error', reintentar)
    })
    peer.on('call', (call) => {
      call.answer()
      call.on('stream', (s) => { if (vivo) setStream(s) })
    })
    peer.on('disconnected', () => { if (vivo && !peer.destroyed) peer.reconnect() })
    peer.on('error', (e) => {
      if (!vivo || fin) return
      if (e.type === 'peer-unavailable') { setConexion('no-disponible'); return }
      reintentar()
    })
    return () => {
      vivo = false
      clearTimeout(temporizador)
      peer.destroy()
    }
  }, [idEmisor, ronda])

  const reintentarAhora = useCallback(() => {
    intentos.current = 0
    setAgotado(false)
    setConexion('conectando')
    setRonda((r) => r + 1)
  }, [])

  return { conexion, datos, stream, reintentarAhora, agotado }
}
