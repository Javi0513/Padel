// Vídeos verticales 1080x1920 (H.264, yuv420p; sin audio salvo el de la animación de inicio, que lleva su sonido AAC): se graban fotogramas con el screencast de Chromium (CDP),
// se rotulan con elementos superpuestos en la propia página y se montan con ffmpeg.
// Uso: node portfolio/videos.mjs [URL_APP] [recorrido|directo|pantallas|inicio|cuadro ...]  (PALAZO_URL_EMISION para el directo)
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { lanzar, servirReal, entrarDemo, REAL, CAMARA_SIMULADA, SALTAR_INICIO, saltarNovedades } from './lib/comun.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
export const DIR_VIDEOS = join(AQUI, 'videos')
const VP = { width: 390, height: 693 }, DSF = 1080 / 390
const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

class Grabador {
  constructor(dir) { this.dir = dir; this.segmentos = []; this.n = 0 }
  async iniciar(page) {
    this.seg = { frames: [] }; this.cdp = await page.context().newCDPSession(page)
    this.cdp.on('Page.screencastFrame', async (e) => {
      const f = join(this.dir, `f${String(this.n++).padStart(6, '0')}.jpg`)
      writeFileSync(f, Buffer.from(e.data, 'base64')); this.seg.frames.push({ f, t: Date.now() / 1000 })
      await this.cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {})
    })
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 })
    while (!this.seg.frames.length) await esperar(50)
  }
  async parar() {
    await this.cdp.send('Page.stopScreencast').catch(() => {}); this.seg.fin = Date.now() / 1000
    this.segmentos.push(this.seg); await this.cdp.detach().catch(() => {})
  }
  // Lista para el demuxer concat de ffmpeg (duración de cada fotograma = hasta el siguiente)
  lista() {
    const l = []
    for (const s of this.segmentos) s.frames.forEach((fr, i) => {
      const fin = i + 1 < s.frames.length ? s.frames[i + 1].t : s.fin
      l.push(`file '${fr.f}'`, `duration ${Math.max(0.001, fin - fr.t).toFixed(4)}`)
    })
    const ult = this.segmentos.at(-1).frames.at(-1); l.push(`file '${ult.f}'`)
    return l.join('\n')
  }
  segundos() { return this.segmentos.reduce((a, s) => a + s.fin - s.frames[0].t, 0) }
}

// Elementos superpuestos: rótulo, tarjeta de título y toque (ondas) dentro de la página
const SUPERPUESTO = `(() => {
  if (window.__pf) return
  const st = document.createElement('style')
  st.textContent = \`.pf-cap{pointer-events:none;position:fixed;left:50%;transform:translateX(-50%);z-index:99998;max-width:88%;width:max-content;text-align:center;background:#A6F800;color:#050605;font:italic 800 28px/1.05 'Barlow Condensed',sans-serif;text-transform:uppercase;padding:12px 22px;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.55);opacity:0;transition:opacity .35s}
  .pf-card{position:fixed;inset:0;z-index:99999;background:radial-gradient(500px 420px at 85% 0%,rgba(166,248,0,.25),transparent 60%),#080b08;color:#EEF2EE;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;text-align:center;padding:30px;opacity:0;pointer-events:none;transition:opacity .45s}
  .pf-card h2{font:italic 800 54px/.95 'Barlow Condensed',sans-serif;text-transform:uppercase;margin:0}.pf-card h2 em{color:#A6F800;font-style:italic}
  .pf-card p{font:400 19px/1.35 Inter,sans-serif;color:#cfd6cf;margin:0}.pf-card img.l{width:250px}.pf-card .f{display:flex;align-items:center;gap:10px;font:600 17px Inter,sans-serif}.pf-card .f img{width:34px;height:34px;border-radius:50%}
  .pf-tap{position:fixed;z-index:99997;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:rgba(166,248,0,.45);border:3px solid #A6F800;pointer-events:none;animation:pf-t .6s ease-out forwards}
  @keyframes pf-t{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}\`
  document.head.appendChild(st)
  const cap = document.createElement('div'); cap.className = 'pf-cap'; document.body.appendChild(cap)
  const card = document.createElement('div'); card.className = 'pf-card'; document.body.appendChild(card)
  window.__pf = {
    caption(t, pos = 'bottom') { if (!t) { cap.style.opacity = 0; return } cap.style.top = pos === 'top' ? '16px' : pos === 'mid' ? '130px' : 'auto'; cap.style.bottom = pos === 'bottom' ? '84px' : 'auto'; cap.textContent = t; cap.style.opacity = 1 },
    card(html) { if (!html) { card.style.opacity = 0; return } card.innerHTML = html; card.style.opacity = 1 },
    tap(x, y) { const d = document.createElement('div'); d.className = 'pf-tap'; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 700) },
  }
})()`

export async function crearVideos(base = 'http://localhost:4180/', baseEmision = process.env.PALAZO_URL_EMISION, appDir = join(AQUI, '..'), solo = []) {
  mkdirSync(DIR_VIDEOS, { recursive: true })
  const svg = 'data:image/svg+xml;base64,' + readFileSync(join(AQUI, 'logo', 'palazo-logo.svg')).toString('base64')
  const javiai = 'data:image/webp;base64,' + readFileSync(join(appDir, 'public', 'brand', 'javiai-256.webp')).toString('base64')
  const tarjetaInicio = (titulo, sub) => `<img class="l" src="${svg}"><h2>${titulo}</h2><p>${sub}</p>`
  const tarjetaFin = `<img class="l" src="${svg}"><h2>Pruébala <em>ya</em></h2><p>javi0513.github.io/Padel<br>Sin instalar nada</p><div class="f"><img src="${javiai}">by JaviAI</div>`
  const browser = await lanzar()
  const ctxNuevo = async (viewport = VP, { real = false, camara = false } = {}) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: DSF, colorScheme: 'dark', permissions: ['camera', 'microphone'], ...(real ? { serviceWorkers: 'block' } : {}) })
    await ctx.addInitScript(SALTAR_INICIO)
    await ctx.addInitScript(saltarNovedades())
    if (real) await servirReal(ctx, baseEmision)
    if (camara) await ctx.addInitScript(CAMARA_SIMULADA)
    return ctx
  }
  const pf = (p, fn, ...a) => p.evaluate(`(${SUPERPUESTO})`).then(() => p.evaluate(([f, args]) => window.__pf[f](...args), [fn, a]))
  const cap = (p, t, pos) => pf(p, 'caption', t, pos)
  const tarjeta = (p, html) => pf(p, 'card', html)
  const toque = async (p, loc) => {
    const b = await loc.boundingBox(); await pf(p, 'tap', b.x + b.width / 2, b.y + b.height / 2); await esperar(300); await loc.click()
  }
  const suave = async (p, texto, margen = -80) => {
    await p.getByText(texto, { exact: true }).first().evaluate((e, m) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY + m, behavior: 'smooth' }), margen); await esperar(900)
  }
  const montar = (g, salida, dir) => {
    writeFileSync(join(dir, 'lista.txt'), g.lista())
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'lista.txt'),
      '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease:flags=lanczos,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0x080b08,fps=30,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-movflags', '+faststart', '-an', salida])
    console.log(salida, g.segundos().toFixed(1) + ' s', (statSync(salida).size / 1e6).toFixed(1) + ' MB')
  }
  const quiere = (n) => !solo.length || solo.includes(n)

  // 1) Recorrido: bienvenida -> inicio -> jugar -> americano -> podio
  if (quiere('recorrido')) {
    const dir = join(tmpdir(), 'palazo-v1'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const g = new Grabador(dir)
    // Segmento sin sesión: bienvenida
    let ctx = await ctxNuevo(); let p = await ctx.newPage()
    await p.goto(base + '#/bienvenida'); await p.waitForTimeout(800)
    await tarjeta(p, tarjetaInicio('Organiza un <em>americano</em><br>en 1 minuto', 'Palazo · la app de pádel')); await esperar(500)
    await g.iniciar(p); await esperar(2000)
    await tarjeta(p, ''); await esperar(500); await cap(p, 'Encuentra partido. Sube de nivel.'); await esperar(2300)
    await cap(p, ''); await tarjeta(p, '<h2>Todo tu pádel<br>en <em>un sitio</em></h2>'); await esperar(1200)
    await g.parar(); await ctx.close()
    // Segmento con la cuenta demo: americano ya inscrito (preparado fuera de cámara)
    ctx = await ctxNuevo(); p = await ctx.newPage()
    await entrarDemo(p, base)
    await p.goto(base + '#/torneos'); await p.waitForTimeout(600)
    await p.getByRole('button', { name: '+ Crear' }).click()
    await p.getByPlaceholder('Ej. Torneo de primavera').fill('Americano del viernes')
    await p.locator('label.campo:has(> span:text-is("Formato")) select').selectOption('americano'); await p.waitForTimeout(300)
    await p.getByRole('button', { name: 'Crear torneo' }).click(); await p.waitForTimeout(900)
    await p.getByRole('button', { name: 'Inscribirme', exact: true }).click(); await p.waitForTimeout(200)
    for (let i = 0; i < 7; i++) { await p.getByRole('button', { name: 'Añadir jugador' }).click(); await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForTimeout(150) }
    const hashTorneo = await p.evaluate(() => location.hash)
    await p.goto(base + '#/inicio'); await p.waitForTimeout(900)
    await tarjeta(p, tarjetaInicio('Tu app', 'Inicio')); await tarjeta(p, ''); await esperar(500)
    await g.iniciar(p)
    await cap(p, 'Tu pádel en una pantalla'); await esperar(2600)
    await toque(p, p.getByRole('link', { name: 'Jugar' }).or(p.getByText('Jugar', { exact: true })).last()); await esperar(900)
    await cap(p, 'Jugadores a tu nivel'); await esperar(2300)
    await toque(p, p.getByText('Partidos abiertos', { exact: true }).first()); await esperar(1000)
    await cap(p, 'Partidos abiertos cerca de ti'); await esperar(2000)
    await cap(p, 'Organiza un americano en 1 minuto', 'top'); await p.evaluate((h) => { location.hash = h }, hashTorneo); await esperar(1500)
    await p.getByRole('button', { name: 'Cerrar inscripción e iniciar torneo' }).evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 400, behavior: 'smooth' })); await esperar(1000)
    await toque(p, p.getByRole('button', { name: 'Cerrar inscripción e iniciar torneo' })); await esperar(1200)
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await esperar(500)
    await p.getByText(/^Ronda 1 de/).first().evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' })); await esperar(1500)
    const resultado = async (r, i, lento) => {
      if (lento) { await toque(p, p.locator('.pista-partido').nth(i)); await esperar(500) } else await p.locator('.pista-partido').nth(i).click()
      await p.getByLabel(/^Puntos de/).first().fill(String(10 + ((i + r * 3) % 9))); await esperar(lento ? 450 : 150)
      await p.getByRole('button', { name: 'Guardar resultado' }).click(); await esperar(lento ? 450 : 200)
    }
    await resultado(1, 0, true); await resultado(1, 1, true)
    await cap(p, 'Rondas y clasificación automáticas'); await esperar(1800); await cap(p, '')
    await g.parar()
    // Rondas 2 y 3 fuera de cámara
    await p.getByRole('button', { name: 'Siguiente ronda' }).click(); await esperar(300); await resultado(2, 0); await resultado(2, 1)
    await p.getByRole('button', { name: 'Siguiente ronda' }).click(); await esperar(300); await resultado(3, 0); await resultado(3, 1)
    await p.getByRole('button', { name: 'Terminar ya' }).click(); await esperar(300)
    await p.getByRole('button', { name: 'Terminar', exact: true }).click(); await esperar(700)
    await p.evaluate(() => window.scrollTo(0, 0)); await esperar(300)
    await p.getByText('Podio', { exact: true }).first().evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 80 })); await esperar(500)
    await g.iniciar(p); await cap(p, 'Y al final, el podio'); await esperar(3200)
    await cap(p, ''); await tarjeta(p, tarjetaFin); await esperar(2800)
    await g.parar(); await ctx.close()
    montar(g, join(DIR_VIDEOS, 'recorrido-app-americano-1080x1920.mp4'), dir); rmSync(dir, { recursive: true, force: true })
  }

  // 2) Directo: programar -> enlaces -> emisión con marcador y puntos (cámara simulada: pista de pádel genérica)
  if (quiere('directo') && baseEmision) {
    const dir = join(tmpdir(), 'palazo-v2'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const g = new Grabador(dir)
    const ctxO = await ctxNuevo(VP, { real: true }); const org = await ctxO.newPage()
    await entrarDemo(org, REAL)
    await org.goto(REAL + '#/directo/programar'); await org.waitForTimeout(700)
    await tarjeta(org, tarjetaInicio('Directo de pádel<br>con <em>marcador TV</em>', 'Desde el móvil')); await esperar(400)
    await g.iniciar(org); await esperar(2300); await tarjeta(org, ''); await esperar(500)
    await cap(org, 'Programa el partido'); await esperar(1500)
    for (const i of [1, 2, 3]) {
      await org.getByLabel(['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2'][i]).selectOption({ index: i }); await esperar(450)
    }
    await org.getByLabel('Pista (opcional)').fill('Pista 4'); await esperar(800)
    await org.getByLabel('Pista (opcional)').scrollIntoViewIfNeeded()
    await toque(org, org.getByRole('button', { name: 'Guardar y crear enlaces' })); await esperar(900)
    const enlaces = await org.locator('input.enlace-directo').evaluateAll((els) => els.map((e) => e.value))
    // Privacidad: los enlaces de equipo y anotador contienen token; solo se muestra el inicio
    await org.evaluate(() => { document.querySelectorAll('input.enlace-directo').forEach((e) => { e.value = e.value.slice(0, 44) + '…' }); document.querySelectorAll('nav').forEach((n) => (n.style.display = 'none')) })
    await org.evaluate(() => window.scrollTo(0, 0)); await cap(org, '3 enlaces, 3 papeles'); await esperar(2600)
    await org.evaluate(() => window.scrollTo({ top: 420, behavior: 'smooth' })); await cap(org, 'Familia · Equipo · Anotador'); await esperar(2600)
    await cap(org, ''); await g.parar()
    // Equipo mirando (preparado fuera de cámara) y anotador emitiendo
    const ctxA = await ctxNuevo(VP, { real: true, camara: true }); const anot = await ctxA.newPage()
    await anot.goto(enlaces[2]); await anot.getByRole('button', { name: 'Iniciar emisión' }).waitFor()
    await anot.evaluate(() => document.querySelectorAll('nav').forEach((n) => (n.style.display = 'none'))).catch(() => {})
    await cap(anot, 'Anotador: emite con su cámara', 'mid'); await esperar(400)
    await g.iniciar(anot); await esperar(1800)
    await toque(anot, anot.getByRole('button', { name: 'Iniciar emisión' }))
    await anot.getByText('EMITIENDO').waitFor({ timeout: 20000 })
    await anot.addStyleTag({ content: '.emision-video{width:100%!important;height:455px!important;max-height:none!important;aspect-ratio:auto!important;border-radius:0!important}.emision-video video{width:100%!important;height:100%!important;object-fit:cover!important}' }); await esperar(1500)
    const ctxE = await ctxNuevo(VP, { real: true }); const eq = await ctxE.newPage()
    await eq.goto(enlaces[1]); await esperar(300)
    await cap(anot, 'Marcador TV sobre el vídeo', 'mid'); await esperar(2300)
    await cap(anot, 'Cada toque suma un punto', 'mid'); await esperar(400)
    for (const l of ['a', 'a', 'b', 'a', 'a', 'b', 'a']) { await toque(anot, anot.locator('.btn-flot.' + l)); await esperar(850) }
    await cap(anot, ''); await esperar(600); await g.parar()
    // Lo que ve el equipo, en directo
    await eq.waitForTimeout(1200)
    await eq.evaluate(() => { document.querySelectorAll('nav').forEach((n) => (n.style.display = 'none')); document.head.insertAdjacentHTML('beforeend', '<style>.cabecera{background:var(--bg)!important}</style>') })
    await g.iniciar(eq); await cap(eq, 'El equipo lo ve en directo'); await esperar(2400)
    await eq.evaluate(() => { const e = [...document.querySelectorAll('h2,h3')].find((x) => /Estadísticas en vivo/i.test(x.textContent)); window.scrollTo({ top: (e?.getBoundingClientRect().top ?? 400) + window.scrollY - 80, behavior: 'smooth' }) })
    await cap(eq, 'Y con estadísticas en vivo'); await esperar(2800)
    await cap(eq, ''); await tarjeta(eq, tarjetaFin); await esperar(2800); await g.parar()
    for (const c of [ctxE, ctxA, ctxO]) await c.close()
    montar(g, join(DIR_VIDEOS, 'directo-marcador-tv-1080x1920.mp4'), dir); rmSync(dir, { recursive: true, force: true })
  } else if (quiere('directo')) console.log('Sin PALAZO_URL_EMISION: se omite el vídeo del directo.')

  // 3) La app se adapta de móvil a tableta y ordenador: un escenario 1080x1920 con la app (iframe) cuyo tamaño cambia.
  if (quiere('pantallas')) {
    const dir = join(tmpdir(), 'palazo-v3'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const g = new Grabador(dir)
    const assets = join(appDir, 'dist', 'assets'); const fuente = (re) => join(assets, readdirSync(assets).find((x) => re.test(x)))
    const ff = (fam, peso, est, re) => `@font-face{font-family:'${fam}';font-weight:${peso};font-style:${est};src:url(data:font/woff2;base64,${readFileSync(fuente(re)).toString('base64')}) format('woff2')}`
    const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, colorScheme: 'dark' })
    await ctx.addInitScript(SALTAR_INICIO)
    await ctx.addInitScript(saltarNovedades())
    const login = await ctx.newPage(); await entrarDemo(login, base); await login.close()
    const p = await ctx.newPage()
    const htmlEsc = `<html><head><style>${ff('Barlow Condensed', 800, 'italic', /^barlow-condensed-latin-800-italic.*\.woff2$/)}${ff('Inter', 400, 'normal', /^inter-latin-400-normal.*\.woff2$/)}${ff('Inter', 600, 'normal', /^inter-latin-600-normal.*\.woff2$/)}
      *{box-sizing:border-box;margin:0}body{width:1080px;height:1920px;overflow:hidden;background:radial-gradient(800px 600px at 90% 0%,rgba(166,248,0,.22),transparent 60%),radial-gradient(700px 600px at 0% 100%,rgba(166,248,0,.12),transparent 60%),#080b08;color:#EEF2EE;font-family:Inter}
      h1{position:absolute;left:70px;top:90px;white-space:nowrap;font:italic 800 112px/.92 'Barlow Condensed';text-transform:uppercase}h1 em{color:#A6F800;font-style:italic}
      #m{position:absolute;left:50%;top:975px;border:12px solid #1c211c;border-radius:44px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.65),0 0 70px rgba(166,248,0,.2);transform-origin:center}
      #m iframe{border:0;display:block;transform-origin:0 0}
      #ch{position:absolute;left:0;right:0;bottom:110px;display:flex;justify-content:center;gap:24px}
      .c{padding:16px 34px;border:3px solid #A6F800;border-radius:50px;color:#A6F800;font:600 36px Inter;transition:all .3s}.c.on{background:#A6F800;color:#050605}
      </style></head><body><h1>Una app,<br><em>cualquier pantalla</em></h1><div id="m"><iframe id="f"></iframe></div>
      <div id="ch"><span class="c" id="c0">Móvil</span><span class="c" id="c1">Tableta</span><span class="c" id="c2">Ordenador</span></div></body></html>`
    // Mismo origen que la app (así el iframe comparte la sesión demo)
    await ctx.route(base + '__escenario.html', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: htmlEsc })); await p.goto(base + '__escenario.html')
    await p.evaluate((u) => { document.getElementById('f').src = u }, base + '#/torneos/t1'); await esperar(2500)
    const poner = (w, h, k) => p.evaluate(([w, h, k]) => {
      const f = document.getElementById('f'), m = document.getElementById('m'), s = Math.min(1000 / w, 1000 / h)
      f.style.width = w + 'px'; f.style.height = h + 'px'; f.style.transform = `scale(${s})`
      m.style.width = Math.round(w * s) + 24 + 'px'; m.style.height = Math.round(h * s) + 24 + 'px'; m.style.marginLeft = -(Math.round(w * s) + 24) / 2 + 'px'; m.style.marginTop = -(Math.round(h * s) + 24) / 2 + 'px'
      document.querySelectorAll('.c').forEach((c, i) => c.classList.toggle('on', i === k))
    }, [w, h, k])
    await poner(390, 693, 0)
    await tarjeta(p, tarjetaInicio('Una app,<br><em>cualquier pantalla</em>', 'Móvil · tableta · ordenador')); await esperar(400)
    await g.iniciar(p); await esperar(2000); await tarjeta(p, ''); await esperar(3000)
    for (let i = 1; i <= 12; i++) { await poner(Math.round(390 + (834 - 390) * i / 12), Math.round(693 + (1112 - 693) * i / 12), 0); await esperar(70) }
    await poner(834, 1112, 1); await esperar(3000)
    for (let i = 1; i <= 14; i++) { await poner(Math.round(834 + (1440 - 834) * i / 14), Math.round(1112 + (900 - 1112) * i / 14), 1); await esperar(70) }
    await poner(1440, 900, 2); await esperar(3200)
    await tarjeta(p, tarjetaFin); await esperar(2600); await g.parar(); await ctx.close()
    montar(g, join(DIR_VIDEOS, 'app-movil-tableta-ordenador-1080x1920.mp4'), dir); rmSync(dir, { recursive: true, force: true })
  }

  // 5) Reel del torneo Abierto (v0.9.0, ~22 s): crear abierto -> parejas equilibradas -> todos contra todos -> cuadro simétrico con el ganador avanzando hasta el trofeo.
  //    Las tres primeras partes son móvil vertical; el cuadro se ve en una tableta horizontal (iframe escalado) porque en vertical es demasiado pequeño.
  if (quiere('cuadro')) {
    const dir = join(tmpdir(), 'palazo-v5'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const g = new Grabador(dir)
    const ctx = await ctxNuevo(); const p = await ctx.newPage()
    await entrarDemo(p, base)
    const selFormato = () => p.locator('label.campo:has(> span:text-is("Formato")) select')
    const hoja = async (pg, sets, lento = false) => {
      const inputs = pg.locator('[role=dialog] input[inputmode=numeric], .hoja input[inputmode=numeric]')
      const cols = (await inputs.count()) / 2
      for (let i = 0; i < sets.length; i++) { await inputs.nth(i).fill(String(sets[i][0])); await inputs.nth(cols + i).fill(String(sets[i][1])) }
      if (lento) await esperar(350)
      await pg.getByRole('button', { name: 'Guardar resultado' }).click(); await esperar(lento ? 500 : 150)
    }
    const filaAnadir = () => p.locator('.fila-main', { has: p.locator('strong', { hasText: 'Añadir' }) }).first()
    // A) Crear el torneo y elegir formato
    await p.goto(base + '#/torneos'); await p.waitForTimeout(600)
    await p.getByRole('button', { name: '+ Crear' }).click(); await p.waitForTimeout(400)
    await p.getByLabel('Nombre').fill('Abierto de diciembre')
    await selFormato().selectOption('abierto'); await p.getByLabel('Pasan al cuadro final').selectOption('4')
    await selFormato().evaluate((e) => { e.size = 10 }); await p.waitForTimeout(300)
    await tarjeta(p, tarjetaInicio('Tu torneo <em>abierto</em>', 'Sin categorías · parejas equilibradas')); await esperar(400)
    await g.iniciar(p); await esperar(1000); await tarjeta(p, ''); await esperar(300)
    await cap(p, '1 · Elige el formato'); await esperar(1400); await cap(p, '')
    await selFormato().evaluate((e) => e.removeAttribute('size')); await p.getByRole('button', { name: 'Crear torneo' }).evaluate((e) => e.scrollIntoView({ block: 'center' })); await esperar(300)
    await toque(p, p.getByRole('button', { name: 'Crear torneo' })); await esperar(700)
    await g.parar()
    // B) Inscribir 10 jugadores (fuera de cámara), y formar las parejas equilibradas (en cámara)
    for (let i = 0; i < 10; i++) { await p.getByRole('button', { name: 'Añadir jugador' }).click(); await p.waitForTimeout(80); await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForTimeout(150) }
    await p.addStyleTag({ content: '.toasts{display:none!important}' }); await p.waitForTimeout(2200)
    const formar = p.getByRole('button', { name: 'Formar parejas equilibradas' })
    await formar.evaluate((e) => e.scrollIntoView({ block: 'center' })); await esperar(400)
    await g.iniciar(p); await cap(p, '2 · Parejas equilibradas', 'top'); await esperar(700)
    await toque(p, formar); await esperar(300)
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await esperar(1400)
    await cap(p, ''); await g.parar()
    // C) Cerrar inscripción y jugar los dos primeros partidos de la liguilla (en cámara); el resto, fuera
    const cerrar = p.getByRole('button', { name: 'Cerrar inscripción e iniciar torneo' })
    await cerrar.evaluate((e) => e.scrollIntoView({ block: 'center' })); await esperar(300)
    await g.iniciar(p); await toque(p, cerrar); await esperar(700)
    await p.getByRole('tab', { name: 'Todos contra todos' }).click(); await p.evaluate(() => window.scrollTo(0, 0)); await esperar(300)
    await cap(p, '3 · Todos contra todos', 'top'); await esperar(700)
    for (const sets of [[[6, 3], [6, 4]]]) {
      await filaAnadir().evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'smooth' })); await esperar(400)
      await toque(p, filaAnadir()); await esperar(300); await hoja(p, sets, true)
    }
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' })); await esperar(600)
    await cap(p, ''); await g.parar()
    let n = 0
    while (await filaAnadir().count()) { await filaAnadir().click(); await p.waitForTimeout(120); await hoja(p, n++ % 3 === 2 ? [[3, 6], [4, 6]] : [[6, 3], [6, 4]]) }
    const hashTorneo = await p.evaluate(() => location.hash)
    const estado = await ctx.storageState(); await ctx.close()
    // D) Cuadro simétrico en tableta horizontal (iframe escalado dentro de un escenario 1080x1920)
    const assets = join(appDir, 'dist', 'assets'); const fuente = (re) => join(assets, readdirSync(assets).find((x) => re.test(x)))
    const ff = (fam, peso, est, re) => `@font-face{font-family:'${fam}';font-weight:${peso};font-style:${est};src:url(data:font/woff2;base64,${readFileSync(fuente(re)).toString('base64')}) format('woff2')}`
    const ctx2 = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, colorScheme: 'dark', storageState: estado })
    await ctx2.addInitScript(SALTAR_INICIO)
    await ctx2.addInitScript(saltarNovedades())
    const q = await ctx2.newPage()
    const html = `<html><head><style>${ff('Barlow Condensed', 800, 'italic', /^barlow-condensed-latin-800-italic.*\.woff2$/)}${ff('Inter', 400, 'normal', /^inter-latin-400-normal.*\.woff2$/)}${ff('Inter', 600, 'normal', /^inter-latin-600-normal.*\.woff2$/)}
      *{box-sizing:border-box;margin:0}body{width:1080px;height:1920px;overflow:hidden;background:radial-gradient(800px 600px at 90% 0%,rgba(166,248,0,.22),transparent 60%),radial-gradient(700px 600px at 0% 100%,rgba(166,248,0,.12),transparent 60%),#080b08;color:#EEF2EE;font-family:Inter}
      h1{position:absolute;left:70px;top:260px;white-space:nowrap;font:italic 800 112px/.92 'Barlow Condensed';text-transform:uppercase}h1 em{color:#A6F800;font-style:italic}
      #m{position:absolute;left:40px;top:640px;width:1000px;height:703px;border:12px solid #1c211c;border-radius:44px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.65),0 0 70px rgba(166,248,0,.2);box-sizing:content-box;margin:-12px}
      #f{border:0;display:block;width:1024px;height:720px;transform-origin:0 0;transform:scale(${(1000 / 1024).toFixed(4)})}
      #cap{position:absolute;left:50%;transform:translateX(-50%);top:1520px;white-space:nowrap;background:#A6F800;color:#050605;font:italic 800 76px/1 'Barlow Condensed';text-transform:uppercase;padding:22px 44px;border-radius:26px;box-shadow:0 8px 30px rgba(0,0,0,.55);opacity:0;transition:opacity .35s}
      .tap{position:fixed;z-index:9;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;background:rgba(166,248,0,.45);border:6px solid #A6F800;pointer-events:none;animation:t .6s ease-out forwards}
      @keyframes t{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}
      #fin{pointer-events:none;position:absolute;inset:0;z-index:20;background:radial-gradient(900px 700px at 85% 0%,rgba(166,248,0,.25),transparent 60%),#080b08;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:50px;text-align:center;opacity:0;transition:opacity .45s}
      #fin img.l{width:520px}#fin h2{font:italic 800 150px/.95 'Barlow Condensed';text-transform:uppercase}#fin h2 em{color:#A6F800;font-style:italic}#fin p{font:400 44px/1.35 Inter;color:#cfd6cf}
      #fin .f{display:flex;align-items:center;gap:20px;font:600 38px Inter}#fin .f img{width:68px;height:68px;border-radius:50%}
      </style></head><body><h1>Tu cuadro de torneo,<br><em>como en la tele</em></h1><div id="m"><iframe id="f"></iframe></div><div id="cap"></div>
      <div id="fin"><img class="l" src="${svg}"><h2>Pruébala <em>ya</em></h2><p>javi0513.github.io/Padel<br>Sin instalar nada</p><div class="f"><img src="${javiai}">by JaviAI</div></div></body></html>`
    await ctx2.route(base + '__escenario.html', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }))
    await q.goto(base + '__escenario.html')
    await q.evaluate((u) => { document.getElementById('f').src = u }, base + hashTorneo); await esperar(1800)
    const fr = q.frameLocator('#f')
    const rotulo = (t) => q.evaluate((t) => { const c = document.getElementById('cap'); c.textContent = t; c.style.opacity = t ? 1 : 0 }, t)
    const tocar = async (loc) => {
      const b = await loc.boundingBox()
      await q.evaluate(([x, y]) => { const d = document.createElement('div'); d.className = 'tap'; d.style.left = x + 'px'; d.style.top = y + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 700) }, [b.x + b.width / 2, b.y + b.height / 2])
      await esperar(300); await loc.click()
    }
    const tabCuadro = fr.getByRole('tab', { name: 'Cuadro final' })
    for (let i = 0; i < 6 && (await tabCuadro.getAttribute('aria-selected')) !== 'true'; i++) { await esperar(700); await tabCuadro.click(); await esperar(500) }
    await g.iniciar(q); await rotulo('4 · Genera el cuadro'); await esperar(700)
    await tocar(fr.getByRole('button', { name: 'Generar cuadro final' })); await esperar(600)
    await rotulo('Dos mitades, una final'); await esperar(1000)
    const cajas = fr.locator('.cs-caja.pend:not([disabled])')
    let k = 0
    while (await cajas.count()) {
      if (k === 0) await rotulo('El ganador avanza solo')
      if (k === 2) await rotulo('Hasta el trofeo')
      await tocar(cajas.first()); await esperar(400)
      await hoja(fr, k++ % 2 ? [[4, 6], [3, 6]] : [[6, 3], [6, 4]], true); await esperar(k === 3 ? 300 : 500)
    }
    await rotulo(''); await esperar(300); await rotulo('¡Campeones!'); await esperar(1500)
    await rotulo(''); await q.evaluate(() => { document.getElementById('fin').style.opacity = 1 }); await esperar(1500)
    await g.parar(); await ctx2.close()
    montar(g, join(DIR_VIDEOS, 'reel-torneo-abierto-1080x1920.mp4'), dir); rmSync(dir, { recursive: true, force: true })
  }

  // 4) Animación de inicio con su sonido: fotogramas deterministas (reloj virtual: performance.now y requestAnimationFrame
  //    controlados) + sonido renderizado con OfflineAudioContext (el mismo módulo src/lib/sonidoInicio.ts de la app) + ffmpeg.
  //    Salidas: animacion-inicio-1080x1920.mp4 y animacion-inicio-1080x1080.mp4 (H.264 yuv420p + AAC 128k, 30 fps).
  if (quiere('inicio')) {
    const SEG = 3.4, FPS = 30, N = Math.round(SEG * FPS)
    const dir = join(tmpdir(), 'palazo-v4'); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
    const iife = join(dir, 'sonido.iife.js')
    execFileSync('npx', ['rolldown', join(appDir, 'src', 'lib', 'sonidoInicio.ts'), '--format', 'iife', '--name', 'SI', '-o', iife], { cwd: appDir, stdio: 'ignore' })
    // Sonido -> WAV (16 bit, 44,1 kHz, mono)
    const ctxA = await browser.newContext(); const pa = await ctxA.newPage(); await pa.goto(base)
    await pa.addScriptTag({ content: readFileSync(iife, 'utf8') })
    const wavB64 = await pa.evaluate(async (seg) => {
      const sr = 44100, off = new OfflineAudioContext(1, Math.round(seg * sr), sr)
      window.SI.construirSonidoInicio(off, { inicio: 0 })
      const d = (await off.startRendering()).getChannelData(0)
      const pcm = new DataView(new ArrayBuffer(44 + d.length * 2)); const w = (o, t) => [...t].forEach((c, i) => pcm.setUint8(o + i, c.charCodeAt(0)))
      w(0, 'RIFF'); pcm.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVEfmt '); pcm.setUint32(16, 16, true); pcm.setUint16(20, 1, true); pcm.setUint16(22, 1, true)
      pcm.setUint32(24, sr, true); pcm.setUint32(28, sr * 2, true); pcm.setUint16(32, 2, true); pcm.setUint16(34, 16, true); w(36, 'data'); pcm.setUint32(40, d.length * 2, true)
      for (let i = 0; i < d.length; i++) pcm.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true)
      let bin = ''; const u = new Uint8Array(pcm.buffer); for (let i = 0; i < u.length; i += 8192) bin += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(bin)
    }, SEG)
    await ctxA.close()
    const wav = join(AQUI, 'audio', 'sonido-inicio.wav'); mkdirSync(dirname(wav), { recursive: true }); writeFileSync(wav, Buffer.from(wavB64, 'base64'))
    const RELOJ = `(() => { let vt = 0, id = 0; const q = new Map(); performance.now = () => vt
      window.requestAnimationFrame = (cb) => { q.set(++id, cb); return id }; window.cancelAnimationFrame = (i) => q.delete(i)
      window.__avanzar = (ms) => { vt += ms; const c = [...q]; q.clear(); c.forEach(([, f]) => f(vt)) } })()`
    for (const [nombre, vw, vh, dsf] of [['1080x1920', 360, 640, 3], ['1080x1080', 540, 540, 2]]) {
      const fdir = join(dir, nombre); mkdirSync(fdir, { recursive: true })
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block' })
      await ctx.addInitScript(RELOJ); await ctx.addInitScript(() => { localStorage.setItem('palazo.inicio.sonido', '0'); document.addEventListener('DOMContentLoaded', () => document.head.insertAdjacentHTML('beforeend', '<style>.splash-saltar{display:none!important}</style>')) })
      const p = await ctx.newPage(); await p.goto(base + '#/bienvenida'); await p.waitForSelector('[data-testid=splash]'); await p.evaluate(() => document.fonts.ready)
      for (let k = 0; k < N; k++) {
        await p.evaluate((ms) => window.__avanzar(ms), k ? 1000 / FPS : 0); await p.waitForTimeout(8)
        await p.screenshot({ path: join(fdir, `f${String(k).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 })
      }
      await ctx.close()
      const salida = join(DIR_VIDEOS, `animacion-inicio-${nombre}.mp4`)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(fdir, 'f%04d.jpg'), '-i', wav,
        '-vf', `scale=${nombre.split('x')[0]}:${nombre.split('x')[1]}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-r', String(FPS),
        '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-shortest', '-movflags', '+faststart', salida])
      console.log(salida, SEG + ' s', (statSync(salida).size / 1e6).toFixed(1) + ' MB')
    }
    rmSync(dir, { recursive: true, force: true })
  }
  await browser.close()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await crearVideos(process.argv[2], undefined, undefined, process.argv.slice(3))
