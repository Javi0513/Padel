/**
 * «Ding» corto y suave de las novedades (Web Audio, mismo estilo sintetizado que sonidoInicio.ts):
 * dos senos agudos (Mi6 y La6) con ataque rápido y caída exponencial. Dura ≤ 0,4 s.
 */
export const DURACION_DING = 0.4
const MASTER = 0.35

export function construirDing(ctx: BaseAudioContext, inicio = ctx.currentTime): { duracion: number; detener(): void } {
  const t = inicio + 0.005
  const master = ctx.createGain()
  master.gain.value = MASTER
  const lim = ctx.createDynamicsCompressor()
  lim.threshold.value = -10; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1
  master.connect(lim)
  lim.connect(ctx.destination)
  const fuentes: OscillatorNode[] = []
  ;[[1318.5, 0, 0.3], [1760, 0.07, 0.3]].forEach(([f, d, vida]) => {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t + d)
    g.gain.exponentialRampToValueAtTime(0.5, t + d + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + d + vida)
    o.connect(g); g.connect(master)
    o.start(t + d); o.stop(t + d + vida + 0.02)
    fuentes.push(o)
  })
  return {
    duracion: DURACION_DING,
    detener() {
      const n = ctx.currentTime
      try { master.gain.cancelScheduledValues(n); master.gain.setValueAtTime(master.gain.value, n); master.gain.linearRampToValueAtTime(0, n + 0.05) } catch { /* cerrado */ }
      for (const f of fuentes) { try { f.stop(n + 0.06) } catch { /* ya parada */ } }
    },
  }
}

/** Reproduce el ding solo si el audio ya está desbloqueado (no fuerza nada). Devuelve la función que lo libera. */
export function sonarDing(): () => void {
  const AC = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return () => {}
  let ac: AudioContext
  try { ac = new AC({ latencyHint: 'interactive' }) } catch { return () => {} }
  let cerrado = false
  const cerrar = () => { if (!cerrado) { cerrado = true; void ac.close().catch(() => {}) } }
  const tocar = () => { if (ac.state === 'running' && !cerrado) { construirDing(ac); setTimeout(cerrar, (DURACION_DING + 0.2) * 1000) } else cerrar() }
  if (ac.state === 'running') tocar()
  else ac.resume().then(() => setTimeout(tocar, 0), cerrar)
  setTimeout(cerrar, 1500) // si el audio nunca se desbloquea
  return cerrar
}
