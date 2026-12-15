// Genera dossier/Dossier-Palazo.pdf.
// Uso: node dossier/generar.mjs [--sin-capturas] [--app=RUTA] [--dist=RUTA] [--url=http://localhost:PUERTO/]
//  --sin-capturas  reutiliza dossier/capturas/ sin tocar la app
//  --app=RUTA      raíz de la app (de ahí se saca la versión y se compila). Por defecto, la raíz del repositorio.
//  --dist=RUTA     carpeta ya compilada en modo demo; si no se da, se compila `vite build --mode demo` en una carpeta temporal.
//  --url=URL       usa una app que ya está sirviéndose en esa URL (no compila ni arranca vite)
//  Las capturas usan siempre un puerto libre aleatorio y el vite preview se cierra al acabar.
import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { readFileSync, writeFileSync, statSync, unlinkSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { sacarCapturas } from './capturas.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const AQUI = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=')
const appDir = resolve(opt('app') ?? join(AQUI, '..'))
const puertoLibre = () => new Promise((ok, ko) => { const s = createServer(); s.on('error', ko); s.listen(0, () => { const p = s.address().port; s.close(() => ok(p)) }) })

const esperar = async (u, ms = 20000) => {
  const fin = Date.now() + ms
  while (Date.now() < fin) { try { if ((await fetch(u)).ok) return true } catch {} await new Promise((r) => setTimeout(r, 400)) }
  return false
}

if (!args.includes('--sin-capturas')) {
  let servidor, servidorPeer, dist, distTemporal = false, urlEmision = process.env.PALAZO_URL_EMISION
  let url = opt('url'), peerPuerto = opt('peer') ? Number(opt('peer')) : undefined
  if (!url) {
    dist = opt('dist') ? resolve(opt('dist')) : join(tmpdir(), `palazo-dossier-dist-${process.pid}`)
    if (!opt('dist')) {
      console.log('Compilando la app en modo demo...')
      // Servidor PeerJS local (puerto libre al azar) para el directo: la app se compila apuntando a él, como en portfolio/reel.mjs
      peerPuerto = await puertoLibre()
      const r = spawnSync('npx', ['vite', 'build', '--mode', 'demo', '--outDir', dist, '--emptyOutDir'], { cwd: appDir, stdio: 'ignore', env: { ...process.env, VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: String(peerPuerto), VITE_PEER_PATH: '/pj', VITE_PEER_SECURE: 'false' } })
      if (r.status !== 0) throw new Error('Falló "vite build --mode demo"')
      distTemporal = true
    }
    const puerto = await puertoLibre()
    url = `http://localhost:${puerto}/`
    servidor = spawn('npx', ['vite', 'preview', '--outDir', dist, '--port', String(puerto), '--strictPort'], { cwd: appDir, stdio: 'ignore', detached: true })
    if (peerPuerto) {
      servidorPeer = spawn('node', ['-e', `require(${JSON.stringify(join(appDir, 'node_modules', 'peer'))}).PeerServer({ port: ${peerPuerto}, path: '/pj', allow_discovery: true, host: '127.0.0.1' })`], { stdio: 'ignore', detached: true })
      urlEmision = urlEmision ?? url // la copia compilada ya apunta a ese servidor PeerJS: sirve también para las capturas de emisión
    }
  }
  try {
    if (!(await esperar(url))) throw new Error(`La app no responde en ${url}`)
    console.log(`Sacando capturas en ${url} ...`)
    await sacarCapturas(url, urlEmision)
  } finally {
    for (const x of [servidor, servidorPeer]) if (x) { try { process.kill(-x.pid) } catch { x.kill() } }
    if (distTemporal) rmSync(dist, { recursive: true, force: true })
  }
}

const version = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')).version
const hoy = new Date()
const fecha = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(hoy).replace(/^(\d+) de/, '$1 de')
const mes = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(hoy)
const MES = mes.charAt(0).toUpperCase() + mes.slice(1).replace(' de ', ' ')

const cab = `<div class="cab"><img src="assets/logo-javiai-cab.png" alt=""><span class="t1">DOSSIER DE PRODUCTO</span><span class="t2">Palazo &nbsp;|&nbsp; Presentación de la app</span></div>`
let n = 1
let html = readFileSync(join(AQUI, opt('plantilla') ?? 'plantilla.html'), 'utf8')
  .replaceAll('{{FECHA}}', fecha).replaceAll('{{VERSION}}', version).replaceAll('{{MES}}', MES)
  .replaceAll('{{CAB}}', cab)
  .replace(/\{\{PIE\}\}/g, () => `<div class="pie"><span>Documento preparado por JAVI AI | ${MES}</span><span>Página ${++n}</span></div>`)
const tmp = join(AQUI, '.dossier-render.html')
writeFileSync(tmp, html)

const navegador = await chromium.launch()
const pagina = await navegador.newPage()
await pagina.goto(pathToFileURL(tmp).href, { waitUntil: 'load' })
await pagina.evaluate(() => document.fonts.ready)
const salida = opt('salida') ? resolve(opt('salida')) : join(AQUI, 'Dossier-Palazo.pdf')
await pagina.pdf({ path: salida, format: 'A4', printBackground: true, preferCSSPageSize: true })
await navegador.close()
unlinkSync(tmp)
console.log(`PDF: ${salida} (${(statSync(salida).size / 1048576).toFixed(2)} MB), versión ${version}, ${fecha}`)
