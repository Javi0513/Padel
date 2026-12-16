// Reel de presentación: grabación de las escenas de la app (modo demo) con el screencast de Chromium.
// Cada escena deja una carpeta de fotogramas JPG 780x1688 a 30 fps (pantalla 390x844 a 2x) y un JSON con su duración.
import { mkdirSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { chromium, ARGS_NAVEGADOR, servirReal, entrarDemo, sinAvisos, REAL, SALTAR_INICIO, saltarNovedades, CAMARA_SIMULADA } from './comun.mjs'

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const VP = { width: 390, height: 844 }

export const INYECTADO = `(() => {
  if (window.__tap) return
  const st = document.createElement('style')
  st.textContent = '::-webkit-scrollbar{display:none}.toasts{display:none!important}.cabecera{background:var(--bg)!important}.pf-tap{position:fixed;z-index:99997;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(255,255,255,.35);border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,.25);pointer-events:none;animation:pf-t .7s ease-out forwards}@keyframes pf-t{from{transform:scale(1.5);opacity:0}25%{transform:scale(1);opacity:1}to{transform:scale(.85);opacity:0}}'
  document.head.appendChild(st)
  window.__tap = (x, y) => { const d = document.createElement('div'); d.className = 'pf-tap'; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 800) }
})()`

export class Grabador {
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
  // --lang=es-ES: los campos de fecha salen «dd/mm/aaaa»
  const browser = await chromium.launch({ args: [...ARGS_NAVEGADOR, '--lang=es-ES'], env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es', LC_ALL: 'es_ES.UTF-8' } })
  const quiere = (n) => !solo.length || solo.includes(n)
  const duraciones = {}
  // Contexto con la app local servida bajo la URL de producción; sinAvisos oculta avisos emergentes y celebraciones de logros.
  const contexto = async (extra = {}, { camara = false, mapa = false } = {}) => {
    const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid', ...extra })
    await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades()); await sinAvisos(ctx)
    await servirReal(ctx, base) // la app se ve bajo la URL de producción
    if (camara) await ctx.addInitScript(CAMARA_SIMULADA)
    if (mapa) {
      // Teselas de OpenStreetMap: se sirve una tesela oscura generada con canvas (sin red, sin mapa gris)
      const q = await ctx.newPage()
      const b64 = await q.evaluate(() => {
        const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')
        g.fillStyle = '#0d110d'; g.fillRect(0, 0, 256, 256)
        g.strokeStyle = '#1e261e'; g.lineWidth = 3; for (const v of [40, 128, 210]) { g.beginPath(); g.moveTo(0, v); g.lineTo(256, v + (v % 3) * 6); g.stroke(); g.beginPath(); g.moveTo(v + 14, 0); g.lineTo(v - 10, 256); g.stroke() }
        g.strokeStyle = '#161d16'; g.lineWidth = 1.5; for (const v of [20, 84, 170, 235]) { g.beginPath(); g.moveTo(0, v); g.lineTo(256, v); g.stroke(); g.beginPath(); g.moveTo(v, 0); g.lineTo(v, 256); g.stroke() }
        return c.toDataURL('image/png').split(',')[1]
      })
      await q.close()
      const tesela = Buffer.from(b64, 'base64')
      await ctx.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: tesela }))
    }
    return ctx
  }
  const abrir = async (extra = {}, opc = {}) => {
    const ctx = await contexto(extra, opc)
    const p = await ctx.newPage(); p.setDefaultTimeout(12000); await entrarDemo(p, REAL)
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
  const hasta = async (p, loc, margen = 90, ms = 1300) => { await loc.evaluate((e, m) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - m, behavior: 'smooth' }), margen); await esperar(ms) }
  const dirsEscena = (nombre) => {
    const dir = join(dirSalida, nombre); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const tmp = join(dirSalida, '_' + nombre); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true })
    return { dir, tmp }
  }
  const cerrarEscena = async (nombre, g, dir, tmp, ctxs) => {
    const n = g.volcar(dir); duraciones[nombre] = n / 30; guardarInfo(dir, g, n)
    rmSync(tmp, { recursive: true, force: true }); for (const c of ctxs) await c.close()
    console.log('escena', nombre, n, 'fotogramas')
  }
  const escena = async (nombre, preparar, accion, opc = {}) => {
    if (!quiere(nombre)) return
    const { dir, tmp } = dirsEscena(nombre)
    const { ctx, p } = await abrir(opc.extra ?? {}, opc); await preparar(p)
    const g = new Grabador(tmp); await g.iniciar(p)
    await accion(p); await g.parar()
    await cerrarEscena(nombre, g, dir, tmp, [ctx])
  }
  const pestana = (p, n) => p.getByRole('tab', { name: n })

  // ---- Directo con marcador de TV: un contexto programa el partido y saca los enlaces; el anotador emite con la cámara simulada
  if (quiere('directo')) {
    const { dir, tmp } = dirsEscena('directo')
    const { ctx: ctxO, p: org } = await abrir()
    await ir(org, '/directo/programar', 800)
    for (const i of [1, 2, 3]) await org.getByLabel(['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2'][i]).selectOption({ index: i })
    await org.getByLabel('Pista (opcional)').fill('Pista 4')
    await org.getByRole('button', { name: 'Guardar y crear enlaces' }).click()
    await org.locator('input.enlace-directo').first().waitFor()
    const enlaces = await org.locator('input.enlace-directo').evaluateAll((els) => els.map((e) => e.value))
    const ctxA = await contexto({ permissions: ['camera', 'microphone'] }, { camara: true })
    const anot = await ctxA.newPage(); anot.setDefaultTimeout(20000)
    await anot.goto(enlaces[2]); await anot.getByRole('button', { name: 'Iniciar emisión' }).waitFor()
    await anot.evaluate(INYECTADO)
    await anot.evaluate(() => document.querySelectorAll('nav').forEach((n) => (n.style.display = 'none')))
    await anot.getByRole('button', { name: 'Iniciar emisión' }).click()
    await anot.getByText('EMITIENDO').waitFor({ timeout: 25000 })
    await anot.addStyleTag({ content: '.emision-video{width:100%!important;height:590px!important;max-height:none!important;aspect-ratio:auto!important;border-radius:0!important}.emision-video video{width:100%!important;height:100%!important;object-fit:cover!important}' })
    await esperar(1500)
    const g = new Grabador(tmp); await g.iniciar(anot)
    await esperar(1200)
    for (const l of ['a', 'a', 'b', 'a', 'a', 'b', 'a', 'a']) { await toque(anot, anot.locator('.btn-flot.' + l), 250); await esperar(420) }
    await esperar(900); await g.parar()
    await cerrarEscena('directo', g, dir, tmp, [ctxA, ctxO])
  }

  await escena('pend', (p) => ir(p, '/', 1200), async (p) => {
    await esperar(1500)
    await toque(p, p.locator('[data-partido=mp1]').getByRole('button', { name: /Confirmar/ })); await esperar(1900)
  })
  await escena('jugar', (p) => ir(p, '/jugar'), async (p) => {
    await esperar(800); await toque(p, p.getByText('Partidos abiertos', { exact: true }).first()); await esperar(1400)
    await desplazar(p, 260, 1300); await esperar(600)
  })

  // ---- Torneo con 3 categorías (plan Gratis limita torneos: se activa «Simular Pro» en /planes, como el dossier)
  const torneoCategorias = async (p) => {
    await ir(p, '/planes', 600)
    await p.getByRole('switch', { name: 'Simular Pro' }).check({ force: true }); await p.waitForTimeout(300)
    await ir(p, '/torneos', 700)
    await p.getByRole('button', { name: '+ Crear' }).click()
    await p.getByPlaceholder('Ej. Torneo de primavera').fill('Open de Invierno')
    await p.getByText('Varias categorías', { exact: true }).click(); await p.waitForTimeout(300)
    await p.getByRole('button', { name: '+ Añadir categoría' }).click(); await p.waitForTimeout(200)
    await p.getByRole('group', { name: 'Categoría 3' }).getByPlaceholder('Ej. Masculino 3ª').fill('Mixto A')
    await p.getByLabel(/^Pistas \(opcional/).fill('2')
    await p.getByLabel('Hora de inicio (opcional)').fill('10:00')
    await p.getByRole('button', { name: 'Crear torneo' }).click(); await p.waitForTimeout(900)
    const comienzo = { 'Masculino 3ª': 0, 'Femenino 3ª': 3, 'Mixto A': 1 }
    for (const cat of Object.keys(comienzo)) {
      await p.getByRole('tab', { name: new RegExp('^' + cat) }).click(); await p.waitForTimeout(250)
      for (let i = 0; i < 6; i++) {
        await p.getByRole('button', { name: 'Añadir jugador' }).click()
        const sel = p.getByRole('dialog').locator('select')
        const ids = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value))
        await sel.selectOption(ids[(comienzo[cat] + i) % ids.length]); await p.waitForTimeout(100)
        await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForTimeout(200)
      }
    }
    await p.getByRole('tab', { name: /^Masculino 3ª/ }).click(); await p.waitForTimeout(300)
    await p.evaluate(INYECTADO)
  }
  await escena('categorias', torneoCategorias, async (p) => {
    await p.getByRole('tablist', { name: 'Categorías del torneo' }).evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90) }); await esperar(1000)
    await toque(p, p.getByRole('tab', { name: /^Femenino 3ª/ })); await esperar(900)
    await toque(p, p.getByRole('tab', { name: /^Mixto A/ })); await esperar(1500)
  })
  await escena('calendario', async (p) => {
    await torneoCategorias(p)
    await p.getByRole('button', { name: 'Cerrar inscripción e iniciar todas las categorías' }).click(); await p.waitForTimeout(900)
    await p.getByRole('tab', { name: 'Calendario' }).click(); await p.waitForTimeout(600)
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await p.evaluate(INYECTADO)
  }, async (p) => {
    await esperar(900); await desplazar(p, 330, 1700); await desplazar(p, 700, 1700); await esperar(500)
  })
  // ---- Formatos de torneo: selector desplegado
  await escena('formatos', (p) => ir(p, '/torneos', 800), async (p) => {
    await esperar(500); await toque(p, p.getByRole('button', { name: '+ Crear' })); await esperar(600)
    await p.getByLabel('Nombre').fill('Abierto de diciembre'); await esperar(500)
    const sel = p.locator('label.campo:has(> span:text-is("Formato")) select')
    await sel.scrollIntoViewIfNeeded(); await sel.evaluate((e) => { e.size = 10 }); await esperar(1800)
  })
  // ---- Planes: tarjeta Pro (precio) y Club Pro (directo para muchos espectadores)
  await escena('planes', (p) => ir(p, '/planes', 900), async (p) => {
    await esperar(700); await hasta(p, p.locator('section[aria-label="Plan Pro"]'), 110, 1700); await esperar(600)
  })
  await escena('clubpro', (p) => ir(p, '/planes', 900), async (p) => {
    await esperar(500); await hasta(p, p.locator('section[aria-label="Plan Club Pro"]'), 110, 2000); await esperar(900)
  })
  // ---- Clubes: mapa y ranking
  const geo = { geolocation: { latitude: 40.46, longitude: -3.68 }, permissions: ['geolocation'] }
  await escena('clubmapa', async (p) => {
    await ir(p, '/clubes', 1500); await pestana(p, 'Mapa').click(); await p.waitForTimeout(3000) // las teselas ya están cargadas al grabar
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300)
  }, async (p) => {
    await esperar(500); await desplazar(p, 330, 1200); await esperar(300)
    await esperar(1800)
  }, { extra: geo, mapa: true })
  await escena('clubranking', async (p) => {
    await ir(p, '/clubes/club-1', 1000)
    await p.evaluate(() => { const e = [...document.querySelectorAll('h2,h3')].find((x) => /Ranking del club/i.test(x.textContent)); window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 100) }); await p.waitForTimeout(500)
  }, async (p) => { await esperar(1200); await desplazar(p, await p.evaluate(() => window.scrollY + 160), 1400); await esperar(700) }, { extra: geo, mapa: true })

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
  await escena('retos', (p) => ir(p, '/jugador/p11', 900), async (p) => {
    await esperar(700); await toque(p, p.getByRole('button', { name: /^Retar a/ }).first()); await esperar(900)
    await p.getByLabel('A convenir').first().uncheck(); await p.fill('#reto-fecha', '2026-12-18T19:00'); await esperar(500)
    await p.locator('#reto-mensaje').pressSequentially('¿Os atrevéis a una revancha?', { delay: 55 }); await esperar(1500)
  })
  await escena('logros', (p) => ir(p, '/logros', 1000), async (p) => {
    await esperar(1000); await desplazar(p, 420, 1500); await esperar(600)
  })
  if (quiere('historia')) {
    const { dir, tmp } = dirsEscena('historia')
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
    await g.parar(); await cerrarEscena('historia', g, dir, tmp, [ctx])
  }
  await browser.close()
  return duraciones
}
