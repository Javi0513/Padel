import { useCallback, useEffect, useReducer, useRef, useState, type RefObject } from 'react'
import { marcarHito } from '../data/acciones'
import { MENSAJE_SIN_SOPORTE, SesionGrabacion, guardarArchivo, soportaGrabacion, type DatosMarcador, type ResultadoGrabacion } from './grabacion'

interface Opciones {
  /** Stream de origen (cámara del emisor o vídeo remoto del espectador) */
  origen: MediaStream | null
  video: RefObject<HTMLVideoElement | null>
  /** Marcador actual; null si no hay (no se dibuja) */
  marcador: DatosMarcador | null
}

const msg = (e: unknown) => (e instanceof Error ? e.message : 'No se pudo completar la grabación.')

/** Hook de grabación para Emitir y los espectadores. */
export function useGrabacion({ origen, video, marcador }: Opciones) {
  const [, redibujar] = useReducer((n: number) => n + 1, 0)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [terminada, setTerminada] = useState<ResultadoGrabacion | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const origenRef = useRef(origen)
  const marcadorRef = useRef(marcador)
  origenRef.current = origen
  marcadorRef.current = marcador
  const [soportado] = useState(soportaGrabacion)
  const [sesion] = useState(() => new SesionGrabacion({
    getOrigen: () => origenRef.current,
    getVideo: () => video.current,
    getMarcador: () => marcadorRef.current,
    alCambiar: redibujar,
  }))

  // el reloj de la grabación avanza mientras graba
  useEffect(() => {
    if (sesion.estado !== 'grabando' && !sesion.clipsActivos) return
    const t = setInterval(redibujar, 500)
    return () => clearInterval(t)
  })
  useEffect(() => () => sesion.liberar(), [sesion])

  const intentar = useCallback(async (f: () => void | Promise<void>) => {
    setError('')
    setAviso('')
    try { await f() } catch (e) { setError(msg(e)) }
  }, [])

  const parar = useCallback(async (): Promise<ResultadoGrabacion | null> => {
    let r: ResultadoGrabacion | null = null
    await intentar(async () => {
      setOcupado(true)
      r = await sesion.parar()
      if (r) { setTerminada(r); marcarHito('grabado') }
    })
    setOcupado(false)
    return r
  }, [sesion, intentar])

  // si el vídeo de origen desaparece (cámara apagada, emisión terminada), se cierra la grabación y se conserva el archivo
  useEffect(() => {
    if (!origen && sesion.estado !== 'inactivo') void parar()
    if (!origen && sesion.clipsActivos) sesion.activarClips(false)
  }, [origen, sesion, parar])

  const guardar = useCallback(async (r: ResultadoGrabacion) => {
    await intentar(async () => {
      const res = await guardarArchivo(r.blob, r.nombre)
      if (res === 'descargado') setAviso(`Descargado: ${r.nombre}`)
      else if (res === 'compartido') setAviso('Vídeo compartido')
    })
  }, [intentar])

  return {
    soportado,
    mensajeSinSoporte: MENSAJE_SIN_SOPORTE,
    estado: sesion.estado,
    duracionMs: sesion.duracionMs(),
    conMarcador: sesion.conMarcador,
    clipsActivos: sesion.clipsActivos,
    clipDisponibleMs: sesion.clipDisponibleMs(),
    terminada,
    error,
    aviso,
    ocupado,
    fijarMarcador: (v: boolean) => sesion.fijarMarcador(v),
    empezar: () => { setTerminada(null); void intentar(() => sesion.empezar()) },
    pausar: () => sesion.pausar(),
    reanudar: () => sesion.reanudar(),
    parar,
    /** Guarda lo grabado hasta ahora sin parar. */
    guardarAhora: () => intentar(async () => {
      const r = await sesion.instantanea()
      if (!r) throw new Error('Todavía no hay vídeo grabado.')
      await guardar(r)
    }),
    guardarTerminada: () => (terminada ? guardar(terminada) : Promise.resolve()),
    descartarTerminada: () => setTerminada(null),
    guardar,
    activarClips: (v: boolean) => { void intentar(() => sesion.activarClips(v)) },
    guardarJugada: () => intentar(async () => {
      setOcupado(true)
      try { await guardar(await sesion.guardarJugada()) } finally { setOcupado(false) }
    }),
  }
}

export type Grabacion = ReturnType<typeof useGrabacion>
