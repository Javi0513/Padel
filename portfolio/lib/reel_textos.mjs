// Reel de presentación: renderiza con Chromium los subtítulos (PNG transparentes) y las tarjetas de cierre, con las fuentes de la app.
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lanzar } from './comun.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))

// opc.guion: ruta de otro guion; opc.tarjetas(logo, javiai): tarjetas de cierre propias (por defecto, las del reel de presentación)
export async function renderizarTextos(assets, brandDir, dirSalida, opc = {}) {
  mkdirSync(dirSalida, { recursive: true })
  const guion = JSON.parse(readFileSync(opc.guion ?? join(AQUI, 'reel_guion.json'), 'utf8'))
  const fuente = (re) => 'data:font/woff2;base64,' + readFileSync(join(assets, readdirSync(assets).find((f) => re.test(f)))).toString('base64')
  const barlow = fuente(/^barlow-condensed-latin-800-italic.*\.woff2$/), inter = fuente(/^inter-latin-700-normal.*\.woff2$/), inter4 = fuente(/^inter-latin-400-normal.*\.woff2$/)
  const logo = 'data:image/svg+xml;base64,' + readFileSync(join(AQUI, '..', 'logo', 'palazo-logo.svg')).toString('base64')
  const javiai = 'data:image/webp;base64,' + readFileSync(join(brandDir, 'javiai-256.webp')).toString('base64')
  const css = `
  @font-face{font-family:Barlow;font-weight:800;font-style:italic;src:url(${barlow})}
  @font-face{font-family:InterB;font-weight:700;src:url(${inter})}
  @font-face{font-family:InterR;font-weight:400;src:url(${inter4})}
  html,body{margin:0;background:transparent}
  .cap{display:inline-block;box-sizing:border-box;max-width:920px;padding:20px 28px 26px;border-radius:36px;background:rgba(0,0,0,.66);
    font:italic 800 92px/1.0 Barlow,'Noto Color Emoji',sans-serif;text-transform:uppercase;text-align:center;color:#fff;
    -webkit-text-stroke:9px #000;paint-order:stroke fill;word-spacing:.06em}
  .cap.g{font-size:98px}
  .cap b{color:#A6F800;font-weight:800}
  .carta{position:absolute;left:40px;top:270px;width:920px;height:1240px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:34px;text-align:center;color:#fff}
  .carta img.logo{width:720px}
  .h{font:italic 800 290px/.9 Barlow,sans-serif;text-transform:uppercase;color:#A6F800;-webkit-text-stroke:10px #000;paint-order:stroke fill}
  .h2{word-spacing:.06em;font:italic 800 100px/.98 Barlow,'Noto Color Emoji',sans-serif;text-transform:uppercase;-webkit-text-stroke:9px #000;paint-order:stroke fill}
  .h2 b{color:#A6F800}
  .sub{font:400 40px/1.3 InterR,sans-serif;color:#d8ded8}
  .url{font:700 60px/1 InterB,sans-serif;color:#A6F800;border:5px solid #A6F800;border-radius:60px;padding:22px 38px;background:rgba(0,0,0,.7)}
  .firma{display:flex;align-items:center;gap:20px;font:700 46px InterB,sans-serif;color:#fff}.firma img{width:84px;height:84px;border-radius:50%}`
  const casos = []
  guion.shots.forEach((s, i) => { if (s.texto) casos.push({ nombre: `cap${String(i).padStart(2, '0')}`, html: `<div class="cap${s.grande ? ' g' : ''}" id="x">${s.texto.replace(/\n/g, '<br>')}</div>`, caja: '#x' }) })
  if (opc.tarjetas) casos.push(...opc.tarjetas(logo, javiai))
  else {
    casos.push({ nombre: 'cierre-a', caja: '#x', html: `<div class="carta" id="x"><img class="logo" src="${logo}"><div class="h" style="font-size:150px">Para todos</div><div class="h2"><b>Jugadores</b> y <b>clubes</b> 🎾</div><div class="sub">Se abre desde el navegador, sin instalar nada</div></div>`, pagina: true })
    casos.push({ nombre: 'cierre-b', caja: '#x', html: `<div class="carta" id="x"><div class="h2">Pruébala <b>ya</b></div><div class="url">javi0513.github.io/Padel</div><div class="h2" style="font-size:104px">Guárdalo y <b>mándaselo</b> a tu compi o a tu club 💬</div><div class="firma"><img src="${javiai}">by JaviAI</div></div>`, pagina: true })
    casos.push({ nombre: 'portada', caja: '#x', pagina: true, html: `<div class="carta" id="x" style="justify-content:flex-start;top:230px;height:300px"><div class="h2" style="font-size:92px;white-space:nowrap">Tu pádel en <b>directo</b><br>y con nivel <b>real</b></div></div>` })
  }
  const browser = await lanzar()
  const ctx = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 })
  const p = await ctx.newPage()
  const salida = []
  for (const c of casos) {
    await p.setContent(`<style>${css}</style>${c.html}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150)
    const ruta = join(dirSalida, c.nombre + '.png')
    if (c.pagina) await p.screenshot({ path: ruta, omitBackground: true, clip: { x: 0, y: 0, width: 1080, height: 1920 } })
    else await p.locator(c.caja).screenshot({ path: ruta, omitBackground: true })
    salida.push(ruta)
  }
  await browser.close()
  return salida
}
