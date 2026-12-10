/**
 * Historia de Instagram (1080x1920): imagen vertical con el resultado de un partido o los campeones de un torneo.
 * La lógica pura (textos, sets, victoria/derrota, nombres) va aparte del dibujo en canvas para poder testearla.
 */
import { APP_NAME, BRAND, FIRMA } from '../brand'
import type { Lado, Match, Player, SetScore } from '../data/types'
import { estadoDe } from './confirmacion'
import logoUrl from '../../portfolio/logo/palazo-logo.svg'
import type { NivelLogro } from '../data/logros'
import { colorNivel, svgMedalla } from './medallas'

export const HISTORIA_ANCHO = 1080
export const HISTORIA_ALTO = 1920
/** Zona segura de las stories: sin texto importante en estos px de arriba y abajo. */
export const ZONA_SEGURA = 250
export const URL_CORTA = 'javi0513.github.io/Padel'
export const NOMBRE_ARCHIVO = 'palazo-resultado.png'
export const NOMBRE_ARCHIVO_LOGRO = 'palazo-logro.png'

export type Veredicto = 'victoria' | 'derrota' | 'neutro'

export interface DatosHistoriaPartido {
  tipo: 'partido'
  fecha: string
  club?: string
  parejaA: [string, string]
  parejaB: [string, string]
  sets: SetScore[]
  ganador: Lado | null
  veredicto: Veredicto
  /** Cambio de nivel del que comparte («Nivel 4,30 → 4,38»), o aviso de pendiente. */
  nivel: { texto: string; tendencia: 'sube' | 'baja' | 'igual' | 'pendiente' } | null
  extras: string[]
}

export interface DatosHistoriaTorneo {
  tipo: 'torneo'
  nombre: string
  fecha: string
  club?: string
  formato: string
  campeones: string[]
}

export interface DatosHistoriaLogro {
  tipo: 'logro'
  nombre: string
  descripcion: string
  glifo: string
  nivel: NivelLogro
  /** «Bronce», «Plata», «Oro» o «Logro» */
  nivelTexto: string
  jugador: string
}

export type DatosHistoria = DatosHistoriaPartido | DatosHistoriaTorneo | DatosHistoriaLogro

/* ------------------------------ Lógica pura ------------------------------ */

/** Recorta un nombre largo con «…» sin pasar de `max` caracteres. */
export function recortarNombre(nombre: string, max = 14): string {
  const n = nombre.trim().replace(/\s+/g, ' ')
  return n.length <= max ? n : `${n.slice(0, Math.max(1, max - 1)).trimEnd()}…`
}

/** «Alex Ruiz Pérez» → «Alex R.»; un solo nombre se queda igual. */
export function nombreHistoria(nombreCompleto: string, max = 14): string {
  const [n, a] = nombreCompleto.trim().split(/\s+/)
  if (!n) return '—'
  return recortarNombre(a ? `${n} ${a[0].toUpperCase()}.` : n, max)
}

export const ladoDe = (m: Pick<Match, 'parejaA' | 'parejaB'>, id: string): Lado | null =>
  m.parejaA.includes(id) ? 'A' : m.parejaB.includes(id) ? 'B' : null

/** Victoria/derrota según quién comparte; neutro si no juega o no hay ganador. */
export function veredictoPara(ganador: Lado | null, miLado: Lado | null): Veredicto {
  if (!ganador || !miLado) return 'neutro'
  return ganador === miLado ? 'victoria' : 'derrota'
}

/** Sets en columnas: «6-4 6-3» desde el lado indicado. */
export const textoSetsHistoria = (sets: SetScore[], lado: Lado = 'A') =>
  sets.map(([a, b]) => (lado === 'A' ? `${a}-${b}` : `${b}-${a}`)).join(' ')

/** Quién gana cada set: 'A', 'B' o null si empatan (dato sin sentido). */
export const ganadorDeSet = ([a, b]: SetScore): Lado | null => (a > b ? 'A' : b > a ? 'B' : null)

const coma = (n: number) => n.toFixed(2).replace('.', ',')

/** «Nivel 4,30 → 4,38» (la cifra actual ya incluye el cambio), o «Pendiente de confirmar». */
export function textoNivel(nivelActual: number | undefined, cambio: number | undefined, estado: ReturnType<typeof estadoDe>): DatosHistoriaPartido['nivel'] {
  if (estado === 'pendiente' || estado === 'disputado') return { texto: 'Pendiente de confirmar', tendencia: 'pendiente' }
  if (estado !== 'confirmado' || nivelActual === undefined || cambio === undefined) return null
  const antes = nivelActual - cambio
  const tendencia = cambio > 0.004 ? 'sube' : cambio < -0.004 ? 'baja' : 'igual'
  return { texto: `Nivel ${coma(antes)} → ${coma(nivelActual)}`, tendencia }
}

export function etiquetaTipoPartido(m: Pick<Match, 'tipo' | 'competitionId'>): string {
  if (m.competitionId) return 'Torneo'
  return m.tipo === 'amistoso' ? 'Amistoso' : 'Competitivo'
}

/** Construye los datos de la historia de un partido terminado, vistos por `yoId`. */
export function datosHistoriaPartido(m: Match, players: Player[], yoId: string, fechaTexto: string): DatosHistoriaPartido {
  const get = (id: string) => players.find((p) => p.id === id)
  const nom = (id: string) => nombreHistoria(get(id)?.nombre ?? '')
  const miLado = ladoDe(m, yoId)
  const yo = get(yoId)
  const extras = [etiquetaTipoPartido(m)]
  if (m.duracionMin) extras.push(`${m.duracionMin} min`)
  return {
    tipo: 'partido',
    fecha: fechaTexto,
    club: m.club,
    parejaA: [nom(m.parejaA[0]), nom(m.parejaA[1])],
    parejaB: [nom(m.parejaB[0]), nom(m.parejaB[1])],
    sets: m.sets,
    ganador: m.ganador,
    veredicto: veredictoPara(m.ganador, miLado),
    nivel: miLado && m.tipo !== 'amistoso' ? textoNivel(yo?.nivel, m.cambioNivel?.[yoId], estadoDe(m)) : null,
    extras,
  }
}

/** Título de la historia según el veredicto. */
export const TITULO_VEREDICTO: Record<Veredicto, string> = { victoria: 'VICTORIA', derrota: 'DERROTA', neutro: 'RESULTADO FINAL' }

/* ------------------------------ Canvas ------------------------------ */

const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif'
const BODY = 'Inter, system-ui, sans-serif'
const GRIS = '#9BA39B'
const ROJO = '#FF4D5E'

function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => res(null)
    img.src = src
  })
}

/** Trofeo de la app (mismo dibujo que TrofeoPadel.tsx) como SVG suelto para pintarlo en el canvas. */
function svgTrofeo(): string {
  let agujeros = ''
  for (let y = -10; y <= 10; y += 6.5) for (let x = -8; x <= 8; x += 6.5) if ((x / 11) ** 2 + (y / 15) ** 2 < 1) agujeros += `<circle cx="${x}" cy="${y}" r="1.5" fill="#6FB400"/>`
  const b = '#3B7500'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="480" height="600"><defs><linearGradient id="l" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D4FF5A"/><stop offset="0.55" stop-color="#A6F800"/><stop offset="1" stop-color="#6FB400"/></linearGradient></defs>
<path d="M31 28 C6 26 6 62 36 70" fill="none" stroke="url(#l)" stroke-width="7" stroke-linecap="round"/><path d="M89 28 C114 26 114 62 84 70" fill="none" stroke="url(#l)" stroke-width="7" stroke-linecap="round"/>
<path d="M28 16 H92 V50 C92 80 78 94 60 98 C42 94 28 80 28 50 Z" fill="url(#l)" stroke="${b}" stroke-width="2" stroke-linejoin="round"/><path d="M28 16 H92" stroke="${b}" stroke-width="4" stroke-linecap="round"/>
<path d="M52 98 H68 L72 120 H48 Z" fill="url(#l)" stroke="${b}" stroke-width="2" stroke-linejoin="round"/><rect x="34" y="120" width="52" height="9" rx="3" fill="#fff" stroke="${b}" stroke-width="2"/><rect x="26" y="129" width="68" height="13" rx="4" fill="url(#l)" stroke="${b}" stroke-width="2"/>
<g transform="translate(57 46) rotate(-22)"><rect x="-3.2" y="14" width="6.4" height="22" rx="3" fill="#fff" stroke="${b}" stroke-width="1.2"/><ellipse cx="0" cy="0" rx="13" ry="17" fill="#fff" stroke="${b}" stroke-width="1.6"/>${agujeros}</g>
<circle cx="80" cy="74" r="9" fill="#fff" stroke="${b}" stroke-width="1.6"/><path d="M72.5 70 C77 74 77 78 73 81 M87 68 C83 72 84 77 88 80" fill="none" stroke="#6FB400" stroke-width="1.6" stroke-linecap="round"/></svg>`
}

function ajustar(ctx: CanvasRenderingContext2D, texto: string, fuente: (px: number) => string, px: number, max: number, min = 24) {
  let t = px
  ctx.font = fuente(t)
  while (ctx.measureText(texto).width > max && t > min) {
    t -= 2
    ctx.font = fuente(t)
  }
}

/** Partir un texto largo en líneas que quepan en `max` px. */
function lineas(ctx: CanvasRenderingContext2D, texto: string, max: number): string[] {
  const out: string[] = []
  let actual = ''
  for (const w of texto.split(' ')) {
    const prueba = actual ? `${actual} ${w}` : w
    if (actual && ctx.measureText(prueba).width > max) {
      out.push(actual)
      actual = w
    } else actual = prueba
  }
  if (actual) out.push(actual)
  return out
}

function fondo(ctx: CanvasRenderingContext2D) {
  const W = HISTORIA_ANCHO
  const H = HISTORIA_ALTO
  ctx.fillStyle = BRAND.bg
  ctx.fillRect(0, 0, W, H)
  for (const [x, y, r, a] of [[W * 0.9, 330, 900, 0.3], [90, H - 330, 800, 0.18]] as const) {
    const g = ctx.createRadialGradient(x, y, 20, x, y, r)
    g.addColorStop(0, `rgba(166,248,0,${a})`)
    g.addColorStop(1, 'rgba(166,248,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }
  // Líneas de pista
  ctx.strokeStyle = 'rgba(166,248,0,0.09)'
  ctx.lineWidth = 3
  ctx.strokeRect(50, 50, W - 100, H - 100)
  for (const x of [50 + 245, W / 2, W - 50 - 245]) {
    ctx.beginPath()
    ctx.moveTo(x, 50)
    ctx.lineTo(x, H - 50)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(50, H / 2)
  ctx.lineTo(W - 50, H / 2)
  ctx.stroke()
}

function pastilla(ctx: CanvasRenderingContext2D, texto: string, cx: number, y: number, color: string, relleno = false) {
  ctx.font = `600 38px ${BODY}`
  const w = ctx.measureText(texto).width + 70
  ctx.beginPath()
  ctx.roundRect(cx - w / 2, y, w, 76, 38)
  ctx.fillStyle = relleno ? color : 'rgba(255,255,255,0.06)'
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = color
  ctx.stroke()
  ctx.fillStyle = relleno ? BRAND.bg : '#EEF2EE'
  ctx.textAlign = 'center'
  ctx.fillText(texto, cx, y + 52)
  ctx.textAlign = 'left'
}

function cabecera(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, sub: string): number {
  const W = HISTORIA_ANCHO
  let y = ZONA_SEGURA + 10
  if (logo) {
    const w = 440
    const h = (w * 180) / 693
    ctx.drawImage(logo, (W - w) / 2, y, w, h)
    y += h
  }
  ctx.fillStyle = GRIS
  ctx.textAlign = 'center'
  ajustar(ctx, sub, (px) => `500 ${px}px ${BODY}`, 34, W - 160)
  ctx.fillText(sub, W / 2, y + 52)
  ctx.textAlign = 'left'
  return y + 52
}

function pie(ctx: CanvasRenderingContext2D, autor: HTMLImageElement | null) {
  const W = HISTORIA_ANCHO
  const yBase = HISTORIA_ALTO - ZONA_SEGURA // 1670
  ctx.textAlign = 'center'
  ctx.fillStyle = BRAND.neon
  ctx.fillRect(W / 2 - 60, yBase - 185, 120, 6)
  ctx.fillStyle = '#FFFFFF'
  ctx.font = `italic 800 84px ${DISPLAY}`
  ctx.fillText(`JUEGA EN ${APP_NAME.toUpperCase()}`, W / 2, yBase - 95)
  ctx.fillStyle = BRAND.neon
  ctx.font = `600 38px ${BODY}`
  ctx.fillText(URL_CORTA, W / 2, yBase - 48)
  ctx.fillStyle = GRIS
  ctx.font = `600 32px ${BODY}`
  const t = FIRMA
  const w = ctx.measureText(t).width
  const icono = autor ? 36 : 0
  const x0 = W / 2 - (w + (autor ? icono + 14 : 0)) / 2
  if (autor) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x0, yBase - 34, icono, icono, 10)
    ctx.clip()
    ctx.drawImage(autor, x0, yBase - 34, icono, icono)
    ctx.restore()
  }
  ctx.textAlign = 'left'
  ctx.fillText(t, x0 + (autor ? icono + 14 : 0), yBase - 5)
}

function dibujarPartido(ctx: CanvasRenderingContext2D, d: DatosHistoriaPartido, logo: HTMLImageElement | null, autor: HTMLImageElement | null) {
  const W = HISTORIA_ANCHO
  fondo(ctx)
  const sub = [d.fecha, d.club].filter(Boolean).join(' · ')
  const yCab = cabecera(ctx, logo, sub)

  // Veredicto
  const color = d.veredicto === 'derrota' ? ROJO : BRAND.neon
  ctx.textAlign = 'center'
  ctx.fillStyle = d.veredicto === 'neutro' ? '#EEF2EE' : color
  ctx.font = `italic 800 ${d.veredicto === 'neutro' ? 110 : 150}px ${DISPLAY}`
  ctx.letterSpacing = '6px'
  if (d.veredicto !== 'derrota') {
    ctx.shadowColor = 'rgba(166,248,0,0.55)'
    ctx.shadowBlur = d.veredicto === 'victoria' ? 36 : 0
  }
  ctx.fillText(TITULO_VEREDICTO[d.veredicto], W / 2, yCab + 160)
  ctx.shadowBlur = 0
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'left'

  // Marcador
  const yTabla = yCab + 250
  const nSets = Math.max(1, d.sets.length)
  const colW = nSets > 2 ? 120 : 140
  const xSets = W - 100 - nSets * colW
  const filaH = 220
  ctx.fillStyle = GRIS
  ctx.font = `italic 700 34px ${DISPLAY}`
  ctx.letterSpacing = '4px'
  ctx.textAlign = 'center'
  d.sets.forEach((_, i) => ctx.fillText(`SET ${i + 1}`, xSets + i * colW + colW / 2, yTabla - 16))
  ctx.letterSpacing = '0px'
  ctx.textAlign = 'left'
  const filas: { lado: Lado; nombres: [string, string]; y: number }[] = [
    { lado: 'A', nombres: d.parejaA, y: yTabla },
    { lado: 'B', nombres: d.parejaB, y: yTabla + filaH + 28 },
  ]
  for (const f of filas) {
    const gana = d.ganador === f.lado
    ctx.fillStyle = gana ? 'rgba(166,248,0,0.11)' : 'rgba(255,255,255,0.045)'
    ctx.beginPath()
    ctx.roundRect(60, f.y, W - 120, filaH, 32)
    ctx.fill()
    ctx.strokeStyle = gana ? BRAND.neon : 'rgba(255,255,255,0.13)'
    ctx.lineWidth = gana ? 4 : 2
    ctx.stroke()
    if (gana) {
      ctx.fillStyle = BRAND.neon
      ctx.beginPath()
      ctx.roundRect(60, f.y, 18, filaH, [32, 0, 0, 32])
      ctx.fill()
    }
    ctx.fillStyle = gana ? '#FFFFFF' : '#C9CFC9'
    f.nombres.forEach((n, i) => {
      ajustar(ctx, n.toUpperCase(), (px) => `italic 800 ${px}px ${DISPLAY}`, 80, xSets - 130 - 20)
      ctx.fillText(n.toUpperCase(), 108, f.y + 92 + i * 84)
    })
    d.sets.forEach((s, i) => {
      const mio = f.lado === 'A' ? s[0] : s[1]
      const otro = f.lado === 'A' ? s[1] : s[0]
      ctx.font = `italic 800 150px ${DISPLAY}`
      ctx.textAlign = 'center'
      ctx.fillStyle = mio > otro ? BRAND.neon : '#7C837C'
      ctx.fillText(String(mio), xSets + i * colW + colW / 2, f.y + 160)
      ctx.textAlign = 'left'
    })
  }

  // Nivel
  let y = yTabla + filaH * 2 + 28 + 40
  if (d.nivel) {
    const t = d.nivel.tendencia
    const flecha = t === 'sube' ? ' ▲' : t === 'baja' ? ' ▼' : ''
    const c = t === 'baja' ? ROJO : t === 'pendiente' ? '#FFC83D' : BRAND.neon
    ctx.font = `italic 800 60px ${DISPLAY}`
    ajustar(ctx, d.nivel.texto.toUpperCase() + flecha, (px) => `italic 800 ${px}px ${DISPLAY}`, 62, W - 220)
    const texto = d.nivel.texto.toUpperCase() + flecha
    const w = ctx.measureText(texto).width + 80
    ctx.beginPath()
    ctx.roundRect((W - w) / 2, y, w, 90, 45)
    ctx.fillStyle = 'rgba(255,255,255,0.05)'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = c
    ctx.stroke()
    ctx.fillStyle = c
    ctx.textAlign = 'center'
    ctx.fillText(texto, W / 2, y + 63)
    ctx.textAlign = 'left'
    y += 120
  }

  // Extras en pastillas
  if (d.extras.length) {
    ctx.font = `600 38px ${BODY}`
    const anchos = d.extras.map((e) => ctx.measureText(e).width + 70)
    const total = anchos.reduce((a, b) => a + b, 0) + (d.extras.length - 1) * 18
    let x = (W - total) / 2
    d.extras.forEach((e, i) => {
      pastilla(ctx, e, x + anchos[i] / 2, y, 'rgba(166,248,0,0.5)')
      x += anchos[i] + 18
    })
  }
  pie(ctx, autor)
}

function dibujarTorneo(ctx: CanvasRenderingContext2D, d: DatosHistoriaTorneo, logo: HTMLImageElement | null, trofeo: HTMLImageElement | null, autor: HTMLImageElement | null) {
  const W = HISTORIA_ANCHO
  fondo(ctx)
  const sub = [d.fecha, d.club].filter(Boolean).join(' · ')
  const yCab = cabecera(ctx, logo, sub)

  ctx.textAlign = 'center'
  ctx.fillStyle = BRAND.neon
  ctx.font = `italic 800 130px ${DISPLAY}`
  ctx.letterSpacing = '6px'
  ctx.shadowColor = 'rgba(166,248,0,0.55)'
  ctx.shadowBlur = 36
  ctx.fillText(d.campeones.length > 1 ? 'CAMPEONES' : 'CAMPEÓN', W / 2, yCab + 140)
  ctx.shadowBlur = 0
  ctx.letterSpacing = '0px'

  if (trofeo) ctx.drawImage(trofeo, (W - 320) / 2, yCab + 180, 320, 400)

  // Nombres de los campeones
  let y = yCab + 670
  ctx.fillStyle = '#FFFFFF'
  for (const n of d.campeones) {
    ajustar(ctx, n.toUpperCase(), (px) => `italic 800 ${px}px ${DISPLAY}`, 100, W - 160, 40)
    ctx.fillText(n.toUpperCase(), W / 2, y)
    y += 100
  }

  // Nombre del torneo
  y += 10
  ctx.fillStyle = BRAND.neon
  ctx.font = `italic 700 56px ${DISPLAY}`
  const ls = lineas(ctx, d.nombre.toUpperCase(), W - 200).slice(0, 2)
  for (const l of ls) {
    ctx.fillText(l, W / 2, y)
    y += 62
  }
  ctx.textAlign = 'left'
  y -= 20
  pastilla(ctx, d.formato, W / 2, y, 'rgba(166,248,0,0.5)')
  pie(ctx, autor)
}

function dibujarLogro(ctx: CanvasRenderingContext2D, d: DatosHistoriaLogro, logo: HTMLImageElement | null, medalla: HTMLImageElement | null, autor: HTMLImageElement | null) {
  const W = HISTORIA_ANCHO
  fondo(ctx)
  const yCab = cabecera(ctx, logo, 'Logro desbloqueado')
  const color = colorNivel(d.nivel)

  // Halo y medalla grande
  const cy = yCab + 330
  const g = ctx.createRadialGradient(W / 2, cy, 40, W / 2, cy, 420)
  g.addColorStop(0, 'rgba(166,248,0,0.28)')
  g.addColorStop(1, 'rgba(166,248,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, cy - 430, W, 860)
  if (medalla) ctx.drawImage(medalla, (W - 540) / 2, cy - 270, 540, 540)

  // Nombre y descripción
  ctx.textAlign = 'center'
  let y = cy + 380
  ctx.fillStyle = '#FFFFFF'
  ajustar(ctx, d.nombre.toUpperCase(), (px) => `italic 800 ${px}px ${DISPLAY}`, 130, W - 160, 56)
  ctx.fillText(d.nombre.toUpperCase(), W / 2, y)
  y += 70
  ctx.fillStyle = '#C9CFC9'
  ctx.font = `500 42px ${BODY}`
  for (const l of lineas(ctx, d.descripcion, W - 220).slice(0, 3)) {
    ctx.fillText(l, W / 2, y)
    y += 56
  }
  ctx.textAlign = 'left'
  pastilla(ctx, d.nivelTexto.toUpperCase(), W / 2, y + 10, color, true)
  ctx.textAlign = 'center'
  ctx.fillStyle = GRIS
  ctx.font = `600 38px ${BODY}`
  ctx.fillText(d.jugador, W / 2, y + 130)
  ctx.textAlign = 'left'
  pie(ctx, autor)
}

/** Dibuja la historia 1080x1920 y devuelve el PNG. Espera a las fuentes y a las imágenes. */
export async function generarHistoria(d: DatosHistoria): Promise<Blob> {
  await Promise.all([
    document.fonts.load('italic 800 80px "Barlow Condensed"'),
    document.fonts.load('italic 700 80px "Barlow Condensed"'),
    document.fonts.load('600 30px Inter'),
    document.fonts.load('500 30px Inter'),
  ]).catch(() => undefined)
  await document.fonts.ready
  const autorSrc = new URL(`${import.meta.env.BASE_URL}brand/javiai-256.webp`, document.baseURI).href
  const trofeoSrc = d.tipo === 'torneo' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgTrofeo())}` : ''
  const medallaSrc = d.tipo === 'logro' ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMedalla(d.glifo, d.nivel, false, 720))}` : ''
  const [logo, autor, trofeo, medalla] = await Promise.all([cargarImagen(logoUrl), cargarImagen(autorSrc), trofeoSrc ? cargarImagen(trofeoSrc) : Promise.resolve(null), medallaSrc ? cargarImagen(medallaSrc) : Promise.resolve(null)])

  const c = document.createElement('canvas')
  c.width = HISTORIA_ANCHO
  c.height = HISTORIA_ALTO
  const ctx = c.getContext('2d')!
  ctx.textBaseline = 'alphabetic'
  if (d.tipo === 'partido') dibujarPartido(ctx, d, logo, autor)
  else if (d.tipo === 'logro') dibujarLogro(ctx, d, logo, medalla, autor)
  else dibujarTorneo(ctx, d, logo, trofeo, autor)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo generar la imagen'))), 'image/png'))
}

/* ------------------------------ Compartir ------------------------------ */

export interface EntornoCompartir {
  navegador?: { canShare?: (d: ShareData) => boolean; share?: (d: ShareData) => Promise<void> }
  descargar?: (blob: Blob, nombre: string) => void
}

export const descargarPng = (blob: Blob, nombre = NOMBRE_ARCHIVO) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Menú de compartir con el PNG si el navegador lo permite; si no, descarga. El AbortError (cancelar) no es un fallo. */
export async function compartirHistoria(blob: Blob, title: string, text: string, env: EntornoCompartir = {}): Promise<'compartido' | 'descargado' | 'cancelado'> {
  const nav = env.navegador ?? (typeof navigator !== 'undefined' ? navigator : undefined)
  const descargar = env.descargar ?? descargarPng
  const archivo = new File([blob], NOMBRE_ARCHIVO, { type: 'image/png' })
  if (nav?.share && nav.canShare?.({ files: [archivo] })) {
    try {
      await nav.share({ files: [archivo], title, text })
      return 'compartido'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
      /* sin permiso o sin soporte real: se descarga */
    }
  }
  descargar(blob, NOMBRE_ARCHIVO)
  return 'descargado'
}
