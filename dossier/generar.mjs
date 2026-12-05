// Genera dossier/Dossier-Palazo.pdf.
// Uso: node dossier/generar.mjs [--sin-capturas] [--app=RUTA] [--url=http://localhost:4180/]
//  --sin-capturas  reutiliza dossier/capturas/ sin tocar la app
//  --app=RUTA      carpeta de la app ya compilada (npm run build) de la que se saca la versión y que se
//                  sirve con `vite preview`. Por defecto, la raíz del repositorio.
//  --url=URL       usa una app que ya está sirviéndose en esa URL (no arranca vite)
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, statSync, unlinkSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { sacarCapturas } from './capturas.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const AQUI = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=')
const appDir = resolve(opt('app') ?? join(AQUI, '..'))
const PUERTO = 4180
let url = opt('url') ?? `http://localhost:${PUERTO}/`

const esperar = async (u, ms = 20000) => {
  const fin = Date.now() + ms
  while (Date.now() < fin) { try { if ((await fetch(u)).ok) return true } catch {} await new Promise((r) => setTimeout(r, 400)) }
  return false
}

if (!args.includes('--sin-capturas')) {
  let servidor
  if (!opt('url')) {
    if (!existsSync(join(appDir, 'dist'))) throw new Error(`No hay ${appDir}/dist: ejecuta antes "npm run build" en la app.`)
    servidor = spawn('npx', ['vite', 'preview', '--port', String(PUERTO), '--strictPort'], { cwd: appDir, stdio: 'ignore' })
  }
  try {
    if (!(await esperar(url))) throw new Error(`La app no responde en ${url}`)
    console.log('Sacando capturas...')
    await sacarCapturas(url)
  } finally { servidor?.kill() }
}

const version = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8')).version
const hoy = new Date()
const fecha = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }).format(hoy).replace(/^(\d+) de/, '$1 de')
const mes = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric' }).format(hoy)
const MES = mes.charAt(0).toUpperCase() + mes.slice(1).replace(' de ', ' ')

const cab = `<div class="cab"><img src="assets/logo-javiai.webp" alt=""><span class="t1">DOSSIER DE PRODUCTO</span><span class="t2">Palazo &nbsp;|&nbsp; Presentación de la app</span></div>`
let n = 1
let html = readFileSync(join(AQUI, 'plantilla.html'), 'utf8')
  .replaceAll('{{FECHA}}', fecha).replaceAll('{{VERSION}}', version).replaceAll('{{MES}}', MES)
  .replaceAll('{{CAB}}', cab)
  .replace(/\{\{PIE\}\}/g, () => `<div class="pie"><span>Documento preparado por JAVI AI | ${MES}</span><span>Página ${++n}</span></div>`)
const tmp = join(AQUI, '.dossier-render.html')
writeFileSync(tmp, html)

const navegador = await chromium.launch()
const pagina = await navegador.newPage()
await pagina.goto(pathToFileURL(tmp).href, { waitUntil: 'load' })
await pagina.evaluate(() => document.fonts.ready)
const salida = join(AQUI, 'Dossier-Palazo.pdf')
await pagina.pdf({ path: salida, format: 'A4', printBackground: true, preferCSSPageSize: true })
await navegador.close()
unlinkSync(tmp)
console.log(`PDF: ${salida} (${(statSync(salida).size / 1048576).toFixed(2)} MB), versión ${version}, ${fecha}`)
