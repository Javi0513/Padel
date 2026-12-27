/**
 * Reservas de pista: lectura y acciones. Con Supabase usa las funciones de 0018_reservas.sql (el precio y las reglas los pone el
 * servidor); sin él (modo local y demo) se simulan en localStorage con las mismas reglas de lib/reservas.ts.
 */
import { useCallback, useEffect, useState } from 'react'
import { clave } from '../lib/entorno'
import { clubPlanVigente, pistasReservablesMax } from '../lib/planes'
import {
  calcularDisponibilidad, comprobarReserva, formasDe, limpiarConfig, traducirErrorReserva, validarConfig,
  pistasQueCuentan, superaMaximoPistas,
  type CodigoReserva, type ConfigReservas, type DatosPago, type Disponibilidad, type EstadoReserva, type FormaPago, type MotivoBloqueo, type Pista,
} from '../lib/reservas'
import { modoRemoto, supabase } from '../lib/supabase'
import { getClubes, type Res } from './clubes'
import { CLUB_RESERVAS_DEMO, CONFIG_DEMO, PISTAS_DEMO, sembrarReservasDemo, type ReservaLocal } from './reservasDemo'
import { getState } from './store'
import { DEMO_ID } from './types'

export interface InfoReservas {
  activo: boolean
  duraciones: number[]
  antelacion_dias: number
  horas_cancelacion: number
  max_futuras: number
  formas: FormaPago[]
}
export interface MiReserva {
  id: string
  codigo: string
  club_id: string
  club: string
  pista: string
  inicio: string
  fin: string
  precio: number
  estado: EstadoReserva
  forma_pago: FormaPago | null
  horas_cancelacion: number
  cancelada_por_club: boolean
  /** Datos de cobro del club: solo en reservas pendientes de pago */
  pago: DatosPago | null
}
export interface ReservaDia {
  id: string
  pista_id: string
  inicio: string
  fin: string
  precio: number
  estado: EstadoReserva
  forma_pago: FormaPago | null
  codigo: string
  tipo: 'reserva' | 'bloqueo'
  motivo: MotivoBloqueo | null
  nota: string | null
  creada: string
  pagada_en: string | null
  /** Nombre visible de quien reservó (null en bloqueos) */
  nombre: string | null
}
export interface PistaEdit extends Omit<Pista, 'id'> { id?: string }
export interface ConfigGestor {
  config: ConfigReservas | null
  pistas: Pista[]
  plan_vigente: string | null
  /** 0019: máximo de pistas reservables (null = sin límite, en la prueba). Ausente si el servidor no tiene 0019. */
  pistas_max?: number | null
  pistas_extra?: number
  en_prueba?: boolean
}

const bien = <T,>(valor: T): Res<T> => ({ ok: true, valor })
const mal = (error: string): Res<never> => ({ ok: false, error })
const malCodigo = (c: CodigoReserva) => mal(traducirErrorReserva(c))

/* ---------------------------- Modo local / demo ---------------------------- */

const CLAVE = clave('palazo-reservas-demo-v1')
interface DatosDemo { sembrado: string; configs: Record<string, { config: ConfigReservas; pistas: Pista[] }>; reservas: ReservaLocal[] }
let demo: DatosDemo | null = null

function leer(): DatosDemo {
  const hoy = new Date().toDateString()
  if (!demo) {
    try {
      const raw = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as DatosDemo | null
      if (raw?.configs && Array.isArray(raw.reservas)) demo = raw
    } catch { /* se siembra de nuevo */ }
    demo ??= { sembrado: '', configs: { [CLUB_RESERVAS_DEMO]: { config: CONFIG_DEMO, pistas: PISTAS_DEMO } }, reservas: [] }
  }
  if (demo.sembrado !== hoy) {
    // Las de ejemplo se mueven con el calendario; las hechas a mano se conservan.
    const propias = demo.reservas.filter((r) => !r.id.startsWith('seed-'))
    const libres = sembrarReservasDemo().filter((s) => !propias.some((p) => p.pista_id === s.pista_id && p.estado !== 'cancelada' && p.inicio < s.fin && p.fin > s.inicio))
    demo = { ...demo, sembrado: hoy, reservas: [...libres, ...propias] }
    guardar()
  }
  return demo
}
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(demo)) } catch { /* sin almacenamiento */ } }

export function restablecerReservasDemo() {
  if (modoRemoto) return
  demo = null
  try { localStorage.removeItem(CLAVE) } catch { /* sin almacenamiento */ }
}

const yo = () => getClubes().yo ?? DEMO_ID
const clubDe = (id: string) => getClubes().clubes.find((c) => c.id === id)
const esGestor = (clubId: string) => clubDe(clubId)?.creadoPor === yo()
const activas = (clubId: string) => {
  const c = clubDe(clubId)
  return !!leer().configs[clubId]?.config.activo && !!c?.creadoPor && !!c.verificado && !!clubPlanVigente(c)
}
// En la demo ningún club tiene pistas extra contratadas.
const maxPistas = (clubId: string) => pistasReservablesMax(clubDe(clubId))
const nombreDe = (id: string | null) => getState().players.find((p) => p.id === id)?.nombre ?? 'Jugador eliminado'
const nuevoCodigo = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('')

function comoMia(r: ReservaLocal): MiReserva {
  const d = leer().configs[r.club_id]
  const c = d?.config
  const pago: DatosPago | null = r.estado === 'pendiente_pago' && Date.parse(r.fin) > Date.now() && c ? {
    ...(r.forma_pago === 'bizum' && c.pago_bizum ? { bizum: c.pago_bizum } : {}),
    ...(r.forma_pago === 'transferencia' && c.pago_iban ? { iban: c.pago_iban, titular: c.pago_titular ?? undefined } : {}),
    ...(r.forma_pago === 'enlace' && c.pago_enlace ? { enlace: c.pago_enlace } : {}),
    ...(c.instrucciones ? { instrucciones: c.instrucciones } : {}),
  } : null
  return {
    id: r.id, codigo: r.codigo, club_id: r.club_id, club: clubDe(r.club_id)?.nombre ?? 'Club', pista: d?.pistas.find((p) => p.id === r.pista_id)?.nombre ?? 'Pista',
    inicio: r.inicio, fin: r.fin, precio: r.precio, estado: r.estado, forma_pago: r.forma_pago, horas_cancelacion: c?.horas_cancelacion ?? 24,
    cancelada_por_club: !!r.cancelada_por && r.cancelada_por !== r.jugador, pago,
  }
}

/* ---------------------------- Servidor ---------------------------- */

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<Res<T>> {
  try {
    const r = await supabase!.rpc(fn, args)
    if (!r.error) return bien(r.data as T)
    // El límite de pistas (PL044) trae el detalle con los números
    return mal((r.error.code === 'PL044' && r.error.details) || traducirErrorReserva(r.error.message ?? '', r.error.code))
  } catch (e) {
    return mal(traducirErrorReserva(String((e as Error)?.message ?? e)))
  }
}
const remoto = () => modoRemoto && !!supabase

/* ---------------------------- Jugador ---------------------------- */

export async function infoReservas(clubId: string): Promise<Res<InfoReservas>> {
  if (remoto()) return rpc('reservas_info', { p_club: clubId })
  if (!activas(clubId)) return bien({ activo: false, duraciones: [], antelacion_dias: 0, horas_cancelacion: 0, max_futuras: 0, formas: [] })
  const c = leer().configs[clubId].config
  return bien({ activo: true, duraciones: c.duraciones, antelacion_dias: c.antelacion_dias, horas_cancelacion: c.horas_cancelacion, max_futuras: c.max_futuras, formas: formasDe(c) })
}

export async function disponibilidadDia(clubId: string, fecha: string): Promise<Res<Disponibilidad>> {
  if (remoto()) return rpc('disponibilidad', { p_club: clubId, p_fecha: fecha })
  if (!activas(clubId)) return malCodigo('reservas_no_activas')
  const { config, pistas } = leer().configs[clubId]
  return bien(calcularDisponibilidad(config, pistasQueCuentan(pistas, maxPistas(clubId)), leer().reservas.filter((r) => r.club_id === clubId), fecha))
}

export async function reservar(o: { clubId: string; pistaId: string; inicio: string; duracion: number; forma: FormaPago }): Promise<Res<MiReserva>> {
  if (remoto()) return rpc('reservar', { p_pista: o.pistaId, p_inicio: o.inicio, p_duracion: o.duracion, p_forma_pago: o.forma })
  if (!activas(o.clubId)) return malCodigo('reservas_no_activas')
  const d = leer()
  const { config, pistas } = d.configs[o.clubId]
  const pista = pistas.find((p) => p.id === o.pistaId)
  if (!pista) return malCodigo('reserva_no_existe')
  if (pista.activa && !pistasQueCuentan(pistas, maxPistas(o.clubId)).includes(pista)) return malCodigo('reserva_pista_no_admite')
  const jugador = yo()
  const inicio = Date.parse(o.inicio)
  const c = comprobarReserva({
    config, pista, inicio, duracion: o.duracion, forma: o.forma, ocupado: d.reservas.filter((r) => r.club_id === o.clubId),
    misFuturas: d.reservas.filter((r) => r.club_id === o.clubId && r.jugador === jugador && r.tipo === 'reserva' && r.estado !== 'cancelada' && Date.parse(r.inicio) > Date.now()).length,
  })
  if (!c.ok) return malCodigo(c.error)
  const r: ReservaLocal = {
    id: `res-${Date.now().toString(36)}-${nuevoCodigo()}`, club_id: o.clubId, pista_id: o.pistaId, jugador, inicio: new Date(inicio).toISOString(),
    fin: new Date(inicio + o.duracion * 60000).toISOString(), precio: c.precio, estado: 'pendiente_pago', forma_pago: o.forma, codigo: nuevoCodigo(),
    tipo: 'reserva', motivo: null, nota: null, creada: new Date().toISOString(), cancelada_por: null, pagada_en: null,
  }
  d.reservas.push(r)
  guardar()
  return bien(comoMia(r))
}

export async function misReservas(): Promise<Res<MiReserva[]>> {
  if (remoto()) return rpc('mis_reservas')
  const desde = Date.now() - 60 * 86400000
  return bien(leer().reservas.filter((r) => r.jugador === yo() && r.tipo === 'reserva' && Date.parse(r.inicio) > desde)
    .sort((a, b) => a.inicio.localeCompare(b.inicio)).map(comoMia))
}

export async function cancelarReserva(id: string): Promise<Res<unknown>> {
  if (remoto()) return rpc('cancelar_reserva', { p_reserva: id })
  const r = leer().reservas.find((x) => x.id === id)
  if (!r) return malCodigo('reserva_no_existe')
  const gestor = esGestor(r.club_id)
  if (!gestor && r.jugador !== yo()) return malCodigo('reserva_no_existe')
  if (r.estado === 'cancelada') return malCodigo('reserva_estado')
  const horas = leer().configs[r.club_id]?.config.horas_cancelacion ?? 24
  if (!gestor && Date.now() > Date.parse(r.inicio) - horas * 3600000) return malCodigo('reserva_fuera_plazo')
  r.estado = 'cancelada'; r.cancelada_por = yo(); r.cancelada_en = new Date().toISOString()
  guardar()
  return bien(null)
}

/* ---------------------------- Gestor ---------------------------- */

export async function configGestor(clubId: string): Promise<Res<ConfigGestor>> {
  if (remoto()) return rpc('club_reservas_config_ver', { p_club: clubId })
  if (!esGestor(clubId)) return malCodigo('club_no_editable')
  const d = leer().configs[clubId]
  const c = clubDe(clubId)
  return bien({
    config: d?.config ?? null, pistas: d?.pistas ?? [], plan_vigente: c ? clubPlanVigente(c) : null,
    pistas_max: maxPistas(clubId), pistas_extra: 0, en_prueba: !!clubPlanVigente(c) && c?.planOrigen === 'prueba',
  })
}

export async function guardarReservas(clubId: string, config: ConfigReservas, pistas: PistaEdit[]): Promise<Res<unknown>> {
  const limpia = limpiarConfig(config)
  const lista = pistas.map((p) => ({ ...p, nombre: p.nombre.trim() }))
  if (Object.keys(validarConfig(limpia, lista)).length) return malCodigo('reservas_config_invalida')
  if (remoto()) return rpc('club_guardar_reservas', { p_club: clubId, p_config: limpia, p_pistas: lista })
  if (!esGestor(clubId)) return malCodigo('club_no_editable')
  if (limpia.activo && !clubDe(clubId)?.verificado) return malCodigo('club_sin_verificar')
  const d = leer()
  const antes = d.configs[clubId]
  if (superaMaximoPistas({
    activo: limpia.activo, activas: lista.filter((p) => p.activa).length, max: maxPistas(clubId),
    antesActivo: !!antes?.config.activo, antesActivas: antes?.pistas.filter((p) => p.activa).length ?? 0,
  })) return malCodigo('pistas_limite')
  const nuevas: Pista[] = lista.map((p) => ({ ...p, id: p.id ?? `pista-${nuevoCodigo()}` }))
  const fuera = (d.configs[clubId]?.pistas ?? []).filter((p) => !nuevas.some((n) => n.id === p.id) && d.reservas.some((r) => r.pista_id === p.id))
  d.configs[clubId] = { config: limpia, pistas: [...nuevas, ...fuera.map((p) => ({ ...p, activa: false }))] }
  guardar()
  return bien(null)
}

export async function reservasDia(clubId: string, fecha: string, desde: number, hasta: number): Promise<Res<ReservaDia[]>> {
  if (remoto()) return rpc('club_reservas_dia', { p_club: clubId, p_fecha: fecha })
  if (!esGestor(clubId)) return malCodigo('club_no_editable')
  return bien(leer().reservas
    .filter((r) => r.club_id === clubId && r.estado !== 'cancelada' && Date.parse(r.inicio) < hasta && Date.parse(r.fin) > desde)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
    .map((r) => ({
      id: r.id, pista_id: r.pista_id, inicio: r.inicio, fin: r.fin, precio: r.precio, estado: r.estado, forma_pago: r.forma_pago, codigo: r.codigo,
      tipo: r.tipo, motivo: r.motivo, nota: r.nota, creada: r.creada, pagada_en: r.pagada_en, nombre: r.tipo === 'reserva' ? nombreDe(r.jugador) : null,
    })))
}

export async function marcarPagada(id: string, pagada: boolean): Promise<Res<unknown>> {
  if (remoto()) return rpc(pagada ? 'club_marcar_pagada' : 'club_desmarcar_pagada', { p_reserva: id })
  const r = leer().reservas.find((x) => x.id === id)
  if (!r) return malCodigo('reserva_no_existe')
  if (!esGestor(r.club_id)) return malCodigo('club_no_editable')
  if (r.tipo !== 'reserva' || r.estado !== (pagada ? 'pendiente_pago' : 'pagada')) return malCodigo('reserva_estado')
  r.estado = pagada ? 'pagada' : 'pendiente_pago'
  r.pagada_en = pagada ? new Date().toISOString() : null
  guardar()
  return bien(null)
}

export async function bloquear(o: { clubId: string; pistaId: string; inicio: string; fin: string; motivo: MotivoBloqueo; nota: string }): Promise<Res<unknown>> {
  if (remoto()) return rpc('club_bloquear', { p_pista: o.pistaId, p_inicio: o.inicio, p_fin: o.fin, p_motivo: o.motivo, p_nota: o.nota.trim() || null })
  if (!esGestor(o.clubId)) return malCodigo('club_no_editable')
  const d = leer()
  if (!(Date.parse(o.fin) > Date.parse(o.inicio))) return malCodigo('reservas_config_invalida')
  if (d.reservas.some((r) => r.pista_id === o.pistaId && r.estado !== 'cancelada' && r.inicio < o.fin && r.fin > o.inicio)) return malCodigo('reserva_solapada')
  d.reservas.push({
    id: `blo-${Date.now().toString(36)}-${nuevoCodigo()}`, club_id: o.clubId, pista_id: o.pistaId, jugador: null, inicio: o.inicio, fin: o.fin, precio: 0,
    estado: 'pendiente_pago', forma_pago: null, codigo: nuevoCodigo(), tipo: 'bloqueo', motivo: o.motivo, nota: o.nota.trim().slice(0, 100) || null,
    creada: new Date().toISOString(), cancelada_por: null, pagada_en: null,
  })
  guardar()
  return bien(null)
}

export async function desbloquear(id: string): Promise<Res<unknown>> {
  if (remoto()) return rpc('club_desbloquear', { p_reserva: id })
  const r = leer().reservas.find((x) => x.id === id)
  if (!r || r.tipo !== 'bloqueo') return malCodigo('reserva_no_existe')
  if (!esGestor(r.club_id)) return malCodigo('club_no_editable')
  r.estado = 'cancelada'; r.cancelada_por = yo()
  guardar()
  return bien(null)
}

/** Carga asíncrona con recarga; `deps` identifica qué se está pidiendo. */
export function useCarga<T>(pedir: () => Promise<Res<T>>, deps: string): { datos: T | null; error: string | null; recargar: () => void } {
  const [estado, setEstado] = useState<{ deps: string; datos: T | null; error: string | null }>({ deps: '', datos: null, error: null })
  const [vez, setVez] = useState(0)
  useEffect(() => {
    let vivo = true
    void pedir().then((r) => { if (vivo) setEstado(r.ok ? { deps, datos: r.valor, error: null } : { deps, datos: null, error: r.error }) })
    return () => { vivo = false }
  }, [deps, vez]) // `pedir` cambia en cada render: manda `deps`
  const recargar = useCallback(() => setVez((v) => v + 1), [])
  return estado.deps === deps ? { datos: estado.datos, error: estado.error, recargar } : { datos: null, error: null, recargar }
}
