// Reel tutorial «Cómo probar el modo Coach»: grabación de las escenas en la app compilada en modo demo (cuenta de ejemplo, URL de producción).
// Misma técnica que reel_escenas.mjs (Grabador con Page.captureScreenshot a 780x1688, anillo de toque, info.json con los toques).
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, ARGS_NAVEGADOR, servirReal, entrarDemo, sinAvisos, REAL, SALTAR_INICIO, saltarNovedades } from './comun.mjs'
import { Grabador, INYECTADO } from './reel_escenas.mjs'

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))
const VP = { width: 390, height: 844 }
// Solo en la grabación: se oculta la tarjeta «Modo demostración» (sus botones se pulsan por código, sin que salgan en pantalla).
const CSS_GRABACION = '[data-tour=coach-demo],[data-tour=perfil-admin]{display:none!important}' // y la tarjeta «Administración» de Perfil: el acceso admin no sale nunca en el portfolio
const PROHIBIDO = /administraci[oó]n|regalad|admin/i // texto que no puede verse en ninguna escena (admin; plan «regalado» en vez de la prueba de 14 días)

export async function grabarEscenasCoach(base, dirSalida, { solo = [] } = {}) {
  mkdirSync(dirSalida, { recursive: true })
  const browser = await chromium.launch({ args: [...ARGS_NAVEGADOR, '--lang=es-ES'], env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es', LC_ALL: 'es_ES.UTF-8' } })
  const quiere = (n) => !solo.length || solo.includes(n)
  let marcas = []

  const abrir = async () => {
    const ctx = await browser.newContext({ viewport: VP, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid' })
    await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades()); await sinAvisos(ctx)
    await servirReal(ctx, base)
    const p = await ctx.newPage(); p.setDefaultTimeout(12000); await entrarDemo(p, REAL)
    await p.evaluate(INYECTADO); await p.addStyleTag({ content: CSS_GRABACION })
    return { ctx, p }
  }
  const ir = async (p, ruta, ms = 900) => { await p.goto(REAL + '#' + ruta); await p.waitForTimeout(ms); await p.evaluate(INYECTADO); await p.addStyleTag({ content: CSS_GRABACION }) }
  const pulsarOculto = (p, nombre) => p.evaluate((n) => { [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === n).click() }, nombre)
  const toque = async (p, loc, antes = 320) => {
    await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox()
    marcas.push({ ts: Date.now() / 1000 + antes / 1000, x: b.x + b.width / 2, y: b.y + b.height / 2 })
    await p.evaluate(([x, y]) => window.__tap(x, y), [b.x + b.width / 2, b.y + b.height / 2]); await esperar(antes); await loc.click()
  }
  const escribir = async (loc, texto, ms = 30) => { await loc.click(); await loc.pressSequentially(texto, { delay: ms }) }
  const hasta = async (p, loc, margen = 120, ms = 900) => { await loc.evaluate((e, m) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - m, behavior: 'smooth' }), margen); await esperar(ms) }
  const activarCoach = async (p, { prueba = false, ejemplo = false } = {}) => {
    await ir(p, '/coach', 800)
    await p.locator('textarea').fill('Coach de iniciación y perfeccionamiento.')
    await p.locator('input[placeholder="Ciudad o barrio"]').fill('Madrid')
    await p.getByRole('button', { name: /Activar/ }).click(); await p.waitForTimeout(800)
    if (ejemplo) { await pulsarOculto(p, 'Cargar coach de ejemplo'); await p.waitForTimeout(600); await pulsarOculto(p, 'Volver a plan Gratis'); await p.waitForTimeout(600) } // el ejemplo regala 30 días: se vuelve a Gratis para empezar la prueba real de 14 días
    if (prueba) { await p.getByRole('button', { name: /Probar 14 días gratis/ }).click(); await p.waitForTimeout(500); await p.getByRole('button', { name: 'Empezar prueba gratis' }).click(); await p.waitForTimeout(700) }
  }
  const escena = async (nombre, preparar, accion) => {
    if (!quiere(nombre)) return
    const dir = join(dirSalida, nombre), tmp = join(dirSalida, '_' + nombre)
    for (const d of [dir, tmp]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }) }
    const { ctx, p } = await abrir(); await preparar(p); await esperar(300)
    marcas = []
    const g = new Grabador(tmp); await g.iniciar(p)
    const malos = []
    const vigia = setInterval(() => { p.evaluate(() => document.body.innerText).then((t) => { const m = t.match(PROHIBIDO); if (m) malos.push(m[0]) }).catch(() => {}) }, 250)
    await accion(p); clearInterval(vigia); await g.parar()
    if (malos.length) throw new Error(`Escena ${nombre}: texto prohibido en pantalla: ${[...new Set(malos)].join(', ')}`)
    const n = g.volcar(dir); const t0 = g.frames[0].t
    writeFileSync(join(dir, 'info.json'), JSON.stringify({ fotogramas: n, toques: marcas.map((m) => ({ t: +(m.ts - t0).toFixed(2), x: Math.round(m.x), y: Math.round(m.y) })) }))
    rmSync(tmp, { recursive: true, force: true }); await ctx.close()
    console.log('escena', nombre, n, 'fotogramas')
  }

  // 1. Perfil -> Coach -> ficha -> activar
  await escena('perfil', (p) => ir(p, '/perfil', 1000), async (p) => {
    await hasta(p, p.locator('[data-tour=perfil-coach]'), 160, 900)
    await toque(p, p.getByRole('link', { name: 'Soy coach' })); await esperar(1000)
    await escribir(p.locator('textarea'), 'Coach de iniciación y perfeccionamiento.', 22)
    await p.locator('input[placeholder="Ciudad o barrio"]').fill('Madrid'); await esperar(300)
    // Al activar, la página (más corta) conserva el scroll y un fotograma sale en blanco: se sube al principio en cuanto aparece el panel.
    await p.evaluate(() => { const o = new MutationObserver(() => { if (/Mi panel de coach/i.test(document.body.innerText)) { window.scrollTo(0, 0); o.disconnect() } }); o.observe(document.body, { childList: true, subtree: true }) })
    await toque(p, p.getByRole('button', { name: /Activar/ })); await p.evaluate(() => window.scrollTo(0, 0)); await esperar(1300)
  })
  // 2. Prueba gratis de 14 días
  await escena('prueba', (p) => activarCoach(p), async (p) => {
    await esperar(900)
    await toque(p, p.getByRole('button', { name: /Probar 14 días gratis/ })); await esperar(1500)
    await toque(p, p.getByRole('button', { name: 'Empezar prueba gratis' })); await esperar(1500)
  })
  // 3. Invitar alumnos con código / enlace
  await escena('invitar', (p) => activarCoach(p, { prueba: true }), async (p) => {
    await esperar(500)
    await toque(p, p.getByRole('button', { name: /Invitar alumnos/ })); await esperar(2200)
  })
  // 4. El alumno se une (solicitud simulada) y el coach lo acepta
  await escena('une', async (p) => { await activarCoach(p, { prueba: true }); await pulsarOculto(p, 'Simular solicitud'); await p.waitForTimeout(700) }, async (p) => {
    await esperar(1000)
    await toque(p, p.getByRole('button', { name: /^Aceptar a/ })); await esperar(1800)
  })
  // 5. Crear un grupo, añadir alumnos y crear una clase semanal
  await escena('grupo', (p) => activarCoach(p, { prueba: true, ejemplo: true }), async (p) => {
    await esperar(500)
    await toque(p, p.getByRole('tab', { name: /^Grupos/ })); await esperar(700)
    await toque(p, p.getByRole('button', { name: 'Nuevo grupo' })); await esperar(500)
    await escribir(p.getByPlaceholder('Iniciación martes 19:00'), 'Iniciación sábado 10:00', 28); await esperar(300)
    await toque(p, p.getByRole('button', { name: 'Crear grupo' })); await esperar(1200)
    await toque(p, p.getByRole('button', { name: /^Añadir a/ }).first(), 250); await esperar(400)
    await toque(p, p.getByRole('button', { name: /^Añadir a/ }).first(), 250); await esperar(500)
    await toque(p, p.getByRole('button', { name: 'Nueva clase' }), 300); await esperar(700)
    await toque(p, p.getByText('Repetir cada semana'), 300); await esperar(500)
    await toque(p, p.getByRole('button', { name: /^Crear \d+ clases$/ }), 300); await esperar(1200)
  })
  // 6. Agenda y pase de lista
  await escena('lista', (p) => activarCoach(p, { prueba: true, ejemplo: true }), async (p) => {
    await esperar(300)
    await toque(p, p.getByRole('tab', { name: 'Agenda' })); await esperar(800)
    const fila = p.getByRole('button', { name: 'Pasar lista' }).first()
    await hasta(p, fila, 380, 800); await toque(p, fila, 450); await esperar(1000)
    await toque(p, p.getByLabel(/asistió$/).first(), 300); await esperar(700)
    await toque(p, p.getByRole('button', { name: 'Guardar lista' }), 300); await esperar(1200)
  })
  // 7. Notas y ejercicios para un alumno
  await escena('alumno', (p) => activarCoach(p, { prueba: true, ejemplo: true }).then(() => ir(p, '/coach/alumno/p1', 1200)).then(() => p.evaluate(() => { for (const t of document.querySelectorAll('.tarjeta')) if (/Jugadas compartidas/i.test(t.textContent.slice(0, 40))) t.style.display = 'none' })), async (p) => {
    await hasta(p, p.locator('[data-tour=coach-notas]'), 70, 1000)
    await toque(p, p.getByRole('button', { name: 'Punto a mejorar' }), 250)
    await escribir(p.getByLabel('Texto de la nota'), 'Sube a la red un paso antes.', 26); await esperar(200)
    await toque(p, p.locator('.coach-check').first(), 250)
    await toque(p, p.getByRole('button', { name: 'Guardar nota' }), 250); await esperar(900)
    await hasta(p, p.locator('[data-tour=coach-ejercicios]'), 70, 1100)
    await escribir(p.getByLabel('Título'), 'Bandeja cruzada', 28)
    await escribir(p.getByLabel('Descripción'), '3 series de 20.', 28); await esperar(200)
    await toque(p, p.getByRole('button', { name: 'Asignar ejercicio' }), 250); await esperar(1300)
  })
  await browser.close()
}
