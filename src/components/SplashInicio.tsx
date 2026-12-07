import { useEffect, useRef } from 'react'
import { APP_NAME, APP_SLOGAN, AUTOR, AUTOR_LOGO, FIRMA } from '../brand'
import { T } from '../lib/inicioTiempos'
import { construirSonidoInicio, type SonidoInicio } from '../lib/sonidoInicio'
import '../splash.css'

const NEON = '166,248,0'
const base = import.meta.env.BASE_URL
const lim = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const easeOut = (p: number) => 1 - (1 - p) * (1 - p) * (1 - p)
/** Muelle amortiguado: 0 -> 1 con rebote (overshoot ~13 %). */
const muelle = (p: number) => 1 - Math.exp(-7 * p) * Math.cos(11 * p)

/** PRNG determinista: mismas chispas en cada arranque. */
function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const N_PART = 56 // ≤ 60
const COLORES = ['255,255,255', '214,255,120', NEON, NEON, '108,192,0']
const PALA = new Path2D('M0 -205 C92 -205 128 -145 128 -75 C128 0 76 52 26 92 L-26 92 C-76 52 -128 0 -128 -75 C-128 -145 -92 -205 0 -205 Z')
const PALA_MANGO = new Path2D('M-20 114 L20 114 L20 212 Q20 226 6 226 L-6 226 Q-20 226 -20 212 Z')

interface Props { reducido: boolean; sonido: boolean; onFin(): void }

export function SplashInicio({ reducido, sonido, onFin }: Props) {
  const raiz = useRef<HTMLDivElement>(null)
  const estage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const destello = useRef<HTMLDivElement>(null)
  const caja = useRef<HTMLDivElement>(null)
  const brillo = useRef<HTMLDivElement>(null)
  const logo = useRef<HTMLImageElement>(null)
  const eslogan = useRef<HTMLParagraphElement>(null)
  const firma = useRef<HTMLDivElement>(null)
  const saltarRef = useRef<() => void>(() => {})
  const tocarRef = useRef<() => void>(() => {})

  useEffect(() => {
    const el = raiz.current!
    const rootApp = document.getElementById('root')
    rootApp?.setAttribute('inert', '') // el foco no entra en la app mientras dura el splash
    const t0 = performance.now()
    let raf = 0
    let terminado = false
    let tSalto: number | null = null // instante (s) en que se pidió saltar
    const FUNDIDO_SALTO = 0.16

    // ---------- Audio ----------
    let ac: AudioContext | undefined
    let son: SonidoInicio | undefined
    let desbloqueado = false
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (sonido && AC) { try { ac = new AC({ latencyHint: 'interactive' }) } catch { ac = undefined } }
    const programar = () => {
      if (!ac || son || terminado || tSalto !== null || ac.state !== 'running') return
      const t = (performance.now() - t0) / 1000
      if (t > T.fin - 0.15) return
      son = construirSonidoInicio(ac, { desde: t, soloBrillo: reducido })
    }
    if (ac) { ac.onstatechange = programar; ac.resume().then(programar, () => {}); programar() }
    /** Audio bloqueado por la política de autoplay y aún sin desbloquear con un toque. */
    const audioPendiente = () => !!ac && !son && !desbloqueado && ac.state !== 'running'

    // ---------- Salto ----------
    const saltar = () => {
      if (tSalto !== null || terminado) return
      tSalto = (performance.now() - t0) / 1000
      son?.detener()
    }
    saltarRef.current = saltar
    // El primer toque con el audio bloqueado lo desbloquea (suena el resto); el segundo salta.
    tocarRef.current = () => {
      if (audioPendiente()) { desbloqueado = true; ac!.resume().then(programar, () => {}); return }
      saltar()
    }
    const teclas = (e: KeyboardEvent) => { if (!e.repeat && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) saltar() }
    document.addEventListener('keydown', teclas)

    // ---------- Dibujo ----------
    const cv = canvas.current
    const g = reducido ? null : cv?.getContext('2d') ?? null
    let w = 0, h = 0, dpr = 1, m = 0, ix = 0, iy = 0
    const medir = () => {
      w = window.innerWidth; h = window.innerHeight; m = Math.min(w, h)
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (cv) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
      const r = caja.current?.getBoundingClientRect()
      ix = r ? r.left + r.width / 2 : w / 2
      iy = r ? r.top + r.height / 2 : h / 2
    }
    medir()
    window.addEventListener('resize', medir)

    const rnd = mulberry32(0x9a1a20)
    const part = Array.from({ length: N_PART }, () => {
      const ang = rnd() * Math.PI * 2
      return { ang, v: 0.5 + rnd() * 1.1, vida: 0.45 + rnd() * 0.6, col: COLORES[Math.floor(rnd() * COLORES.length)], grosor: 1.2 + rnd() * 2.2 }
    })
    // Trayectoria de la pelota: curva cuadrática desde fuera de pantalla (izquierda) hasta el punto de impacto
    const bola = (p: number): [number, number] => {
      const x0 = -0.08 * w, y0 = iy + 0.42 * m, x1 = ix * 0.5, y1 = iy - 0.34 * m
      const q = 1 - p
      return [q * q * x0 + 2 * q * p * x1 + p * p * ix, q * q * y0 + 2 * q * p * y1 + p * p * iy]
    }
    const avance = (t: number) => { const p = lim((t - T.bolaEntra) / (T.impacto - T.bolaEntra)); return 0.3 * p + 0.7 * p * p }

    const dibujar = (t: number) => {
      if (!g) return
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.clearRect(0, 0, w, h)
      // Línea de pista tenue: se dibuja desde el centro hacia los lados
      const ap = easeOut(lim((t - T.lineaPista) / 0.35))
      g.strokeStyle = `rgba(${NEON},${0.16 * ap})`; g.lineWidth = Math.max(1, m * 0.003)
      g.beginPath()
      const yl = iy + 0.3 * m, hx = Math.max(w * 0.5, m * 0.5) * ap
      g.moveTo(ix - hx, yl); g.lineTo(ix + hx, yl)
      g.moveTo(ix - hx, iy - 0.3 * m); g.lineTo(ix + hx, iy - 0.3 * m)
      g.moveTo(ix, iy - 0.3 * m); g.lineTo(ix, yl)
      const vx = 0.46 * m * ap
      g.moveTo(ix - vx, iy - 0.3 * m); g.lineTo(ix - vx, yl)
      g.moveTo(ix + vx, iy - 0.3 * m); g.lineTo(ix + vx, yl)
      g.stroke()

      const dt = t - T.impacto
      g.globalCompositeOperation = 'lighter'
      // Resplandor de la explosión
      if (dt >= 0 && dt < 0.4) {
        const p = dt / 0.4, r = m * (0.15 + 0.5 * easeOut(p))
        const gr = g.createRadialGradient(ix, iy, 0, ix, iy, r)
        gr.addColorStop(0, `rgba(230,255,160,${0.55 * (1 - p)})`); gr.addColorStop(1, `rgba(${NEON},0)`)
        g.fillStyle = gr; g.beginPath(); g.arc(ix, iy, r, 0, 7); g.fill()
      }
      // Ondas expansivas (3 anillos)
      for (let i = 0; i < 3; i++) {
        const p = (dt - 0.02 - i * 0.07) / 0.62
        if (p <= 0 || p >= 1) continue
        g.strokeStyle = `rgba(${i === 0 ? '236,255,190' : i === 1 ? NEON : '108,192,0'},${0.9 * (1 - p)})`
        g.lineWidth = Math.max(1, (1 - p) * m * (0.032 - i * 0.008))
        g.beginPath(); g.arc(ix, iy, easeOut(p) * m * (0.85 - i * 0.12), 0, 7); g.stroke()
      }
      // Chispas
      if (dt >= 0) {
        g.lineCap = 'round'
        const k = 2.4
        const pos = (pt: (typeof part)[number], s: number) => {
          const d = pt.v * m * (1 - Math.exp(-k * s)) / k * 1.6
          return [ix + Math.cos(pt.ang) * d, iy + Math.sin(pt.ang) * d + 0.05 * m * s * s] as const
        }
        for (const pt of part) {
          const f = dt / pt.vida
          if (f >= 1) continue
          const [x, y] = pos(pt, dt), [x2, y2] = pos(pt, Math.max(0, dt - 0.035))
          g.strokeStyle = `rgba(${pt.col},${Math.pow(1 - f, 1.4)})`
          g.lineWidth = pt.grosor * (1 - f * 0.6) * (m / 600 + 0.5)
          g.beginPath(); g.moveTo(x2, y2); g.lineTo(x, y); g.stroke()
        }
      }
      g.globalCompositeOperation = 'source-over'

      // Pala: se arma, golpea en el impacto (más rápida justo ahí) y sigue el movimiento
      const pa = lim((t - T.palaEmpieza) / (T.impacto - T.palaEmpieza))
      if (t >= T.palaEmpieza - 0.1 && dt < 0.3) {
        const px = ix + 0.3 * m, py = iy + 0.3 * m
        const L = Math.hypot(px - ix, py - iy), s = L / 301
        const ang = (a: number) => (a * Math.PI) / 180
        const aHit = -45
        const a = dt < 0 ? 40 + (aHit - 40) * (pa * pa) : aHit - 28 * easeOut(lim(dt / 0.2))
        const alfa = lim((t - (T.palaEmpieza - 0.1)) / 0.1) * (dt < 0 ? 1 : 1 - lim(dt / 0.14))
        for (const [da, al] of [[10, 0.18], [5, 0.3], [0, 1]] as const) {
          if (da && dt >= 0) continue
          g.save(); g.translate(px, py); g.rotate(ang(a + da)); g.scale(s, s); g.translate(0, -226)
          g.globalAlpha = alfa * al
          g.fillStyle = `rgb(${NEON})`; g.fill(PALA, 'nonzero')
          g.fillStyle = '#6CC000'; g.fillRect(-17, 88, 34, 30)
          g.fillStyle = `rgb(${NEON})`; g.fill(PALA_MANGO)
          g.fillStyle = '#080b08'
          for (const [hx, hy] of [[-32, -140], [32, -140], [-58, -88], [0, -88], [58, -88], [-32, -36], [32, -36]]) { g.beginPath(); g.arc(hx, hy, 14, 0, 7); g.fill() }
          g.restore()
        }
        g.globalAlpha = 1
      }

      // Pelota con estela
      if (t >= T.bolaEntra - 0.02 && dt < 0) {
        const p = avance(t)
        for (let k = 11; k >= 0; k--) {
          const pk = Math.max(0, p - k * 0.028)
          const [x, y] = bola(pk)
          const f = 1 - k / 12, r = m * (0.012 + 0.024 * pk) * (0.35 + 0.65 * f)
          g.fillStyle = `rgba(${k > 1 ? NEON : '230,255,150'},${0.5 * f * f})`
          g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
        }
        const [x, y] = bola(p), r = m * (0.016 + 0.028 * p)
        const gr = g.createRadialGradient(x, y, 0, x, y, r * 3)
        gr.addColorStop(0, 'rgba(214,255,90,0.55)'); gr.addColorStop(1, 'rgba(214,255,90,0)')
        g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 3, 0, 7); g.fill()
        g.fillStyle = '#D8FF3A'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
        g.strokeStyle = 'rgba(8,11,8,0.55)'; g.lineWidth = Math.max(1, r * 0.16)
        g.beginPath(); g.arc(x, y, r * 0.72, -0.9, 0.9); g.stroke()
      }
    }

    // ---------- Línea de tiempo ----------
    const fotograma = () => {
      const t = (performance.now() - t0) / 1000
      const fin = reducido ? T.redFin : T.fin
      let alfa = 1 - easeOut(lim((t - (reducido ? T.redFundido : T.fundido)) / (fin - (reducido ? T.redFundido : T.fundido))))
      if (tSalto !== null) alfa = Math.min(alfa, 1 - lim((t - tSalto) / FUNDIDO_SALTO))
      el.style.opacity = String(alfa)
      if (t >= fin || (tSalto !== null && t - tSalto >= FUNDIDO_SALTO)) { terminar(); return }

      if (reducido) {
        const pl = lim((t - T.redLogo) / (T.redLogoFin - T.redLogo))
        if (logo.current) logo.current.style.opacity = String(pl)
        if (brillo.current) brillo.current.style.opacity = String(0.7 * pl)
        const pe = lim((t - T.redEslogan) / 0.3)
        if (eslogan.current) eslogan.current.style.opacity = String(pe)
        if (firma.current) firma.current.style.opacity = String(pe)
      } else {
        dibujar(t)
        // Destello (una sola vez, ~80 ms) y sacudida
        const dt = t - T.impacto
        if (destello.current) destello.current.style.opacity = dt >= 0 && dt < T.destelloFin - T.impacto ? String(0.95 * (1 - dt / (T.destelloFin - T.impacto))) : '0'
        if (estage.current) {
          const s = dt >= 0 && dt < T.sacudidaFin - T.impacto ? Math.pow(1 - dt / (T.sacudidaFin - T.impacto), 2) * 0.012 * m : 0
          estage.current.style.transform = s ? `translate3d(${Math.sin(dt * 130) * s}px,${Math.cos(dt * 110) * s * 0.7}px,0)` : ''
        }
        // Logo: entra de golpe con escala elástica y brillo
        const pl = lim((t - T.logo) / 0.55)
        if (logo.current) {
          logo.current.style.opacity = String(t < T.logo ? 0 : lim(pl * 10))
          logo.current.style.transform = `scale(${0.3 + 0.7 * muelle(pl)})`
        }
        if (brillo.current) {
          const dl = t - T.logo
          brillo.current.style.opacity = dl < 0 ? '0' : String(0.45 + 0.55 * Math.exp(-dl * 2.2))
          brillo.current.style.transform = `scale(${0.6 + 0.4 * easeOut(lim(dl / 0.5))})`
        }
        const pe = lim((t - T.eslogan) / 0.28)
        if (eslogan.current) { eslogan.current.style.opacity = String(pe); eslogan.current.style.transform = `translate3d(0,${(1 - easeOut(pe)) * 14}px,0)` }
        const pf = lim((t - T.firma) / 0.28)
        if (firma.current) { firma.current.style.opacity = String(pf); firma.current.style.transform = `translate3d(0,${(1 - easeOut(pf)) * 10}px,0)` }
      }
      raf = requestAnimationFrame(fotograma)
    }
    function terminar() {
      if (terminado) return
      terminado = true
      cancelAnimationFrame(raf)
      son?.detener()
      const c = ac
      if (c) setTimeout(() => { void c.close().catch(() => {}) }, 150)
      rootApp?.removeAttribute('inert')
      onFin()
    }
    raf = requestAnimationFrame(fotograma)

    return () => {
      terminado = true
      cancelAnimationFrame(raf)
      document.removeEventListener('keydown', teclas)
      window.removeEventListener('resize', medir)
      son?.detener()
      const c = ac
      if (c) { c.onstatechange = null; setTimeout(() => { void c.close().catch(() => {}) }, 150) }
      rootApp?.removeAttribute('inert')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div ref={raiz} className={`splash${reducido ? ' reducido' : ''}`} role="status" aria-label={`Animación de inicio de ${APP_NAME}`} data-testid="splash" onPointerUp={() => tocarRef.current()}>
      <span className="splash-solo-lectores">{APP_NAME}. {APP_SLOGAN}</span>
      <div ref={estage} className="splash-estage" aria-hidden="true">
        {!reducido && <canvas ref={canvas} className="splash-canvas" />}
        <div className="splash-centro">
          <div ref={caja} className="splash-logo-caja">
            <div ref={brillo} className="splash-brillo" />
            <img ref={logo} className="splash-logo" src={`${base}brand/palazo-logo.svg`} alt="" draggable={false} />
          </div>
          <p ref={eslogan} className="splash-eslogan">{APP_SLOGAN}</p>
          <div ref={firma} className="splash-firma"><img src={`${base}${AUTOR_LOGO}`} alt="" width={24} height={24} /><span>{FIRMA.replace(AUTOR, '')}<strong>{AUTOR}</strong></span></div>
        </div>
      </div>
      {!reducido && <div ref={destello} className="splash-destello" aria-hidden="true" />}
      <button type="button" className="splash-saltar" onPointerUp={(e) => e.stopPropagation()} onClick={() => saltarRef.current()}>Saltar</button>
    </div>
  )
}
