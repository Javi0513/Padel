import { describe, expect, it } from 'vitest'
import { construirSonidoInicio, DURACION_SONIDO } from './sonidoInicio'

/** Mock mínimo de BaseAudioContext que registra nodos, programa de parámetros y conexiones. */
function mockContexto() {
  const nodos: Array<{ tipo: string; conectado: unknown[]; inicios: number[]; paradas: number[] }> = []
  const eventos: Array<{ metodo: string; valor: number; t: number }> = []
  const param = (v = 0) => ({
    value: v,
    setValueAtTime(x: number, t: number) { eventos.push({ metodo: 'set', valor: x, t }) },
    linearRampToValueAtTime(x: number, t: number) { eventos.push({ metodo: 'lin', valor: x, t }) },
    exponentialRampToValueAtTime(x: number, t: number) {
      if (x <= 0) throw new Error('exponentialRamp a valor <= 0')
      eventos.push({ metodo: 'exp', valor: x, t })
    },
    cancelScheduledValues() {},
  })
  const nodo = (tipo: string, extra: object = {}) => {
    const n = { tipo, conectado: [] as unknown[], inicios: [] as number[], paradas: [] as number[],
      connect(d: unknown) { n.conectado.push(d); return d },
      start(t: number) { n.inicios.push(t) }, stop(t: number) { n.paradas.push(t) }, ...extra }
    nodos.push(n)
    return n
  }
  const destination = { tipo: 'destino' }
  const ctx = {
    currentTime: 0, sampleRate: 8000, destination,
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => nodo('fuente', { buffer: null, loop: false }),
    createBiquadFilter: () => nodo('biquad', { type: '', frequency: param(), Q: param() }),
    createGain: () => nodo('gain', { gain: param(1) }),
    createOscillator: () => nodo('osc', { type: '', frequency: param() }),
    createWaveShaper: () => nodo('shaper', { curve: null, oversample: 'none' }),
    createDynamicsCompressor: () => nodo('comp', { threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
  }
  return { ctx: ctx as unknown as BaseAudioContext, nodos, eventos, destination }
}

describe('construirSonidoInicio', () => {
  it('construye el grafo completo y llega al destino sin errores', () => {
    const { ctx, nodos, destination } = mockContexto()
    const s = construirSonidoInicio(ctx)
    expect(s.duracion).toBeLessThanOrEqual(2)
    expect(DURACION_SONIDO).toBeLessThanOrEqual(2)
    const comp = nodos.find((n) => n.tipo === 'comp')!
    expect(comp.conectado).toContain(destination)
    expect(nodos.some((n) => n.tipo === 'shaper')).toBe(true) // saturación del boom
    expect(nodos.filter((n) => n.tipo === 'osc').length).toBeGreaterThanOrEqual(6) // pock + boom + shimmer
    expect(nodos.filter((n) => n.tipo === 'fuente').length).toBe(3) // whoosh, transitorio del pock, chisporroteo
  })
  it('todas las fuentes arrancan y paran dentro de 2 s', () => {
    const { ctx, nodos } = mockContexto()
    construirSonidoInicio(ctx)
    for (const n of nodos.filter((x) => x.inicios.length)) {
      expect(n.paradas.length).toBe(1)
      expect(Math.max(...n.paradas)).toBeLessThanOrEqual(2)
      expect(Math.min(...n.inicios)).toBeGreaterThanOrEqual(0)
    }
  })
  it('master ≈ -6 dB (0,5)', () => {
    const { ctx, nodos } = mockContexto()
    construirSonidoInicio(ctx)
    const master = nodos.find((n) => n.tipo === 'gain') as unknown as { gain: { value: number } }
    expect(master.gain.value).toBeCloseTo(0.5, 2)
  })
  it('`desde` omite lo que ya pasó y adelanta el resto', () => {
    const a = mockContexto(); construirSonidoInicio(a.ctx)
    const b = mockContexto(); construirSonidoInicio(b.ctx, { desde: 1.0 })
    expect(b.nodos.length).toBeLessThan(a.nodos.length)
    const inicios = b.nodos.flatMap((n) => n.inicios)
    expect(Math.max(...inicios)).toBeLessThanOrEqual(2)
  })
  it('la versión reducida solo suena el brillo', () => {
    const { ctx, nodos } = mockContexto()
    const s = construirSonidoInicio(ctx, { soloBrillo: true })
    expect(nodos.filter((n) => n.tipo === 'fuente').length).toBe(0)
    expect(nodos.filter((n) => n.tipo === 'osc').length).toBe(4)
    expect(s.duracion).toBeLessThanOrEqual(2)
  })
  it('detener() no lanza', () => {
    const { ctx } = mockContexto()
    expect(() => construirSonidoInicio(ctx).detener()).not.toThrow()
  })
})
