/**
 * Directo entre móviles con WebRTC (PeerJS). No hay servidor propio: se usa el servidor
 * de señalización público de PeerJS (o el de VITE_PEER_*) y STUN de Google.
 * El vídeo va del emisor a cada espectador; el marcador, por un canal de datos.
 */
import Peer, { type DataConnection, type MediaConnection, type PeerOptions } from 'peerjs'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  crearMensajeEstado, generarIdEmision, MAX_REC_MS, MENSAJE_FIN, servidorDesdeEntorno, validarMensaje,
  type EstadoDirecto, type EstadoRec, type MensajeDirecto, type OrdenDirecto, type RolConcedido, type RolDirecto,
} from './directoMensajes'
import { concederRol, type HashesRol } from './partidoProgramado'
import { avisoFallbackEmisor, modoEmision, type ModoDirecto } from './directoCfLogica'
import { elegibleCf, ErrorDirectoCf, iniciarEmisorCf, type ResumenCf } from './directoCf'
import { modoRemoto } from './supabase'
import { clavePatro, crearMensajePatro, datosDeMensajePatro, SIN_PATRO, type DatosPatro } from './patrocinadores'

import { MAX_ESPECTADORES } from './planes'
export { MAX_ESPECTADORES }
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
  /** Estado de la grabación del host, para los mandos (anotadores) */
  publicarRec(estado: EstadoRec, ms: number): void
  /** Logos de patrocinadores: solo se reenvían si han cambiado */
  publicarPatro(p: DatosPatro): void
  /** `final`: el partido ha terminado (los clientes dejan de reintentar). Si no, solo se corta la emisión. */
  cerrar(final?: boolean): void
}

interface OpcionesEmisor {
  /** Cámara; null = anotar sin vídeo (solo marcador) */
  stream: MediaStream | null
  estadoInicial: EstadoDirecto
  patroInicial?: DatosPatro
  /** Peer id fijo (partido programado). Sin él se genera uno aleatorio. */
  idFijo?: string
  /** Hashes de los tokens de equipo y anotador. Sin ellos, todos son espectadores y se rechaza cualquier otro rol. */
  roles?: HashesRol
  /** Orden de un anotador remoto (ya validada y con el rol comprobado por el host) */
  alOrden?(orden: OrdenDirecto): void
  /** Estado que reenvía un anotador remoto (el host decide si es más reciente) */
  alEstadoRemoto?(estado: EstadoDirecto): void
  onEspectadores(n: number): void
  onError(mensaje: string): void
}

/** Si el cliente no manda hello (versión antigua), pasa a espectador tras este tiempo. */
export const ESPERA_HELLO_MS = 1500
const REINTENTO_ID_MS = 2500
const MAX_CONEXIONES = MAX_ESPECTADORES * 2 + 4

interface Cliente {
  conn: DataConnection
  /** null mientras espera el hello */
  rol: RolConcedido | null
  resolviendo: boolean
}

export function iniciarEmisor(op: OpcionesEmisor): Promise<Emisor> {
  return new Promise((resolve, reject) => {
    let intentos = 0
    let estado = op.estadoInicial
    let patro: DatosPatro = op.patroInicial ?? SIN_PATRO
    let clavePatroEnviada = clavePatro(patro)
    let rec: { estado: EstadoRec; ms: number } = { estado: 'inactivo', ms: 0 }
    const clientes = new Map<string, Cliente>()
    const llamadas = new Map<string, MediaConnection>()
    let peer: Peer
    let cerrado = false

    const concedidos = () => [...clientes.values()].filter((c) => c.conn.open && c.rol && c.rol !== 'rechazado')
    const avisar = () => op.onEspectadores(concedidos().length)
    const quitar = (id: string) => {
      clientes.delete(id)
      llamadas.get(id)?.close()
      llamadas.delete(id)
      avisar()
    }
    /** Con roles configurados, la familia solo recibe el marcador (sin el detalle de golpes). */
    const estadoPara = (rol: RolConcedido): MensajeDirecto => {
      if (op.roles && rol === 'espectador') {
        const { jugadores: _j, detalles: _d, ...resto } = estado
        void _j; void _d
        return crearMensajeEstado(resto)
      }
      return crearMensajeEstado(estado)
    }

    const emisor: Emisor = {
      id: '',
      publicar(e) {
        estado = e
        clientes.forEach((c) => { if (c.conn.open && c.rol && c.rol !== 'rechazado') c.conn.send(estadoPara(c.rol)) })
      },
      publicarPatro(p) {
        patro = p
        const k = clavePatro(p)
        if (k === clavePatroEnviada) return // misma lista: no se reenvía
        clavePatroEnviada = k
        const m = crearMensajePatro(p)
        clientes.forEach((c) => { if (c.conn.open && c.rol && c.rol !== 'rechazado') c.conn.send(m) })
      },
      publicarRec(r, ms) {
        rec = { estado: r, ms: Math.max(0, Math.min(MAX_REC_MS, Math.round(ms))) }
        const m: MensajeDirecto = { t: 'rec', ...rec }
        clientes.forEach((c) => { if (c.conn.open && c.rol === 'anotador') c.conn.send(m) })
      },
      cerrar(final = true) {
        if (cerrado) return
        cerrado = true
        if (final) clientes.forEach((c) => { if (c.conn.open) c.conn.send(MENSAJE_FIN) })
        const p = peer
        // pequeño margen para que el mensaje de fin salga antes de cerrar
        setTimeout(() => {
          llamadas.forEach((l) => l.close())
          clientes.forEach((c) => c.conn.close())
          p.destroy()
        }, 400)
      },
    }

    /** Fija el rol del cliente y le manda lo que le corresponde (rol, marcador, vídeo). */
    const conceder = (c: Cliente, rol: RolConcedido) => {
      const { conn } = c
      if (!conn.open || cerrado) return
      if (rol === 'rechazado') {
        c.rol = 'rechazado'
        conn.send({ t: 'rol', rol } satisfies MensajeDirecto)
        setTimeout(() => { conn.close(); clientes.delete(conn.peer) }, 300)
        return
      }
      if (rol !== 'anotador' && concedidos().filter((x) => x.rol !== 'anotador').length >= MAX_ESPECTADORES) {
        conn.close()
        clientes.delete(conn.peer)
        return
      }
      c.rol = rol
      conn.send({ t: 'rol', rol } satisfies MensajeDirecto)
      conn.send(estadoPara(rol))
      if (clavePatro(patro)) conn.send(crearMensajePatro(patro))
      if (rol === 'anotador') conn.send({ t: 'rec', ...rec } satisfies MensajeDirecto)
      if (op.stream) {
        const l = peer.call(conn.peer, op.stream)
        llamadas.set(conn.peer, l)
        l.on('close', () => llamadas.delete(conn.peer))
      }
      avisar()
    }

    const resolverHello = (c: Cliente, m: Extract<MensajeDirecto, { t: 'hello' }>) => {
      if (c.resolviendo || c.rol) return
      c.resolviendo = true
      const hashes = op.roles
      const pedido = !hashes && m.rol !== 'espectador' ? Promise.resolve<RolConcedido>('rechazado') : hashes ? concederRol(m.rol, m.token, hashes) : Promise.resolve<RolConcedido>('espectador')
      void pedido.then((rol) => conceder(c, rol), () => conceder(c, 'rechazado'))
    }

    const crear = () => {
      const id = op.idFijo ?? generarIdEmision(aleatorio)
      peer = new Peer(id, opcionesPeer())
      peer.on('open', (abierto) => {
        emisor.id = abierto
        resolve(emisor)
      })
      peer.on('connection', (conn) => {
        if (clientes.size >= MAX_CONEXIONES) {
          conn.on('open', () => conn.close())
          return
        }
        const c: Cliente = { conn, rol: null, resolviendo: false }
        clientes.set(conn.peer, c)
        conn.on('open', () => {
          // Sin hello (cliente antiguo) se le trata como espectador
          setTimeout(() => { if (!c.rol && !c.resolviendo && !cerrado) { c.resolviendo = true; conceder(c, 'espectador') } }, ESPERA_HELLO_MS)
        })
        conn.on('data', (raw) => {
          const m = validarMensaje(raw)
          if (!m) return
          if (!c.rol) {
            if (m.t === 'hello') resolverHello(c, m)
            return // hasta tener rol no se atiende nada más
          }
          // Nunca se confía en lo que diga el cliente: solo el rol concedido por el host puede dar órdenes
          if (c.rol !== 'anotador') return
          if (m.t === 'orden') op.alOrden?.(m.orden)
          else if (m.t === 'estado') {
            const { t: _t, ...e } = m
            void _t
            op.alEstadoRemoto?.(e)
          }
        })
        conn.on('close', () => { if (clientes.get(conn.peer)?.conn === conn) quitar(conn.peer) })
        conn.on('error', () => { if (clientes.get(conn.peer)?.conn === conn) quitar(conn.peer) })
      })
      peer.on('disconnected', () => { if (!cerrado && !peer.destroyed) peer.reconnect() })
      peer.on('error', (e) => {
        if (e.type === 'unavailable-id' && !emisor.id) {
          // Id aleatorio: se prueba otro. Id fijo: puede ser un host anterior que el servidor aún no ha liberado.
          const max = op.idFijo ? 4 : 3
          if (intentos++ < max) {
            peer.destroy()
            if (op.idFijo) setTimeout(() => { if (!cerrado) crear() }, REINTENTO_ID_MS)
            else crear()
            return
          }
          reject(new Error(op.idFijo ? 'Otro dispositivo ya está emitiendo este partido. Conecta como mando.' : 'No se pudo conectar con el servidor de directo.'))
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

export interface OpcionesEmision {
  idFijo?: string
  roles?: HashesRol
  alOrden?(orden: OrdenDirecto): void
  alEstadoRemoto?(estado: EstadoDirecto): void
  /** Logos de patrocinadores y si se muestran */
  patrocinadores?: DatosPatro
}

/** Hook del emisor: cámara + peer + difusión del marcador. */
export function useEmision(estado: EstadoDirecto, opciones: OpcionesEmision = {}) {
  const [fase, setFase] = useState<FaseEmision>('inactivo')
  const [error, setError] = useState('')
  const [id, setId] = useState('')
  const [espectadores, setEspectadores] = useState(0)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [modo, setModo] = useState<ModoDirecto>('peerjs')
  const [cfId, setCfId] = useState('')
  const [resumenCf, setResumenCf] = useState<ResumenCf | null>(null)
  const [avisoCf, setAvisoCf] = useState('')
  const emisorRef = useRef<Emisor | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const estadoRef = useRef(estado)
  estadoRef.current = estado
  const opcionesRef = useRef(opciones)
  opcionesRef.current = opciones
  const patroActual = opciones.patrocinadores ?? SIN_PATRO
  const patroRef = useRef(patroActual)
  patroRef.current = patroActual

  const parar = useCallback((final = true) => {
    emisorRef.current?.cerrar(final)
    emisorRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setStream(null)
    setId('')
    setEspectadores(0)
    setModo('peerjs')
    setCfId('')
    setResumenCf(null)
    setFase('inactivo')
  }, [])

  /** `sinVideo`: solo marcador (el host no usa la cámara). */
  const empezar = useCallback(async (conSonido: boolean, sinVideo = false) => {
    setError('')
    setFase('pidiendo')
    let s: MediaStream | null = null
    if (!sinVideo) {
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
    }
    streamRef.current = s
    setStream(s)
    setAvisoCf('')
    // Club Pro: directo por Cloudflare (SFU). Si algo falla, se cae a PeerJS con aviso.
    if (s && modoRemoto && !opcionesRef.current.roles && !opcionesRef.current.idFijo) {
      const elegible = await elegibleCf()
      if (modoEmision({ servidor: modoRemoto, elegible: elegible !== null, conVideo: true, conRoles: false }) === 'cf') {
        try {
          const cf = await iniciarEmisorCf({
            stream: s,
            idPalazo: generarIdEmision(aleatorio),
            estadoInicial: estadoRef.current,
            patroInicial: patroRef.current,
            onResumen: (r) => { setResumenCf(r); setEspectadores(r.espectadores) },
            onError: (m) => setError(m),
          })
          emisorRef.current = cf
          setId(cf.id)
          setCfId(cf.cfId)
          setModo('cf')
          setFase('emitiendo')
          return
        } catch (err) {
          setAvisoCf(avisoFallbackEmisor(err instanceof ErrorDirectoCf ? err.codigo : 'red') ?? '')
        }
      }
    }
    try {
      const e = await iniciarEmisor({
        stream: s,
        estadoInicial: estadoRef.current,
        patroInicial: patroRef.current,
        idFijo: opcionesRef.current.idFijo,
        roles: opcionesRef.current.roles,
        alOrden: (o) => opcionesRef.current.alOrden?.(o),
        alEstadoRemoto: (x) => opcionesRef.current.alEstadoRemoto?.(x),
        onEspectadores: setEspectadores,
        onError: (m) => setError(m),
      })
      emisorRef.current = e
      setId(e.id)
      setFase('emitiendo')
    } catch (err) {
      s?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setStream(null)
      setError(err instanceof Error ? err.message : 'No se pudo iniciar la emisión.')
      setFase('error')
    }
  }, [])

  const clave = JSON.stringify(estado)
  useEffect(() => { emisorRef.current?.publicar(estadoRef.current) }, [clave])
  const clavePatroDatos = JSON.stringify(patroActual)
  useEffect(() => { emisorRef.current?.publicarPatro(patroRef.current) }, [clavePatroDatos, fase])
  useEffect(() => () => {
    emisorRef.current?.cerrar(false)
    streamRef.current?.getTracks().forEach((t) => t.stop())
  }, [])
  useWakeLock(fase === 'emitiendo')

  const publicar = useCallback((e: EstadoDirecto) => emisorRef.current?.publicar(e), [])
  const publicarRec = useCallback((r: EstadoRec, ms: number) => emisorRef.current?.publicarRec(r, ms), [])

  return { fase, error, id, espectadores, stream, empezar, parar, publicar, publicarRec, modo, cfId, resumenCf, avisoCf }
}

/* ----------------------------- Espectador ----------------------------- */

export type ConexionVer = 'conectando' | 'conectado' | 'no-disponible' | 'perdida' | 'fin' | 'rechazado'

/** Espera entre sondeos cuando todavía no hay nadie emitiendo (el enlace puede enviarse antes del partido). */
export const SONDEO_MS = 8000

interface OpcionesEspectador {
  /** Rol que se pide al host (por defecto, espectador). equipo y anotador necesitan token. */
  rol?: RolDirecto
  token?: string
  /** false: no se conecta (p. ej. el dispositivo pasa a ser host) */
  activo?: boolean
}

/** Hook del cliente: conecta con el host, pide su rol, recibe el marcador, el vídeo y (anotador) puede mandar órdenes. */
export function useEspectador(idEmisor: string, opciones: OpcionesEspectador = {}) {
  const { rol = 'espectador', token, activo = true } = opciones
  const [conexion, setConexion] = useState<ConexionVer>('conectando')
  const [datos, setDatos] = useState<EstadoDirecto | null>(null)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [rolConcedido, setRolConcedido] = useState<RolConcedido | null>(null)
  const [rec, setRec] = useState<{ estado: EstadoRec; ms: number }>({ estado: 'inactivo', ms: 0 })
  const [patro, setPatro] = useState<DatosPatro>(SIN_PATRO)
  const [ronda, setRonda] = useState(0)
  const [agotado, setAgotado] = useState(false)
  const intentos = useRef(0)
  const conexionRef = useRef<DataConnection | null>(null)

  useEffect(() => {
    if (!activo) {
      // Sin conexión (el dispositivo es host): no quedan restos de la conexión anterior
      setRolConcedido(null)
      setConexion('conectando')
      setStream(null)
      setDatos(null)
      setPatro(SIN_PATRO)
      return
    }
    let vivo = true
    let fin = false
    let temporizador: ReturnType<typeof setTimeout> | undefined
    setRolConcedido(null)
    setConexion((c) => (c === 'fin' || c === 'no-disponible' ? c : 'conectando'))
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
      conexionRef.current = conn
      conn.on('open', () => {
        if (!vivo) return
        intentos.current = 0
        setConexion('conectado')
        conn.send({ t: 'hello', rol, ...(token ? { token } : {}) } satisfies MensajeDirecto)
      })
      conn.on('data', (raw) => {
        const m = validarMensaje(raw)
        if (!m || !vivo) return
        if (m.t === 'fin') { fin = true; setConexion('fin'); return }
        if (m.t === 'rol') {
          setRolConcedido(m.rol)
          if (m.rol === 'rechazado') { fin = true; setConexion('rechazado') }
          return
        }
        if (m.t === 'rec') { setRec({ estado: m.estado, ms: m.ms }); return }
        if (m.t === 'patro') { const d = datosDeMensajePatro(m); setPatro((a) => (clavePatro(a) === clavePatro(d) && a.mostrar === d.mostrar ? a : d)); return }
        if (m.t !== 'estado') return
        setDatos({ v: m.v, terminado: m.terminado, nombreA: m.nombreA, nombreB: m.nombreB, puntoOro: m.puntoOro, puntos: m.puntos, jugadores: m.jugadores, detalles: m.detalles })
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
      if (e.type === 'peer-unavailable') {
        setConexion('no-disponible')
        // Aún no hay emisor: se sigue sondeando por si el partido empieza después de enviar el enlace
        clearTimeout(temporizador)
        temporizador = setTimeout(() => { if (vivo) setRonda((r) => r + 1) }, SONDEO_MS)
        return
      }
      reintentar()
    })
    return () => {
      vivo = false
      clearTimeout(temporizador)
      conexionRef.current = null
      peer.destroy()
    }
  }, [idEmisor, ronda, rol, token, activo])

  const reintentarAhora = useCallback(() => {
    intentos.current = 0
    setAgotado(false)
    setConexion('conectando')
    setRonda((r) => r + 1)
  }, [])

  /** Envía un mensaje al host (solo tiene efecto con rol anotador). false si no hay conexión abierta. */
  const enviar = useCallback((m: MensajeDirecto) => {
    const c = conexionRef.current
    if (!c || !c.open) return false
    c.send(m)
    return true
  }, [])

  return { conexion, datos, stream, reintentarAhora, agotado, rolConcedido, rec, enviar, patro }
}
