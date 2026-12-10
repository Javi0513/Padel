/**
 * Acciones de los retos. Con Supabase usan las funciones de 0007_retos_logros.sql; sin él (modo local/demo) aplican las mismas
 * reglas (lib/retos.ts) sobre los datos de ejemplo y simulan que los demás responden a los 3 segundos.
 * Al quedar confirmado un reto se crea el partido abierto completo (servidor: reto_evaluar; demo: aquí) con su chat.
 */
import { modoRemoto } from '../lib/supabase'
import {
  cancelarReto, enNegociacion, fijarFecha, invitarCompanero, nuevoReto, proponerHora, responderHora, responderPlaza, responderReto, validarDatosReto,
  type DatosReto, type Reto, type Resultado,
} from '../lib/retos'
import type { Match, OpenMatch, SetScore } from './types'
import { avisar } from './avisos'
import { registrarPartido } from './acciones'
import { demoActual, fallo, mutarDemo, nombrePila, ok, rpc, uidSocial, usuarioSocial, type Res } from './social'
import { getState, setState } from './store'

const f = (iso?: string | null) => iso ?? null

/* ====================================================================== */
/* Demo: aplicar reglas, crear el partido y simular a los demás            */
/* ====================================================================== */

/** Crea el partido abierto completo de un reto recién confirmado (sin duplicar lógica: es un OpenMatch normal). */
function crearPartidoDeReto(r: Reto): Reto {
  if (r.estado !== 'confirmado' || r.partidoId || !r.fecha) return r
  const id = uidSocial('o')
  const abierto: OpenMatch = {
    id, creador: r.retador, fecha: r.fecha, club: r.club ?? 'Club por decidir', lat: 40.4, lng: -3.7, nivelMin: 1, nivelMax: 7,
    jugadores: r.plazas.filter((p) => p.estado === 'aceptado').map((p) => p.id), tipo: r.tipo, duracionMin: 90, solicitudes: [], ...(r.penaId ? { penaId: r.penaId } : {}),
  }
  setState((s) => ({ ...s, abiertos: [abierto, ...s.abiertos] }))
  return { ...r, partidoId: id }
}

function guardarDemoReto(r: Reto) {
  const con = crearPartidoDeReto(r)
  mutarDemo((d) => ({ ...d, retos: d.retos.map((x) => (x.id === con.id ? con : x)) }))
  return con
}

function aplicarDemo(id: string, accion: (r: Reto) => Resultado): Res<Reto> {
  const r = demoActual().retos.find((x) => x.id === id)
  if (!r) return fallo('Ese reto ya no existe.')
  const res = accion(r)
  if (!res.ok) return fallo(res.error)
  const antes = r.estado
  const con = guardarDemoReto(res.reto)
  if (antes !== 'confirmado' && con.estado === 'confirmado') avisar('Reto confirmado: ya tenéis partido y chat')
  return ok(con)
}

/** Candidato a compañero del retado en la simulación: otro jugador que no participe. */
function companeroSimulado(r: Reto): string | null {
  const ocupados = new Set(r.plazas.map((p) => p.id))
  return getState().players.find((p) => !ocupados.has(p.id) && p.id !== 'eliminado')?.id ?? null
}

/** Los demás (no yo) hacen lo que les toca: aceptar el reto, elegir compañero, aceptar plazas o la hora propuesta. */
function pasoSimulado(id: string) {
  const yo = usuarioSocial()
  const inicial = demoActual().retos.find((x) => x.id === id)
  if (!inicial || !yo || !enNegociacion(inicial)) return
  let r: Reto = inicial
  const hecho: string[] = []
  const paso = (res: Resultado) => { if (res.ok) r = res.reto }
  if (r.retado !== yo && r.estado === 'propuesto') { paso(responderReto(r, r.retado, true)); hecho.push(`${nombrePila(r.retado)} ha aceptado tu reto`) }
  if (r.retador !== yo && r.estado === 'contrapropuesta') paso(responderHora(r, r.retador, true))
  if (r.retado !== yo && r.estado === 'abierto' && !r.plazas.some((p) => p.lado === 'B' && p.id !== r.retado && p.estado !== 'rechazado')) {
    const c = companeroSimulado(r)
    if (c) paso(invitarCompanero(r, r.retado, c))
  }
  for (const p of [...r.plazas]) {
    if (p.id !== yo && p.id !== r.retado && p.id !== r.retador && p.estado === 'pendiente') paso(responderPlaza(r, p.id, true))
  }
  const antes = demoActual().retos.find((x) => x.id === id)
  if (!antes || JSON.stringify(antes) === JSON.stringify(r)) return
  const con = guardarDemoReto(r)
  for (const m of hecho) avisar(m)
  if (antes.estado !== 'confirmado' && con.estado === 'confirmado') avisar('Reto confirmado: ya tenéis partido y chat')
  else if (con.estado === 'abierto' && !con.fecha) avisar('Reto aceptado: fijad fecha y hora para confirmarlo')
}

const simular = (id: string) => { setTimeout(() => pasoSimulado(id), 3000) }

/* ====================================================================== */
/* Acciones                                                                */
/* ====================================================================== */

export interface DatosNuevoReto { retado: string; companero?: string | null; fecha?: string | null; club?: string | null; tipo: 'amistoso' | 'competitivo'; mensaje?: string; penaId?: string | null; revanchaDe?: string | null }

/** Crea un reto. Devuelve su id. */
export async function crearReto(d: DatosNuevoReto): Promise<Res<string>> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  const datos: DatosReto = { retador: yo, ...d }
  const e = validarDatosReto(datos)
  if (e) return fallo(e)
  if (modoRemoto) {
    return rpc<string>('reto_crear', {
      p_retado: d.retado, p_companero: d.companero ?? null, p_fecha: f(d.fecha), p_club: d.club?.trim() || null, p_tipo: d.tipo,
      p_mensaje: (d.mensaje ?? '').trim(), p_pena: d.penaId ?? null, p_revancha_de: d.revanchaDe ?? null,
    })
  }
  if (demoActual().retos.some((r) => r.retador === yo && r.retado === d.retado && (r.estado === 'propuesto' || r.estado === 'contrapropuesta'))) return fallo('Ya tienes un reto pendiente con este jugador.')
  const r = nuevoReto(uidSocial('reto'), datos)
  mutarDemo((x) => ({ ...x, retos: [r, ...x.retos] }))
  simular(r.id)
  return ok(r.id)
}

/** El retado (yo) acepta o rechaza. */
export async function responderRetoRecibido(id: string, aceptar: boolean): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_responder', { p_reto: id, p_aceptar: aceptar }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => responderReto(x, yo, aceptar))
  if (r.ok && aceptar) simular(id)
  return r.ok ? ok(undefined) : r
}

export async function proponerOtraHora(id: string, fecha: string): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_proponer_hora', { p_reto: id, p_fecha: fecha }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => proponerHora(x, yo, fecha))
  if (r.ok) simular(id)
  return r.ok ? ok(undefined) : r
}

/** El retador (yo) acepta o rechaza la hora propuesta por el retado. */
export async function responderHoraPropuesta(id: string, aceptar: boolean): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_responder_hora', { p_reto: id, p_aceptar: aceptar }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => responderHora(x, yo, aceptar))
  if (r.ok && aceptar) simular(id)
  return r.ok ? ok(undefined) : r
}

export async function fijarFechaReto(id: string, fecha: string, club?: string | null): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_fijar_fecha', { p_reto: id, p_fecha: fecha, p_club: club?.trim() || null }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => fijarFecha(x, yo, fecha, club))
  if (r.ok) simular(id)
  return r.ok ? ok(undefined) : r
}

/** Invita a mi compañero (el retador a la pareja A; el retado, tras aceptar, a la B). */
export async function invitarCompaneroReto(id: string, jugador: string): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_invitar', { p_reto: id, p_usuario: jugador }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => invitarCompanero(x, yo, jugador))
  if (r.ok) simular(id)
  return r.ok ? ok(undefined) : r
}

/** Acepto o rechazo mi plaza de compañero. */
export async function responderPlazaReto(id: string, aceptar: boolean): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_responder_plaza', { p_reto: id, p_aceptar: aceptar }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => responderPlaza(x, yo, aceptar))
  if (r.ok) simular(id)
  return r.ok ? ok(undefined) : r
}

export async function cancelarRetoPropio(id: string): Promise<Res> {
  const yo = usuarioSocial()
  if (!yo) return fallo('No hay sesión.')
  if (modoRemoto) { const r = await rpc('reto_cancelar', { p_reto: id }); return r.ok ? ok(undefined) : r }
  const r = aplicarDemo(id, (x) => cancelarReto(x, yo))
  if (r.ok && r.valor.partidoId) setState((s) => ({ ...s, abiertos: s.abiertos.filter((o) => o.id !== r.valor.partidoId) }))
  return r.ok ? ok(undefined) : r
}

/**
 * Registra el resultado del reto con el flujo normal de partidos (pendiente de confirmación por la pareja rival).
 * El reto queda enlazado al partido: el servidor lo hace con un disparador; en demo, aquí.
 */
export function registrarResultadoReto(r: Reto, sets: SetScore[], ganador: 'A' | 'B'): Match {
  const a = r.plazas.filter((p) => p.lado === 'A' && p.estado === 'aceptado').map((p) => p.id)
  const b = r.plazas.filter((p) => p.lado === 'B' && p.estado === 'aceptado').map((p) => p.id)
  const match = registrarPartido({ fecha: new Date().toISOString(), parejaA: [a[0], a[1]], parejaB: [b[0], b[1]], sets, ganador, tipo: r.tipo, ...(r.club ? { club: r.club } : {}) })
  if (!modoRemoto) {
    mutarDemo((x) => ({ ...x, retos: x.retos.map((q) => (q.id === r.id ? { ...q, estado: 'jugado', matchId: match.id, actualizadoEn: new Date().toISOString() } : q)) }))
  }
  return match
}
