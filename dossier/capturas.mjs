// Saca las capturas de la app (móvil 390x844 @2x y, para «En cualquier pantalla», ordenador, tableta y móvil horizontal @2x) en dossier/capturas/.
// Se importa desde generar.mjs; también se puede ejecutar solo: node dossier/capturas.mjs [URL]
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const AQUI = dirname(fileURLToPath(import.meta.url))
export const DIR_CAPTURAS = join(AQUI, 'capturas')

export async function sacarCapturas(base = 'http://localhost:4180/', baseEmision = process.env.PALAZO_URL_EMISION) {
  mkdirSync(DIR_CAPTURAS, { recursive: true })
  const f = (n) => join(DIR_CAPTURAS, n)
  const jpg = (p, n) => p.screenshot({ path: f(n + '.jpg'), type: 'jpeg', quality: 82 })
  const browser = await chromium.launch({
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  })
  const nuevo = async () => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark',
      permissions: ['camera', 'microphone'],
    })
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
  await p.getByRole('button', { name: /^\+ Punto/ }).first().click()
  await p.getByRole('button', { name: /^\+ Punto/ }).nth(1).click()
  await p.getByRole('button', { name: /^\+ Punto/ }).first().click()
  await p.waitForTimeout(300)
  // (El directo P2P necesita red: se muestra el marcador del anotador sin emitir)
  await p.evaluate(() => window.scrollTo(0, 0)); await jpg(p, 'emitir-marcador')

  // Modo detallado -> hoja de golpes
  await p.getByRole('switch', { name: 'Modo detallado' }).check({ force: true })
  await p.getByRole('button', { name: /^\+ Punto/ }).first().click(); await p.waitForTimeout(500)
  await jpg(p, 'hoja-golpes')
  await p.getByRole('button', { name: 'Saltar (sin detalle)' }).click(); await p.waitForTimeout(300)

  // Termina un partido corto: puntos hasta que haya ganador
  await p.getByRole('switch', { name: 'Modo detallado' }).uncheck({ force: true })
  const botonA = p.getByRole('button', { name: /^\+ Punto/ }).first()
  for (let i = 0; i < 140; i++) {
    if (await botonA.isDisabled()) break
    await botonA.click({ noWaitAfter: true })
  }
  await p.waitForTimeout(400)
  await p.getByRole('button', { name: /Terminar/ }).click(); await p.waitForTimeout(1800)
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
  await p.getByLabel('Formato').selectOption('americano'); await p.waitForTimeout(400)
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

  // Papelera: crea un torneo propio y lo elimina (no se deshace); se ve en el Perfil
  await ir(p, 'torneos')
  await p.getByRole('button', { name: '+ Crear' }).click()
  await p.getByPlaceholder('Ej. Torneo de primavera').fill('Torneo de primavera')
  await p.getByRole('button', { name: 'Crear torneo' }).click(); await p.waitForTimeout(900)
  await p.getByRole('button', { name: 'Eliminar torneo' }).click(); await p.waitForTimeout(400)
  await p.getByRole('button', { name: 'Eliminar', exact: true }).click(); await p.waitForTimeout(700)
  await ir(p, 'perfil')
  await p.evaluate(() => { const el = document.querySelector('.papelera'); if (el) el.scrollIntoView({ block: 'center' }) })
  await p.waitForTimeout(400); await jpg(p, 'papelera')
  await ctx.close()

  // Controles de grabación: hace falta emitir con la cámara falsa, y emitir necesita un servidor PeerJS.
  // Se usa una copia de la app compilada con VITE_PEER_* apuntando a uno local (ver README); si no hay, se omite.
  if (baseEmision) {
    const { ctx: c2, p: q } = await nuevo()
    await q.goto(baseEmision + '#/entrar'); await q.waitForTimeout(500)
    await q.fill('#email', 'demo@palazo.app'); await q.fill('#password', 'Padel2026')
    await q.click('button[type=submit]'); await q.waitForTimeout(1500)
    await q.addStyleTag({ content: '.toasts{display:none!important}' })
    await q.goto(baseEmision + '#/directo/emitir'); await q.waitForTimeout(600)
    await q.getByRole('button', { name: 'Empezar partido' }).click(); await q.waitForTimeout(800)
    await q.getByRole('button', { name: 'Empezar a emitir' }).click()
    await q.waitForSelector('.video-caja video', { timeout: 15000 })
    await q.waitForTimeout(2500)
    const ver = async (txt) => { await q.getByText(txt, { exact: true }).first().evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80) }); await q.waitForTimeout(400) }
    await q.getByRole('switch', { name: 'Jugadas de 15 s' }).check({ force: true })
    await q.getByRole('button', { name: 'Grabar', exact: true }).click(); await q.waitForTimeout(500)
    await q.locator('.btn-punto').first().click()
    await q.waitForTimeout(5000)
    await ver('Grabar el partido'); await jpg(q, 'grabar-controles')
    await q.getByRole('button', { name: 'Parar', exact: true }).click(); await q.waitForTimeout(1200)
    await ver('Grabar el partido'); await jpg(q, 'grabar-lista')
    await c2.close()
  }
  // En cualquier pantalla (v0.6.0): ordenador 1440x900, tableta 1180x820 y móvil en horizontal 844x390, todo @2x
  const pantalla = async (vp, base0, accion) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, colorScheme: 'dark', permissions: ['camera', 'microphone'] })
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
  await pantalla(TAB, base, async (q, b) => { await irP(q, b, 'torneos/t1', 1000); await jpgP(q, 'pantalla-tableta-torneo') })
  // Directo en horizontal con vídeo: necesita la copia con servidor PeerJS local (PALAZO_URL_EMISION)
  if (baseEmision) await pantalla(HOR, baseEmision, async (q, b) => {
    await irP(q, b, 'directo/emitir', 800)
    await q.getByRole('button', { name: 'Empezar partido' }).click(); await q.waitForTimeout(800)
    await q.getByRole('button', { name: 'Empezar a emitir' }).click()
    await q.waitForSelector('.video-caja video', { timeout: 15000 }); await q.waitForTimeout(2500)
    await jpgP(q, 'pantalla-movil-horizontal-directo')
  })
  await browser.close()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await sacarCapturas(process.argv[2])
