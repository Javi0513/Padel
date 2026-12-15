/**
 * Grabación de vídeo en el navegador (MediaRecorder) para el emisor y los espectadores.
 *
 * Marcador incrustado: se dibuja el vídeo y el marcador (estilo TV) en un canvas de 1280x720 y se graba
 * `canvas.captureStream()` más las pistas de audio del origen. «Sin marcador» graba el stream de origen tal cual.
 *
 * JUGADAS DE 15 s (decisión de diseño): un MediaRecorder con timeslice NO sirve como buffer circular, porque
 * solo el primer fragmento lleva la cabecera (webm/mp4) y los demás no empiezan en un fotograma clave, así que
 * recortar «los últimos N fragmentos» no da un archivo reproducible. Se usan DOS GRABADORES SOLAPADOS: cada uno
 * graba segmentos de 30 s y están desfasados 15 s, de modo que siempre hay uno con entre 15 y 30 s de vídeo
 * (empieza en su propia cabecera y por tanto es un archivo válido). Al pulsar «Guardar jugada» se vuelcan los
 * datos del grabador más antiguo (`requestData`) sin pararlo. El clip dura, por tanto, 15–30 s e incluye
 * siempre los últimos 15 s. Cuando un segmento llega a 30 s se descarta y se arranca otro.
 */
import { textoPuntos, type EstadoMarcador } from './puntuacion'

export const BITRATE_VIDEO = 2_500_000
export const BITRATE_CLIP = 2_000_000
export const BITRATE_AUDIO = 96_000
export const CLIP_MS = 15_000
export const TIMESLICE_MS = 1000
export const ANCHO = 1280
export const ALTO = 720

/* ----------------------------- Funciones puras ----------------------------- */

/** Orden de preferencia: mp4 (se reproduce en cualquier sitio) y, si no, webm. */
export const MIMES_CANDIDATOS = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
]

export function elegirMime(soporta: (mime: string) => boolean): string | null {
  return MIMES_CANDIDATOS.find((m) => soporta(m)) ?? null
}

export const extensionDeMime = (mime: string): 'mp4' | 'webm' => (/mp4/i.test(mime) ? 'mp4' : 'webm')

/** «mm:ss» o «h:mm:ss». */
export function formatoTiempo(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const dos = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${dos(m)}:${dos(s)}` : `${dos(m)}:${dos(s)}`
}

export function nombreArchivo(prefijo: string, extension: string, fecha: Date): string {
  const dos = (n: number) => String(n).padStart(2, '0')
  const f = `${fecha.getFullYear()}${dos(fecha.getMonth() + 1)}${dos(fecha.getDate())}-${dos(fecha.getHours())}${dos(fecha.getMinutes())}${dos(fecha.getSeconds())}`
  return `${prefijo}-${f}.${extension}`
}

export function tamanoLegible(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

/** Un segmento de clip se descarta al llegar al doble del clip (así siempre hay otro con ≥ clipMs de datos). */
export const segmentoCaducado = (inicio: number, ahora: number, clipMs = CLIP_MS) => ahora - inicio >= 2 * clipMs

/**
 * Qué segmento usar para «Guardar jugada»: el más antiguo que ya tenga al menos `clipMs`; si ninguno llega,
 * el más antiguo que exista (clip más corto). Devuelve -1 si no hay segmentos.
 */
export function elegirSegmento(inicios: (number | null)[], ahora: number, clipMs = CLIP_MS): number {
  let mejor = -1
  for (let i = 0; i < inicios.length; i++) {
    const ini = inicios[i]
    if (ini === null) continue
    if (ahora - ini >= 2 * clipMs) continue // a punto de descartarse
    if (mejor === -1 || ini < (inicios[mejor] as number)) mejor = i
  }
  return mejor
}

export interface FilaDatosMarcador { nombre: string; sets: number[]; juegos: number; puntos: string }
export interface DatosMarcador { filas: [FilaDatosMarcador, FilaDatosMarcador]; estado: string }

/** Lo que se dibuja en el marcador incrustado, derivado del estado del partido. */
export function datosMarcador(estado: EstadoMarcador, nombreA: string, nombreB: string): DatosMarcador {
  const [pa, pb] = textoPuntos(estado)
  return {
    filas: [
      { nombre: nombreA, sets: estado.sets.map((s) => s[0]), juegos: estado.juegos[0], puntos: pa },
      { nombre: nombreB, sets: estado.sets.map((s) => s[1]), juegos: estado.juegos[1], puntos: pb },
    ],
    estado: estado.ganador ? 'Fin del partido' : estado.tieBreak ? 'Tie-break' : '',
  }
}

export interface EntornoGuardar {
  navegador?: { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> }
  /** Si es false, no se intenta el menú de compartir (escritorio): se descarga directamente. */
  preferirCompartir?: boolean
  descargar?: (blob: Blob, nombre: string) => void
}

const esMovil = () =>
  typeof navigator !== 'undefined' && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))

function descargarDom(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Guarda el vídeo: menú de compartir con File si se puede (móvil); si no, descarga con <a download>. */
export async function guardarArchivo(blob: Blob, nombre: string, env: EntornoGuardar = {}): Promise<'compartido' | 'descargado' | 'cancelado'> {
  const nav = env.navegador ?? (typeof navigator !== 'undefined' ? navigator : undefined)
  const preferir = env.preferirCompartir ?? esMovil()
  const descargar = env.descargar ?? descargarDom
  if (preferir && nav?.share && nav.canShare && typeof File !== 'undefined') {
    const archivo = new File([blob], nombre, { type: blob.type })
    if (nav.canShare({ files: [archivo] })) {
      try {
        await nav.share({ files: [archivo], title: nombre })
        return 'compartido'
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
        /* sin permiso o sin soporte real: se descarga */
      }
    }
  }
  descargar(blob, nombre)
  return 'descargado'
}

/* ------------------------------ Soporte ------------------------------ */

export const MENSAJE_SIN_SOPORTE = 'Tu navegador no permite grabar vídeo. Prueba con una versión reciente de Chrome, Edge, Firefox o Safari.'

export function soportaGrabacion(): boolean {
  if (typeof MediaRecorder === 'undefined') return false
  return typeof MediaRecorder.isTypeSupported !== 'function' || elegirMime((m) => MediaRecorder.isTypeSupported(m)) !== null
}

function mimeElegido(): string {
  return typeof MediaRecorder.isTypeSupported === 'function' ? (elegirMime((m) => MediaRecorder.isTypeSupported(m)) ?? '') : ''
}

/* ------------------------------ Canvas ------------------------------ */

function ajustarTexto(ctx: CanvasRenderingContext2D, texto: string, max: number): string {
  if (ctx.measureText(texto).width <= max) return texto
  let t = texto
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t}…`
}

const FUENTE = '"Barlow Condensed", "Arial Narrow", sans-serif'

/** Marcador estilo TV (como la superposición de la app) dibujado en un canvas. */
export function dibujarMarcador(ctx: CanvasRenderingContext2D, d: DatosMarcador, ancho = ANCHO) {
  const k = ancho / ANCHO
  const x0 = 24 * k
  const y0 = 24 * k
  const pad = 14 * k
  const fila = 56 * k
  const nombreW = 270 * k
  const setW = 40 * k
  const juegosW = 56 * k
  const puntosW = 84 * k
  const nSets = d.filas[0].sets.length
  const w = pad * 2 + nombreW + nSets * setW + juegosW + puntosW
  const h = pad * 2 + fila * 2 + (d.estado ? 26 * k : 0)
  ctx.save()
  ctx.fillStyle = 'rgba(0,0,0,0.78)'
  ctx.beginPath()
  ctx.roundRect(x0, y0, w, h, 16 * k)
  ctx.fill()
  ctx.textBaseline = 'middle'
  d.filas.forEach((f, i) => {
    const cy = y0 + pad + fila * i + fila / 2
    let x = x0 + pad
    ctx.fillStyle = '#EEF2EE'
    ctx.font = `italic 800 ${30 * k}px ${FUENTE}`
    ctx.textAlign = 'left'
    ctx.fillText(ajustarTexto(ctx, f.nombre.toUpperCase(), nombreW - 8 * k), x, cy)
    x += nombreW
    ctx.fillStyle = '#9BA39B'
    ctx.font = `italic 700 ${28 * k}px ${FUENTE}`
    ctx.textAlign = 'center'
    for (const s of f.sets) {
      ctx.fillText(String(s), x + setW / 2, cy)
      x += setW
    }
    ctx.fillStyle = '#F4F6F7'
    ctx.font = `italic 800 ${44 * k}px ${FUENTE}`
    ctx.fillText(String(f.juegos), x + juegosW / 2, cy)
    x += juegosW
    ctx.fillStyle = '#A6F800'
    ctx.beginPath()
    ctx.roundRect(x, cy - 24 * k, puntosW, 48 * k, 10 * k)
    ctx.fill()
    ctx.fillStyle = '#050605'
    ctx.font = `italic 800 ${38 * k}px ${FUENTE}`
    ctx.fillText(f.puntos, x + puntosW / 2, cy + 1 * k)
  })
  if (d.estado) {
    ctx.fillStyle = '#A6F800'
    ctx.font = `700 ${16 * k}px ${FUENTE}`
    ctx.textAlign = 'center'
    ctx.fillText(d.estado.toUpperCase(), x0 + w / 2, y0 + h - pad - 4 * k)
  }
  ctx.restore()
}

/** Imágenes de logos ya cargadas (por URL). Con CORS anónimo para no «manchar» el canvas y poder grabarlo. */
const imagenesLogo = new Map<string, HTMLImageElement | 'cargando' | 'error'>()

/** Imagen lista para dibujar, o null si aún carga o falló (se pide una sola vez). */
export function imagenLogo(url: string): HTMLImageElement | null {
  const g = imagenesLogo.get(url)
  if (g && g !== 'cargando' && g !== 'error') return g
  if (g) return null
  if (typeof Image === 'undefined') return null
  imagenesLogo.set(url, 'cargando')
  const img = new Image()
  if (!url.startsWith('data:')) img.crossOrigin = 'anonymous'
  img.onload = () => imagenesLogo.set(url, img)
  img.onerror = () => imagenesLogo.set(url, 'error')
  img.src = url
  return null
}

/** Logo del patrocinador actual en la esquina inferior derecha (sobre fondo oscuro con pastilla clara), sin tapar el marcador. */
export function dibujarPatrocinador(ctx: CanvasRenderingContext2D, img: CanvasImageSource, tam: { width: number; height: number }, ancho = ANCHO, alto = ALTO) {
  const k = ancho / ANCHO
  const maxW = 190 * k
  const maxH = 56 * k
  const esc = Math.min(maxW / tam.width, maxH / tam.height, 1)
  const w = tam.width * esc
  const h = tam.height * esc
  const pad = 8 * k
  const etq = 14 * k
  const cajaW = Math.max(w + pad * 2 + 12 * k, 120 * k)
  const cajaH = etq + h + pad * 2 + 10 * k
  const x0 = ancho - cajaW - 24 * k
  const y0 = alto - cajaH - 24 * k
  ctx.save()
  ctx.fillStyle = 'rgba(5,6,5,0.66)'
  ctx.beginPath()
  ctx.roundRect(x0, y0, cajaW, cajaH, 12 * k)
  ctx.fill()
  ctx.fillStyle = 'rgba(238,242,238,0.82)'
  ctx.font = `700 ${10.5 * k}px ${FUENTE}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PATROCINADO POR', x0 + cajaW / 2, y0 + pad + etq / 2 - 1 * k)
  const cy = y0 + pad + etq + 4 * k
  ctx.fillStyle = 'rgba(255,255,255,0.93)'
  ctx.beginPath()
  ctx.roundRect(x0 + (cajaW - w) / 2 - 6 * k, cy - 3 * k, w + 12 * k, h + 6 * k, 8 * k)
  ctx.fill()
  ctx.drawImage(img, x0 + (cajaW - w) / 2, cy, w, h)
  ctx.restore()
}

/** Compone vídeo + marcador en un canvas fijo de 1280x720 y lo expone como MediaStream. */
export class Compositor {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private timer: ReturnType<typeof setInterval> | undefined
  private stream: MediaStream | null = null

  constructor(private getVideo: () => HTMLVideoElement | null, private getMarcador: () => DatosMarcador | null, private getPatrocinador: () => { url: string } | null = () => null) {
    this.canvas = document.createElement('canvas')
    this.canvas.width = ANCHO
    this.canvas.height = ALTO
    const ctx = this.canvas.getContext('2d')
    if (!ctx || typeof this.canvas.captureStream !== 'function') throw new Error(MENSAJE_SIN_SOPORTE)
    this.ctx = ctx
  }

  iniciar(fps = 30): MediaStream {
    this.dibujar()
    this.stream = this.canvas.captureStream(fps)
    this.timer = setInterval(() => this.dibujar(), 1000 / fps)
    return this.stream
  }

  dibujar() {
    const { ctx } = this
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, ANCHO, ALTO)
    const v = this.getVideo()
    if (v && v.readyState >= 2 && v.videoWidth > 0) {
      const esc = Math.min(ANCHO / v.videoWidth, ALTO / v.videoHeight)
      const w = v.videoWidth * esc
      const h = v.videoHeight * esc
      ctx.drawImage(v, (ANCHO - w) / 2, (ALTO - h) / 2, w, h)
    }
    const m = this.getMarcador()
    if (m) dibujarMarcador(ctx, m)
    const p = this.getPatrocinador()
    const img = p ? imagenLogo(p.url) : null
    if (img && img.naturalWidth > 0) dibujarPatrocinador(ctx, img, { width: img.naturalWidth, height: img.naturalHeight })
  }

  detener() {
    clearInterval(this.timer)
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
  }
}

/* ------------------------- Segmentos de MediaRecorder ------------------------- */

function pedirDatos(rec: MediaRecorder, timeoutMs = 1500): Promise<void> {
  return new Promise((resolve) => {
    if (rec.state === 'inactive') return resolve()
    const fin = () => {
      rec.removeEventListener('dataavailable', fin)
      clearTimeout(t)
      resolve()
    }
    const t = setTimeout(fin, timeoutMs)
    rec.addEventListener('dataavailable', fin)
    try { rec.requestData() } catch { fin() }
  })
}

/** Un MediaRecorder que acumula sus fragmentos (empezando por la cabecera): es un archivo válido en cualquier momento. */
export class Segmento {
  readonly rec: MediaRecorder
  private chunks: Blob[] = []
  readonly tipo: string

  constructor(stream: MediaStream, mime: string, bitrate: number, readonly inicio: number) {
    const opciones: MediaRecorderOptions = { videoBitsPerSecond: bitrate, audioBitsPerSecond: BITRATE_AUDIO, ...(mime ? { mimeType: mime } : {}) }
    this.rec = new MediaRecorder(stream, opciones)
    this.tipo = (this.rec.mimeType || mime || 'video/webm').split(';')[0]
    this.rec.ondataavailable = (e) => { if (e.data.size > 0) this.chunks.push(e.data) }
    this.rec.start(TIMESLICE_MS)
  }

  get estado() { return this.rec.state }
  pausar() { if (this.rec.state === 'recording') this.rec.pause() }
  reanudar() { if (this.rec.state === 'paused') this.rec.resume() }

  /** Archivo con lo grabado hasta ahora, sin parar el grabador. */
  async instantanea(): Promise<Blob> {
    await pedirDatos(this.rec)
    return new Blob(this.chunks, { type: this.tipo })
  }

  /** Para el grabador y devuelve el archivo completo. */
  finalizar(): Promise<Blob> {
    return new Promise((resolve) => {
      const listo = () => resolve(new Blob(this.chunks, { type: this.tipo }))
      if (this.rec.state === 'inactive') return listo()
      this.rec.addEventListener('stop', listo, { once: true })
      try { this.rec.stop() } catch { listo() }
    })
  }

  /** Para y descarta todo. */
  descartar() {
    this.rec.ondataavailable = null
    try { if (this.rec.state !== 'inactive') this.rec.stop() } catch { /* ya parado */ }
    this.chunks = []
  }
}

/** Buffer de jugadas: dos segmentos solapados (ver la nota del principio del archivo). */
export class BufferClips {
  private segmentos: (Segmento | null)[] = [null, null]
  private t0 = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private guardando = false

  constructor(private stream: MediaStream, private mime: string, private ahora: () => number = Date.now, private clipMs = CLIP_MS) {}

  iniciar() {
    this.t0 = this.ahora()
    this.segmentos[0] = new Segmento(this.stream, this.mime, BITRATE_CLIP, this.t0)
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private tick() {
    if (this.guardando) return
    const ahora = this.ahora()
    if (!this.segmentos[1] && ahora - this.t0 >= this.clipMs) this.segmentos[1] = new Segmento(this.stream, this.mime, BITRATE_CLIP, ahora)
    this.segmentos.forEach((s, i) => {
      if (s && segmentoCaducado(s.inicio, ahora, this.clipMs)) {
        s.descartar()
        this.segmentos[i] = new Segmento(this.stream, this.mime, BITRATE_CLIP, ahora)
      }
    })
  }

  /** Segundos de vídeo disponibles para una jugada (hasta 30). */
  disponibleMs(): number {
    const i = elegirSegmento(this.segmentos.map((s) => s?.inicio ?? null), this.ahora(), this.clipMs)
    return i === -1 ? 0 : this.ahora() - (this.segmentos[i] as Segmento).inicio
  }

  async guardar(): Promise<{ blob: Blob; duracionMs: number }> {
    const i = elegirSegmento(this.segmentos.map((s) => s?.inicio ?? null), this.ahora(), this.clipMs)
    const seg = i === -1 ? null : this.segmentos[i]
    if (!seg) throw new Error('Todavía no hay vídeo para guardar la jugada.')
    this.guardando = true
    try {
      const blob = await seg.instantanea()
      if (blob.size === 0) throw new Error('Todavía no hay vídeo para guardar la jugada.')
      return { blob, duracionMs: this.ahora() - seg.inicio }
    } finally {
      this.guardando = false
    }
  }

  detener() {
    clearInterval(this.timer)
    this.segmentos.forEach((s) => s?.descartar())
    this.segmentos = [null, null]
  }
}

/* ------------------------------- Sesión ------------------------------- */

export interface ResultadoGrabacion {
  blob: Blob
  nombre: string
  extension: 'mp4' | 'webm'
  duracionMs: number
}

export interface OpcionesSesion {
  getOrigen: () => MediaStream | null
  getVideo: () => HTMLVideoElement | null
  getMarcador: () => DatosMarcador | null
  /** Logo actual del patrocinador (null = ninguno); solo se dibuja con marcador incrustado */
  getPatrocinador?: () => { url: string } | null
  alCambiar: () => void
}

export type EstadoGrabacion = 'inactivo' | 'grabando' | 'pausado'

interface Fuente { origen: MediaStream; stream: MediaStream; conMarcador: boolean; compositor: Compositor | null }

/** Orquesta la grabación completa, el buffer de jugadas y la fuente (canvas o stream directo). Sin React. */
export class SesionGrabacion {
  estado: EstadoGrabacion = 'inactivo'
  conMarcador = true
  clipsActivos = false
  private fuente: Fuente | null = null
  private completo: Segmento | null = null
  private clips: BufferClips | null = null
  private acumulado = 0
  private desde = 0
  private mime = ''

  constructor(private op: OpcionesSesion) {}

  duracionMs(): number {
    return this.acumulado + (this.estado === 'grabando' ? Date.now() - this.desde : 0)
  }

  private asegurarFuente(): Fuente {
    const origen = this.op.getOrigen()
    if (!origen) throw new Error('Primero activa la cámara o espera a que llegue el vídeo.')
    const f = this.fuente
    if (f && f.origen === origen && f.conMarcador === this.conMarcador) return f
    this.liberarFuente()
    let nueva: Fuente
    if (this.conMarcador) {
      const compositor = new Compositor(this.op.getVideo, this.op.getMarcador, this.op.getPatrocinador)
      const lienzo = compositor.iniciar(30)
      nueva = { origen, conMarcador: true, compositor, stream: new MediaStream([...lienzo.getVideoTracks(), ...origen.getAudioTracks()]) }
    } else {
      nueva = { origen, conMarcador: false, compositor: null, stream: origen }
    }
    this.fuente = nueva
    return nueva
  }

  private liberarFuente() {
    this.fuente?.compositor?.detener()
    this.fuente = null
  }

  private soltarSiLibre() {
    if (this.estado === 'inactivo' && !this.clips) this.liberarFuente()
  }

  /** Cambia entre «con marcador» y «sin marcador». No se puede con una grabación en marcha. */
  fijarMarcador(valor: boolean): boolean {
    if (this.estado !== 'inactivo') return false
    this.conMarcador = valor
    if (this.clips) {
      this.activarClips(false)
      this.activarClips(true)
    }
    this.op.alCambiar()
    return true
  }

  empezar() {
    if (this.estado !== 'inactivo') return
    if (!soportaGrabacion()) throw new Error(MENSAJE_SIN_SOPORTE)
    const f = this.asegurarFuente()
    this.mime = mimeElegido()
    this.completo = new Segmento(f.stream, this.mime, BITRATE_VIDEO, Date.now())
    this.acumulado = 0
    this.desde = Date.now()
    this.estado = 'grabando'
    this.op.alCambiar()
  }

  pausar() {
    if (this.estado !== 'grabando') return
    this.acumulado += Date.now() - this.desde
    this.completo?.pausar()
    this.estado = 'pausado'
    this.op.alCambiar()
  }

  reanudar() {
    if (this.estado !== 'pausado') return
    this.completo?.reanudar()
    this.desde = Date.now()
    this.estado = 'grabando'
    this.op.alCambiar()
  }

  private resultado(blob: Blob, prefijo: string, duracionMs: number): ResultadoGrabacion {
    const extension = extensionDeMime(blob.type || this.mime)
    return { blob, extension, duracionMs, nombre: nombreArchivo(prefijo, extension, new Date()) }
  }

  /** Archivo con lo grabado hasta ahora, sin interrumpir la grabación. */
  async instantanea(): Promise<ResultadoGrabacion | null> {
    if (!this.completo) return null
    const blob = await this.completo.instantanea()
    return blob.size ? this.resultado(blob, 'palazo-partido', this.duracionMs()) : null
  }

  async parar(): Promise<ResultadoGrabacion | null> {
    const seg = this.completo
    if (!seg || this.estado === 'inactivo') return null
    const duracion = this.duracionMs()
    this.completo = null
    this.estado = 'inactivo'
    this.acumulado = 0
    const blob = await seg.finalizar()
    this.soltarSiLibre()
    this.op.alCambiar()
    return blob.size ? this.resultado(blob, 'palazo-partido', duracion) : null
  }

  activarClips(activar: boolean) {
    if (activar === !!this.clips) return
    if (activar) {
      if (!soportaGrabacion()) throw new Error(MENSAJE_SIN_SOPORTE)
      const f = this.asegurarFuente()
      this.mime = this.mime || mimeElegido()
      this.clips = new BufferClips(f.stream, mimeElegido())
      this.clips.iniciar()
    } else {
      this.clips?.detener()
      this.clips = null
      this.soltarSiLibre()
    }
    this.clipsActivos = !!this.clips
    this.op.alCambiar()
  }

  clipDisponibleMs(): number {
    return this.clips?.disponibleMs() ?? 0
  }

  async guardarJugada(): Promise<ResultadoGrabacion> {
    if (!this.clips) throw new Error('Activa las jugadas de 15 s para poder guardarlas.')
    const { blob, duracionMs } = await this.clips.guardar()
    return this.resultado(blob, 'palazo-jugada', duracionMs)
  }

  /** Libera grabadores, canvas y temporizadores (al salir de la pantalla). */
  liberar() {
    this.completo?.descartar()
    this.completo = null
    this.clips?.detener()
    this.clips = null
    this.estado = 'inactivo'
    this.clipsActivos = false
    this.liberarFuente()
  }
}
