import { T } from './inicioTiempos'

/**
 * Sonido de la animación de inicio, 100 % sintetizado con Web Audio (sin archivos de terceros).
 * Capas: whoosh de la pelota (ruido filtrado con barrido), «pock» seco del golpe, boom sub grave con
 * saturación suave en la explosión y un shimmer final corto. Master ≈ -6 dB y compresor/limitador.
 * Funciona sobre cualquier BaseAudioContext, así que se puede renderizar con OfflineAudioContext.
 */

export interface OpcionesSonidoInicio {
  /** Instante (s, tiempo del contexto) en el que empieza la línea de tiempo. Por defecto, ctx.currentTime. */
  inicio?: number
  /** Salta los primeros `desde` segundos de la secuencia (para sincronizar si el audio se desbloquea tarde). */
  desde?: number
  /** Nodo de salida; por defecto ctx.destination. */
  destino?: AudioNode
  /** Solo el brillo final (versión de movimiento reducido). */
  soloBrillo?: boolean
}

export interface SonidoInicio {
  /** Duración total de la secuencia (s), desde su origen. */
  duracion: number
  /** Salida del grafo (tras el limitador). */
  salida: AudioNode
  /** Corta el sonido con un fundido rápido. */
  detener(): void
}

/** Duración total del sonido (s). Debe ser ≤ 2. */
export const DURACION_SONIDO = 1.92
const MASTER = 0.5 // ≈ -6 dB

/** PRNG determinista para que el ruido sea idéntico en directo y en el render offline. */
function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function bufferRuido(ctx: BaseAudioContext, segundos: number): AudioBuffer {
  const n = Math.max(1, Math.floor(ctx.sampleRate * segundos))
  const buf = ctx.createBuffer(1, n, ctx.sampleRate)
  const d = buf.getChannelData(0)
  const r = mulberry32(0x9a1a20)
  for (let i = 0; i < n; i++) d[i] = r() * 2 - 1
  return buf
}

function curvaSaturacion(k: number): Float32Array<ArrayBuffer> {
  const n = 1024
  const c = new Float32Array(n)
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k) }
  return c
}

export function construirSonidoInicio(ctx: BaseAudioContext, op: OpcionesSonidoInicio = {}): SonidoInicio {
  const base = (op.inicio ?? ctx.currentTime) + 0.005
  const desde = Math.max(0, op.desde ?? 0)
  /** Tiempo absoluto de un instante de la secuencia; null si ya pasó (más allá del margen de gracia). */
  const cuando = (t: number, gracia = 0): number | null => (t + gracia < desde ? null : base + Math.max(0, t - desde))

  // Cadena maestra: master -> compresor/limitador -> destino
  const master = ctx.createGain()
  master.gain.value = MASTER
  const lim = ctx.createDynamicsCompressor()
  lim.threshold.value = -10
  lim.knee.value = 0
  lim.ratio.value = 20
  lim.attack.value = 0.002
  lim.release.value = 0.12
  master.connect(lim)
  lim.connect(op.destino ?? ctx.destination)
  const ruido = bufferRuido(ctx, 1)

  const fuentes: AudioScheduledSourceNode[] = []
  const iniciar = (f: AudioScheduledSourceNode, t0: number, t1: number) => { f.start(t0); f.stop(t1); fuentes.push(f) }

  const whoosh = () => {
    const t = cuando(T.bolaEntra - 0.02, 0.5); if (t === null) return
    const dur = T.impacto - T.bolaEntra + 0.05
    const src = ctx.createBufferSource(); src.buffer = ruido; src.loop = true
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4
    bp.frequency.setValueAtTime(260, t)
    bp.frequency.exponentialRampToValueAtTime(3600, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.9, t + dur * 0.85)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04)
    src.connect(bp); bp.connect(g); g.connect(master)
    iniciar(src, t, t + dur + 0.06)
  }

  const pock = () => {
    const t = cuando(T.impacto, 0.1); if (t === null) return
    // transitorio de ruido
    const n = ctx.createBufferSource(); n.buffer = ruido
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800
    const gn = ctx.createGain()
    gn.gain.setValueAtTime(0.9, t)
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.03)
    n.connect(hp); hp.connect(gn); gn.connect(master)
    iniciar(n, t, t + 0.05)
    // tono corto con caída rápida
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.setValueAtTime(880, t)
    o.frequency.exponentialRampToValueAtTime(420, t + 0.07)
    const go = ctx.createGain()
    go.gain.setValueAtTime(0.85, t)
    go.gain.exponentialRampToValueAtTime(0.0001, t + 0.11)
    o.connect(go); go.connect(master)
    iniciar(o, t, t + 0.13)
  }

  const boom = () => {
    const t = cuando(T.impacto + 0.02, 0.35); if (t === null) return
    const o = ctx.createOscillator(); o.type = 'sine'
    o.frequency.setValueAtTime(58, t)
    o.frequency.exponentialRampToValueAtTime(36, t + 0.55)
    const ws = ctx.createWaveShaper(); ws.curve = curvaSaturacion(2.2); ws.oversample = '2x'
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(1.0, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7)
    o.connect(ws); ws.connect(lp); lp.connect(g); g.connect(master)
    iniciar(o, t, t + 0.72)
    // chisporroteo de la explosión: ruido filtrado que se apaga
    const n = ctx.createBufferSource(); n.buffer = ruido
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(5200, t); bp.frequency.exponentialRampToValueAtTime(1400, t + 0.45); bp.Q.value = 0.8
    const gn = ctx.createGain()
    gn.gain.setValueAtTime(0.0001, t)
    gn.gain.exponentialRampToValueAtTime(0.3, t + 0.01)
    gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.45)
    n.connect(bp); bp.connect(gn); gn.connect(master)
    iniciar(n, t, t + 0.47)
  }

  const brillo = (t0: number) => {
    // arpegio ascendente de senos agudos (Do mayor 7), corto y suave
    const notas = [1046.5, 1318.5, 1568, 2093]
    notas.forEach((f, i) => {
      const t = cuando(t0 + i * 0.045, 0.4); if (t === null) return
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
      o.connect(g); g.connect(master)
      iniciar(o, t, t + 0.57)
    })
  }

  if (op.soloBrillo) brillo(T.redLogo + 0.25)
  else { whoosh(); pock(); boom(); brillo(T.logo + 0.38) }

  const duracion = op.soloBrillo ? T.redLogo + 0.25 + 0.135 + 0.57 : DURACION_SONIDO
  return {
    duracion,
    salida: lim,
    detener() {
      const t = ctx.currentTime
      try {
        master.gain.cancelScheduledValues(t)
        master.gain.setValueAtTime(master.gain.value, t)
        master.gain.linearRampToValueAtTime(0, t + 0.06)
      } catch { /* contexto cerrado */ }
      for (const f of fuentes) { try { f.stop(t + 0.08) } catch { /* ya parada */ } }
    },
  }
}
