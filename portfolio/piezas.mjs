// Logo en 1080x1080 y piezas para Instagram (1080x1350 y 1080x1080) compuestas con las capturas de portfolio/imagenes/.
// Fuentes (Barlow Condensed e Inter) y marca se leen de la app compilada (appDir).
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from './lib/comun.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const IMG = join(AQUI, 'imagenes'), LOGO = join(AQUI, 'logo')
const uri = (ruta, mime) => `data:${mime};base64,${readFileSync(ruta).toString('base64')}`

export async function crearPiezas(appDir) {
  mkdirSync(LOGO, { recursive: true })
  const brand = join(appDir, 'public', 'brand')
  for (const n of ['palazo-logo.svg', 'palazo-mark.svg', 'icon-512.png']) copyFileSync(join(brand, n), join(LOGO, n))
  const assets = join(appDir, 'dist', 'assets')
  const fuente = (re) => join(assets, readdirSync(assets).find((x) => re.test(x)))
  const css = (fam, peso, estilo, ruta) => `@font-face{font-family:'${fam}';font-weight:${peso};font-style:${estilo};src:url(${uri(ruta, 'font/woff2')}) format('woff2')}`
  const FUENTES = [
    css('Barlow Condensed', 800, 'italic', fuente(/^barlow-condensed-latin-800-italic.*\.woff2$/)),
    css('Inter', 400, 'normal', fuente(/^inter-latin-400-normal.*\.woff2$/)),
    css('Inter', 600, 'normal', fuente(/^inter-latin-600-normal.*\.woff2$/)),
  ].join('')
  const javiai = uri(join(brand, 'javiai-256.webp'), 'image/webp')
  const logoSvg = uri(join(brand, 'palazo-logo.svg'), 'image/svg+xml')
  const marca = uri(join(brand, 'palazo-mark.svg'), 'image/svg+xml')
  const cap = (n) => uri(join(IMG, n + '.jpg'), 'image/jpeg')
  const capPng = (n) => uri(join(IMG, n + '.png'), 'image/png')

  const CSS = `${FUENTES}
  *{box-sizing:border-box;margin:0}
  body{background:#080b08;color:#EEF2EE;font-family:Inter,sans-serif;overflow:hidden;position:relative}
  .fondo{position:absolute;inset:0;background:radial-gradient(900px 700px at 90% 0%,rgba(166,248,0,.22),transparent 60%),radial-gradient(700px 600px at 0% 100%,rgba(166,248,0,.12),transparent 60%)}
  .lineas{position:absolute;inset:0;opacity:.07;background:linear-gradient(#A6F800 2px,transparent 2px) 0 0/100% 270px,linear-gradient(90deg,#A6F800 2px,transparent 2px) 0 0/270px 100%}
  h1{white-space:nowrap;font-family:'Barlow Condensed',sans-serif;font-style:italic;font-weight:800;text-transform:uppercase;line-height:.92;letter-spacing:.5px;position:absolute;z-index:3}
  h1 em{color:#A6F800;font-style:italic}
  .sub{position:absolute;z-index:3;font-size:36px;line-height:1.3;color:#cfd6cf}
  .movil{position:absolute;z-index:2;border:12px solid #1c211c;border-radius:58px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.65),0 0 70px rgba(166,248,0,.2)}
  .movil img{display:block;width:100%;height:100%;object-fit:cover;object-position:top}
  .marco{position:absolute;z-index:2;border:10px solid #1c211c;border-radius:30px;overflow:hidden;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.65),0 0 70px rgba(166,248,0,.2)}
  .marco img{display:block;width:100%;height:100%;object-fit:cover}
  .firma{position:absolute;z-index:5;display:flex;align-items:center;gap:14px;font-weight:600;font-size:30px;background:rgba(8,11,8,.88);padding:10px 24px 10px 12px;border-radius:60px;border:1px solid rgba(166,248,0,.35)}
  .firma img{width:52px;height:52px;border-radius:50%}
  .chip{display:inline-block;padding:12px 24px;margin:0 12px 14px 0;border:2px solid #A6F800;border-radius:40px;color:#A6F800;font-weight:600;font-size:30px}
  .logo{position:absolute;z-index:3}`
  const firma = (pos) => `<div class="firma" style="${pos}"><img src="${javiai}">by JaviAI</div>`
  // movil(captura, ancho, posición CSS, alto de recorte opcional, giro)
  const movil = (n, w, pos, alto, giro = 0, ratio = 2532 / 1170) =>
    `<div class="movil" style="width:${w}px;height:${alto ?? Math.round(w * ratio)}px;${pos};transform:rotate(${giro}deg)"><img src="${cap(n)}"></div>`

  const PIEZAS = [
    ['post-americano-1080x1350', 1080, 1350, `
      <h1 style="left:70px;top:80px;font-size:150px">Tu americano<br>en <em>1 minuto</em></h1>
      <p class="sub" style="left:70px;top:420px;width:800px">Parejas rotativas, rondas, clasificación en vivo y podio. Sin hojas de cálculo.</p>
      ${movil('torneo-americano-ronda', 430, 'left:90px;top:640px', 900, -4)}
      ${movil('americano-podio', 430, 'left:560px;top:720px', 900, 3)}
      ${firma('left:50%;transform:translateX(-50%);bottom:34px')}`],
    ['post-directo-1080x1350', 1080, 1350, `
      <h1 style="left:70px;top:80px;font-size:140px">Directo de pádel<br>con marcador <em>TV</em></h1>
      <p class="sub" style="left:70px;top:385px;width:900px">Desde el móvil, sin material extra: vídeo en directo y marcador grande como en la tele.</p>
      ${movil('directo-marcador-horizontal', 940, 'left:70px;top:560px', undefined, -2, 1170 / 2532)}
      <div style="position:absolute;z-index:3;left:70px;top:1080px;width:960px"><span class="chip">Vídeo en directo</span><span class="chip">Marcador TV</span><span class="chip">Grabación con marcador</span><span class="chip">Jugadas de 15 s</span></div>
      ${firma('left:50%;transform:translateX(-50%);bottom:34px')}`],
    ['post-enlaces-1080x1080', 1080, 1080, `
      <h1 style="left:70px;top:70px;font-size:128px">3 enlaces,<br>3 <em>papeles</em></h1>
      <div class="sub" style="left:70px;top:350px;width:520px;font-size:38px;line-height:1.35">
        <p><b style="color:#A6F800">Familia</b><br>ve el directo, sin cuenta</p><br>
        <p><b style="color:#A6F800">Equipo</b><br>estadísticas en vivo</p><br>
        <p><b style="color:#A6F800">Anotador</b><br>pone los puntos</p></div>
      ${movil('enlaces-familia-equipo-anotador', 400, 'left:640px;top:110px', 1100, 3)}
      ${firma('left:70px;bottom:50px')}`],
    ['post-cuadro-1080x1350', 1080, 1350, `
      <h1 style="left:70px;top:80px;font-size:118px">Tu cuadro de torneo,<br><em>como en la tele</em></h1>
      <p class="sub" style="left:70px;top:340px;width:940px;font-size:34px">Dos mitades que convergen en la final, con trofeo. Tú metes el resultado y el ganador avanza solo.</p>
      <div class="marco" style="left:60px;top:470px;width:960px;height:${Math.round(940 * 926 / 2256) + 20}px;transform:rotate(-1.5deg)"><img src="${capPng('cuadro-simetrico-ordenador')}"></div>
      ${movil('todos-contra-todos', 300, 'left:430px;top:900px', 330, 3)}
      ${movil('parejas-equilibradas', 300, 'left:760px;top:930px', 330, -2)}
      <p class="sub" style="left:70px;top:960px;width:320px;font-size:30px;color:#A6F800;font-weight:600">Parejas equilibradas,<br>todos contra todos<br>y cuadro final</p>
      ${firma('left:50%;transform:translateX(-50%);bottom:34px')}`],
    ['carrusel-01-portada', 1080, 1350, `
      <img class="logo" src="${logoSvg}" style="left:70px;top:70px;width:520px">
      <h1 style="left:70px;top:260px;font-size:170px">Organiza,<br>juega y<br><em>emite</em> tu<br>pádel</h1>
      ${movil('inicio-movil', 470, 'left:575px;top:690px', 800, 4)}
      <p class="sub" style="left:70px;top:1130px;font-size:34px;color:#A6F800;font-weight:600">Desliza →</p>
      ${firma('left:70px;bottom:40px')}`],
    ['carrusel-02-nivel', 1080, 1350, `
      <h1 style="left:70px;top:80px;font-size:128px">Encuentra partido<br>a <em>tu nivel</em></h1>
      <p class="sub" style="left:70px;top:395px;width:900px">Jugadores cerca de ti, compatibilidad y un nivel Elo con fiabilidad.</p>
      ${movil('jugar-cerca', 430, 'left:90px;top:640px', 900, -3)}
      ${movil('nivel-ranking', 430, 'left:560px;top:710px', 900, 3)}
      ${firma('left:50%;transform:translateX(-50%);bottom:34px')}`],
    ['carrusel-03-torneos', 1080, 1350, `
      <h1 style="left:70px;top:80px;font-size:108px">Americano, mexicano,<br>rey de la pista <em>y ligas</em></h1>
      <p class="sub" style="left:70px;top:395px;width:900px">Cuadros, rondas y clasificaciones que se calculan solas.</p>
      ${movil('torneo-cuadro', 430, 'left:90px;top:640px', 900, -3)}
      ${movil('liga-clasificacion', 430, 'left:560px;top:710px', 900, 3)}
      ${firma('left:50%;transform:translateX(-50%);bottom:34px')}`],
    ['carrusel-04-cierre', 1080, 1350, `
      <img class="logo" src="${marca}" style="left:70px;top:70px;width:170px">
      <h1 style="left:70px;top:300px;font-size:190px">Pruébala<br><em>ya</em></h1>
      <p class="sub" style="left:70px;top:700px;width:560px;font-size:40px">Sin instalar nada: abre el enlace en tu móvil, tableta u ordenador.<br><b style="color:#A6F800;font-size:34px">javi0513.github.io/Padel</b></p>
      ${movil('bienvenida-movil', 400, 'left:660px;top:420px', 880, 4)}
      <p class="sub" style="left:70px;top:1000px;width:540px;font-size:30px;color:#9fa89f">Construida con IA por JaviAI</p>
      ${firma('left:70px;bottom:40px')}`],
  ]

  const browser = await chromium.launch()
  for (const [nombre, w, h, cuerpo] of PIEZAS) {
    const p = await browser.newPage({ viewport: { width: w, height: h } })
    await p.setContent(`<html><head><style>${CSS}body{width:${w}px;height:${h}px}</style></head><body><div class="fondo"></div><div class="lineas"></div>${cuerpo}</body></html>`)
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300)
    await p.screenshot({ path: join(IMG, nombre + '.png') })
    await p.close()
  }
  // Logo centrado 1080x1080 sobre el fondo oscuro de la marca
  const p = await browser.newPage({ viewport: { width: 1080, height: 1080 } })
  await p.setContent(`<body style="margin:0;width:1080px;height:1080px;background:#080b08;display:grid;place-items:center"><img src="${logoSvg}" style="width:820px"></body>`)
  await p.waitForTimeout(300)
  await p.screenshot({ path: join(LOGO, 'palazo-logo-1080x1080.png') })
  await browser.close()
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await crearPiezas(process.argv[2] ?? join(AQUI, '..'))
