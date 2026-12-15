// Capturas limpias de la app para el portfolio (cuenta demo, sin barras de navegador, sin localhost) en portfolio/imagenes/.
// Uso: node portfolio/capturas.mjs [URL_APP] (o desde generar.mjs). PALAZO_URL_EMISION = copia con servidor PeerJS local.
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lanzar, servirReal, entrarDemo, REAL, CAMARA_SIMULADA, SALTAR_INICIO, saltarNovedades, tarjetaNovedades, registroUbicacion, pantallasConfirmacion, pantallasAvisos, pantallasChat, pantallasSocial, pantallasRetos, pantallasClubes, pantallasTutorial, pantallasCoach } from './lib/comun.mjs'
import { flujoFormatos } from './lib/formatos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
export const DIR_IMAGENES = join(AQUI, 'imagenes')

export async function sacarCapturas(base = 'http://localhost:4180/', baseEmision = process.env.PALAZO_URL_EMISION) {
  mkdirSync(DIR_IMAGENES, { recursive: true })
  const f = (n) => join(DIR_IMAGENES, n + '.jpg')
  const jpg = (p, n) => p.screenshot({ path: f(n), type: 'jpeg', quality: 90 })
  const browser = await lanzar()
  const MOVIL = { width: 390, height: 844 }
  const nuevo = async (viewport = MOVIL, { real = false, dsf = 3, camara = false } = {}) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', permissions: ['camera', 'microphone'], ...(real ? { serviceWorkers: 'block' } : {}) })
    await ctx.addInitScript(SALTAR_INICIO)
    await ctx.addInitScript(saltarNovedades())
    if (real) await servirReal(ctx, baseEmision)
    if (camara) await ctx.addInitScript(CAMARA_SIMULADA)
    return { ctx, p: await ctx.newPage() }
  }
  const ir = async (p, ruta, ms = 800, b = base) => { await p.goto(b + '#/' + ruta); await p.waitForTimeout(ms) }
  const bajarA = async (p, texto, margen = -80) => {
    await p.getByText(texto, { exact: true }).first().evaluate((e, m) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, m) }, margen)
    await p.waitForTimeout(300)
  }

  // Sin sesión: bienvenida
  { const { ctx, p } = await nuevo(); await ir(p, 'bienvenida', 1000); await jpg(p, 'bienvenida-movil'); await ctx.close() }

  // Con sesión demo (móvil)
  const { ctx, p } = await nuevo()
  await entrarDemo(p, base)
  await jpg(p, 'inicio-movil')

  await ir(p, 'jugar'); await jpg(p, 'jugar-cerca')
  await p.getByText('Partidos abiertos', { exact: true }).first().click(); await p.waitForTimeout(600); await jpg(p, 'partidos-abiertos')
  await ir(p, 'directo'); await jpg(p, 'directo-lista')

  await ir(p, 'perfil'); await jpg(p, 'perfil-nivel')
  await p.getByText('Estadísticas globales', { exact: true }).first().click(); await p.waitForTimeout(600)
  await p.getByRole('button', { name: 'Mi ciudad' }).click(); await p.waitForTimeout(400)
  await bajarA(p, 'Ranking por nivel', -16); await jpg(p, 'nivel-ranking')

  await ir(p, 'torneos'); await jpg(p, 'torneos-lista')
  await ir(p, 'torneos/t1', 900); await jpg(p, 'torneo-cuadro')
  await ir(p, 'liga/liga1', 900); await jpg(p, 'liga-clasificacion')

  // Americano de 8 jugadores: ronda y podio
  await ir(p, 'torneos')
  await p.getByRole('button', { name: '+ Crear' }).click()
  await p.getByPlaceholder('Ej. Torneo de primavera').fill('Americano del viernes')
  await p.locator('label.campo:has(> span:text-is("Formato")) select').selectOption('americano'); await p.waitForTimeout(400)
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
  await p.waitForTimeout(300); await jpg(p, 'torneo-americano-ronda')
  // Misma app en tableta (1180x820): el americano en marcha
  await p.setViewportSize({ width: 1180, height: 820 }); await p.waitForTimeout(700); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300); await jpg(p, 'torneo-tableta')
  await p.setViewportSize(MOVIL); await p.waitForTimeout(500)
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200)
  for (const r of [1, 2, 3]) { await jugarRonda(r); if (r < 3) { await p.getByRole('button', { name: 'Siguiente ronda' }).click(); await p.waitForTimeout(300) } }
  await p.getByRole('button', { name: 'Terminar ya' }).click()
  await p.getByRole('button', { name: 'Terminar', exact: true }).click(); await p.waitForTimeout(500)
  await p.evaluate(() => window.scrollTo(0, 0)); await bajarA(p, 'Podio', -80); await jpg(p, 'americano-podio')
  await bajarA(p, 'Clasificación en vivo', -80); await jpg(p, 'americano-clasificacion')
  await ctx.close()

  // v0.9.0: todos los formatos. Selector, parejas equilibradas y todos contra todos (móvil); cuadro simétrico del torneo demo
  // «Abierto Palazo de Invierno» recortado al cuadro en ordenador, tableta y móvil horizontal (PNG).
  {
    const { ctx: c, p: q } = await nuevo(); await entrarDemo(q, base)
    const guardar = ['selector-formatos', 'parejas-equilibradas', 'todos-contra-todos']
    await flujoFormatos(q, base, async (pg, n) => { if (guardar.includes(n)) await pg.screenshot({ path: f(n), type: 'jpeg', quality: 90 }) })
    await c.close()
    for (const [vp, dsf, nombre] of [[{ width: 1440, height: 900 }, 2, 'cuadro-simetrico-ordenador'], [{ width: 1180, height: 820 }, 2, 'cuadro-tableta'], [{ width: 844, height: 390 }, 3, 'cuadro-movil-horizontal']]) {
      const { ctx: c2, p: q2 } = await nuevo(vp, { dsf }); await entrarDemo(q2, base)
      await ir(q2, 'torneos/t4', 1000); await q2.getByRole('tab', { name: 'Cuadro final' }).click(); await q2.waitForTimeout(700)
      await q2.locator('.cs').first().locator('xpath=ancestor::*[contains(@class,"tarjeta")][1]').screenshot({ path: join(DIR_IMAGENES, nombre + '.png') })
      await c2.close()
    }
  }

  // Ordenador y tableta (misma app, otro tamaño)
  const pantalla = async (vp, accion) => {
    const { ctx: c, p: q } = await nuevo(vp, { dsf: 2 }); await entrarDemo(q, base); await accion(q); await c.close()
  }
  await pantalla({ width: 1440, height: 900 }, async (q) => { await ir(q, 'inicio', 1200); await jpg(q, 'inicio-ordenador') })
  await pantalla({ width: 1440, height: 900 }, async (q) => { await ir(q, 'jugar'); await q.getByText('Partidos abiertos', { exact: true }).first().click(); await q.waitForTimeout(600); await jpg(q, 'partidos-abiertos-ordenador') })

  // v0.9.1 y v0.9.2: tarjeta de novedades (usuario que venía de la 0.9.1) y registro con la ciudad detectada (geolocalización emulada: Madrid)
  { const { ctx: c, p: q } = await tarjetaNovedades(browser, base, { dsf: 3 }); await q.screenshot({ path: join(DIR_IMAGENES, 'novedades-movil.png') }); await c.close() }
  { const { ctx: c, p: q } = await registroUbicacion(browser, base, { dsf: 3 }); await q.screenshot({ path: join(DIR_IMAGENES, 'ubicacion-ciudad.png') }); await c.close() }

  // v0.10.0: confirmación del resultado por el rival (pendientes en Inicio y hoja «No es correcto»), PNG 390x844 @3
  await pantallasConfirmacion(browser, base, async (n, q) => { if (n !== 'disputa') await q.screenshot({ path: join(DIR_IMAGENES, n === 'inicio' ? 'confirmacion-pendientes.png' : 'confirmacion-no-es-correcto.png') }) }, { dsf: 3 })
  // v0.11.0 (sin el texto del modo de prueba) y v0.12.0
  await pantallasAvisos(browser, base, async (n, q) => { const f = { 'perfil-on': 'avisos-movil-perfil.png', 'inicio-invitacion': 'avisos-movil-inicio.png' }[n]; if (f) await q.screenshot({ path: join(DIR_IMAGENES, f) }) })
  await pantallasChat(browser, base, async (n, q) => { if (n !== 'rapida') await q.screenshot({ path: join(DIR_IMAGENES, n === 'partido' ? 'chat-partido.png' : 'chat-torneo.png') }) }, { dsf: 3 })
  // v0.13.0: amigos, Mi QR y peña (PNG 390x844 @3)
  await pantallasSocial(browser, base, async (n, q) => { if (['amigos', 'mi-qr', 'pena', 'pena-ranking'].includes(n)) await q.screenshot({ path: join(DIR_IMAGENES, n + '.png') }) }, { dsf: 3 })

  // v0.14.0: retos y logros (PNG @3; la historia es la descarga 1080x1920)
  await pantallasRetos(browser, base, async (n, q) => { const f = { 'logro-desbloqueado': 'logro-desbloqueado.png', logros: 'logros.png', 'cara-a-cara': 'reto-cara-a-cara.png' }[n]; if (f) await q.screenshot({ path: join(DIR_IMAGENES, f) }) }, (n, d) => d.saveAs(join(DIR_IMAGENES, n + '.png')), { dsf: 3 })

  // v0.15.0: clubes (PNG 390x844 @3)
  await pantallasClubes(browser, base, async (n, q) => { const f = { lista: 'clubes-lista.png', mapa: 'clubes-mapa.png', club: 'club-pagina.png' }[n]; if (f) await q.screenshot({ path: join(DIR_IMAGENES, f) }) }, { dsf: 3 })

  // v0.16.0: tutoriales y guía de uso (PNG 390x844 @3)
  await pantallasTutorial(browser, base, async (n, q) => { const f = { bienvenida: 'tutorial-bienvenida.png', guia: 'guia-de-uso.png' }[n]; if (f) await q.screenshot({ path: join(DIR_IMAGENES, f) }) }, { dsf: 3 })

  // v0.24.0: Coach (PNG 390x844 @3, modo demo)
  await pantallasCoach(browser, base, async (n, q) => { const f = { panel: 'coach-panel.png', 'mi-coach': 'coach-mi-coach.png' }[n]; if (f) await q.screenshot({ path: join(DIR_IMAGENES, f) }) }, { dsf: 3 })

  if (!baseEmision) { console.log('Sin PALAZO_URL_EMISION: se omiten las capturas de directo.'); await browser.close(); return }

  // Directo: organizador programa el partido; anotador y equipo entran por enlace, sin cuenta.
  const abrir = async (vp, conSesion, camara = false) => {
    const { ctx: c, p: q } = await nuevo(vp, { real: true, camara })
    if (conSesion) await entrarDemo(q, REAL)
    return { ctx: c, q }
  }
  const { ctx: cC, q: org } = await abrir(MOVIL, true)
  await org.goto(REAL + '#/directo'); await org.waitForTimeout(400)
  await org.goto(REAL + '#/directo/programar'); await org.waitForTimeout(600)
  for (const i of [1, 2, 3]) await org.getByLabel(['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2'][i]).selectOption({ index: i })
  await org.getByLabel('Pista (opcional)').fill('Pista 4')
  await org.getByRole('button', { name: 'Guardar y crear enlaces' }).click(); await org.waitForTimeout(700)
  const enlaces = await org.locator('input.enlace-directo').evaluateAll((els) => els.map((e) => e.value))
  // Privacidad: los enlaces de equipo y anotador llevan token. Solo se muestra el inicio de cada enlace.
  await org.locator('input.enlace-directo').evaluateAll((els) => els.forEach((e) => { e.value = e.value.replace(/(#\/[^?&]*[?&/][^=/]*[=/]?).*/, '$1…').slice(0, 44) + '…' }))
  await org.addStyleTag({ content: 'nav, .bottom-nav{display:none!important}' })
  await org.evaluate(() => window.scrollTo(0, 0)); await org.waitForTimeout(300)
  await jpg(org, 'enlaces-familia-equipo-anotador')

  const { ctx: cA, q: anot } = await abrir({ width: 844, height: 390 }, false, true)
  await anot.goto(enlaces[2]); await anot.getByRole('button', { name: 'Iniciar emisión' }).click()
  await anot.getByText('EMITIENDO').waitFor({ timeout: 20000 })
  const { ctx: cE, q: eq } = await abrir(MOVIL, false)
  await eq.goto(enlaces[1]); await eq.waitForTimeout(4000)
  await anot.getByRole('button', { name: 'Ajustes' }).click()
  await anot.getByRole('switch', { name: 'Modo detallado' }).check()
  await anot.getByRole('button', { name: 'Cerrar' }).click()
  const pA = anot.locator('.btn-flot.a'), pB = anot.locator('.btn-flot.b')
  await pA.click(); await anot.waitForTimeout(300)
  await anot.getByRole('dialog').locator('.detalle-grupo').first().locator('button').first().click()
  await anot.getByRole('button', { name: 'Remate' }).click(); await anot.waitForTimeout(500)
  await anot.getByRole('button', { name: 'Ajustes' }).click().catch(() => {})
  await anot.getByRole('switch', { name: 'Modo detallado' }).uncheck().catch(() => {})
  await anot.getByRole('button', { name: 'Cerrar' }).click().catch(() => {})
  await pA.click(); await pA.click(); await pB.click(); await pA.click(); await anot.waitForTimeout(1800)
  await jpg(anot, 'directo-marcador-horizontal')
  await eq.evaluate(() => { const e = [...document.querySelectorAll('h2,h3')].find((x) => /Estadísticas en vivo/i.test(x.textContent)); e?.scrollIntoView({ block: 'start' }); window.scrollBy(0, 15) })
  await eq.addStyleTag({ content: '.cabecera{background:var(--bg)!important}' })
  await eq.waitForTimeout(400); await jpg(eq, 'equipo-estadisticas-en-vivo')
  await eq.evaluate(() => window.scrollTo(0, 0)); await eq.waitForTimeout(400); await jpg(eq, 'equipo-viendo-directo')
  for (const x of [cE, cA, cC]) await x.close()
  await browser.close()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await sacarCapturas(process.argv[2])
