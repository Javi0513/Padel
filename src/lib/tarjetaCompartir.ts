import { APP_NAME, APP_SLOGAN, AUTOR_LOGO, BRAND, FIRMA } from '../brand'
import type { Lado, SetScore } from '../data/types'

export interface DatosTarjeta {
  parejaA: [string, string]
  parejaB: [string, string]
  sets: SetScore[]
  ganador: Lado | null
  mvp: string | null
  /** Texto de fecha ya formateado, p. ej. «sábado 5 de diciembre» */
  fecha: string
  club?: string
  duracionMin?: number
}

export const ANCHO = 1080
export const ALTO = 1350

const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif'
const BODY = 'Inter, system-ui, sans-serif'

function cargarImagen(src: string): Promise<HTMLImageElement | null> {
  return new Promise((res) => {
    const img = new Image()
    img.onload = () => res(img)
    img.onerror = () => res(null)
    img.src = src
  })
}

/** Ajusta el tamaño de fuente para que el texto quepa en `max` px. */
function ajustar(ctx: CanvasRenderingContext2D, texto: string, fuente: (px: number) => string, px: number, max: number) {
  let t = px
  ctx.font = fuente(t)
  while (ctx.measureText(texto).width > max && t > 24) {
    t -= 2
    ctx.font = fuente(t)
  }
}

/** Dibuja la tarjeta 1080x1350 con la marca Palazo y devuelve el PNG. */
export async function generarTarjeta(d: DatosTarjeta): Promise<Blob> {
  // La fuente de marca debe estar cargada antes de dibujar
  await Promise.all([
    document.fonts.load(`italic 800 80px "Barlow Condensed"`),
    document.fonts.load(`italic 700 80px "Barlow Condensed"`),
    document.fonts.load('600 30px Inter'),
    document.fonts.load('400 30px Inter'),
  ]).catch(() => undefined)
  const icono = await cargarImagen(new URL(`${import.meta.env.BASE_URL}brand/icon-512.png`, document.baseURI).href)

  const logoAutor = await cargarImagen(new URL(`${import.meta.env.BASE_URL}${AUTOR_LOGO}`, document.baseURI).href)

  const c = document.createElement('canvas')
  c.width = ANCHO
  c.height = ALTO
  const ctx = c.getContext('2d')!

  // Fondo negro con resplandor neón y líneas de pista
  ctx.fillStyle = BRAND.bg
  ctx.fillRect(0, 0, ANCHO, ALTO)
  const glow = ctx.createRadialGradient(ANCHO * 0.85, 120, 20, ANCHO * 0.85, 120, 700)
  glow.addColorStop(0, 'rgba(166,248,0,0.28)')
  glow.addColorStop(1, 'rgba(166,248,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, ANCHO, ALTO)
  const glow2 = ctx.createRadialGradient(80, ALTO - 80, 20, 80, ALTO - 80, 600)
  glow2.addColorStop(0, 'rgba(166,248,0,0.16)')
  glow2.addColorStop(1, 'rgba(166,248,0,0)')
  ctx.fillStyle = glow2
  ctx.fillRect(0, 0, ANCHO, ALTO)
  ctx.strokeStyle = 'rgba(166,248,0,0.10)'
  ctx.lineWidth = 3
  ctx.strokeRect(40, 40, ANCHO - 80, ALTO - 80)
  for (let x = 40 + 160; x < ANCHO - 40; x += 160) {
    ctx.beginPath()
    ctx.moveTo(x, 40)
    ctx.lineTo(x, ALTO - 40)
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.moveTo(40, ALTO / 2)
  ctx.lineTo(ANCHO - 40, ALTO / 2)
  ctx.stroke()

  // Marca: isotipo + wordmark PALA (cromo) ZO (neón)
  if (icono) ctx.drawImage(icono, 80, 80, 150, 150)
  ctx.textBaseline = 'alphabetic'
  ctx.font = `italic 800 124px ${DISPLAY}`
  const wPala = ctx.measureText('PALA').width
  const cromo = ctx.createLinearGradient(0, 130, 0, 230)
  cromo.addColorStop(0, BRAND.chrome1)
  cromo.addColorStop(0.55, BRAND.chrome2)
  cromo.addColorStop(1, BRAND.chrome3)
  ctx.fillStyle = cromo
  ctx.fillText('PALA', 258, 216)
  ctx.fillStyle = BRAND.neon
  ctx.shadowColor = 'rgba(166,248,0,0.6)'
  ctx.shadowBlur = 24
  ctx.fillText('ZO', 258 + wPala, 216)
  ctx.shadowBlur = 0

  // Cabecera de resultado
  ctx.fillStyle = BRAND.neon
  ctx.font = `italic 700 44px ${DISPLAY}`
  ctx.letterSpacing = '8px'
  ctx.fillText('RESULTADO FINAL', 80, 330)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = '#9BA39B'
  ctx.font = `400 30px ${BODY}`
  const sub = [d.fecha, d.club, d.duracionMin ? `${d.duracionMin} min` : ''].filter(Boolean).join(' · ')
  ajustar(ctx, sub, (px) => `400 ${px}px ${BODY}`, 30, ANCHO - 160)
  ctx.fillText(sub, 80, 380)

  // Marcador: una fila por pareja
  const filas: { lado: Lado; nombres: [string, string]; y: number }[] = [
    { lado: 'A', nombres: d.parejaA, y: 456 },
    { lado: 'B', nombres: d.parejaB, y: 696 },
  ]
  const nSets = Math.max(1, d.sets.length)
  const colW = nSets > 2 ? 150 : 170
  const xSets = ANCHO - 80 - nSets * colW
  for (const f of filas) {
    const gana = d.ganador === f.lado
    ctx.fillStyle = gana ? 'rgba(166,248,0,0.10)' : 'rgba(255,255,255,0.04)'
    ctx.beginPath()
    ctx.roundRect(80, f.y, ANCHO - 160, 220, 28)
    ctx.fill()
    ctx.strokeStyle = gana ? BRAND.neon : 'rgba(255,255,255,0.12)'
    ctx.lineWidth = gana ? 4 : 2
    ctx.stroke()
    if (gana) {
      ctx.fillStyle = BRAND.neon
      ctx.beginPath()
      ctx.roundRect(80, f.y, 16, 220, [28, 0, 0, 28])
      ctx.fill()
    }
    ctx.fillStyle = gana ? '#FFFFFF' : '#C9CFC9'
    f.nombres.forEach((n, i) => {
      ajustar(ctx, n, (px) => `italic 800 ${px}px ${DISPLAY}`, 78, xSets - 150)
      ctx.fillText(n.toUpperCase(), 124, f.y + 92 + i * 84)
    })
    d.sets.forEach((s, i) => {
      const mio = f.lado === 'A' ? s[0] : s[1]
      const otro = f.lado === 'A' ? s[1] : s[0]
      ctx.font = `italic 800 150px ${DISPLAY}`
      ctx.textAlign = 'center'
      ctx.fillStyle = mio > otro ? BRAND.neon : '#8A918A'
      ctx.fillText(String(mio), xSets + i * colW + colW / 2, f.y + 160)
      ctx.textAlign = 'left'
    })
  }
  ctx.fillStyle = '#9BA39B'
  ctx.font = `italic 700 34px ${DISPLAY}`
  ctx.textAlign = 'center'
  d.sets.forEach((_, i) => ctx.fillText(`SET ${i + 1}`, xSets + i * colW + colW / 2, 440))
  ctx.textAlign = 'left'

  // MVP
  if (d.mvp) {
    ctx.fillStyle = BRAND.neon
    ctx.beginPath()
    ctx.roundRect(80, 960, 200, 90, 45)
    ctx.fill()
    ctx.fillStyle = BRAND.bg
    ctx.font = `italic 800 64px ${DISPLAY}`
    ctx.textAlign = 'center'
    ctx.fillText('MVP', 180, 1027)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#FFFFFF'
    ajustar(ctx, d.mvp.toUpperCase(), (px) => `italic 800 ${px}px ${DISPLAY}`, 100, ANCHO - 80 - 320)
    ctx.fillText(d.mvp.toUpperCase(), 320, 1030)
  } else {
    ctx.fillStyle = '#9BA39B'
    ctx.font = `600 34px ${BODY}`
    ctx.fillText('MVP: pendiente de votación', 80, 1020)
  }

  // Pie
  ctx.fillStyle = BRAND.neon
  ctx.fillRect(80, 1180, 120, 6)
  ctx.fillStyle = '#EEF2EE'
  ctx.font = `italic 800 60px ${DISPLAY}`
  ctx.fillText(APP_SLOGAN.toUpperCase(), 80, 1262)
  ctx.fillStyle = '#9BA39B'
  ctx.font = `600 30px ${BODY}`
  let xTexto = 80
  if (logoAutor) {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(80, 1281, 34, 34, 8)
    ctx.clip()
    ctx.drawImage(logoAutor, 80, 1281, 34, 34)
    ctx.restore()
    xTexto = 126
  }
  ctx.fillText(`${APP_NAME} · ${FIRMA}`, xTexto, 1308)

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('No se pudo generar la imagen'))), 'image/png'))
}
