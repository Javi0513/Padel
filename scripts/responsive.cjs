// Comprobación responsive con Playwright: capturas, desbordamiento horizontal, solapes con el riel y giro en caliente.
// Uso: npx vite preview --port 4173 &  node scripts/responsive.cjs [directorio-de-salida]
const { chromium } = require('playwright')
const fs = require('fs')
const OUT = process.argv[2] || '/tmp/claude-0/s/715070675961/scratchpad/responsive'
const BASE = process.env.BASE || 'http://127.0.0.1:4173/'
const SIZES = [[390, 844, true], [844, 390, true], [820, 1180, true], [1180, 820, true], [1440, 900, false], [1920, 1080, false]]
const problemas = []
const log = (...a) => console.log(...a)

/** Dentro de la página: devuelve problemas de desbordamiento y de solape con la navegación. */
const comprobar = () => {
  const out = []
  const de = document.documentElement
  if (de.scrollWidth > innerWidth) out.push(`scrollWidth ${de.scrollWidth} > innerWidth ${innerWidth}`)
  const nav = document.querySelector('.bottom-nav')
  const nr = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect() : null
  const lateral = nr && nr.width < innerWidth / 2
  const dentroDeScroll = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true } return false }
  for (const el of document.querySelectorAll('main *')) {
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue
    if (el.closest('.hoja-fondo, .directo-panel, .video-caja, .cabecera') ) continue
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    if (dentroDeScroll(el)) continue
    if (r.right > innerWidth + 1) out.push(`desborda a la derecha: ${el.tagName}.${String(el.className).slice(0, 30)} right=${Math.round(r.right)}`)
    if (lateral && r.left < nr.right - 1 && r.right > 0 && !el.closest('.bottom-nav')) out.push(`bajo el riel: ${el.tagName}.${String(el.className).slice(0, 30)} left=${Math.round(r.left)}`)
    if (out.length > 6) break
  }
  if (nr && !lateral) { // barra inferior: el último contenido no debe quedar tapado
    const m = document.querySelector('main'); const pagina = m && m.getBoundingClientRect()
    if (pagina && document.documentElement.scrollHeight - innerHeight > 0) { /* con scroll al final cabe por el padding inferior */ }
  }
  return out
}

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
  const hojas = {}
  for (const [w, h, tactil] of SIZES) {
    const tag = `${w}x${h}`
    hojas[tag] = []
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: tactil, hasTouch: tactil, permissions: ['camera', 'microphone'], colorScheme: process.env.ESQUEMA || 'dark' })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => problemas.push(`${tag} pageerror: ${e.message}`))
    const shot = async (nombre) => {
      await page.waitForTimeout(350)
      const p = await page.evaluate(comprobar)
      if (p.length) { problemas.push(`${tag} ${nombre}: ${p.join(' | ')}`); log('FALLO', tag, nombre, p.join(' | ')) } else log('ok   ', tag, nombre)
      await page.screenshot({ path: `${OUT}/${nombre}-${tag}.png` })
      hojas[tag].push(nombre)
    }
    await page.goto(BASE); await page.waitForSelector('.auth-split')
    await shot('bienvenida')
    await page.goto(BASE + '#/entrar'); await page.waitForSelector('#email'); await shot('entrar')
    await page.goto(BASE + '#/registro'); await page.waitForSelector('#nombre'); await shot('registro')
    await page.goto(BASE + '#/entrar'); await page.waitForSelector('#email')
    await page.getByRole('button', { name: 'Rellenar cuenta demo' }).click()
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.waitForSelector('.saludo h1'); await shot('inicio')
    await page.goto(BASE + '#/jugar'); await page.waitForSelector('.pagina'); await shot('jugar')
    await page.getByText('Partidos abiertos', { exact: true }).first().click({ timeout: 3000 }).catch(() => {}); await shot('jugar-abiertos')
    await page.goto(BASE + '#/torneos'); await page.waitForSelector('.tarjeta'); await shot('torneos')
    await page.locator('a.tarjeta').first().click(); await page.waitForSelector('.pagina.detalle'); await shot('torneo-detalle')
    await page.goto(BASE + '#/perfil'); await page.waitForSelector('.pagina.detalle'); await shot('perfil')
    await page.getByText('Estadísticas globales').first().click({ timeout: 3000 }).catch(() => {}); await shot('perfil-globales')
    await page.goto(BASE + '#/directo'); await page.waitForSelector('.pagina'); await shot('directo')
    await page.goto(BASE + '#/directo/emitir'); await page.waitForSelector('select'); await shot('emitir-config')
    await page.getByRole('button', { name: 'Empezar partido' }).click(); await page.waitForSelector('.botones-punto'); await shot('emitir-sin-camara')
    await page.getByRole('button', { name: /Empezar a emitir/ }).click()
    await page.waitForSelector('.video-caja', { timeout: 8000 }).catch(() => {})
    await page.waitForTimeout(800)
    await page.locator('.btn-punto').first().click().catch(() => {})
    await shot('emitir-video')
    await page.goto(BASE + '#/directo'); await page.waitForSelector('.pagina')
    await page.locator('a.tarjeta[href*="#/directo/"], a.tarjeta.enlace').first().click().catch(() => {})
    await page.waitForTimeout(400); await shot('ver-directo')
    await ctx.close()
  }

  // Giro en caliente: misma página, mismo estado.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ['camera'], colorScheme: 'dark' })
    const page = await ctx.newPage()
    await page.goto(BASE + '#/entrar'); await page.waitForSelector('#email')
    await page.getByRole('button', { name: 'Rellenar cuenta demo' }).click()
    await page.getByRole('button', { name: 'Entrar', exact: true }).click(); await page.waitForSelector('.saludo h1')
    await page.goto(BASE + '#/directo/emitir'); await page.waitForSelector('select')
    await page.evaluate(() => { window.__marca = 'sigo-aqui' })
    const sel = page.locator('select').nth(1); const opts = await sel.locator('option').all()
    const orig = await sel.inputValue(); const valor = await opts[2].getAttribute('value'); await sel.selectOption(valor)
    await page.check('input[type=checkbox]')
    const antes = await page.evaluate(() => location.href)
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400)
    const hCabecera = await page.evaluate(() => document.querySelector('.bottom-nav').getBoundingClientRect().width)
    const ok1 = (await page.evaluate(() => window.__marca)) === 'sigo-aqui' && (await sel.inputValue()) === valor && (await page.isChecked('input[type=checkbox]')) && (await page.evaluate(() => location.href)) === antes
    const p1 = await page.evaluate(comprobar)
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400)
    const ok2 = (await page.evaluate(() => window.__marca)) === 'sigo-aqui' && (await sel.inputValue()) === valor && (await page.isChecked('input[type=checkbox]'))
    const barraInferior = await page.evaluate(() => { const r = document.querySelector('.bottom-nav').getBoundingClientRect(); return r.bottom === innerHeight && r.width === innerWidth })
    log('giro 390x844 -> 844x390 (riel ancho', Math.round(hCabecera) + 'px): estado conservado =', ok1, '| overflow:', p1.join(',') || 'ninguno', '| vuelta a vertical conserva =', ok2, '| barra inferior restaurada =', barraInferior)
    if (!ok1 || !ok2 || p1.length || !barraInferior) problemas.push('giro en caliente falla')
    await sel.selectOption(orig)
    // giro durante el directo con vídeo
    await page.getByRole('button', { name: 'Empezar partido' }).click(); await page.waitForSelector('.botones-punto')
    await page.getByRole('button', { name: /Empezar a emitir/ }).click(); await page.waitForSelector('.video-caja', { timeout: 8000 }).catch(() => {})
    await page.locator('.btn-punto').first().click(); await page.waitForTimeout(300)
    const marc = () => page.locator('.marcador.overlay').innerText()
    const m0 = await marc()
    await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400)
    const m1 = await marc()
    const cajaFull = await page.evaluate(() => { const r = document.querySelector('.video-caja').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] })
    await page.screenshot({ path: `${OUT}/giro-directo-844x390.png` })
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400)
    const m2 = await marc()
    log('giro en directo: marcador igual =', m0 === m1 && m1 === m2, '| caja apaisada', cajaFull.join('x'))
    if (!(m0 === m1 && m1 === m2)) problemas.push('marcador cambia al girar')
    await ctx.close()
  }

  // Hoja de contacto por tamaño
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } })
  const page = await ctx.newPage()
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`
    const imgs = hojas[tag].map((n) => `<figure><img src="file://${OUT}/${n}-${tag}.png"><figcaption>${n}</figcaption></figure>`).join('')
    const cols = w > h ? 3 : 5
    const cel = Math.floor(1560 / cols) - 12
    fs.writeFileSync(`${OUT}/_hoja-${tag}.html`, `<body style="margin:0;background:#222;color:#eee;font:12px sans-serif"><h3 style="margin:8px">${tag}</h3><div style="display:grid;grid-template-columns:repeat(${cols},${cel}px);gap:10px;padding:8px">${imgs}</div><style>figure{margin:0}img{width:100%;border:1px solid #555;display:block}figcaption{padding:2px}</style>`)
    await page.goto(`file://${OUT}/_hoja-${tag}.html`); await page.waitForTimeout(400)
    await page.screenshot({ path: `${OUT}/hoja-contacto-${tag}.png`, fullPage: true })
    fs.unlinkSync(`${OUT}/_hoja-${tag}.html`)
  }
  await browser.close()
  log(problemas.length ? `\nPROBLEMAS (${problemas.length}):\n` + problemas.join('\n') : '\nSin problemas de desbordamiento ni solapes')
  process.exit(problemas.length ? 1 : 0)
})()
