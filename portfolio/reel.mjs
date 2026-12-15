// Reel de presentación de Palazo (Instagram/TikTok, estilo UGC): 1080x1920, 30 fps, ~36 s, H.264 + AAC.
// Uso: node portfolio/reel.mjs [--app=RUTA_APP] [--demo=DIR_BUILD_DEMO] [--tmp=DIR] [--paso=escenas,textos,musica,video]
//   Compila la app en modo demo (npx vite build --mode demo, con VITE_PEER_* hacia un PeerServer local en puerto libre para el directo) salvo que se pase --demo
//   (entonces hay que pasar también --peer=PUERTO), la sirve con vite preview (puerto libre), graba las escenas
//   en modo demo (cuenta de ejemplo, URL de producción), renderiza los textos, sintetiza la música (python3 + numpy + scipy) y monta el reel.
//   Salidas: videos/reel-presentacion.mp4, videos/reel-presentacion-sin-musica.mp4 (solo efectos), videos/musica/reel-presentacion.wav,
//   imagenes/reel-presentacion-portada.jpg. El guion y los tiempos (cortes en el beat) están en lib/reel_guion.json.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { grabarEscenas } from './lib/reel_escenas.mjs'
import { renderizarTextos } from './lib/reel_textos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const opt = (n) => process.argv.slice(2).find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=')
const appDir = resolve(opt('app') ?? join(AQUI, '..'))
const tmp = resolve(opt('tmp') ?? join(tmpdir(), 'palazo-reel'))
const pasos = (opt('paso') ?? 'escenas,textos,musica,video').split(',')
const demo = resolve(opt('demo') ?? join(tmp, 'demo'))
const guion = join(AQUI, 'lib', 'reel_guion.json'), esc = join(tmp, 'escenas'), txt = join(tmp, 'textos')
const OUT = join(AQUI, 'videos'), IMG = join(AQUI, 'imagenes')
const puertoLibre = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)) }) })
const py = (...a) => execFileSync('python3', a, { stdio: 'inherit' })
mkdirSync(tmp, { recursive: true }); mkdirSync(join(OUT, 'musica'), { recursive: true })

const procesos = []
const peerPuerto = opt('peer') ? Number(opt('peer')) : await puertoLibre() // servidor PeerJS local para el directo (puerto libre al azar)
try {
  if (pasos.includes('escenas') || pasos.includes('textos')) {
    if (!opt('demo')) {
      console.log('Compilando la app en modo demo...')
      execFileSync('npx', ['vite', 'build', '--mode', 'demo', '--outDir', demo], { cwd: appDir, stdio: 'ignore', env: { ...process.env, VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: String(peerPuerto), VITE_PEER_PATH: '/pj', VITE_PEER_SECURE: 'false' } })
    }
  }
  if (pasos.includes('escenas')) {
    const puerto = await puertoLibre() // puerto libre al azar: no choca con otros servidores de vista previa
    procesos.push(spawn('node', ['-e', `require(${JSON.stringify(join(appDir, 'node_modules', 'peer'))}).PeerServer({ port: ${peerPuerto}, path: '/pj', allow_discovery: true, host: '127.0.0.1' })`], { stdio: 'ignore', detached: true }))
    procesos.push(spawn('npx', ['vite', 'preview', '--outDir', demo, '--port', String(puerto), '--strictPort'], { cwd: appDir, stdio: 'ignore', detached: true }))
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://localhost:${puerto}/`)).ok) break } catch {} await new Promise((r) => setTimeout(r, 400)) }
    console.log('Grabando escenas en el puerto', puerto)
    await grabarEscenas(`http://localhost:${puerto}/`, esc)
  }
  if (pasos.includes('textos')) { console.log('Textos...'); await renderizarTextos(join(demo, 'assets'), join(appDir, 'public', 'brand'), txt) }
  if (pasos.includes('musica')) {
    console.log('Música...')
    py(join(AQUI, 'lib', 'musica.py'), '--guion', guion, '--escenas', esc, '--out', join(OUT, 'musica', 'reel-presentacion.wav'), '--sfx-out', join(tmp, 'solo-efectos.wav'))
  }
  if (pasos.includes('video')) {
    const comun = ['--guion', guion, '--escenas', esc, '--imagenes', IMG, '--textos', txt]
    console.log('Montando el reel con música...')
    py(join(AQUI, 'lib', 'reel_componer.py'), ...comun, '--out', join(OUT, 'reel-presentacion.mp4'), '--audio', join(OUT, 'musica', 'reel-presentacion.wav'), '--portada', join(IMG, 'reel-presentacion-portada.jpg'))
    console.log('Montando la versión sin música (solo efectos)...')
    py(join(AQUI, 'lib', 'reel_componer.py'), ...comun, '--out', join(OUT, 'reel-presentacion-sin-musica.mp4'), '--audio', join(tmp, 'solo-efectos.wav'))
  }
} finally { for (const p of procesos) { try { process.kill(-p.pid) } catch {} } }
