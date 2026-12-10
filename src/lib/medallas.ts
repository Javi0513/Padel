/**
 * Dibujo de las medallas de los logros: una medalla circular (aro metálico según el nivel) con un glifo de trazo propio.
 * Los glifos son marcado SVG en una caja de 100x100 (trazo con `currentColor`); `svgMedalla` devuelve el SVG completo como
 * texto (lo usa el componente <Medalla/> y también la historia de Instagram, que lo pinta en un canvas).
 */
import type { NivelLogro } from '../data/logros'

const S = (d: string) => `<path d="${d}"/>`

/** Glifos (trazo con currentColor, sin relleno salvo que se indique) */
export const GLIFOS: Record<string, string> = {
  pelota: `<circle cx="50" cy="50" r="26"/>${S('M28 34C42 40 42 60 28 66M72 34C58 40 58 60 72 66')}`,
  raqueta: `<g transform="rotate(38 50 50)"><ellipse cx="50" cy="38" rx="17" ry="22"/>${S('M50 60V82M42 30H58M40 40H60')}</g>`,
  llama: S('M50 20C54 34 70 40 68 58C66 72 56 80 50 80C42 80 32 72 32 60C32 50 40 46 42 36C46 40 48 44 48 48C52 40 52 30 50 20Z'),
  remontada: S('M24 68L42 50L54 60L76 34M62 34H76V48'),
  rosco: `<ellipse cx="50" cy="50" rx="17" ry="26"/>${S('M30 22L24 16M70 22L76 16')}`,
  tres_sets: `${S('M26 32H70M26 50H70M26 68H70')}<circle cx="80" cy="32" r="2" fill="currentColor"/><circle cx="80" cy="50" r="2" fill="currentColor"/><circle cx="80" cy="68" r="2" fill="currentColor"/>`,
  corona: S('M24 66L28 38L42 52L50 32L58 52L72 38L76 66ZM26 77H74'),
  sol: `<circle cx="50" cy="50" r="12"/>${S('M50 22V30M50 70V78M22 50H30M70 50H78M30 30L36 36M64 64L70 70M70 30L64 36M30 70L36 64')}`,
  luna: S('M64 24A28 28 0 1 0 76 66A22 22 0 0 1 64 24Z'),
  calendario: `<rect x="26" y="32" width="48" height="42" rx="6"/>${S('M26 46H74M38 24V36M62 24V36M38 60L45 67L60 54')}`,
  bandera: S('M32 80V22M32 26H72L62 40L72 54H32'),
  trofeo: S('M34 24H66V44C66 56 58 62 50 62C42 62 34 56 34 44ZM34 30H24C24 42 28 46 36 48M66 30H76C76 42 72 46 64 48M50 62V72M38 78H62'),
  lista: `<rect x="30" y="28" width="40" height="52" rx="6"/>${S('M42 22H58V32H42ZM40 48H60M40 60H54')}`,
  ascenso: S('M28 74V62M44 74V50M60 74V38M76 74V26'),
  nivel: S('M50 22L58 42L78 44L62 58L68 78L50 67L32 78L38 58L22 44L42 42Z'),
  parejas: `<circle cx="37" cy="38" r="9"/><circle cx="65" cy="38" r="9"/>${S('M20 72C20 55 54 55 54 72M46 72C46 55 80 55 80 72')}`,
  rivales: S('M24 38H72L62 28M76 62H28L38 72'),
  amigos: S('M50 76C30 62 24 50 28 40C32 30 46 30 50 42C54 30 68 30 72 40C76 50 70 62 50 76Z'),
  pena: S('M50 22L74 32V50C74 64 62 74 50 80C38 74 26 64 26 50V32ZM41 50L48 57L60 43'),
  pena_grande: `${S('M50 22L74 32V50C74 64 62 74 50 80C38 74 26 64 26 50V32Z')}<circle cx="50" cy="44" r="6"/>${S('M38 66C38 54 62 54 62 66')}`,
  espadas: S('M26 26L62 62M74 26L38 62M56 70L68 58M44 70L32 58M62 62L72 72M38 62L28 72'),
  revancha: S('M72 36A24 24 0 1 0 76 58M74 22V38H58'),
  mundo: `<circle cx="50" cy="50" r="26"/>${S('M24 50H76M50 24C38 38 38 62 50 76M50 24C62 38 62 62 50 76')}`,
  casa: S('M24 50L50 26L76 50M32 44V74H68V44M44 74V58H56V74'),
  directo: `<circle cx="50" cy="50" r="6" fill="currentColor"/>${S('M37 37A18 18 0 0 0 37 63M63 37A18 18 0 0 1 63 63M27 27A32 32 0 0 0 27 73M73 27A32 32 0 0 1 73 73')}`,
  camara: `<rect x="22" y="36" width="40" height="30" rx="6"/>${S('M62 47L78 38V64L62 55Z')}`,
}

interface Paleta { aroA: string; aroB: string; interior: string; glifo: string }
const PALETAS: Record<NivelLogro, Paleta> = {
  bronce: { aroA: '#E8AE78', aroB: '#9A5A24', interior: '#2a1a0e', glifo: '#F3C79C' },
  plata: { aroA: '#F4F7FA', aroB: '#8A95A5', interior: '#1b2128', glifo: '#E3EAF2' },
  oro: { aroA: '#FFE680', aroB: '#C98A00', interior: '#2a2007', glifo: '#FFE27A' },
  unico: { aroA: '#D4FF5A', aroB: '#5FA000', interior: '#0e1a05', glifo: '#C6F23A' },
}
const BLOQUEADA: Paleta = { aroA: '#4a504a', aroB: '#2f342f', interior: '#161a16', glifo: '#6b726b' }

/** Color principal de un nivel (acentos y textos) */
export const colorNivel = (n: NivelLogro) => PALETAS[n].aroA

/** SVG completo de la medalla (texto). `bloqueada` la pinta en gris. */
export function svgMedalla(glifo: string, nivel: NivelLogro, bloqueada = false, tamano?: number): string {
  const p = bloqueada ? BLOQUEADA : PALETAS[nivel]
  const id = bloqueada ? 'pm-x' : `pm-${nivel}`
  const medida = tamano ? ` width="${tamano}" height="${tamano}"` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"${medida} role="img" aria-hidden="true" focusable="false">`
    + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.aroA}"/><stop offset="1" stop-color="${p.aroB}"/></linearGradient></defs>`
    + `<circle cx="50" cy="50" r="47" fill="url(#${id})"/>`
    + `<circle cx="50" cy="50" r="38.5" fill="${p.interior}"/>`
    + `<circle cx="50" cy="50" r="38.5" fill="none" stroke="${p.aroA}" stroke-opacity="0.35" stroke-width="1.4"/>`
    + `<g transform="translate(50 50) scale(0.58) translate(-50 -50)" color="${p.glifo}" fill="none" stroke="${p.glifo}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">${GLIFOS[glifo] ?? GLIFOS.pelota}</g>`
    + `</svg>`
}
