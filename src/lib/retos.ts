/**
 * Retos entre jugadores (v0.14.0): lógica pura (estados, transiciones, caducidad, cara a cara, revancha).
 * Las mismas reglas las aplica el servidor en 0007_retos_logros.sql; en modo demo las aplican estas funciones.
 *
 * Un reto son dos parejas: A = retador + su compañero, B = retado + su compañero (que elige el retado al aceptar).
 * Flujo: propuesto -> (contrapropuesta) -> abierto (el retado aceptó; faltan plazas y/o fecha) -> confirmado
 * (cuatro plazas aceptadas y fecha futura: se crea el partido) -> jugado (resultado enlazado).
 */
import type { Lado, Match, TipoPartido } from '../data/types'
import { cuenta } from './confirmacion'

export const DIAS_CADUCIDAD_RETO = 7
export const MAX_MENSAJE_RETO = 140
const DIA_MS = 86400000

export type EstadoReto = 'propuesto' | 'contrapropuesta' | 'abierto' | 'confirmado' | 'jugado' | 'rechazado' | 'cancelado' | 'caducado'
export type EstadoPlaza = 'pendiente' | 'aceptado' | 'rechazado'

export interface PlazaReto { id: string; lado: Lado; estado: EstadoPlaza }

export interface Reto {
  id: string
  retador: string
  retado: string
  /** Plazas: retador y retado siempre; los compañeros cuando se invitan */
  plazas: PlazaReto[]
  /** null = «a convenir» */
  fecha: string | null
  /** Hora propuesta por el retado (estado contrapropuesta) */
  fechaPropuesta: string | null
  club: string | null
  tipo: TipoPartido
  mensaje: string
  /** Reto de peña: los cuatro son miembros y cuenta para el ranking de la peña */
  penaId: string | null
  /** Id del reto perdido del que este es la revancha */
  revanchaDe: string | null
  estado: EstadoReto
  creadoEn: string
  actualizadoEn: string
  /** Partido abierto creado al confirmarse */
  partidoId: string | null
  /** Partido registrado tras jugar (puede ir vacío si se deduce de los jugadores) */
  matchId: string | null
}

export const ETIQUETA_ESTADO_RETO: Record<EstadoReto, string> = {
  propuesto: 'Esperando respuesta', contrapropuesta: 'Otra hora propuesta', abierto: 'Aceptado: faltan plazas', confirmado: 'Reto confirmado',
  jugado: 'Jugado', rechazado: 'Rechazado', cancelado: 'Cancelado', caducado: 'Caducado',
}

const ACTIVOS: EstadoReto[] = ['propuesto', 'contrapropuesta', 'abierto', 'confirmado']
export const esActivo = (r: Pick<Reto, 'estado'>) => ACTIVOS.includes(r.estado)
/** Aún sin cerrar (no confirmado): admite respuestas e invitaciones */
export const enNegociacion = (r: Pick<Reto, 'estado'>) => r.estado === 'propuesto' || r.estado === 'contrapropuesta' || r.estado === 'abierto'

/** Estado real a una hora dada: un reto sin respuesta caduca a los 7 días; con fecha ya pasada sin completarse, también. */
export function estadoEfectivo(r: Reto, ahora = Date.now()): EstadoReto {
  const sinRespuesta = r.estado === 'propuesto' || r.estado === 'contrapropuesta'
  if (sinRespuesta && Date.parse(r.actualizadoEn) + DIAS_CADUCIDAD_RETO * DIA_MS < ahora) return 'caducado'
  if (enNegociacion(r) && r.fecha && Date.parse(r.fecha) < ahora) return 'caducado'
  return r.estado
}
export const conEstadoEfectivo = (r: Reto, ahora = Date.now()): Reto => {
  const e = estadoEfectivo(r, ahora)
  return e === r.estado ? r : { ...r, estado: e }
}
/** Días que le quedan antes de caducar por falta de respuesta (null si no aplica) */
export function diasParaCaducar(r: Reto, ahora = Date.now()): number | null {
  if (r.estado !== 'propuesto' && r.estado !== 'contrapropuesta') return null
  return Math.max(0, Math.ceil((Date.parse(r.actualizadoEn) + DIAS_CADUCIDAD_RETO * DIA_MS - ahora) / DIA_MS))
}

/* ------------------------------ Consultas ------------------------------ */

export const plazaDe = (r: Reto, id: string) => r.plazas.find((p) => p.id === id)
export const participa = (r: Reto, id: string) => !!plazaDe(r, id) && plazaDe(r, id)!.estado !== 'rechazado'
export const implicado = (r: Reto, id: string) => !!plazaDe(r, id)
export const compaDe = (r: Reto, lado: Lado): string | null => r.plazas.find((p) => p.lado === lado && p.id !== (lado === 'A' ? r.retador : r.retado) && p.estado !== 'rechazado')?.id ?? null
export const principalDe = (r: Reto, lado: Lado) => (lado === 'A' ? r.retador : r.retado)

/** Parejas [A, B]; el hueco libre queda en null */
export function parejasReto(r: Reto): { A: [string, string | null]; B: [string, string | null] } {
  return { A: [r.retador, compaDe(r, 'A')], B: [r.retado, compaDe(r, 'B')] }
}
export const plazasAceptadas = (r: Reto) => r.plazas.filter((p) => p.estado === 'aceptado').length
export const completo = (r: Reto) => plazasAceptadas(r) === 4

/** ¿Qué falta para confirmarlo? (textos cortos para la pantalla del reto) */
export function pendientesReto(r: Reto): string[] {
  const falta: string[] = []
  if (r.estado === 'propuesto' || r.estado === 'contrapropuesta') falta.push('Respuesta del retado')
  if (!compaDe(r, 'A')) falta.push('Compañero del retador')
  else if (plazaDe(r, compaDe(r, 'A')!)?.estado !== 'aceptado') falta.push('Que acepte el compañero del retador')
  if (!compaDe(r, 'B')) falta.push('Compañero del retado')
  else if (plazaDe(r, compaDe(r, 'B')!)?.estado !== 'aceptado') falta.push('Que acepte el compañero del retado')
  if (!r.fecha) falta.push('Fecha y hora')
  return falta
}

export const rolEnReto = (r: Reto, id: string): 'retador' | 'retado' | 'compañero' | null =>
  id === r.retador ? 'retador' : id === r.retado ? 'retado' : implicado(r, id) ? 'compañero' : null

export type AccionReto = 'aceptar' | 'rechazar' | 'proponer_hora' | 'cancelar' | 'responder_plaza' | 'invitar' | 'aceptar_hora' | 'fijar_fecha'
/** Acciones que `id` puede hacer ahora mismo (para pintar los botones) */
export function accionesDisponibles(r: Reto, id: string): AccionReto[] {
  if (!enNegociacion(r) && r.estado !== 'confirmado') return []
  const a: AccionReto[] = []
  const rol = rolEnReto(r, id)
  if (!rol) return a
  if (rol === 'retado' && r.estado === 'propuesto') a.push('aceptar', 'rechazar', 'proponer_hora')
  if (rol === 'retador' && r.estado === 'contrapropuesta') a.push('aceptar_hora', 'rechazar')
  const plaza = plazaDe(r, id)
  if (rol === 'compañero' && plaza?.estado === 'pendiente' && enNegociacion(r)) a.push('responder_plaza')
  if (r.estado === 'abierto' || r.estado === 'propuesto' || r.estado === 'contrapropuesta') {
    if (rol === 'retador' && !compaDe(r, 'A')) a.push('invitar')
    if (rol === 'retado' && r.estado === 'abierto' && !compaDe(r, 'B')) a.push('invitar')
    if ((rol === 'retador' || rol === 'retado') && r.estado === 'abierto' && !r.fecha) a.push('fijar_fecha')
  }
  if (rol === 'retador' || (rol === 'retado' && (r.estado === 'abierto' || r.estado === 'confirmado'))) a.push('cancelar')
  return a
}

/* ------------------------------ Transiciones (modo demo y simulación) ------------------------------ */

export type Resultado = { ok: true; reto: Reto } | { ok: false; error: string }
const bien = (reto: Reto): Resultado => ({ ok: true, reto })
const mal = (error: string): Resultado => ({ ok: false, error })

export interface DatosReto {
  retador: string
  retado: string
  companero?: string | null
  fecha?: string | null
  club?: string | null
  tipo: TipoPartido
  mensaje?: string
  penaId?: string | null
  revanchaDe?: string | null
}

export function validarDatosReto(d: DatosReto, ahora = Date.now()): string | null {
  if (d.retador === d.retado) return 'No puedes retarte a ti mismo.'
  if (d.companero && (d.companero === d.retador || d.companero === d.retado)) return 'Tu compañero no puede ser el rival.'
  if ((d.mensaje ?? '').trim().length > MAX_MENSAJE_RETO) return `El mensaje admite como máximo ${MAX_MENSAJE_RETO} caracteres.`
  if (d.fecha && Date.parse(d.fecha) < ahora) return 'La fecha debe ser futura.'
  return null
}

export function nuevoReto(id: string, d: DatosReto, ahora = new Date().toISOString()): Reto {
  const plazas: PlazaReto[] = [{ id: d.retador, lado: 'A', estado: 'aceptado' }, { id: d.retado, lado: 'B', estado: 'pendiente' }]
  if (d.companero) plazas.push({ id: d.companero, lado: 'A', estado: 'pendiente' })
  return {
    id, retador: d.retador, retado: d.retado, plazas, fecha: d.fecha || null, fechaPropuesta: null, club: d.club?.trim() || null, tipo: d.tipo,
    mensaje: (d.mensaje ?? '').trim(), penaId: d.penaId ?? null, revanchaDe: d.revanchaDe ?? null, estado: 'propuesto', creadoEn: ahora, actualizadoEn: ahora, partidoId: null, matchId: null,
  }
}

/** Si están las cuatro plazas y hay fecha futura, el reto queda confirmado. */
export function evaluar(r: Reto, ahora = Date.now()): Reto {
  if (r.estado === 'abierto' && completo(r) && r.fecha && Date.parse(r.fecha) > ahora) return { ...r, estado: 'confirmado' }
  return r
}

const tocar = (r: Reto, cambios: Partial<Reto>, ahora: string): Reto => ({ ...r, ...cambios, actualizadoEn: ahora })
const poner = (r: Reto, id: string, estado: EstadoPlaza): PlazaReto[] => r.plazas.map((p) => (p.id === id ? { ...p, estado } : p))

/** El retado acepta o rechaza el reto. */
export function responderReto(r: Reto, yo: string, aceptar: boolean, ahora = new Date().toISOString()): Resultado {
  if (yo !== r.retado || r.estado !== 'propuesto') return mal('Este reto ya no admite respuesta.')
  if (!aceptar) return bien(tocar(r, { estado: 'rechazado', plazas: poner(r, yo, 'rechazado') }, ahora))
  return bien(evaluar(tocar(r, { estado: 'abierto', plazas: poner(r, yo, 'aceptado') }, ahora), Date.parse(ahora)))
}

/** El retado propone otra hora; el retador la acepta (o el reto se cancela). */
export function proponerHora(r: Reto, yo: string, fecha: string, ahora = new Date().toISOString()): Resultado {
  if (yo !== r.retado || r.estado !== 'propuesto') return mal('Ya no puedes proponer otra hora.')
  if (Date.parse(fecha) < Date.parse(ahora)) return mal('La hora propuesta debe ser futura.')
  return bien(tocar(r, { estado: 'contrapropuesta', fechaPropuesta: fecha }, ahora))
}

export function responderHora(r: Reto, yo: string, aceptar: boolean, ahora = new Date().toISOString()): Resultado {
  if (yo !== r.retador || r.estado !== 'contrapropuesta' || !r.fechaPropuesta) return mal('No hay ninguna hora que responder.')
  if (!aceptar) return bien(tocar(r, { estado: 'cancelado', fechaPropuesta: null }, ahora))
  return bien(evaluar(tocar(r, { estado: 'abierto', fecha: r.fechaPropuesta, fechaPropuesta: null, plazas: poner(r, r.retado, 'aceptado') }, ahora), Date.parse(ahora)))
}

/** Fija la fecha de un reto aceptado «a convenir» (retador o retado). */
export function fijarFecha(r: Reto, yo: string, fecha: string, club?: string | null, ahora = new Date().toISOString()): Resultado {
  if ((yo !== r.retador && yo !== r.retado) || r.estado !== 'abierto' || r.fecha) return mal('No se puede fijar la fecha ahora.')
  if (Date.parse(fecha) < Date.parse(ahora)) return mal('La fecha debe ser futura.')
  return bien(evaluar(tocar(r, { fecha, club: club?.trim() || r.club }, ahora), Date.parse(ahora)))
}

/** Invita a un compañero: el retador a la pareja A; el retado (ya aceptado) a la B. */
export function invitarCompanero(r: Reto, yo: string, id: string, ahora = new Date().toISOString()): Resultado {
  if (!enNegociacion(r)) return mal('El reto ya no admite cambios.')
  const lado: Lado | null = yo === r.retador ? 'A' : yo === r.retado && r.estado === 'abierto' ? 'B' : null
  if (!lado) return mal('Solo puedes elegir a tu compañero.')
  if (compaDe(r, lado)) return mal('Ya tienes compañero.')
  if (id === r.retador || id === r.retado || r.plazas.some((p) => p.id === id && p.estado !== 'rechazado')) return mal('Ese jugador ya participa.')
  const plazas = [...r.plazas.filter((p) => p.id !== id), { id, lado, estado: 'pendiente' as EstadoPlaza }]
  return bien(tocar(r, { plazas }, ahora))
}

/** El compañero invitado acepta o rechaza su plaza. */
export function responderPlaza(r: Reto, yo: string, aceptar: boolean, ahora = new Date().toISOString()): Resultado {
  const p = plazaDe(r, yo)
  if (!p || p.estado !== 'pendiente' || yo === r.retado || yo === r.retador || !enNegociacion(r)) return mal('No tienes ninguna plaza que responder.')
  return bien(evaluar(tocar(r, { plazas: poner(r, yo, aceptar ? 'aceptado' : 'rechazado') }, ahora), Date.parse(ahora)))
}

export function cancelarReto(r: Reto, yo: string, ahora = new Date().toISOString()): Resultado {
  if (!esActivo(r)) return mal('El reto ya ha terminado.')
  if (yo !== r.retador && !(yo === r.retado && (r.estado === 'abierto' || r.estado === 'confirmado'))) return mal('No puedes cancelar este reto.')
  return bien(tocar(r, { estado: 'cancelado' }, ahora))
}

/* ------------------------------ Resultado y revancha ------------------------------ */

const mismoPar = (x: readonly string[], y: readonly string[]) => x.length === 2 && y.length === 2 && x.every((i) => y.includes(i))

/** ¿Es este partido el del reto? (mismos cuatro jugadores en las mismas parejas, jugado tras confirmarse). */
export function esPartidoDeReto(r: Reto, m: Match): boolean {
  if (m.estado !== 'finalizado' || !m.ganador || r.estado === 'rechazado' || r.estado === 'cancelado' || r.estado === 'caducado') return false
  const { A, B } = parejasReto(r)
  if (!A[1] || !B[1]) return false
  if (Date.parse(m.fecha) < Date.parse(r.creadoEn)) return false
  const a = A as string[]
  const b = B as string[]
  return (mismoPar(m.parejaA, a) && mismoPar(m.parejaB, b)) || (mismoPar(m.parejaA, b) && mismoPar(m.parejaB, a))
}

/** Partido registrado de un reto confirmado: el enlazado, o el último que coincide con las parejas. */
export function partidoDeReto(r: Reto, matches: Match[]): Match | null {
  if (r.matchId) return matches.find((m) => m.id === r.matchId) ?? null
  if (r.estado !== 'confirmado' && r.estado !== 'jugado') return null
  const c = matches.filter((m) => esPartidoDeReto(r, m)).sort((a, b) => b.fecha.localeCompare(a.fecha))
  return c[0] ?? null
}

export interface ResultadoReto {
  match: Match
  ganadora: Lado
  /** Parejas ganadora (siempre las del reto, no las del partido) */
  ganadores: [string, string]
  /** El resultado cuenta (confirmado); si no, está pendiente o en disputa */
  confirmado: boolean
}

export function resultadoDeReto(r: Reto, matches: Match[]): ResultadoReto | null {
  const m = partidoDeReto(r, matches)
  if (!m || !m.ganador || !esPartidoDeReto({ ...r, estado: 'jugado' }, m)) return null
  const { A, B } = parejasReto(r)
  const ladoA = mismoPar(m.parejaA, A as string[]) ? 'A' : 'B'
  const ganadoraReto: Lado = m.ganador === ladoA ? 'A' : 'B'
  const par = ganadoraReto === 'A' ? A : B
  return { match: m, ganadora: ganadoraReto, ganadores: [par[0], par[1]!], confirmado: cuenta(m) }
}

/** ¿Ganó `id` el reto? null si no hay resultado confirmado todavía. */
export function ganoReto(r: Reto, matches: Match[], id: string): boolean | null {
  const res = resultadoDeReto(r, matches)
  if (!res || !res.confirmado) return null
  const lado = plazaDe(r, id)?.lado
  return lado ? lado === res.ganadora : null
}

/** Reto «jugado» a ojos de la interfaz: confirmado con resultado enlazado/deducido. */
export function retoConResultado(r: Reto, matches: Match[]): Reto {
  if (r.estado !== 'confirmado') return r
  const m = partidoDeReto(r, matches)
  return m ? { ...r, estado: 'jugado', matchId: m.id } : r
}

/** Retos perdidos por `id` sobre los que aún puede pedir la revancha. */
export function retosParaRevancha(retos: Reto[], matches: Match[], id: string): Reto[] {
  return retos
    .map((r) => retoConResultado(r, matches))
    .filter((r) => r.estado === 'jugado' && ganoReto(r, matches, id) === false && (r.retador === id || r.retado === id))
    .filter((r) => !retos.some((x) => x.revanchaDe === r.id))
}

/** Datos para rellenar el formulario de revancha: reto al que ganó el rival principal. */
export function datosRevancha(r: Reto, yo: string): DatosReto {
  const miLado = plazaDe(r, yo)?.lado ?? 'A'
  const rival = miLado === 'A' ? r.retado : r.retador
  return { retador: yo, retado: rival, companero: compaDe(r, miLado) === yo ? principalDe(r, miLado) : compaDe(r, miLado), tipo: r.tipo, penaId: r.penaId, revanchaDe: r.id, club: r.club }
}

/* ------------------------------ Cara a cara ------------------------------ */

export interface EncuentroCara { match: Match; gana: boolean; relacion: 'contra' | 'con' }
export interface CaraACara {
  contra: { v: number; d: number }
  con: { v: number; d: number }
  /** Últimos 5 (contra y con), del más reciente al más antiguo */
  ultimos: EncuentroCara[]
  /** Racha en los enfrentamientos directos (V o D) */
  racha: { tipo: 'V' | 'D' | null; n: number }
}

export function caraACara(yo: string, otro: string, matches: Match[]): CaraACara {
  const res: EncuentroCara[] = []
  const ord = matches
    .filter((m) => m.estado === 'finalizado' && m.ganador && cuenta(m))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
  for (const m of ord) {
    const miLado: Lado | null = m.parejaA.includes(yo) ? 'A' : m.parejaB.includes(yo) ? 'B' : null
    if (!miLado) continue
    const suLado: Lado | null = m.parejaA.includes(otro) ? 'A' : m.parejaB.includes(otro) ? 'B' : null
    if (!suLado) continue
    res.push({ match: m, gana: m.ganador === miLado, relacion: suLado === miLado ? 'con' : 'contra' })
  }
  const contraL = res.filter((e) => e.relacion === 'contra')
  const cuentaVD = (l: EncuentroCara[]) => ({ v: l.filter((e) => e.gana).length, d: l.filter((e) => !e.gana).length })
  let tipo: 'V' | 'D' | null = null
  let n = 0
  for (let i = contraL.length - 1; i >= 0; i--) {
    const t = contraL[i].gana ? 'V' : 'D'
    if (tipo === null) { tipo = t; n = 1 } else if (t === tipo) n++
    else break
  }
  return { contra: cuentaVD(contraL), con: cuentaVD(res.filter((e) => e.relacion === 'con')), ultimos: [...res].reverse().slice(0, 5), racha: { tipo, n } }
}

/* ------------------------------ Listas ------------------------------ */

/** Retos recibidos que esperan mi respuesta (retado, hora propuesta al retador o plaza de compañero), sin caducar. */
export function retosPendientesDeMi(retos: Reto[], yo: string, ahora = Date.now()): Reto[] {
  return retos.map((r) => conEstadoEfectivo(r, ahora)).filter((r) => accionesDisponibles(r, yo).some((a) => a === 'aceptar' || a === 'aceptar_hora' || a === 'responder_plaza'))
}
/** Retos enviados por mí que siguen abiertos */
export const retosEnviadosPendientes = (retos: Reto[], yo: string, ahora = Date.now()) =>
  retos.map((r) => conEstadoEfectivo(r, ahora)).filter((r) => r.retador === yo && (r.estado === 'propuesto' || r.estado === 'contrapropuesta'))

export const ordenarRetos = (retos: Reto[]) => [...retos].sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn) || a.id.localeCompare(b.id))

/** ¿Puedo retar (o elegir de compañero) a `otro`? Amigos, o miembros de una misma peña, y sin haberlo bloqueado. */
export function puedeRetar(yo: string, otro: string, d: { amigos: string[]; bloqueados: string[]; penas: { miembros: { id: string }[] }[] }): boolean {
  if (yo === otro || d.bloqueados.includes(otro)) return false
  return d.amigos.includes(otro) || d.penas.some((p) => p.miembros.some((m) => m.id === yo) && p.miembros.some((m) => m.id === otro))
}
