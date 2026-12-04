/** Lógica pura de autenticación (prototipo local). Nunca se guarda la contraseña en claro. */

export const PBKDF2_ITERACIONES = 100000
export const PASSWORD_MIN = 8

const RE_EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

export const normalizarEmail = (e: string) => e.trim().toLowerCase()

export function validarEmail(email: string): string | null {
  const e = email.trim()
  if (!e) return 'Introduce tu email.'
  if (e.length > 120 || !RE_EMAIL.test(e)) return 'El email no es válido.'
  return null
}

export function validarPassword(password: string): string | null {
  if (!password) return 'Introduce una contraseña.'
  if (password.length < PASSWORD_MIN) return `Mínimo ${PASSWORD_MIN} caracteres.`
  if (!/\p{L}/u.test(password)) return 'Debe incluir al menos una letra.'
  if (!/\d/.test(password)) return 'Debe incluir al menos un número.'
  return null
}

export interface Fortaleza {
  nivel: 0 | 1 | 2 | 3 | 4
  etiqueta: string
}

/** Fortaleza orientativa de 0 (vacía) a 4 (muy fuerte). */
export function fortaleza(password: string): Fortaleza {
  if (!password) return { nivel: 0, etiqueta: '' }
  let p = 0
  if (password.length >= PASSWORD_MIN) p++
  if (password.length >= 12) p++
  if (/\p{Ll}/u.test(password) && /\p{Lu}/u.test(password)) p++
  if (/\d/.test(password) && /\p{L}/u.test(password)) p++
  if (/[^\p{L}\d]/u.test(password)) p++
  if (validarPassword(password)) p = Math.min(p, 1)
  const nivel = Math.max(1, Math.min(4, p)) as 1 | 2 | 3 | 4
  return { nivel, etiqueta: ['', 'Débil', 'Aceptable', 'Buena', 'Fuerte'][nivel] }
}

export function aBase64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

export function deBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** Salt aleatorio de 16 bytes en base64. */
export function generarSalt(): string {
  return aBase64(crypto.getRandomValues(new Uint8Array(16)))
}

/** PBKDF2-SHA256 (100000 iteraciones). `salt` y resultado en base64. */
export async function hashPassword(password: string, salt: string): Promise<string> {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: deBase64(salt), iterations: PBKDF2_ITERACIONES },
    clave,
    256,
  )
  return aBase64(new Uint8Array(bits))
}

export async function verificarPassword(password: string, salt: string, hash: string): Promise<boolean> {
  const h = await hashPassword(password, salt)
  if (h.length !== hash.length) return false
  let dif = 0
  for (let i = 0; i < h.length; i++) dif |= h.charCodeAt(i) ^ hash.charCodeAt(i)
  return dif === 0
}
