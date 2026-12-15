// Saca las capturas de la app (móvil 390x844 @2x y, para «En cualquier pantalla», ordenador, tableta y móvil horizontal @2x) en dossier/capturas/.
// Se importa desde generar.mjs; también se puede ejecutar solo: node dossier/capturas.mjs [URL]
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { flujoFormatos } from '../portfolio/lib/formatos.mjs'
import { CAMARA_SIMULADA, sembrarPatro, saltarNovedades, sinAvisos, tarjetaNovedades, registroUbicacion, pantallasConfirmacion, pantallasHistoria, pantallasAvisos, pantallasChat, pantallasSocial, pantallasRetos, pantallasClubes, pantallasTutorial, pantallasCoach } from '../portfolio/lib/comun.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const AQUI = dirname(fileURLToPath(import.meta.url))
export const DIR_CAPTURAS = join(AQUI, 'capturas')

export async function sacarCapturas(base = 'http://localhost:4180/', baseEmision = process.env.PALAZO_URL_EMISION) {
  mkdirSync(DIR_CAPTURAS, { recursive: true })
  const f = (n) => join(DIR_CAPTURAS, n)
  // Las capturas de emisión se sirven bajo la URL real (https://javi0513.github.io/Padel/) interceptando con Playwright
  // y respondiendo con la copia local (PALAZO_URL_EMISION): así los enlaces y el QR muestran la dirección de producción.
  const REAL = 'https://javi0513.github.io/Padel/'
  const servirReal = async (ctx) => {
    if (!baseEmision) return
    await ctx.route(REAL + '**', async (route) => {
      const u = new URL(route.request().url())
      const ruta = decodeURIComponent(u.pathname).replace(/^\/Padel\/?/, '')
      await route.fulfill({ response: await route.fetch({ url: baseEmision + (ruta || '') }) })
    })
  }
  const jpg = (p, n) => p.screenshot({ path: f(n + '.jpg'), type: 'jpeg', quality: 72 })
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      // Para servir la copia local bajo https://javi0513.github.io/Padel/ y que pueda hablar con el servidor PeerJS en 127.0.0.1
      '--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessForWebSockets,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests,LocalNetworkAccessWebSockets'],
  })
  // v0.8.0: la animación de inicio no debe tapar las capturas: se marca como vista en sessionStorage antes de navegar, en todos los contextos.
  const newContext0 = browser.newContext.bind(browser)
  browser.newContext = async (...a) => {
    const c = await newContext0(...a)
    await c.addInitScript(() => { try { sessionStorage.setItem('palazo.inicio.visto', '1') } catch {} })
    // v0.9.2: versión actual ya vista, para que la tarjeta de novedades no tape las capturas
    await c.addInitScript(saltarNovedades())
    // Cámara simulada (pista de pádel con jugadores) en vez del vídeo verde de Chromium
    await c.addInitScript(CAMARA_SIMULADA)
    // La celebración de logros y los avisos tapaban clics; solo se dejan a la vista donde se captura la celebración (browser.conCelebracion).
    if (!browser.conCelebracion) await sinAvisos(c)
    return c
  }
  const nuevo = async (real = false) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark',
      permissions: ['camera', 'microphone'], ...(real ? { serviceWorkers: 'block' } : {}),
    })
    if (real) await servirReal(ctx)
    return { ctx, p: await ctx.newPage() }
  }
  const ir = async (p, ruta, ms = 700) => { await p.goto(base + '#/' + ruta); await p.waitForTimeout(ms) }

  // Sin sesión: bienvenida y registro
  {
    const { ctx, p } = await nuevo()
    await ir(p, 'bienvenida', 900); await jpg(p, 'bienvenida')
    await ir(p, 'registro'); await jpg(p, 'registro')
    // Paso 2: cuestionario de nivel (8 preguntas)
    await p.fill('#nombre', 'Lucía'); await p.fill('#apellidos', 'Marín'); await p.fill('#email', 'lucia@example.com')
    await p.fill('#password', 'Padel2026x'); await p.fill('#password2', 'Padel2026x')
    await p.check('#terminos'); await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForTimeout(500)
    for (const i of [2, 2, 1, 2]) { await p.getByRole('radio').nth(i).click(); await p.waitForTimeout(250) }
    await jpg(p, 'registro-cuestionario')
    for (const i of [2, 1, 1, 1]) { await p.getByRole('radio').nth(i).click(); await p.waitForTimeout(250) }
    await p.waitForTimeout(400); await jpg(p, 'registro-nivel')
    await ctx.close()
  }

  // v0.9.1 / v0.9.2: tarjeta de novedades y registro con «Ubicación detectada» (geolocalización emulada 40.4168,-3.7038)
  { const { ctx, p } = await tarjetaNovedades(browser, base, { dsf: 2 }); await jpg(p, 'novedades-tarjeta'); await ctx.close() }
  { const { ctx, p } = await registroUbicacion(browser, base, { dsf: 2 }); await jpg(p, 'registro-ubicacion'); await ctx.close() }

  // v0.10.0: confirmación del resultado por el rival
  await pantallasConfirmacion(browser, base, (n, q) => jpg(q, 'confirmacion-' + n))
  // v0.11.0: avisos en el móvil y «Compartir historia» (PNG 1080x1920 descargados de la app)
  await pantallasAvisos(browser, base, (n, q) => jpg(q, 'avisos-' + n))
  // v0.12.0: chat del partido abierto y del torneo
  await pantallasChat(browser, base, (n, q) => jpg(q, 'chat-' + n))
  // v0.13.0: amigos, Mi QR, mensajes directos y peña (ranking y chat)
  await pantallasSocial(browser, base, (n, q) => jpg(q, 'social-' + n))
  // v0.14.0: retos y logros (retos-*.jpg y el PNG 1080x1920 retos-historia-logro.png)
  browser.conCelebracion = true
  await pantallasRetos(browser, base, (n, q) => jpg(q, 'retos-' + n), (n, d) => d.saveAs(f('retos-' + n + '.png')))
  browser.conCelebracion = false
  // v0.15.0: clubes (lista, mapa, página del club con ranking, proponer con duplicado y selector de club)
  await pantallasClubes(browser, base, (n, q) => jpg(q, 'clubes-' + n))
  // v0.16.0: tutoriales y guía de uso (oferta, paso de la Bienvenida, novedades, Guía de uso y paso de una guía)
  await pantallasTutorial(browser, base, (n, q) => jpg(q, 'tutorial-' + n))
  // v0.24.0: Coach (panel de coach con el ejemplo cargado y «Mi coach» del alumno)
  await pantallasCoach(browser, base, (n, q) => jpg(q, 'coach-' + n))
  await pantallasHistoria(browser, base, (n, q) => jpg(q, 'historia-' + n), (n, d) => d.saveAs(f('historia-' + n + '.png')))

  // Con sesión demo
  const { ctx, p } = await nuevo()
  await ir(p, 'entrar', 500)
  await p.fill('#email', 'demo@palazo.app'); await p.fill('#password', 'Padel2026')
  await p.click('button[type=submit]'); await p.waitForTimeout(1500)

  await p.addStyleTag({ content: '.toasts{display:none!important}' })
  await jpg(p, 'inicio')
  await p.evaluate(() => window.scrollTo(0, 0))

  // Jugar
  await ir(p, 'jugar'); await jpg(p, 'jugar-cerca')
  await p.getByRole('button', { name: 'Partidos abiertos' }).or(p.getByText('Partidos abiertos', { exact: true })).first().click()
  await p.waitForTimeout(500); await jpg(p, 'jugar-abiertos')
  await p.getByRole('button', { name: /^Ver detalle/ }).first().click(); await p.waitForTimeout(500); await jpg(p, 'abierto-detalle')
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); await p.waitForTimeout(300)
  await p.getByRole('button', { name: '+ Crear partido abierto' }).click(); await p.waitForTimeout(500)
  await p.getByPlaceholder('Ej.: 36').fill('36'); await p.waitForTimeout(300); await jpg(p, 'abierto-crear')
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); await p.waitForTimeout(300)
  await p.getByText('Emparejar', { exact: true }).first().click()
  await p.waitForTimeout(600); await jpg(p, 'jugar-emparejar')
  await p.getByRole('button', { name: 'Sugerir' }).click(); await p.waitForTimeout(700)
  await p.getByText('Parejas equilibradas').scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await jpg(p, 'jugar-emparejar-2')

  // Directo: lista y ver partido simulado
  await ir(p, 'directo'); await jpg(p, 'directo-lista')
  await ir(p, 'directo/d0', 1500); await jpg(p, 'ver-directo')

  // Emitir: configurar y empezar
  await ir(p, 'directo/emitir'); await jpg(p, 'emitir-config')
  await p.getByRole('button', { name: 'Empezar partido' }).click(); await p.waitForTimeout(800)
  await p.locator('.btn-flot.a').click()
  await p.locator('.btn-flot.b').click()
  await p.locator('.btn-flot.a').click()
  await p.waitForTimeout(300)
  // (El directo P2P necesita red: se muestra el marcador del anotador sin emitir)
  await p.evaluate(() => window.scrollTo(0, 0)); await jpg(p, 'emitir-marcador')

  // Modo detallado -> hoja de golpes
  await p.getByRole('button', { name: 'Ajustes', exact: true }).click()
  await p.getByRole('switch', { name: 'Modo detallado' }).check({ force: true })
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); await p.waitForTimeout(300)
  await p.locator('.btn-flot.a').click(); await p.waitForTimeout(500)
  await jpg(p, 'hoja-golpes')
  await p.getByRole('button', { name: 'Saltar (sin detalle)' }).click(); await p.waitForTimeout(300)

  // Termina un partido corto: puntos hasta que haya ganador
  await p.getByRole('button', { name: 'Ajustes', exact: true }).click()
  await p.getByRole('switch', { name: 'Modo detallado' }).uncheck({ force: true })
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); await p.waitForTimeout(300)
  const botonA = p.locator('.btn-flot.a')
  for (let i = 0; i < 140; i++) {
    if (await botonA.isDisabled()) break
    await botonA.click({ noWaitAfter: true })
  }
  await p.waitForTimeout(400)
  await p.getByRole('button', { name: 'Terminar partido' }).click(); await p.waitForTimeout(1800)
  await jpg(p, 'resumen')
  // Imagen para compartir: blob del canvas como PNG
  const blob = await p.evaluate(async () => {
    const img = document.querySelector('img.imagen-compartir')
    if (!img) return null
    const b = await (await fetch(img.src)).blob()
    const buf = new Uint8Array(await b.arrayBuffer()); let s = ''
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
    return btoa(s)
  })
  if (blob) writeFileSync(f('compartir.png'), Buffer.from(blob, 'base64'))
  await p.locator('.imagen-compartir').scrollIntoViewIfNeeded().catch(() => {})
  await p.waitForTimeout(300); await jpg(p, 'resumen-compartir')

  // Estadísticas globales y ficha de jugador
  await ir(p, 'perfil'); await jpg(p, 'perfil')
  await p.getByRole('button', { name: '¿Cómo funciona el nivel?' }).click(); await p.waitForTimeout(500); await jpg(p, 'nivel-info')
  await p.getByRole('button', { name: 'Cerrar', exact: true }).click(); await p.waitForTimeout(300)
  await p.getByText('Estadísticas globales', { exact: true }).first().click(); await p.waitForTimeout(600)
  await jpg(p, 'estadisticas-globales')
  await p.getByRole('button', { name: 'Mi ciudad' }).click(); await p.waitForTimeout(400)
  await p.getByText('Ranking por nivel', { exact: true }).evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -16) }); await p.waitForTimeout(300)
  await jpg(p, 'ranking')
  await ir(p, 'jugador/me', 900); await jpg(p, 'ficha-jugador')

  // Competición
  await ir(p, 'torneos'); await jpg(p, 'torneos-lista')
  await ir(p, 'torneos/t1', 900); await jpg(p, 'torneo-cuadro')
  await p.evaluate(() => window.scrollBy(0, 500)); await p.waitForTimeout(300); await jpg(p, 'torneo-cuadro-2')
  await ir(p, 'torneos/t2', 900); await jpg(p, 'torneo-inscripcion')
  await ir(p, 'liga/liga1', 900); await jpg(p, 'liga')
  await p.evaluate(() => window.scrollBy(0, 600)); await p.waitForTimeout(300); await jpg(p, 'liga-2')

  // Formatos sociales: selector de formato, americano con 2 pistas y descanso, clasificación y podio
  await ir(p, 'torneos')
  await p.getByRole('button', { name: '+ Crear' }).click()
  await p.getByPlaceholder('Ej. Torneo de primavera').fill('Americano del viernes')
  await p.locator('label.campo:has(> span:text-is("Formato")) select').selectOption('americano'); await p.waitForTimeout(400)
  await p.getByText('Parejas rotativas', { exact: false }).first().evaluate((e) => { e.scrollIntoView({ block: 'center' }) })
  await p.waitForTimeout(300); await jpg(p, 'torneo-crear-formato')
  await p.getByRole('button', { name: 'Crear torneo' }).click(); await p.waitForTimeout(900)
  await p.getByRole('button', { name: 'Inscribirme', exact: true }).click(); await p.waitForTimeout(200)
  for (let i = 0; i < 8; i++) {
    await p.getByRole('button', { name: 'Añadir jugador' }).click()
    await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForTimeout(150)
  }
  await p.getByRole('button', { name: 'Cerrar inscripción e iniciar torneo' }).click(); await p.waitForTimeout(600)
  const jugarRonda = async (r) => {
    for (let i = 0; i < 2; i++) {
      await p.locator('.pista-partido').nth(i).click()
      await p.getByLabel(/^Puntos de/).first().fill(String(10 + ((i + r * 3) % 9)))
      await p.getByRole('button', { name: 'Guardar resultado' }).click(); await p.waitForTimeout(200)
    }
  }
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200)
  await p.getByText(/^Ronda 1 de/).first().evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80) })
  await p.waitForTimeout(300); await jpg(p, 'americano-ronda')
  await jugarRonda(1)
  await p.getByRole('button', { name: 'Siguiente ronda' }).click(); await p.waitForTimeout(300)
  await jugarRonda(2)
  await p.getByRole('button', { name: 'Siguiente ronda' }).click(); await p.waitForTimeout(300)
  await jugarRonda(3)
  await p.getByRole('button', { name: 'Terminar ya' }).click()
  await p.getByRole('button', { name: 'Terminar', exact: true }).click(); await p.waitForTimeout(500)
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200)
  await p.getByText('Podio', { exact: true }).first().evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80) })
  await p.waitForTimeout(300); await jpg(p, 'americano-podio')
  await p.getByText('Clasificación en vivo', { exact: true }).first().evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80) })
  await p.waitForTimeout(300); await jpg(p, 'americano-clasificacion')

  // Todos los formatos (v0.9.0): selector, abierto con parejas equilibradas, todos contra todos y consolación
  await flujoFormatos(p, base, (q, n, loc) => (loc ?? q).screenshot({ path: f(n + '.jpg'), type: 'jpeg', quality: 72 }))

  // Papelera: crea un torneo propio y lo elimina (no se deshace); se ve en el Perfil
  // Desde 0.17 el plan Gratis limita los torneos activos: se simula Pro (tarjeta «Modo demostración») para poder crear otro.
  await ir(p, 'planes')
  await p.getByRole('switch', { name: 'Simular Pro' }).check({ force: true }); await p.waitForTimeout(300)
  await ir(p, 'torneos')
  await p.getByRole('button', { name: '+ Crear' }).click()
  await p.getByPlaceholder('Ej. Torneo de primavera').fill('Torneo de primavera')
  await p.getByRole('button', { name: 'Crear torneo' }).click(); await p.waitForTimeout(900)
  await p.getByRole('button', { name: 'Eliminar torneo' }).click(); await p.waitForTimeout(400)
  await p.getByRole('button', { name: 'Eliminar', exact: true }).click(); await p.waitForTimeout(700)
  await ir(p, 'perfil')
  await p.evaluate(() => { const el = document.querySelector('.papelera'); if (el) el.scrollIntoView({ block: 'center' }) })
  await p.evaluate(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) n.nodeValue = n.nodeValue.replace(/demo@palazo\.app/g, 'tu correo') })
  await p.waitForTimeout(400); await jpg(p, 'papelera')

  // v0.18.0: varias categorías en un mismo torneo (selector de categorías y calendario común con chips). Sigue con Pro simulado.
  await ir(p, 'torneos')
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
    const usados = new Set()
    for (let i = 0; i < 6; i++) {
      await p.getByRole('button', { name: 'Añadir jugador' }).click()
      const sel = p.getByRole('dialog').locator('select')
      const ids = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value))
      const id = ids[(comienzo[cat] + i) % ids.length]
      await sel.selectOption(id); usados.add(id); await p.waitForTimeout(100)
      await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForTimeout(200)
    }
  }
  await p.getByRole('tab', { name: /^Masculino 3ª/ }).click(); await p.waitForTimeout(300)
  await p.getByRole('tablist', { name: 'Categorías del torneo' }).evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90) }); await p.waitForTimeout(300)
  await jpg(p, 'torneo-categorias')
  await p.getByRole('button', { name: 'Cerrar inscripción e iniciar todas las categorías' }).click(); await p.waitForTimeout(900)
  await p.getByRole('tab', { name: 'Calendario' }).click(); await p.waitForTimeout(600)
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300)
  await jpg(p, 'calendario-categorias')
  await ctx.close()

  // Controles de grabación: hace falta emitir con la cámara falsa, y emitir necesita un servidor PeerJS.
  // Se usa una copia de la app compilada con VITE_PEER_* apuntando a uno local (ver README); si no hay, se omite.
  if (baseEmision) {
    const { ctx: c2, p: q } = await nuevo(true)
    await q.goto(REAL + '#/entrar'); await q.waitForTimeout(500)
    await q.fill('#email', 'demo@palazo.app'); await q.fill('#password', 'Padel2026')
    await q.click('button[type=submit]'); await q.waitForTimeout(1500)
    await q.addStyleTag({ content: '.toasts{display:none!important}' })
    await sembrarPatro(q, REAL)
    await q.goto(REAL + '#/directo/emitir'); await q.waitForTimeout(600)
    await q.getByRole('button', { name: 'Empezar partido' }).click(); await q.waitForTimeout(800)
    await q.getByRole('button', { name: 'Empezar a emitir' }).click()
    await q.waitForSelector('.emision-video video', { timeout: 15000 })
    await q.waitForTimeout(2500)
    await q.getByRole('button', { name: 'Ajustes', exact: true }).click()
    await q.getByRole('switch', { name: 'Jugadas de 15 s' }).check({ force: true })
    await q.getByRole('button', { name: 'Cerrar', exact: true }).click(); await q.waitForTimeout(300)
    await q.getByRole('button', { name: 'Grabar', exact: true }).click(); await q.waitForTimeout(500)
    await q.locator('.btn-flot.a').click()
    await q.waitForTimeout(5000); await jpg(q, 'grabar-controles')
    await q.getByRole('button', { name: 'Parar grabación' }).click(); await q.waitForTimeout(1200)
    await jpg(q, 'grabar-lista')
    await c2.close()
  }
  // En cualquier pantalla (v0.6.0): ordenador 1440x900, tableta 1180x820 y móvil en horizontal 844x390, todo @2x
  const pantalla = async (vp, base0, accion) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, colorScheme: 'dark', permissions: ['camera', 'microphone'], ...(base0 === REAL ? { serviceWorkers: 'block' } : {}) })
    if (base0 === REAL) await servirReal(ctx)
    const q = await ctx.newPage()
    await q.goto(base0 + '#/entrar'); await q.waitForTimeout(600)
    await q.fill('#email', 'demo@palazo.app'); await q.fill('#password', 'Padel2026')
    await q.click('button[type=submit]'); await q.waitForTimeout(1500)
    await q.addStyleTag({ content: '.toasts{display:none!important}' })
    await accion(q, base0)
    await ctx.close()
  }
  const jpgP = (q, n) => q.screenshot({ path: f(n + '.jpg'), type: 'jpeg', quality: 72 })
  const irP = async (q, b, ruta, ms = 900) => { await q.goto(b + '#/' + ruta); await q.waitForTimeout(ms) }
  const ESC = { width: 1440, height: 900 }, TAB = { width: 1180, height: 820 }, HOR = { width: 844, height: 390 }
  await pantalla(ESC, base, async (q, b) => { await irP(q, b, 'inicio', 1200); await jpgP(q, 'pantalla-escritorio-inicio') })
  await pantalla(ESC, base, async (q, b) => {
    await irP(q, b, 'jugar'); await q.getByText('Partidos abiertos', { exact: true }).first().click(); await q.waitForTimeout(600)
    await jpgP(q, 'pantalla-escritorio-abiertos')
  })
  // v0.9.0: cuadro simétrico del torneo demo «Abierto Palazo de Invierno», 1440x900 @2 recortado al cuadro
  await pantalla(ESC, base, async (q, b) => {
    await irP(q, b, 'torneos/t4', 1000); await q.getByRole('tab', { name: 'Cuadro final' }).click(); await q.waitForTimeout(600)
    await q.locator('.cs').first().locator('xpath=ancestor::*[contains(@class,"tarjeta")][1]').screenshot({ path: f('cuadro-simetrico.jpg'), type: 'jpeg', quality: 86 })
  })
  await pantalla(TAB, base, async (q, b) => { await irP(q, b, 'torneos/t1', 1000); await jpgP(q, 'pantalla-tableta-torneo') })
  // Directo en horizontal con vídeo: necesita la copia con servidor PeerJS local (PALAZO_URL_EMISION)
  if (baseEmision) await pantalla(HOR, REAL, async (q, b) => {
    await sembrarPatro(q, b)
    await irP(q, b, 'directo/emitir', 800)
    await q.getByRole('button', { name: 'Empezar partido' }).click(); await q.waitForTimeout(800)
    await q.getByRole('button', { name: 'Empezar a emitir' }).click()
    await q.waitForSelector('.emision-video video', { timeout: 15000 }); await q.waitForTimeout(2500)
    await jpgP(q, 'pantalla-movil-horizontal-directo')
    // Captura ancha de la página 3: marcador, +PUNTO y franja de patrocinadores, con el partido ya en marcha
    await q.getByRole('button', { name: 'Compartir enlaces y QR' }).click(); await q.waitForTimeout(600)
    const enlace = await q.locator('input.enlace-directo').first().inputValue()
    await q.getByRole('button', { name: 'Cerrar' }).first().click().catch(() => {}); await q.waitForTimeout(500)
    for (const l of ['a', 'a', 'b', 'a']) { await q.locator('.btn-flot.' + l).click(); await q.waitForTimeout(250) }
    await q.waitForTimeout(1200)
    await q.locator('[data-testid=banda-patrocinadores]').waitFor({ timeout: 15000 })
    await jpgP(q, 'emision-controles-horizontal')
    // Espectador en vertical con la franja «Patrocinado por»
    const ctxV = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', hasTouch: true, serviceWorkers: 'block' })
    await servirReal(ctxV)
    const v = await ctxV.newPage()
    await v.goto(enlace); await v.waitForTimeout(7000)
    await v.locator('[data-testid=banda-patrocinadores]').waitFor({ timeout: 15000 }); await v.waitForTimeout(800)
    await v.evaluate(() => window.scrollTo(0, 0)); await v.waitForTimeout(400)
    // La franja rota con fundidos: se espera a que los logos estén del todo opacos
    await v.waitForFunction(() => { const b = document.querySelector('[data-testid=banda-patrocinadores]'); const im = [...(b?.querySelectorAll('img') ?? [])]
      return im.length > 0 && im.every((i) => { let e = i, o = 1; while (e && e !== b.parentElement) { o *= Number(getComputedStyle(e).opacity); e = e.parentElement } return o > 0.99 }) }, null, { timeout: 20000 }).catch(() => {})
    await jpgP(v, 'directo-patrocinadores')
    await ctxV.close()
  })
  // Partido programado (v0.7.0): enlaces con QR, equipo con estadísticas, anotador a distancia y emisión con controles flotantes.
  // Necesita la copia con servidor PeerJS local (PALAZO_URL_EMISION). Anotador y equipo entran por enlace, sin cuenta.
  if (baseEmision) {
    const abrir = async (vp, conSesion) => {
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, colorScheme: 'dark', permissions: ['camera', 'microphone'], serviceWorkers: 'block' })
      await servirReal(ctx)
      const q = await ctx.newPage()
      if (conSesion) {
        await q.goto(REAL + '#/entrar'); await q.waitForTimeout(600)
        await q.fill('#email', 'demo@palazo.app'); await q.fill('#password', 'Padel2026')
        await q.click('button[type=submit]'); await q.waitForTimeout(1500)
      }
      await q.addStyleTag({ content: '.toasts{display:none!important}' }).catch(() => {})
      return { ctx, q }
    }
    const { ctx: cC, q: org } = await abrir({ width: 390, height: 844 }, true)
    await sembrarPatro(org, REAL)
    await org.goto(REAL + '#/directo'); await org.waitForTimeout(400)
    await org.goto(REAL + '#/directo/programar'); await org.waitForTimeout(600)
    for (const i of [1, 2, 3]) await org.getByLabel(['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2'][i]).selectOption({ index: i })
    await org.getByLabel('Pista (opcional)').fill('Pista 4')
    await org.getByRole('button', { name: 'Guardar y crear enlaces' }).click(); await org.waitForTimeout(700)
    const enlaces = await org.locator('input.enlace-directo').evaluateAll((els) => els.map((e) => e.value))
    await org.getByRole('button', { name: 'Mostrar QR' }).first().click(); await org.waitForTimeout(500)
    await org.addStyleTag({ content: 'nav, .bottom-nav{display:none!important}' })
    await org.evaluate(() => window.scrollTo(0, 0)); await org.waitForTimeout(300)
    await jpg(org, 'programar-enlaces')
    // Anotador (sin cuenta) emite con su cámara, en horizontal
    const { ctx: cA, q: anot } = await abrir({ width: 844, height: 390 }, false)
    await anot.goto(enlaces[2]); await anot.getByRole('button', { name: 'Iniciar emisión' }).click()
    await anot.getByText('EMITIENDO').waitFor({ timeout: 20000 })
    // Equipo (sin cuenta) mira con estadísticas; el anotador usa el modo detallado
    const { ctx: cE, q: eq } = await abrir({ width: 390, height: 844 }, false)
    await eq.goto(enlaces[1]); await eq.waitForTimeout(4000)
    await anot.getByRole('button', { name: 'Ajustes' }).click()
    await anot.getByRole('switch', { name: 'Modo detallado' }).check()
    await anot.getByRole('button', { name: 'Cerrar' }).click()
    const pA = anot.locator('.btn-flot.a'), pB = anot.locator('.btn-flot.b')
    await pA.click(); await anot.waitForTimeout(300)
    await anot.getByRole('dialog').locator('.detalle-grupo').first().locator('button').first().click()
    await anot.getByRole('button', { name: 'Remate' }).click(); await anot.waitForTimeout(500)
    await anot.getByRole('switch', { name: 'Modo detallado' }).uncheck({ force: true }).catch(() => {})
    await anot.getByRole('button', { name: 'Ajustes' }).click().catch(() => {})
    await anot.getByRole('switch', { name: 'Modo detallado' }).uncheck().catch(() => {})
    await anot.getByRole('button', { name: 'Cerrar' }).click().catch(() => {})
    await pA.click(); await pA.click(); await pB.click(); await pA.click(); await anot.waitForTimeout(1500)
    await eq.evaluate(() => { const e = [...document.querySelectorAll('h2,h3')].find((x) => /Estadísticas en vivo/i.test(x.textContent)); e?.scrollIntoView({ block: 'start' }); window.scrollBy(0, 15) })
    await eq.addStyleTag({ content: '.cabecera{background:var(--bg)!important}' })
    await eq.waitForTimeout(400); await jpg(eq, 'equipo-estadisticas')
    // Anotador a distancia (mando): otro móvil con el mismo enlace de anotador
    const { ctx: cM, q: mando } = await abrir({ width: 390, height: 600 }, false) // más bajo: cámara y +PUNTO juntos, sin hueco negro
    await mando.goto(enlaces[2]); await mando.getByText(/MANDO · conectado/).waitFor({ timeout: 20000 })
    await mando.waitForTimeout(2500)
    await mando.getByRole('button', { name: 'Grabar', exact: true }).click().catch(() => {})
    await mando.waitForTimeout(1500); await jpg(mando, 'anotador-mando')
    for (const x of [cM, cE, cA, cC]) await x.close()
  }
  await browser.close()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await sacarCapturas(process.argv[2])
