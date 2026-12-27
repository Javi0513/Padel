// Reel tutorial «Reservas de pista»: grabación de las escenas en la app compilada en modo demo (cuenta de ejemplo, URL de producción).
// Misma técnica que reel_coach_escenas.mjs (Grabador con Page.captureScreenshot a 780x1688, anillo de toque, info.json con los toques).
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, ARGS_NAVEGADOR, servirReal, entrarDemo, sinAvisos, REAL, SALTAR_INICIO, saltarNovedades } from './comun.mjs'
import { Grabador, INYECTADO } from './reel_escenas.mjs'

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const VP = { width: 390, height: 844 }
// Solo en la grabación: sin las tarjetas «Administración» y «Modo demostración», y sin el botón de registro de la franja «Demo».
const CSS_GRABACION = '[data-tour=coach-demo],[data-tour=perfil-admin],.franja-demo-cta{display:none!important}'
// En las escenas del jugador se ocultan además las tarjetas de gestor de la página del club (la cuenta demo es también su gestora).
const CSS_JUGADOR = '[data-tour=club-reservas],[data-tour=club-plan],[data-tour=club-patrocinadores],.club-pagina [aria-label^="Mapa de"]{display:none!important}'
const PROHIBIDO = /administraci[oó]n|regalad|admin/i // texto que no puede verse en ninguna escena
const IBAN = /\bES[ \u00a0]?\d{2}/ // ningún IBAN en pantalla (tampoco dentro de un campo); no cruza saltos de línea (rótulos en mayúsculas)
const CLUB = '/clubes/club-1'

// Igual que Grabador, pero con page.screenshot (vista actual a 780x1688): con desplazamiento suave, el recorte por scroll
// del original llega tarde y la cabecera sale descolocada.
class GrabadorVista extends Grabador {
  async iniciar(page) {
    this.cdp = await page.context().newCDPSession(page); this.activo = true
    const una = async () => { const t = Date.now() / 1000; const f = join(this.dir, `r${String(this.n++).padStart(6, '0')}.jpg`)
      await page.screenshot({ path: f, type: 'jpeg', quality: 90, caret: 'initial' }); this.frames.push({ f, t }) }
    await una()
    this.bucle = (async () => { while (this.activo) await una().catch(() => {}) })()
  }
}

export async function grabarEscenasReservas(base, dirSalida, { solo = [] } = {}) {
  mkdirSync(dirSalida, { recursive: true })
  const browser = await chromium.launch({ args: [...ARGS_NAVEGADOR, '--lang=es-ES', '--disable-threaded-scrolling', '--disable-threaded-animation', '--run-all-compositor-stages-before-draw'], env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es', LC_ALL: 'es_ES.UTF-8' } })
  const quiere = (n) => !solo.length || solo.includes(n)
  let marcas = []

  const abrir = async () => {
    const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid' })
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(REAL).origin })
    await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades()); await sinAvisos(ctx)
    await servirReal(ctx, base)
    const p = await ctx.newPage(); p.setDefaultTimeout(12000); await entrarDemo(p, REAL)
    await p.evaluate(INYECTADO); await p.addStyleTag({ content: CSS_GRABACION })
    return { ctx, p }
  }
  const ir = async (p, ruta, ms = 1000) => { await p.goto(REAL + '#' + ruta); await p.waitForTimeout(ms); await p.evaluate(INYECTADO); await p.addStyleTag({ content: CSS_GRABACION }) }
  const toque = async (p, loc, antes = 320) => {
    await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox()
    marcas.push({ ts: Date.now() / 1000 + antes / 1000, x: b.x + b.width / 2, y: b.y + b.height / 2 })
    await p.evaluate(([x, y]) => window.__tap(x, y), [b.x + b.width / 2, b.y + b.height / 2]); await esperar(antes); await loc.click()
  }
  // Desplazamiento animado desde la página (no «smooth» nativo): así la cabecera fija no sale descolocada en las capturas.
  const deslizar = async (p, top, ms, sel = null, left = 0) => {
    await p.evaluate(([top, left, sel, ms]) => new Promise((ok) => {
      const el = sel ? document.querySelector(sel) : document.scrollingElement
      const y0 = el.scrollTop, x0 = el.scrollLeft, t0 = performance.now()
      const y1 = sel ? y0 : top, x1 = sel ? left : x0
      const paso = () => { const u = Math.min(1, (performance.now() - t0) / 600), k = u * u * (3 - 2 * u); el.scrollTo({ top: y0 + (y1 - y0) * k, left: x0 + (x1 - x0) * k, behavior: 'instant' }); if (u < 1) requestAnimationFrame(paso); else ok() }
      paso()
    }), [top, left, sel, ms])
    await esperar(Math.max(0, ms - 600))
  }
  const bajar = async (p, dy, ms) => deslizar(p, (await p.evaluate(() => window.scrollY)) + dy, ms)
  const hasta = async (p, loc, margen = 120, ms = 900) => deslizar(p, await loc.evaluate((e, m) => e.getBoundingClientRect().top + window.scrollY - m, margen), ms)
  const escena = async (nombre, preparar, accion) => {
    if (!quiere(nombre)) return
    const dir = join(dirSalida, nombre), tmp = join(dirSalida, '_' + nombre)
    for (const d of [dir, tmp]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }) }
    const { ctx, p } = await abrir(); await preparar(p); await esperar(400)
    marcas = []
    const g = new GrabadorVista(tmp); await g.iniciar(p)
    const malos = []
    const mirar = () => p.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('input,textarea')].map((e) => e.value + ' ' + e.placeholder)].join('\n'))
      .then((t) => { for (const re of [PROHIBIDO, IBAN]) { const m = t.match(re); if (m) malos.push(m[0]) } })
    const vigia = setInterval(() => { mirar().catch(() => {}) }, 250)
    await accion(p); clearInterval(vigia); await mirar(); await g.parar()
    if (malos.length) throw new Error(`Escena ${nombre}: texto prohibido en pantalla: ${[...new Set(malos)].join(', ')}`)
    const n = g.volcar(dir); const t0 = g.frames[0].t
    writeFileSync(join(dir, 'info.json'), JSON.stringify({ fotogramas: n, toques: marcas.map((m) => ({ t: +(m.ts - t0).toFixed(2), x: Math.round(m.x), y: Math.round(m.y) })) }))
    rmSync(tmp, { recursive: true, force: true }); await ctx.close()
    console.log('escena', nombre, n, 'fotogramas')
  }
  const jugador = async (p, ruta) => { await ir(p, ruta); await p.addStyleTag({ content: CSS_JUGADOR }) }
  // Deja la pantalla de reservar con mañana y 1 h 30 elegidos.
  const elegirDia = async (p) => {
    const dia = p.getByRole('group', { name: 'Día' }).getByRole('button').nth(1)
    const dur = p.getByRole('group', { name: 'Duración' }).getByRole('button', { name: /1 h 30|1,5 h|90/ })
    return { dia, dur }
  }
  const hueco = (p) => p.getByRole('button', { name: /^Pista 1 a las 19:30: / })

  // 1. Página del club -> «Reservar pista»
  await escena('club', async (p) => { await jugador(p, CLUB + '/reservar'); await jugador(p, CLUB) }, async (p) => {
    await esperar(2100)
    const boton = p.getByRole('link', { name: 'Reservar pista' })
    await hasta(p, boton, 420, 1100)
    await toque(p, boton, 350); await esperar(2000)
  })
  // 2. Día, duración y huecos por pista con precio
  await escena('huecos', (p) => jugador(p, CLUB + '/reservar'), async (p) => {
    const { dia, dur } = await elegirDia(p)
    await esperar(600)
    await toque(p, dia, 300); await esperar(900)
    await toque(p, dur, 300); await esperar(1400)
    await hasta(p, p.locator('section[aria-label="Pista 1"]'), 110, 1000)
    await bajar(p, 260, 2600)
    await bajar(p, 330, 1800)
  })
  // 3. Confirmar con forma de pago -> cómo pagar (importe, concepto y copiar)
  await escena('pagar', async (p) => {
    await jugador(p, CLUB + '/reservar')
    const { dia, dur } = await elegirDia(p)
    await dia.click(); await dur.click(); await p.waitForTimeout(500)
    await hasta(p, hueco(p), 450, 900)
  }, async (p) => {
    await esperar(300)
    await toque(p, hueco(p), 300); await esperar(900)
    await toque(p, p.getByRole('radio', { name: /Bizum/ }), 300); await esperar(800)
    await toque(p, p.getByRole('button', { name: /^Reservar · / }), 320); await esperar(1500)
    await hasta(p, p.locator('[data-testid=como-pagar]'), 200, 1200)
    await toque(p, p.getByRole('button', { name: 'Copiar Concepto' }), 300); await esperar(2600)
  })
  // 4. Mis reservas: cancelar dentro del plazo
  await escena('mis', (p) => jugador(p, '/reservas'), async (p) => {
    await esperar(900)
    const boton = p.getByRole('button', { name: 'Cancelar reserva' }).first()
    await hasta(p, boton, 520, 800)
    await toque(p, boton, 350); await esperar(1200)
    await toque(p, p.getByRole('button', { name: 'Sí, cancelar' }), 350); await esperar(1600)
  })
  // 5. Cuadrante del día del club (libre, pendiente, pagada, bloqueo)
  await escena('cuadrante', (p) => ir(p, CLUB + '/reservas'), async (p) => {
    await esperar(900)
    await hasta(p, p.locator('[data-tour=reservas-cuadrante]'), 60, 1100)
    await bajar(p, 420, 2000)
    await deslizar(p, 0, 1400, '.cuadrante-caja', 999)
  })
  // 6. Abrir una reserva pendiente y marcarla pagada
  const pendiente = (p) => p.getByRole('button', { name: /^Pista 1 17:00: .*Pendiente/i })
  await escena('cobrar', async (p) => { await ir(p, CLUB + '/reservas'); await hasta(p, pendiente(p), 330, 900) }, async (p) => {
    await esperar(400)
    await toque(p, pendiente(p), 300); await esperar(1100)
    await toque(p, p.getByRole('button', { name: 'Marcar pagada' }), 320); await esperar(2000)
  })
  // 7. Configuración: pistas, horario, precios por franja y formas de pago
  await escena('config', (p) => ir(p, CLUB + '/reservas'), async (p) => {
    await esperar(200)
    await toque(p, p.getByRole('tab', { name: 'Configuración' }), 250); await esperar(500)
    await hasta(p, p.locator('section[aria-label="Pistas"]'), 110, 600)
    await hasta(p, p.locator('section[aria-label="Horario"]'), 110, 600)
    await hasta(p, p.locator('section[aria-label="Tarifas"]'), 110, 900)
    await hasta(p, p.locator('section[aria-label="Formas de pago"]'), 100, 2200)
  })
  await browser.close()
}
