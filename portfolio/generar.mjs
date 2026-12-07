// Regenera todo el portfolio: capturas, logo + piezas de Instagram y vídeos.
// Uso: node portfolio/generar.mjs [--app=RUTA] [--emision=DIR_BUILD_EMISION] [--url=URL] [--solo=capturas,piezas,videos] [--videos=recorrido,directo,pantallas,inicio,cuadro]
//  --app=RUTA       app compilada (npm run build; hace falta dist/ y public/brand/). Por defecto, la raíz del repositorio.
//  --emision=DIR    copia compilada con VITE_PEER_HOST=127.0.0.1 VITE_PEER_PORT=9100 VITE_PEER_PATH=/pj VITE_PEER_SECURE=false
//                   (ver README). Arranca un PeerServer local y la sirve; sin ella se omiten las capturas y el vídeo de directo.
//  --url=URL        usar una app que ya se esté sirviendo (no arranca vite preview)
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sacarCapturas } from './capturas.mjs'
import { crearPiezas } from './piezas.mjs'
import { crearVideos } from './videos.mjs'

const AQUI = dirname(fileURLToPath(import.meta.url))
const opt = (n) => process.argv.slice(2).find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=')
const appDir = resolve(opt('app') ?? join(AQUI, '..'))
const emisionDir = opt('emision') ? resolve(opt('emision')) : null
const solo = (opt('solo') ?? 'capturas,piezas,videos').split(',')
const base = opt('url') ?? 'http://localhost:4180/'
const baseEmision = emisionDir ? 'http://localhost:4182/' : process.env.PALAZO_URL_EMISION

const esperar = async (u, ms = 25000) => {
  const fin = Date.now() + ms
  while (Date.now() < fin) { try { if ((await fetch(u)).ok) return true } catch {} await new Promise((r) => setTimeout(r, 400)) }
  return false
}
const procesos = []
const lanzar = (cmd, args, cwd) => { const p = spawn(cmd, args, { cwd, stdio: 'ignore' }); procesos.push(p); return p }
try {
  if (!opt('url')) {
    if (!existsSync(join(appDir, 'dist'))) throw new Error(`No hay ${appDir}/dist: ejecuta antes "npm run build" en la app.`)
    lanzar('npx', ['vite', 'preview', '--port', '4180', '--strictPort'], appDir)
  }
  if (emisionDir) {
    lanzar('node', ['-e', `require('${join(appDir, 'node_modules', 'peer').replace(/\\/g, '/')}').PeerServer({ port: 9100, path: '/pj', allow_discovery: true, host: '127.0.0.1' })`], appDir)
    lanzar('npx', ['vite', 'preview', '--outDir', emisionDir, '--port', '4182', '--strictPort'], appDir)
    if (!(await esperar(baseEmision))) throw new Error('La copia de emisión no responde en ' + baseEmision)
  }
  if (!(await esperar(base))) throw new Error(`La app no responde en ${base}`)
  if (solo.includes('capturas')) { console.log('Capturas...'); await sacarCapturas(base, baseEmision) }
  if (solo.includes('piezas')) { console.log('Logo y piezas...'); await crearPiezas(appDir) }
  if (solo.includes('videos')) { console.log('Vídeos...'); await crearVideos(base, baseEmision, appDir, opt('videos')?.split(',') ?? []) }
} finally { for (const p of procesos) p.kill() }
