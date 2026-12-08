/**
 * Confirmación del resultado por la pareja rival (anti-trampas de nivel). Funciones puras.
 *
 * Máquina de estados de un partido competitivo con ganador:
 *   registrar          -> pendiente          (el nivel NO cambia)
 *   pendiente  --confirmar (rival)--------> confirmado (se aplican nivel y fiabilidad de los 4)
 *   pendiente  --disputar (rival)---------> disputado
 *   pendiente  --72 h sin respuesta-------> confirmado (automático)
 *   disputado  --confirmar (rival)--------> confirmado
 *   pendiente|disputado --corregir (quien registró)--> pendiente (versión + 1, plazo de 72 h de nuevo)
 *   pendiente|disputado --anular   (quien registró)--> anulado
 * Los amistosos, los simulados y los datos anteriores a esta función nacen/quedan 'confirmado'.
 *
 * Decisión de las 72 h: un rival inactivo no debe bloquear a jugadores honestos, así que el silencio equivale a
 * aceptar; quien quiera impugnar un resultado dispone de tres días para pulsar «No es correcto».
 */
import type { EstadoConfirmacion, Match } from '../data/types'

export const HORAS_CONFIRMACION = 72
export const MS_CONFIRMACION = HORAS_CONFIRMACION * 3600 * 1000
export const MAX_MOTIVO = 140

export const estadoDe = (m: Match): EstadoConfirmacion => m.confirmacion ?? 'confirmado'

/** ¿Un partido necesita confirmación? Competitivo, finalizado, con ganador y no simulado. */
export const necesitaConfirmacion = (m: Match) =>
  m.estado === 'finalizado' && !!m.ganador && m.tipo !== 'amistoso' && !m.directo?.simulado

/** Cuenta para nivel, rankings y estadísticas: solo los confirmados (los amistosos nacen confirmados). */
export const cuenta = (m: Match) => estadoDe(m) === 'confirmado'

/** Estado inicial al registrar: pendiente solo si hay una pareja rival que pueda confirmar (el registrador juega). */
export function estadoInicial(m: Match, registrador: string): EstadoConfirmacion {
  return necesitaConfirmacion(m) && participa(m, registrador) ? 'pendiente' : 'confirmado'
}

export const participa = (m: Pick<Match, 'parejaA' | 'parejaB'>, id: string) => m.parejaA.includes(id) || m.parejaB.includes(id)

/** Pareja rival de quien registró; null si no se sabe quién registró o no juega. */
export function parejaRival(m: Match): [string, string] | null {
  const r = m.registradoPor
  if (!r) return null
  if (m.parejaA.includes(r)) return m.parejaB
  if (m.parejaB.includes(r)) return m.parejaA
  return null
}

export const esRival = (m: Match, id: string) => !!parejaRival(m)?.includes(id)
export const registro = (m: Match, id: string) => m.registradoPor === id

export const puedeConfirmar = (m: Match, id: string) => (estadoDe(m) === 'pendiente' || estadoDe(m) === 'disputado') && esRival(m, id)
export const puedeDisputar = (m: Match, id: string) => estadoDe(m) === 'pendiente' && esRival(m, id)
export const puedeCorregir = (m: Match, id: string) => (estadoDe(m) === 'pendiente' || estadoDe(m) === 'disputado') && registro(m, id)
export const puedeAnular = (m: Match, id: string) => (estadoDe(m) === 'pendiente' || estadoDe(m) === 'disputado') && registro(m, id)

/** Ms que faltan para la confirmación automática (negativo = vencido). */
export function msParaVencer(m: Match, ahora = Date.now()): number {
  const desde = Date.parse(m.pendienteDesde ?? m.fecha)
  return desde + MS_CONFIRMACION - ahora
}

export const estaVencido = (m: Match, ahora = Date.now()) => estadoDe(m) === 'pendiente' && msParaVencer(m, ahora) <= 0

/** «41 h» / «3 h» / «menos de 1 h» */
export function textoPlazo(m: Match, ahora = Date.now()): string {
  const h = Math.ceil(msParaVencer(m, ahora) / 3600000)
  return h <= 1 ? 'menos de 1 h' : `${h} h`
}

/** Resultados que le toca confirmar o disputar a `id` (pendientes de la otra pareja), de más antiguo a más nuevo. */
export const porConfirmar = (matches: Match[], id: string): Match[] =>
  matches.filter((m) => m.estado === 'finalizado' && estadoDe(m) === 'pendiente' && esRival(m, id))
    .sort((a, b) => (a.pendienteDesde ?? a.fecha).localeCompare(b.pendienteDesde ?? b.fecha))

/** Registrados por `id` que aún no son definitivos: pendientes (esperando a la otra pareja) y en disputa (le toca a él). */
export const esperandoRespuesta = (matches: Match[], id: string): Match[] =>
  matches.filter((m) => m.estado === 'finalizado' && registro(m, id) && ['pendiente', 'disputado'].includes(estadoDe(m)))
    .sort((a, b) => (a.pendienteDesde ?? a.fecha).localeCompare(b.pendienteDesde ?? b.fecha))

export const ETIQUETA_ESTADO: Record<EstadoConfirmacion, string> = {
  pendiente: 'Pendiente', confirmado: 'Confirmado', disputado: 'En disputa', anulado: 'Anulado',
}
