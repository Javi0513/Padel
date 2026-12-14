/** Clasificación y traducción de errores de red / Supabase a mensajes claros en español. */

import { mensajeLimite } from './planes'

interface ErrorLike {
  message?: string
  code?: string | number
  status?: number
  name?: string
}

const aObj = (e: unknown): ErrorLike => (typeof e === 'object' && e !== null ? (e as ErrorLike) : { message: String(e) })

/** Fallo de conexión (se puede reintentar): fetch caído, sin red o tiempo agotado. */
export function esErrorDeRed(e: unknown): boolean {
  const o = aObj(e)
  if (o.code && o.code !== 'FETCH_ERROR') return false
  if (typeof o.status === 'number' && o.status >= 400 && o.status < 500) return false
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout|timed out|offline/i.test(o.message ?? '')
}

const POR_CODIGO: Record<string, string> = {
  fuera_de_rango: 'Tu nivel no encaja en este partido: solicita plaza al organizador.',
  partido_completo: 'El partido ya está completo.',
  partido_inexistente: 'Ese partido ya no existe.',
  no_participante: 'Solo un jugador del partido puede hacer esto.',
  no_creador: 'Solo el organizador puede hacer esto.',
  nivel_bloqueado: 'Ya no puedes rehacer el cuestionario: tienes 5 o más partidos competitivos.',
  demasiados_partidos: 'Has registrado demasiados partidos hoy. Inténtalo mañana.',
  fecha_futura: 'La fecha del partido no puede estar en el futuro.',
  jugadores_repetidos: 'Los cuatro jugadores deben ser distintos.',
  jugador_inexistente: 'Alguno de los jugadores ya no existe.',
  no_es_rival: 'Solo la pareja rival de quien registró el resultado puede confirmarlo o disputarlo.',
  no_registrador: 'Solo quien registró el resultado puede corregirlo o anularlo.',
  estado_invalido: 'El resultado ya no está en un estado que permita esa acción.',
  motivo_largo: 'El motivo es demasiado largo (máximo 140 caracteres).',
  ganador_invalido: 'El resultado no tiene un ganador válido.',
  sets_invalidos: 'El resultado no es válido.',
  plan_limite_torneos: mensajeLimite('torneos').texto,
  plan_limite_parejas: mensajeLimite('parejas').texto,
  plan_limite_penas: mensajeLimite('penas').texto,
  plan_limite_retos: mensajeLimite('retos').texto,
  "'categoria' column": 'Las categorías aún no están activas en el servidor: hay que aplicar la migración 0010.',
  categoria_completa: 'Esa categoría ya no tiene plazas libres.',
  categoria_inexistente: 'Esa categoría ya no existe en el torneo.',
}

/** Mensaje para mostrar al usuario ante un error de datos. */
export function etiquetaError(e: unknown): string {
  const o = aObj(e)
  const msg = o.message ?? ''
  for (const k of Object.keys(POR_CODIGO)) if (msg.includes(k)) return POR_CODIGO[k]
  if (esErrorDeRed(e)) return 'Sin conexión con el servidor. Guardamos tus cambios y los enviaremos al volver.'
  if (o.code === '42501' || /row-level security|permission denied/i.test(msg)) return 'No tienes permiso para hacer esto.'
  return 'No se pudo guardar en el servidor. Inténtalo de nuevo.'
}

/** Traduce los errores de supabase.auth. */
export function traducirErrorAuth(e: unknown): string {
  const o = aObj(e)
  const msg = o.message ?? ''
  const code = String(o.code ?? '')
  if (/invalid login credentials/i.test(msg) || code === 'invalid_credentials') return 'Email o contraseña incorrectos.'
  if (/email not confirmed/i.test(msg) || code === 'email_not_confirmed') return 'Confirma tu correo: te enviamos un enlace al registrarte.'
  if (/already registered|already been registered/i.test(msg) || code === 'user_already_exists') return 'Ya existe una cuenta con este email.'
  if (/rate limit|too many/i.test(msg) || code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') return 'Demasiados intentos. Espera unos minutos y vuelve a probar.'
  if (/password should be|weak/i.test(msg) || code === 'weak_password') return 'La contraseña es demasiado débil.'
  if (/same password|different from the old/i.test(msg) || code === 'same_password') return 'La nueva contraseña debe ser distinta de la anterior.'
  if (esErrorDeRed(e)) return 'Sin conexión con el servidor. Comprueba tu red e inténtalo de nuevo.'
  return 'No se pudo completar la operación. Inténtalo de nuevo.'
}
