// Reel tutorial «Reservas de pista» (Instagram/TikTok): 1080x1920, 30 fps, H.264 + AAC, sin voz.
// Uso: node portfolio/reel-reservas.mjs [--app=RUTA_APP] [--demo=DIR_BUILD_DEMO] [--tmp=DIR] [--paso=escenas,textos,musica,video] [--solo=club,huecos,...]
//   Mismo método que reel-coach.mjs: build demo (npx vite build --mode demo) servido con vite preview, escenas grabadas con Playwright
//   (lib/reel_reservas_escenas.mjs), textos con las fuentes de la app (lib/reel_textos.mjs), música propia (lib/musica.py) y montaje (lib/reel_componer.py).
//   Guion y tiempos: lib/reel_reservas_guion.json. Salida: videos/reel-tutorial-reservas.mp4 (+ videos/musica/reel-tutorial-reservas.wav).
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { grabarEscenasReservas } from './lib/reel_reservas_escenas.mjs'
import { renderizarTextos } from './lib/reel_textos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const opt = (n) => process.argv.slice(2).find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=')
const appDir = resolve(opt('app') ?? join(AQUI, '..'))
const tmp = resolve(opt('tmp') ?? join(tmpdir(), 'palazo-reel-reservas'))
const pasos = (opt('paso') ?? 'escenas,textos,musica,video').split(',')
const demo = resolve(opt('demo') ?? join(tmp, 'demo'))
const guion = join(AQUI, 'lib', 'reel_reservas_guion.json'), esc = join(tmp, 'escenas'), txt = join(tmp, 'textos')
const OUT = join(AQUI, 'videos'), IMG = join(AQUI, 'imagenes')
const puertoLibre = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
const py = (...a) => execFileSync('python3', a, { stdio: 'inherit' })
mkdirSync(tmp, { recursive: true }); mkdirSync(join(OUT, 'musica'), { recursive: true })

// Precios y prueba del cierre: se leen de src/lib/planes.ts (PRECIOS.clubMes, PRECIOS.clubProMes, PRUEBA_CLUB_DIAS); sin IVA.
const planes = readFileSync(join(appDir, 'src', 'lib', 'planes.ts'), 'utf8')
const dato = (re) => { const m = planes.match(re); if (!m) throw new Error(`No encuentro ${re} en planes.ts`); return m[1].replace('.', ',') }
const club = dato(/clubMes: ([\d.]+)/), clubPro = dato(/clubProMes: ([\d.]+)/), prueba = dato(/PRUEBA_CLUB_DIAS = (\d+)/)
const tarjetas = (logo, javiai) => [
  { nombre: 'cierre-a', caja: '#x', pagina: true, html: `<div class="carta" id="x"><img class="logo" src="${logo}" style="width:600px"><div class="h2" style="font-size:112px"><b>Reservas de pista</b><br>incluidas en</div><div class="h2" style="font-size:112px">Club <b>${club} €</b>/mes</div><div class="h2" style="font-size:112px">Club Pro <b>${clubPro} €</b>/mes</div><div class="h2" style="font-size:96px"><b>${prueba} días</b> gratis</div></div>` },
  { nombre: 'cierre-b', caja: '#x', pagina: true, html: `<div class="carta" id="x"><div class="h2" style="font-size:120px">Pruébalo<br><b>sin registrarte</b></div><div class="url" style="font-size:46px;white-space:nowrap">javi0513.github.io/Padel/demo/</div><div class="firma"><img src="${javiai}">Palazo by JaviAI</div></div>` },
]

const procesos = []
try {
  if (pasos.includes('escenas') || pasos.includes('textos')) {
    if (!opt('demo')) { console.log('Compilando la app en modo demo...'); execFileSync('npx', ['vite', 'build', '--mode', 'demo', '--outDir', demo], { cwd: appDir, stdio: 'ignore' }) }
  }
  if (pasos.includes('escenas')) {
    const puerto = await puertoLibre()
    procesos.push(spawn('npx', ['vite', 'preview', '--outDir', demo, '--port', String(puerto), '--strictPort'], { cwd: appDir, stdio: 'ignore', detached: true }))
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${puerto}/`)).ok) break } catch {} await new Promise((r) => setTimeout(r, 400)) }
    console.log('Grabando escenas en el puerto', puerto)
    await grabarEscenasReservas(`http://localhost:${puerto}/`, esc, { solo: (opt('solo') ?? '').split(',').filter(Boolean) })
  }
  if (pasos.includes('textos')) { console.log('Textos...'); await renderizarTextos(join(demo, 'assets'), join(appDir, 'public', 'brand'), txt, { guion, tarjetas }) }
  if (pasos.includes('musica')) { console.log('Música...'); py(join(AQUI, 'lib', 'musica.py'), '--guion', guion, '--escenas', esc, '--out', join(OUT, 'musica', 'reel-tutorial-reservas.wav')) }
  if (pasos.includes('video')) {
    console.log('Montando el reel...')
    py(join(AQUI, 'lib', 'reel_componer.py'), '--guion', guion, '--escenas', esc, '--imagenes', IMG, '--textos', txt, '--out', join(OUT, 'reel-tutorial-reservas.mp4'), '--audio', join(OUT, 'musica', 'reel-tutorial-reservas.wav'))
  }
} finally { for (const p of procesos) { try { process.kill(-p.pid) } catch {} } }
