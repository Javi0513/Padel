// Utilidades compartidas: navegador, URL real vía context.route, cámara simulada (pista de pádel en canvas) y sesión demo.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
export const { chromium } = require('playwright')

export const REAL = 'https://javi0513.github.io/Padel/'
export const DEMO = { email: 'demo@palazo.app', password: 'Padel2026' } // cuenta de demostración local (no es una cuenta real)

export const ARGS_NAVEGADOR = [
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  // Para servir la copia local bajo https://javi0513.github.io/Padel/ y hablar con el servidor PeerJS en 127.0.0.1
  '--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessForWebSockets,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests,LocalNetworkAccessWebSockets',
]

// v0.8.0: la animación de inicio tapa la app en el arranque; se marca como vista (una vez por sesión) en sessionStorage antes de navegar.
export const SALTAR_INICIO = () => { try { sessionStorage.setItem('palazo.inicio.visto', '1') } catch {} }

// v0.9.2: la tarjeta de novedades sale tras actualizar; se marca la versión actual como vista en localStorage para que no tape las capturas
// (salvo en las capturas específicas de novedades, que ponen una versión anterior).
export const VERSION_APP = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version
export const saltarNovedades = (v = VERSION_APP) => `try { localStorage.setItem('palazo.version.vista', ${JSON.stringify(v)}) } catch {}`

// Evita lo que tapa clics en las capturas: los avisos emergentes (.toasts) y la celebración de logros (data-testid=celebracion-logro).
// Se llama una vez por contexto (antes de navegar) y vale para cualquier página que se abra en él; la celebración sigue en el DOM pero
// no recibe clics ni se ve. No usarlo donde se quiere capturar la celebración (pantallasRetos).
export const CSS_SIN_AVISOS = '.toasts,[data-testid=celebracion-logro]{display:none!important;pointer-events:none!important}'
export async function sinAvisos(ctx) {
  await ctx.addInitScript((css) => {
    const poner = () => { const e = document.createElement('style'); e.textContent = css; (document.head || document.documentElement).appendChild(e) }
    if (document.head) poner(); else document.addEventListener('DOMContentLoaded', poner)
  }, CSS_SIN_AVISOS)
}

export const lanzar = () => chromium.launch({ args: ARGS_NAVEGADOR })

// Responde a https://javi0513.github.io/Padel/** con la copia local, para que la URL que se ve sea la de producción.
export async function servirReal(ctx, baseLocal) {
  await ctx.route(REAL + '**', async (route) => {
    const u = new URL(route.request().url())
    const ruta = decodeURIComponent(u.pathname).replace(/^\/Padel\/?/, '')
    await route.fulfill({ response: await route.fetch({ url: baseLocal + ruta }) })
  })
}

// Cámara simulada: una pista de pádel genérica dibujada en canvas (en vez del vídeo verde de Chromium).
export const CAMARA_SIMULADA = `(() => {
  const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  const W = 1280, H = 720
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')
  const pol = (pts, fill, stroke, lw) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); if (fill) { g.fillStyle = fill; g.fill() } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 3; g.stroke() } }
  // perspectiva simple: (u,v) en [0,1]x[0,1] -> pantalla (v=0 fondo lejano, v=1 cerca)
  const P = (u, v) => { const yTop = 150, yBot = 700, wTop = 560, wBot = 1180; const y = yTop + (yBot - yTop) * v; const w = wTop + (wBot - wTop) * v; return [W / 2 + (u - 0.5) * w, y] }
  const jug = (u, v, col, t, fase) => { const [x, y] = P(u + Math.sin(t / 900 + fase) * 0.07, v + Math.cos(t / 1100 + fase) * 0.03); const s = 0.55 + v * 0.9
    g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(x, y + 4 * s, 20 * s, 7 * s, 0, 0, 7); g.fill()
    g.fillStyle = col; g.fillRect(x - 11 * s, y - 62 * s, 22 * s, 46 * s)
    g.fillStyle = '#e8c4a0'; g.beginPath(); g.arc(x, y - 72 * s, 9 * s, 0, 7); g.fill()
    g.fillStyle = '#222'; g.fillRect(x - 9 * s, y - 18 * s, 7 * s, 18 * s); g.fillRect(x + 2 * s, y - 18 * s, 7 * s, 18 * s) }
  function dibujar(t) {
    const fondo = g.createLinearGradient(0, 0, 0, H); fondo.addColorStop(0, '#1b2a3a'); fondo.addColorStop(1, '#0d1620'); g.fillStyle = fondo; g.fillRect(0, 0, W, H)
    // cristal de fondo
    pol([P(-0.06, 0).map((v, i) => i ? v - 120 : v), P(1.06, 0).map((v, i) => i ? v - 120 : v), P(1.06, 0), P(-0.06, 0)], 'rgba(170,215,235,.18)', 'rgba(200,230,245,.5)', 2)
    pol([P(0, 0), P(1, 0), P(1, 1), P(0, 1)], '#1d5fa8', '#ffffff', 4)
    for (let i = 1; i < 6; i++) { pol([P(0, i / 6), P(1, i / 6), P(1, (i + 0.5) / 6), P(0, (i + 0.5) / 6)], 'rgba(255,255,255,.035)') }
    const l = (a, b) => { g.beginPath(); g.moveTo(...P(...a)); g.lineTo(...P(...b)); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke() }
    l([0, 0.28], [1, 0.28]); l([0.5, 0.28], [0.5, 0.62]); l([0, 0.62], [1, 0.62])
    // red
    pol([P(-0.03, 0.62).map((v, i) => i ? v - 46 : v), P(1.03, 0.62).map((v, i) => i ? v - 46 : v), P(1.03, 0.62), P(-0.03, 0.62)], 'rgba(20,20,20,.55)', '#e5e5e5', 2)
    jug(0.30, 0.18, '#ff7a1a', t, 0); jug(0.72, 0.2, '#ff7a1a', t, 2)
    jug(0.28, 0.88, '#2fe0a0', t, 4); jug(0.7, 0.84, '#2fe0a0', t, 1)
    // pelota
    const k = (t / 1300) % 2, vv = k < 1 ? k : 2 - k; const [bx, by] = P(0.25 + 0.5 * vv, 0.15 + 0.7 * vv); const arco = Math.sin(vv * Math.PI) * 90
    g.fillStyle = '#d9ff3a'; g.beginPath(); g.arc(bx, by - arco, 7 + vv * 4, 0, 7); g.fill()
    // viñeta
    const vg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)'); g.fillStyle = vg; g.fillRect(0, 0, W, H)
  }
  const t0 = performance.now(); const tick = () => { dibujar(performance.now() - t0) }
  setInterval(tick, 33); tick()
  navigator.mediaDevices.getUserMedia = async (cons) => {
    if (cons && cons.video) {
      const s = c.captureStream(30)
      if (cons.audio) { try { const a = await orig({ audio: true }); a.getAudioTracks().forEach((t) => s.addTrack(t)) } catch {} }
      return s
    }
    return orig(cons)
  }
})()`

// Datos de demo para patrocinadores: un club propio (gestor = demo), seguido, y Pro simulado (localStorage; ejecutar con la app abierta).
export const SEMBRAR_CLUB_PRO = `(() => {
  const club = { id: 'club-e2e', nombre: 'Club Demo Pista', direccion: 'Calle Falsa 1', municipio: 'Madrid', lat: 40.42, lng: -3.7, pistas: 6, tipo: 'indoor', servicios: [], creadoPor: 'me', verificado: false }
  localStorage.setItem('palazo-clubes-demo-v1', JSON.stringify({ creados: [club], seguidos: { me: ['club-e2e'] }, propuestos: {}, patro: {} }))
  localStorage.setItem('palazo-plan-v1', JSON.stringify({ me: { info: { proHasta: new Date(Date.now() + 30 * 864e5).toISOString(), origen: 'regalo', pruebaUsada: true }, avisoPago: false } }))
})()`
// Logos FICTICIOS (Bar La Pista, Talleres Ruiz, Frutas Paqui) en dossier/assets/patro-demo/
export const LOGOS_DEMO = ['bar-la-pista.png', 'talleres-ruiz.png', 'frutas-paqui.png'].map((n) => fileURLToPath(new URL(`../../dossier/assets/patro-demo/${n}`, import.meta.url)))
// Con la sesión demo ya iniciada: club propio + Pro + los tres logos subidos al club (los usa el directo como patrocinadores).
export async function sembrarPatro(p, base) {
  await p.evaluate(SEMBRAR_CLUB_PRO); await p.reload(); await p.waitForTimeout(800)
  await p.goto(base + '#/clubes/club-e2e'); await p.waitForTimeout(1000)
  await p.locator('[data-testid=patro-archivo]').setInputFiles(LOGOS_DEMO); await p.waitForTimeout(2500)
}

export async function entrarDemo(p, base) {
  await p.goto(base + '#/entrar'); await p.waitForTimeout(600)
  await p.fill('#email', DEMO.email); await p.fill('#password', DEMO.password)
  await p.click('button[type=submit]'); await p.waitForTimeout(1500)
  await p.addStyleTag({ content: '.toasts{display:none!important}.cabecera{background:var(--bg)!important}' })
}

// v0.9.2: tarjeta de novedades al abrir tras actualizar (usuario con la versión anterior ya vista). Devuelve { ctx, p } con la tarjeta ya animada.
export async function tarjetaNovedades(browser, base, { viewport = { width: 390, height: 844 }, dsf = 2, vista = '0.9.1' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true })
  await ctx.addInitScript(SALTAR_INICIO)
  await sinAvisos(ctx)
  await ctx.addInitScript(`try { localStorage.setItem('palazo.version.vista', ${JSON.stringify(vista)}) } catch {}`)
  const p = await ctx.newPage()
  await p.goto(base + '#/')
  await p.locator('[data-testid=novedades]').waitFor({ timeout: 8000 })
  await p.waitForTimeout(1800) // la animación de entrada termina
  return { ctx, p }
}

// v0.9.1: registro, paso 2, con «Usar mi ubicación» (geolocalización emulada: Madrid centro) y la ciudad ya rellenada.
export async function registroUbicacion(browser, base, { viewport = { width: 390, height: 844 }, dsf = 2, geo = { latitude: 40.4168, longitude: -3.7038 } } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, geolocation: geo, permissions: ['geolocation'] })
  await ctx.addInitScript(SALTAR_INICIO)
  await sinAvisos(ctx)
  await ctx.addInitScript(saltarNovedades())
  const p = await ctx.newPage()
  await p.goto(base + '#/registro'); await p.waitForSelector('#nombre'); await p.waitForTimeout(800)
  await p.fill('#nombre', 'Lucía'); await p.fill('#apellidos', 'Marín'); await p.fill('#email', 'lucia@example.com')
  await p.fill('#password', 'Padel2026x'); await p.fill('#password2', 'Padel2026x'); await p.check('#terminos')
  await p.getByRole('button', { name: 'Continuar' }).click(); await p.waitForTimeout(500)
  for (let i = 0; i < 25 && !(await p.locator('#ciudad').count()); i++) {
    const op = p.getByRole('radio').first()
    if (await op.count()) await op.click().catch(() => {})
    await p.waitForTimeout(200)
  }
  await p.getByRole('button', { name: /Usar mi ubicación/ }).click()
  await p.getByText(/Ubicación detectada/).waitFor({ timeout: 8000 })
  await p.waitForTimeout(500)
  await p.getByText('Tu nivel inicial').first().evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -98) }); await p.waitForTimeout(300)
  return { ctx, p }
}

// v0.10.0: confirmación del resultado por el rival (datos demo). Devuelve las pantallas ya preparadas en { inicio, hoja, disputa } llamando a `guardar(nombre, página)`.
// - inicio: Inicio con la tarjeta «Pendientes de confirmar (2)» (mp1 y mp2 del seed demo)
// - hoja: hoja «No es correcto» con un motivo escrito
// - disputa: «Esperando confirmación» con un resultado propio en disputa (se inyecta en el estado local; los pendientes se quitan para que la tarjeta quede arriba)
export async function pantallasConfirmacion(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true })
  await ctx.addInitScript(SALTAR_INICIO)
  await sinAvisos(ctx)
  await ctx.addInitScript(saltarNovedades())
  const p = await ctx.newPage()
  await entrarDemo(p, base)
  await p.locator('text=Pendientes de confirmar (2)').waitFor({ timeout: 8000 })
  await p.waitForTimeout(500)
  await guardar('inicio', p)
  await p.locator('[data-partido=mp2]').getByRole('button', { name: 'No es correcto' }).click(); await p.waitForTimeout(400)
  await p.fill('#motivo-disputa', 'El segundo set lo ganamos nosotros por 6-4'); await p.waitForTimeout(300)
  await guardar('hoja', p)
  await p.getByRole('button', { name: 'Cancelar' }).click(); await p.waitForTimeout(300)
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('padel-v1'))
    const ahora = new Date().toISOString()
    s.matches = s.matches.filter((m) => m.id !== 'mp1' && m.id !== 'mp2')
    s.matches.push({ id: 'mx1', fecha: ahora, parejaA: ['me', 'p4'], parejaB: ['p7', 'p3'], sets: [[6, 4], [6, 3]], ganador: 'A', estado: 'finalizado', tipo: 'competitivo',
      club: s.matches[0]?.club, pista: 'Pista 3', confirmacion: 'disputado', registradoPor: 'me', versionResultado: 1, pendienteDesde: ahora,
      disputadoPor: 'p7', disputaMotivo: 'Perdimos 4-6 6-3 7-5, no 6-4 6-3' })
    localStorage.setItem('padel-v1', JSON.stringify(s))
  })
  await p.reload(); await p.waitForTimeout(900)
  await p.addStyleTag({ content: '.toasts{display:none!important}.cabecera{background:var(--bg)!important}' })
  await p.locator('.aviso-disputa').waitFor({ timeout: 8000 })
  await guardar('disputa', p)
  await ctx.close()
}

// v0.11.0: «Compartir historia». Con el partido demo más reciente (se le inyecta cambio de nivel y duración) y el primer torneo finalizado.
// `guardar(nombre, página)` recibe pantallas (resumen, hoja-partido, torneo, hoja-torneo) y `guardarDescarga(nombre, descarga)` los PNG 1080x1920 (partido, torneo).
export async function pantallasHistoria(browser, base, guardar, guardarDescarga, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, acceptDownloads: true })
  await ctx.addInitScript(SALTAR_INICIO)
  await sinAvisos(ctx)
  await ctx.addInitScript(saltarNovedades())
  const p = await ctx.newPage()
  await entrarDemo(p, base)
  const st = await p.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('padel-v1'))
    const mios = s.matches.filter((m) => m.estado === 'finalizado' && m.confirmacion === 'confirmado' && m.tipo !== 'amistoso' && (m.parejaA.includes('me') || m.parejaB.includes('me')))
    return { id: mios[0]?.id, torneos: s.torneos.filter((t) => t.estado === 'finalizado').map((t) => t.id) }
  })
  await p.evaluate((id) => {
    const s = JSON.parse(localStorage.getItem('padel-v1')); const m = s.matches.find((x) => x.id === id)
    m.cambioNivel = { me: 0.08 }; m.duracionMin = 74; localStorage.setItem('padel-v1', JSON.stringify(s))
  }, st.id)
  const hoja = async (pref, nombreDescarga) => {
    const btn = p.getByRole('button', { name: 'Compartir historia' })
    await btn.scrollIntoViewIfNeeded(); await p.waitForTimeout(300)
    await guardar(pref, p)
    await btn.click(); await p.waitForSelector('.imagen-historia'); await p.waitForTimeout(600)
    await guardar('hoja-' + pref, p)
    const dl = p.waitForEvent('download')
    await p.getByRole('button', { name: 'Descargar' }).click()
    await guardarDescarga(nombreDescarga, await dl)
  }
  await p.goto(base + '#/partido/' + st.id); await p.reload(); await p.waitForTimeout(1000)
  await hoja('partido', 'partido')
  for (const tid of st.torneos) {
    await p.goto(base + '#/torneos/' + tid); await p.waitForTimeout(800)
    if (await p.getByRole('button', { name: 'Compartir historia' }).count()) { await hoja('torneo', 'torneo'); break }
  }
  await ctx.close()
}

// En modo demo los avisos son simulados y la app lo dice; en las capturas se muestra el subtítulo de producción (AvisosMovil.tsx).
export const TEXTO_DEMO_AVISOS = 'Modo de prueba: se simulan en este dispositivo.'
export const TEXTO_PROD_AVISOS = 'Recibe un aviso aunque no tengas la app abierta.'
export async function textoProduccion(p) {
  await p.evaluate(([a, b]) => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.includes(a)) n.nodeValue = n.nodeValue.replace(a, b)
  }, [TEXTO_DEMO_AVISOS, TEXTO_PROD_AVISOS])
}

// v0.12.0: chat del partido abierto (o6) y del torneo (t2). guardar('partido'|'rapida'|'torneo', página). El otro jugador responde a los 3 s.
export async function pantallasChat(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true })
  await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
  await sinAvisos(ctx)
  const p = await ctx.newPage(); await entrarDemo(p, base)
  await p.goto(base + '#/chat/p/o6'); await p.locator('.chat-burbuja').first().waitFor({ timeout: 8000 }); await p.waitForTimeout(600)
  await guardar('partido', p)
  await p.getByRole('button', { name: '¡Allí estoy!' }).click(); await p.waitForTimeout(900)
  await guardar('rapida', p)
  await p.goto(base + '#/chat/t/t2'); await p.locator('.chat-burbuja').first().waitFor({ timeout: 8000 }); await p.waitForTimeout(600)
  await guardar('torneo', p)
  await ctx.close()
}

// v0.11.0: avisos en el móvil. guardar('inicio-invitacion'|'inicio-activado'|'perfil-on'|'perfil-ios', página). Notificaciones permitidas; el de iPhone sin instalar usa un user agent de iOS.
export async function pantallasAvisos(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const abrir = async (extra = {}) => {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true, ...extra })
    await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
    await sinAvisos(ctx)
    const p = await ctx.newPage(); await entrarDemo(p, base)
    return { ctx, p }
  }
  const perfil = async (p) => {
    await p.goto(base + '#/perfil'); await p.waitForTimeout(800)
    await textoProduccion(p)
    await p.locator('.avisos-movil').evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -66) }); await p.waitForTimeout(300)
  }
  const a = await abrir({ permissions: ['notifications'] })
  await a.p.locator('text=Pendientes de confirmar').waitFor({ timeout: 8000 })
  await guardar('inicio-invitacion', a.p)
  await a.p.getByRole('button', { name: 'Activar avisos' }).click(); await a.p.waitForTimeout(800)
  await textoProduccion(a.p)
  await guardar('inicio-activado', a.p)
  await perfil(a.p); await guardar('perfil-on', a.p)
  await a.ctx.close()
  const b = await abrir({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1' })
  await perfil(b.p); await guardar('perfil-ios', b.p)
  await b.ctx.close()
}

// v0.13.0: amigos y peñas. guardar(nombre, página) con: amigos, mi-qr, chat-directo, pena, pena-ranking, chat-pena (viewport, sin datos privados).
export async function pantallasSocial(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', serviceWorkers: 'block', hasTouch: true })
  await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
  await sinAvisos(ctx)
  await servirReal(ctx, base) // el enlace de Mi QR muestra la dirección de producción
  base = REAL
  const p = await ctx.newPage(); await entrarDemo(p, base)
  const ir = async (ruta) => { await p.goto(base + '#' + ruta); await p.waitForTimeout(700) }
  const alto = () => p.evaluate(() => window.scrollTo(0, 0))
  await ir('/amigos'); await p.locator('.lista .fila').first().waitFor({ timeout: 8000 }); await guardar('amigos', p)
  await p.getByRole('button', { name: 'Mi QR' }).click(); await p.locator('img.qr-directo').waitFor({ timeout: 8000 }); await p.waitForTimeout(600)
  await guardar('mi-qr', p)
  await p.getByRole('button', { name: 'Cerrar' }).click(); await p.waitForTimeout(200)
  await ir('/mensajes')
  await p.locator('a.fila[href*="/chat/d/"]').first().click(); await p.locator('.chat-burbuja').first().waitFor({ timeout: 8000 })
  await p.locator('#chat-texto').fill('¿Jugamos el jueves?'); await p.getByRole('button', { name: 'Enviar mensaje' }).click(); await p.waitForTimeout(3800)
  await guardar('chat-directo', p)
  await ir('/penas')
  await p.locator('a.fila', { hasText: 'Los del jueves' }).click(); await p.locator('.ranking-pena tbody tr').first().waitFor({ timeout: 8000 }); await p.waitForTimeout(500)
  await alto(); await guardar('pena', p)
  await p.getByRole('tab', { name: 'Total' }).click(); await p.waitForTimeout(400)
  await p.locator('.ranking-pena').evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90) }); await p.waitForTimeout(300)
  await guardar('pena-ranking', p)
  await alto()
  await p.getByRole('button', { name: /^Chat/ }).click(); await p.locator('#chat-texto').waitFor({ timeout: 8000 })
  await p.locator('#chat-texto').fill('Mañana a las 21:00 en pista 3'); await p.getByRole('button', { name: 'Enviar mensaje' }).click(); await p.waitForTimeout(3800)
  await guardar('chat-pena', p)
  await ctx.close()
}

// v0.14.0: retos y logros. guardar(nombre, página) con: logro-desbloqueado, historia-logro-hoja, form-reto, lista-retos, reto-recibido, reto-ganado, cara-a-cara, logros.
// guardarDescarga('historia-logro', descarga) recibe el PNG 1080x1920. Locale es-ES (el campo de fecha no muestra «mm/dd/yyyy») y sin avisos emergentes.
export async function pantallasRetos(browser, base, guardar, guardarDescarga, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  // Navegador propio con --lang=es-ES: el campo de fecha sale «dd/mm/aaaa», no «mm/dd/yyyy»
  const nav = await chromium.launch({ args: [...ARGS_NAVEGADOR, '--lang=es-ES'], env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es', LC_ALL: 'es_ES.UTF-8' } })
  const ctx = await nav.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', hasTouch: true, acceptDownloads: true })
  await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
  await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.toasts{display:none!important}.cabecera{background:var(--bg)!important}'; document.head.appendChild(s) }) })
  const p = await ctx.newPage(); p.setDefaultTimeout(10000)
  await p.goto(base + '#/entrar'); await p.waitForTimeout(600)
  await p.fill('#email', DEMO.email); await p.fill('#password', DEMO.password)
  await p.click('button[type=submit]'); await p.waitForTimeout(500)
  await p.getByText('¡Logro desbloqueado!', { exact: false }).first().waitFor({ timeout: 9000 })
  await p.waitForTimeout(1400)
  await guardar('logro-desbloqueado', p)
  await p.getByRole('button', { name: 'Compartir' }).first().click(); await p.waitForSelector('.imagen-historia'); await p.waitForTimeout(1200)
  await guardar('historia-logro-hoja', p)
  const dl = p.waitForEvent('download')
  await p.getByRole('button', { name: 'Descargar' }).click()
  await guardarDescarga('historia-logro', await dl)
  await p.locator('.hoja-fondo').getByRole('button', { name: /^(Cerrar|×|✕)/ }).first().click().catch(() => {}); await p.waitForTimeout(400)
  if (await p.locator('.hoja-fondo').count()) await p.mouse.click(5, 5)
  await p.waitForTimeout(300)
  for (let i = 0; i < 5; i++) {
    const sig = p.getByRole('button', { name: /^(Seguir|Siguiente|Genial|Cerrar|Vale)/ })
    if (await sig.count()) { await sig.first().click().catch(() => {}); await p.waitForTimeout(500) } else break
  }
  const ir = async (h) => { await p.goto(base + '#' + h); await p.waitForTimeout(800) }
  await ir('/jugador/p11')
  await p.getByRole('button', { name: /^Retar a/ }).first().click(); await p.waitForTimeout(500)
  await p.getByLabel('A convenir').first().uncheck()
  await p.fill('#reto-fecha', '2026-12-13T19:00')
  await p.fill('#reto-mensaje', '¿Os atrevéis a una revancha?')
  await p.waitForTimeout(300); await guardar('form-reto', p)
  await ir('/retos'); await guardar('lista-retos', p)
  await ir('/reto/reto-demo-1'); await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(300); await guardar('reto-recibido', p)
  await ir('/reto/reto-demo-4'); await guardar('reto-ganado', p)
  await ir('/jugador/p5')
  await p.evaluate(() => { const e = [...document.querySelectorAll('h2,h3')].find((x) => /Cara a cara/i.test(x.textContent)); e?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -80) }); await p.waitForTimeout(400)
  await guardar('cara-a-cara', p)
  await ir('/logros'); await guardar('logros', p)
  await ctx.close(); await nav.close()
}

// v0.15.0: Clubes. guardar(nombre, página) con: lista, mapa, club, club-ranking, proponer-duplicado, selector-club.
// Las teselas de OpenStreetMap se interceptan (context.route) y se sirve una tesela oscura generada con canvas (fondo #0d110d y cuadrícula sutil de calles),
// así el mapa no sale gris ni muestra «No se pudo cargar el mapa». Geolocalización fija en Madrid; Nominatim simulado; locale es-ES.
export async function pantallasClubes(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const nav = await chromium.launch({ args: [...ARGS_NAVEGADOR, '--lang=es-ES'], env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es', LC_ALL: 'es_ES.UTF-8' } })
  const ctx = await nav.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', hasTouch: true,
    geolocation: { latitude: 40.46, longitude: -3.68 }, permissions: ['geolocation'] })
  await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
  await sinAvisos(ctx)
  await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.toasts{display:none!important}'; document.head.appendChild(s) }) })
  const p = await ctx.newPage(); p.setDefaultTimeout(10000)
  const b64 = await p.evaluate(() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')
    g.fillStyle = '#0d110d'; g.fillRect(0, 0, 256, 256)
    g.strokeStyle = '#1e261e'; g.lineWidth = 3; for (const v of [40, 128, 210]) { g.beginPath(); g.moveTo(0, v); g.lineTo(256, v + (v % 3) * 6); g.stroke(); g.beginPath(); g.moveTo(v + 14, 0); g.lineTo(v - 10, 256); g.stroke() }
    g.strokeStyle = '#161d16'; g.lineWidth = 1.5; for (const v of [20, 84, 170, 235]) { g.beginPath(); g.moveTo(0, v); g.lineTo(256, v); g.stroke(); g.beginPath(); g.moveTo(v, 0); g.lineTo(v, 256); g.stroke() }
    return c.toDataURL('image/png').split(',')[1]
  })
  const tesela = Buffer.from(b64, 'base64')
  await ctx.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: tesela }))
  await ctx.route('**/nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ lat: '40.5', lon: '-3.6', display_name: 'Calle de Prueba 5, Alcobendas, Madrid, España', address: { road: 'Calle de Prueba', house_number: '5', town: 'Alcobendas' } }]) }))
  const cerrar = async () => { for (let i = 0; i < 8; i++) { const b = p.locator('[data-testid=celebracion-logro] button'); if (await b.count()) { await b.last().click({ force: true }).catch(() => {}); await p.waitForTimeout(400) } else break } }
  const ir = async (h) => { await p.goto(base + '#' + h); await p.waitForTimeout(700); await cerrar() }
  await ir('/entrar')
  await p.fill('#email', DEMO.email); await p.fill('#password', DEMO.password)
  await p.click('button[type=submit]'); await p.waitForTimeout(900)
  for (let i = 0; i < 6; i++) {
    const b = p.getByRole('button', { name: /^(Siguiente|Seguir|Genial|Vale|Ahora no|Más tarde)$/ })
    if (await b.count()) { await b.first().click().catch(() => {}); await p.waitForTimeout(350) } else break
  }
  await p.keyboard.press('Escape')
  await ir('/clubes'); await p.waitForTimeout(1500); await cerrar(); await p.waitForTimeout(400)
  await guardar('lista', p)
  await p.getByRole('tab', { name: 'Mapa' }).click(); await p.waitForTimeout(2500)
  if (await p.locator('.mapa-aviso').count()) throw new Error('El mapa muestra el aviso de teselas')
  await p.mouse.move(200, 400); await p.mouse.wheel(0, 640); await p.waitForTimeout(700)
  await guardar('mapa', p)
  await ir('/clubes/club-1'); await p.waitForTimeout(900)
  await guardar('club', p)
  await p.evaluate(() => { const e = [...document.querySelectorAll('h2,h3')].find((x) => /Ranking del club/i.test(x.textContent)); e?.scrollIntoView({ block: 'start' }); window.scrollBy(0, -100) }); await p.waitForTimeout(500)
  await guardar('club-ranking', p)
  await ir('/clubes/nuevo')
  await p.fill('input[maxlength="80"]', 'Chamartin Padel')
  await p.getByRole('button', { name: 'Usar mi ubicación' }).click(); await p.waitForTimeout(1500)
  await p.getByText('¿Es alguno de estos clubes?').waitFor()
  await p.getByText('¿Es alguno de estos clubes?').scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -90)); await p.waitForTimeout(400)
  await guardar('proponer-duplicado', p)
  await ir('/jugar'); await p.getByRole('tab', { name: 'Partidos abiertos' }).click(); await p.waitForTimeout(300)
  await p.getByRole('button', { name: '+ Crear partido abierto' }).click(); await p.waitForTimeout(500)
  if (await p.getByRole('button', { name: 'Cambiar' }).count()) await p.getByRole('button', { name: 'Cambiar' }).click()
  await p.fill('input[aria-label="Buscar club"]', 'madrid'); await p.waitForTimeout(400)
  await guardar('selector-club', p)
  await ctx.close(); await nav.close()
}

// v0.16.0: tutoriales y guía de uso. guardar(nombre, página) con: oferta, bienvenida, novedades, guia, guia-paso.
// Tema oscuro (como el resto del dossier), locale es-ES, modo demo. Se juega con localStorage como el e2e de la app:
// usuario nuevo = sin `palazo.version.vista` ni datos de tutorial; quien actualiza = versión vista 0.15.0 y sin claves `palazo.tutorial*`.
export async function pantallasTutorial(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const nav = await chromium.launch({ args: [...ARGS_NAVEGADOR, '--lang=es-ES'], env: { ...process.env, LANG: 'es_ES.UTF-8', LANGUAGE: 'es_ES:es', LC_ALL: 'es_ES.UTF-8' } })
  const ctx = await nav.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', hasTouch: true, isMobile: true })
  await ctx.addInitScript(SALTAR_INICIO)
  // Aquí NO se usa sinAvisos: la app no muestra el tutorial mientras hay una celebración pendiente, así que se cierra con cerrar().
  await ctx.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '.toasts{display:none!important}'; document.head.appendChild(s) }) })
  const p = await ctx.newPage(); p.setDefaultTimeout(10000)
  const cerrar = async () => { for (let i = 0; i < 8; i++) { const b = p.locator('[data-testid=celebracion-logro] button'); if (await b.count()) { await b.last().click({ force: true }).catch(() => {}); await p.waitForTimeout(400) } else break } }
  await p.goto(base + '#/entrar'); await p.waitForTimeout(700)
  await p.fill('#email', DEMO.email); await p.fill('#password', DEMO.password)
  await p.click('button[type=submit]')
  await p.waitForSelector('[data-testid=tutorial-oferta]', { timeout: 10000 }); await p.waitForTimeout(900)
  await guardar('oferta', p)
  await p.getByRole('button', { name: 'Empezar', exact: true }).click()
  // Bienvenida: se avanza hasta el paso de «Jugar» (cerca de ti), ya sobre la pestaña real.
  for (let i = 0; i < 10; i++) {
    await p.waitForSelector('[data-testid=tutorial]'); await p.waitForTimeout(900); await cerrar()
    if ((await p.locator('[data-testid=tutorial]').getAttribute('data-paso')) === 'jugar.cerca') break
    await p.locator('[data-testid=tutorial-tarjeta] button.btn:not(.sec)').click({ force: true }); await p.waitForTimeout(500)
  }
  await p.waitForTimeout(1000); await cerrar()
  await guardar('bienvenida', p)
  await p.getByRole('button', { name: 'Saltar' }).click(); await p.waitForSelector('[data-testid=tutorial]', { state: 'detached' })
  // Quien actualiza desde la 0.15.0
  await p.evaluate(() => { localStorage.setItem('palazo.version.vista', '0.15.0'); Object.keys(localStorage).filter((k) => k.startsWith('palazo.tutorial')).forEach((k) => localStorage.removeItem(k)) })
  await p.goto(base + '#/'); await p.reload()
  await p.waitForSelector('[data-testid=novedades]', { timeout: 10000 }); await p.waitForTimeout(1800)
  await guardar('novedades', p)
  await p.getByRole('button', { name: 'Ver cómo funciona' }).click()
  await p.waitForSelector('[data-testid=tutorial]:not([data-modo=buscando])'); await p.waitForTimeout(800)
  await p.keyboard.press('Escape'); await p.waitForSelector('[data-testid=tutorial]', { state: 'detached' }).catch(() => {})
  await cerrar()
  // Guía de uso y un paso de la guía de Clubes
  await p.goto(base + '#/guia'); await p.waitForSelector('[data-tour=guia-inicio]'); await p.waitForTimeout(800); await cerrar()
  await guardar('guia', p)
  await p.getByRole('button', { name: /^(Ver|Repetir): Clubes$/ }).click()
  await p.waitForSelector('[data-testid=tutorial]:not([data-modo=buscando])'); await p.waitForTimeout(1200); await cerrar()
  await guardar('guia-paso', p)
  await ctx.close(); await nav.close()
}

// v0.24.0: apartado Coach en modo demo. «Soy coach» → «Cargar coach de ejemplo» (panel con alumnos, grupos y agenda) y vista «Como alumno» (Mi coach).
// guardar('panel' | 'mi-coach', página)
export async function pantallasCoach(browser, base, guardar, { viewport = { width: 390, height: 844 }, dsf = 2 } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: dsf, colorScheme: 'dark', locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', hasTouch: true })
  await ctx.addInitScript(SALTAR_INICIO); await ctx.addInitScript(saltarNovedades())
  await sinAvisos(ctx)
  const p = await ctx.newPage(); p.setDefaultTimeout(10000)
  await p.goto(base + '#/entrar'); await p.waitForTimeout(600)
  await p.fill('#email', DEMO.email); await p.fill('#password', DEMO.password)
  await p.click('button[type=submit]'); await p.waitForTimeout(1500)
  await p.goto(base + '#/coach'); await p.waitForTimeout(700)
  await p.fill('textarea', 'Coach de iniciación y perfeccionamiento. Clases individuales y grupales.')
  await p.fill('input[placeholder="Ciudad o barrio"]', 'Madrid')
  await p.getByRole('button', { name: /Activar/ }).click(); await p.waitForTimeout(700)
  await p.getByRole('button', { name: 'Cargar coach de ejemplo' }).click(); await p.waitForTimeout(900)
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300)
  await guardar('panel', p)
  await p.getByRole('button', { name: 'Como alumno' }).click(); await p.waitForTimeout(800)
  const voy = p.getByRole('button', { name: 'Voy', exact: true }).first()
  await voy.scrollIntoViewIfNeeded(); await voy.click(); await p.waitForTimeout(400)
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300)
  await guardar('mi-coach', p)
  await ctx.close()
}
