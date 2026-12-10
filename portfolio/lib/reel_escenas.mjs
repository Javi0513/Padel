// Reel de presentación: grabación de las escenas de la app (modo demo) con el screencast de Chromium.
// Cada escena deja una carpeta de fotogramas JPG 780x1688 a 30 fps (pantalla 390x844 a 2x) y un JSON con su duración.
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { lanzar, servirReal, entrarDemo, REAL, SALTAR_INICIO, saltarNovedades, textoProduccion } from './comun.mjs'

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const VP = { width: 390, height: 844 }

const INYECTADO = `(() => {
  if (window.__tap) return
  const st = document.createElement('style')
  st.textContent = '::-webkit-scrollbar{display:none}.toasts{display:none!important}.cabecera{background:var(--bg)!important}.pf-tap{position:fixed;z-index:99997;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(255,255,255,.35);border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.25);pointer-events:none;animation:pf-t .7s ease-out forwards}@keyframes pf-t{from{transform:scale(1.5);opacity:0}25%{transform:scale(1);opacity:1}to{transform:scale(.85);opacity:0}}'
  document.head.appendChild(st)
  window.__tap = (x, y) => { const d = document.createElement('div'); d.className = 'pf-tap'; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 800) }
})()`

class Grabador {
  constructor(dir) { this.dir = dir; this.frames = []; this.n = 0 }
  // Chromium entrega el screencast a 1x; para tener 780x1688 se captura la superficie (Page.captureScreenshot) en bucle (~40 fps).
  async iniciar(page) {
    this.cdp = await page.context().newCDPSession(page); this.activo = true
    const una = async () => { const t = Date.now() / 1000; const m = (await this.cdp.send('Page.getLayoutMetrics')).cssVisualViewport
      const r = await this.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: m.pageX, y: m.pageY, width: 390, height: 844, scale: 2 } })
      const f = join(this.dir, `r${String(this.n++).padStart(6, '0')}.jpg`); writeFileSync(f, Buffer.from(r.data, 'base64')); this.frames.push({ f, t }) }
    await una()
    this.bucle = (async () => { while (this.activo) await una().catch(() => {}) })()
  }
  async parar() { this.activo = false; await this.bucle; this.fin = Date.now() / 1000; await this.cdp.detach().catch(() => {}) }
  // fotogramas con duración real -> 30 fps
  volcar(salida) {
    const l = []
    this.frames.forEach((fr, i) => { const fin = i + 1 < this.frames.length ? this.frames[i + 1].t : this.fin; l.push(`file '${fr.f}'`, `duration ${Math.max(0.001, fin - fr.t).toFixed(4)}`) })
    l.push(`file '${this.frames.at(-1).f}'`)
    writeFileSync(join(this.dir, 'lista.txt'), l.join('\n'))
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(this.dir, 'lista.txt'), '-vf', 'fps=30', '-q:v', '2', '-start_number', '0', join(salida, '%05d.jpg')])
    for (const f of readdirSync(this.dir)) if (f.startsWith('r')) rmSync(join(this.dir, f))
    return readdirSync(salida).filter((f) => f.endsWith('.jpg')).length
  }
}

export async function grabarEscenas(base, dirSalida, solo = []) {
  mkdirSync(dirSalida, { recursive: true })
  const browser = await lanzar()
  const quiere = (n) => !solo.length || solo.includes(n)
  const duraciones = {}
  const abrir = async (extra = {}) => {
    const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, ...extra })
    await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
    await servirReal(ctx, base) // la app se ve bajo la URL de producción
    const p = await ctx.newPage(); await entrarDemo(p, REAL)
    await p.evaluate(INYECTADO)
    return { ctx, p }
  }
  const ir = async (p, ruta, ms = 900) => { await p.goto(REAL + '#' + ruta); await p.waitForTimeout(ms); await p.evaluate(INYECTADO) }
  let marcas = []
  const toque = async (p, loc, antes = 350) => {
    await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); const x = b.x + b.width / 2, y = b.y + b.height / 2
    marcas.push({ ts: Date.now() / 1000 + antes / 1000, x, y }) // instante del clic (s) y posición en la pantalla (px CSS)
    await p.evaluate(([xx, yy]) => window.__tap(xx, yy), [x, y]); await esperar(antes); await loc.click()
  }
  const guardarInfo = (dir, g, n) => { const t0 = g.frames[0].t; writeFileSync(join(dir, 'info.json'), JSON.stringify({ fotogramas: n, toques: marcas.map((m) => ({ t: +(m.ts - t0).toFixed(2), x: Math.round(m.x), y: Math.round(m.y) })) })); marcas = [] }
  const desplazar = async (p, y, ms = 1200) => { await p.evaluate((yy) => window.scrollTo({ top: yy, behavior: 'smooth' }), y); await esperar(ms) }
  const escena = async (nombre, preparar, accion) => {
    if (!quiere(nombre)) return
    const dir = join(dirSalida, nombre); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const tmp = join(dirSalida, '_' + nombre); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
    const { ctx, p } = await abrir(); await preparar(p)
    const g = new Grabador(tmp); await g.iniciar(p); const t0 = Date.now()
    await accion(p); await g.parar()
    const n = g.volcar(dir); duraciones[nombre] = n / 30; guardarInfo(dir, g, n)
    rmSync(tmp, { recursive: true, force: true }); await ctx.close()
    console.log('escena', nombre, n, 'fotogramas')
  }
  const pestana = (p, n) => p.getByRole('tab', { name: n })

  await escena('home', (p) => ir(p, '/'), async (p) => { await esperar(500); await desplazar(p, 520, 1700); await desplazar(p, 0, 1200) })
  await escena('chat', (p) => ir(p, '/chat/p/o6', 1100), async (p) => {
    await esperar(900); await toque(p, p.getByRole('button', { name: '¡Allí estoy!' })); await esperar(1600)
  })
  await escena('jugar', (p) => ir(p, '/jugar'), async (p) => {
    await esperar(800); await toque(p, p.getByText('Partidos abiertos', { exact: true }).first()); await esperar(1400)
    await desplazar(p, 260, 1300); await esperar(600)
  })
  await escena('pend', (p) => { return ir(p, '/', 1200) }, async (p) => {
    await esperar(1500)
    await toque(p, p.locator('[data-partido=mp1]').getByRole('button', { name: /Confirmar/ })); await esperar(1900)
  })
  await escena('torneo', (p) => ir(p, '/torneos/t4', 1100), async (p) => {
    await esperar(500); await toque(p, pestana(p, 'Cuadro final')); await esperar(900)
    await p.getByRole('button', { name: /Ajustar/ }).evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 150, behavior: 'smooth' })); await esperar(900)
    for (let i = 0; i < 3; i++) { await toque(p, p.locator('button:text-is("+")'), 250); await esperar(150) }
    await esperar(500)
    await p.locator('.cs').first().evaluate((e) => { let a = e; while (a && a.scrollWidth <= a.clientWidth + 2) a = a.parentElement; if (a) a.scrollTo({ left: a.scrollWidth, behavior: 'smooth' }) }); await esperar(1800)
  })
  await escena('amigos', (p) => ir(p, '/amigos'), async (p) => { await esperar(900); await desplazar(p, 200, 1100); await esperar(800) })
  await escena('pena', (p) => ir(p, '/penas'), async (p) => {
    await esperar(500); await toque(p, p.locator('a.fila', { hasText: 'Los del jueves' })); await p.waitForTimeout(900)
    await toque(p, p.getByRole('tab', { name: 'Total' })); await esperar(1000)
    await p.locator('.ranking-pena').evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 90, behavior: 'smooth' })); await esperar(1500)
  })
  await escena('chatpena', (p) => ir(p, '/penas'), async (p) => {
    await esperar(300); await toque(p, p.locator('a.fila', { hasText: 'Los del jueves' })); await p.waitForTimeout(900)
    await toque(p, p.getByRole('button', { name: /^Chat/ })); await p.locator('#chat-texto').waitFor(); await esperar(700)
    await p.locator('#chat-texto').fill('Mañana a las 21:00 en pista 3'); await esperar(500)
    await toque(p, p.getByRole('button', { name: 'Enviar mensaje' })); await esperar(2400)
  })
  if (quiere('avisos')) {
    const dir = join(dirSalida, 'avisos'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const tmp = join(dirSalida, '_avisos'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
    const { ctx, p } = await abrir({ permissions: ['notifications'] })
    await ir(p, '/', 1200); await textoProduccion(p)
    const inv = p.getByRole('button', { name: 'Activar avisos' }); await inv.evaluate((e) => { e.scrollIntoView({ block: 'center' }) }); await esperar(500)
    const g = new Grabador(tmp); await g.iniciar(p)
    await esperar(1100); await toque(p, inv); await esperar(900); await textoProduccion(p); await esperar(1300)
    await g.parar(); { const n = g.volcar(dir); duraciones.avisos = n / 30; guardarInfo(dir, g, n) } rmSync(tmp, { recursive: true, force: true }); await ctx.close(); console.log('escena avisos')
  }
  if (quiere('historia')) {
    const dir = join(dirSalida, 'historia'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const tmp = join(dirSalida, '_historia'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
    const { ctx, p } = await abrir()
    const id = await p.evaluate(() => {
      const s = JSON.parse(localStorage.getItem('padel-v1'))
      const mios = s.matches.filter((m) => m.estado === 'finalizado' && m.confirmacion === 'confirmado' && m.tipo !== 'amistoso' && (m.parejaA.includes('me') || m.parejaB.includes('me')))
      const m = mios[0]; m.cambioNivel = { me: 0.08 }; m.duracionMin = 74; localStorage.setItem('padel-v1', JSON.stringify(s)); return m.id
    })
    await p.goto(REAL + '#/partido/' + id); await p.reload(); await p.waitForTimeout(1100); await p.evaluate(INYECTADO)
    const btn = p.getByRole('button', { name: 'Compartir historia' }); await btn.scrollIntoViewIfNeeded(); await esperar(300)
    const g = new Grabador(tmp); await g.iniciar(p)
    await esperar(1000); await toque(p, btn); await p.waitForSelector('.imagen-historia'); await esperar(2000)
    await g.parar(); { const n = g.volcar(dir); duraciones.historia = n / 30; guardarInfo(dir, g, n) } rmSync(tmp, { recursive: true, force: true }); await ctx.close(); console.log('escena historia')
  }
  await browser.close()
  return duraciones
}
