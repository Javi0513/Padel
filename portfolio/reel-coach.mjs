// Reel tutorial «Cómo probar el modo Coach para entrenar a tus alumnos» (Instagram/TikTok): 1080x1920, 30 fps, H.264 + AAC, sin voz.
// Uso: node portfolio/reel-coach.mjs [--app=RUTA_APP] [--demo=DIR_BUILD_DEMO] [--tmp=DIR] [--paso=escenas,textos,musica,video] [--solo=perfil,prueba,...]
//   Mismo método que reel.mjs: build demo (npx vite build --mode demo) servido con vite preview, escenas grabadas con Playwright
//   (lib/reel_coach_escenas.mjs), textos con las fuentes de la app (lib/reel_textos.mjs), música propia (lib/musica.py) y montaje (lib/reel_componer.py).
//   Guion y tiempos: lib/reel_coach_guion.json. Salida: videos/reel-tutorial-coach.mp4 (+ videos/musica/reel-tutorial-coach.wav) y imagenes/reel-tutorial-coach-portada.jpg.
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { grabarEscenasCoach } from './lib/reel_coach_escenas.mjs'
import { renderizarTextos } from './lib/reel_textos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const opt = (n) => process.argv.slice(2).find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=')
const appDir = resolve(opt('app') ?? join(AQUI, '..'))
const tmp = resolve(opt('tmp') ?? join(tmpdir(), 'palazo-reel-coach'))
const pasos = (opt('paso') ?? 'escenas,textos,musica,video').split(',')
const demo = resolve(opt('demo') ?? join(tmp, 'demo'))
const guion = join(AQUI, 'lib', 'reel_coach_guion.json'), esc = join(tmp, 'escenas'), txt = join(tmp, 'textos')
const OUT = join(AQUI, 'videos'), IMG = join(AQUI, 'imagenes')
const puertoLibre = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
const py = (...a) => execFileSync('python3', a, { stdio: 'inherit' })
mkdirSync(tmp, { recursive: true }); mkdirSync(join(OUT, 'musica'), { recursive: true })

// Tarjetas de cierre: precios y pruebas de src/lib/planes.ts (PRECIOS.coachMes, PRUEBA_COACH_DIAS, MAX_ALUMNOS_GRATIS); sin IVA.
const tarjetas = (logo, javiai) => [
  { nombre: 'cierre-a', caja: '#x', pagina: true, html: `<div class="carta" id="x"><img class="logo" src="${logo}" style="width:600px"><div class="h" style="font-size:150px">Coach</div><div class="h2" style="font-size:120px"><b>9,99 €</b>/mes</div><div class="h2" style="font-size:84px"><b>14 días</b> gratis</div><div class="h2" style="font-size:84px">Gratis hasta <b>5 alumnos</b></div><div class="sub">Incluido en los planes de club</div></div>` },
  { nombre: 'cierre-b', caja: '#x', pagina: true, html: `<div class="carta" id="x"><div class="h2">Pruébalo <b>ya</b></div><div class="url">javi0513.github.io/Padel</div><div class="h2" style="font-size:96px">Mándaselo a otro <b>entrenador</b> 🎾</div><div class="firma"><img src="${javiai}">Palazo by JaviAI</div></div>` },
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
    await grabarEscenasCoach(`http://localhost:${puerto}/`, esc, { solo: (opt('solo') ?? '').split(',').filter(Boolean) })
  }
  if (pasos.includes('textos')) { console.log('Textos...'); await renderizarTextos(join(demo, 'assets'), join(appDir, 'public', 'brand'), txt, { guion, tarjetas }) }
  if (pasos.includes('musica')) { console.log('Música...'); py(join(AQUI, 'lib', 'musica.py'), '--guion', guion, '--escenas', esc, '--out', join(OUT, 'musica', 'reel-tutorial-coach.wav')) }
  if (pasos.includes('video')) {
    console.log('Montando el reel...')
    py(join(AQUI, 'lib', 'reel_componer.py'), '--guion', guion, '--escenas', esc, '--imagenes', IMG, '--textos', txt, '--out', join(OUT, 'reel-tutorial-coach.mp4'), '--audio', join(OUT, 'musica', 'reel-tutorial-coach.wav'))
  }
} finally { for (const p of procesos) { try { process.kill(-p.pid) } catch {} } }
