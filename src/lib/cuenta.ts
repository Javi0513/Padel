/** Validaciones y errores de «Cuenta» (cambiar contraseña y correo). Lógica pura. */

import { normalizarEmail, validarEmail, validarPassword } from './auth'

interface ErrorLike { message?: string; code?: string | number; status?: number }
const aObj = (e: unknown): ErrorLike => (typeof e === 'object' && e !== null ? (e as ErrorLike) : { message: String(e) })

/** Código de verificación que Supabase envía por correo al reautenticar (6 dígitos). */
export const validarCodigo = (codigo: string): string | null => {
  const c = codigo.trim()
  if (!c) return 'Introduce el código que te hemos enviado.'
  return /^\d{6}$/.test(c) ? null : 'El código tiene 6 dígitos.'
}

/** Nueva contraseña + repetición, con las mismas reglas que el registro. */
export function validarCambioPassword(p1: string, p2: string): string | null {
  return validarPassword(p1) ?? (p1 === p2 ? null : 'Las contraseñas no coinciden.')
}

/** Nuevo correo + confirmación; no puede ser el actual. */
export function validarCambioEmail(actual: string, nuevo: string, repetir: string): string | null {
  const err = validarEmail(nuevo)
  if (err) return err
  if (normalizarEmail(nuevo) === normalizarEmail(actual)) return 'Ese ya es el correo de tu cuenta.'
  if (normalizarEmail(nuevo) !== normalizarEmail(repetir)) return 'Los correos no coinciden.'
  return null
}

/** Supabase exige confirmar con un código enviado al correo antes de cambiar la contraseña. */
export function esReautenticacion(e: unknown): boolean {
  const o = aObj(e)
  const code = String(o.code ?? '')
  return code === 'reauthentication_needed' || code === 'reauth_nonce_missing' || /reauthentication (needed|required)|requires reauthentication|nonce required|nonce is required/i.test(o.message ?? '')
}

/** El código de reautenticación es incorrecto o ha caducado. */
export function esCodigoInvalido(e: unknown): boolean {
  const o = aObj(e)
  return String(o.code ?? '') === 'reauthentication_not_valid' || /reauthentication.*(not valid|invalid|expired)|nonce.*(invalid|not valid|expired)/i.test(o.message ?? '')
}

/** Mensaje en español para un fallo al cambiar la contraseña o el correo desde Cuenta. */
export function traducirErrorCuenta(e: unknown): string {
  const o = aObj(e)
  const msg = o.message ?? ''
  const code = String(o.code ?? '')
  if (esCodigoInvalido(e)) return 'El código no es correcto o ha caducado. Pide uno nuevo.'
  if (esReautenticacion(e)) return 'Por seguridad, confirma con el código que te enviamos por correo.'
  if (/same password|different from the old/i.test(msg) || code === 'same_password') return 'La nueva contraseña debe ser distinta de la actual.'
  if (/password should be|weak/i.test(msg) || code === 'weak_password') return 'La contraseña es demasiado débil: añade longitud, mayúsculas o símbolos.'
  if (/already (been )?registered|already exists/i.test(msg) || code === 'email_exists' || code === 'user_already_exists') return 'Ya existe una cuenta con ese correo.'
  if (code === 'email_address_invalid' || /email address .*invalid/i.test(msg)) return 'Ese correo no es válido.'
  if (/rate limit|too many|after \d+ seconds/i.test(msg) || /over_.*rate_limit/.test(code)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.'
  if (/session.*(not found|expired|missing)|jwt expired|not authenticated|invalid jwt/i.test(msg) || code === 'session_not_found' || code === 'session_expired' || o.status === 401) return 'Tu sesión ha caducado. Cierra sesión, vuelve a entrar e inténtalo de nuevo.'
  if (/failed to fetch|networkerror|network request failed|load failed|timeout|offline/i.test(msg)) return 'Sin conexión con el servidor. Comprueba tu red e inténtalo de nuevo.'
  return 'No se pudo completar la operación. Inténtalo de nuevo.'
}
