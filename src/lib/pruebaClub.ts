import { CONTACTO } from '../brand'
import { diasHasta, fechaConAnio, sinFechaDeFin, textoDias } from './miPlan'
import {
  NOMBRE_PLAN_CLUB, PISTAS_INCLUIDAS, PRUEBA_CLUB_DIAS, clubPlanVigente, cuotaClub, euros, type InfoPlanClub, type Periodo, type PlanClub,
} from './planes'

/**
 * Prueba gratis de un plan de club (v0.23): quién puede probar, cómo se muestra el plan de un club y la solicitud de
 * «Contratar». Lógica pura (sin React ni red). El servidor repite las reglas en supabase/migrations/0014_prueba_club.sql.
 */

/** Aviso destacado cuando al plan del club le quedan estos días o menos. */
export const AVISO_CLUB_DIAS = 3
const DIA = 86400000

/** Lo que hace falta de un club para estas reglas (la `Club` de lib/clubes.ts lo cumple). */
export interface ClubConPlan extends InfoPlanClub {
  id: string
  nombre: string
  municipio?: string
  creadoPor: string | null
  pruebaUsada?: boolean
}

/** Clubes que gestiona (creó) el usuario. */
export const clubesGestionados = <C extends Pick<ClubConPlan, 'creadoPor'>>(clubes: readonly C[], uid: string | null | undefined): C[] =>
  uid ? clubes.filter((c) => c.creadoPor === uid) : []

/** ¿Tiene el club un plan sin caducar? (aunque aún no valga por no estar verificado) */
export function tienePlanSinCaducar(c: InfoPlanClub, ahora: number = Date.now()): boolean {
  if (!c.clubPlan) return false
  if (!c.planHasta) return true
  const t = Date.parse(c.planHasta)
  return !Number.isFinite(t) || t > ahora
}

export interface PuedeProbar { ok: boolean; motivo?: string }

/** ¿Puede este usuario empezar la prueba en este club? Solo el creador, una vez por usuario, una vez por club y sin plan en curso. */
export function puedeProbarClub(c: ClubConPlan, uid: string | null | undefined, usuarioYaUso: boolean, ahora: number = Date.now()): PuedeProbar {
  if (!uid || c.creadoPor !== uid) return { ok: false, motivo: 'Solo puede probarlo quien añadió el club.' }
  if (usuarioYaUso) return { ok: false, motivo: 'Ya has usado tu prueba de club.' }
  if (tienePlanSinCaducar(c, ahora)) return { ok: false, motivo: 'Este club ya tiene un plan.' }
  if (c.pruebaUsada) return { ok: false, motivo: 'Este club ya usó su prueba.' }
  return { ok: true }
}

/**
 * Botón de las tarjetas Club y Club Pro: «Probar 14 días gratis» mientras el usuario pueda probar en algún club suyo (o aún no
 * tenga ninguno: se le explica cómo proponer uno); «Contratar» si ya gastó su prueba o todos sus clubes ya tienen plan o prueba usada.
 */
export function modoBotonClub(clubes: readonly ClubConPlan[], uid: string | null | undefined, usuarioYaUso: boolean, ahora: number = Date.now()): 'probar' | 'contratar' {
  if (usuarioYaUso) return 'contratar'
  const mios = clubesGestionados(clubes, uid)
  if (mios.length === 0) return 'probar'
  return mios.some((c) => puedeProbarClub(c, uid, false, ahora).ok) ? 'probar' : 'contratar'
}

/** Fecha (ISO) de fin de una prueba de club que empieza ahora. */
export const finPruebaClub = (ahora: number = Date.now()): string => new Date(ahora + PRUEBA_CLUB_DIAS * DIA).toISOString()

export type EstadoPlanClub = 'sin_plan' | 'prueba' | 'pago' | 'regalo' | 'sin_verificar' | 'caducado'

export interface TuPlanClub {
  estado: EstadoPlanClub
  plan: PlanClub | null
  dias: number
  /** «Club Pro de prueba desde 1 dic 2026 hasta 15 dic 2026 · quedan 14 días» */
  texto: string
  /** Aviso destacado (fin cercano), o null */
  aviso: string | null
  /** Hay que ofrecer «Contratar» */
  contratar: boolean
}

/** Estado y textos del plan de un club (página del club para su gestor y «Tu plan» de Cuenta). */
export function tuPlanClub(c: InfoPlanClub, ahora: number = Date.now()): TuPlanClub {
  const vigente = clubPlanVigente(c, ahora)
  const nombre = c.clubPlan ? NOMBRE_PLAN_CLUB[c.clubPlan] : ''
  const f = (iso: string | null | undefined) => (iso ? fechaConAnio(iso) : '')
  const desde = c.planDesde ? ` desde ${f(c.planDesde)}` : ''
  const dias = diasHasta(c.planHasta, ahora)
  if (!c.clubPlan) return { estado: 'sin_plan', plan: null, dias: 0, texto: 'Plan gratuito', aviso: null, contratar: false }
  if (!tienePlanSinCaducar(c, ahora)) {
    return { estado: 'caducado', plan: c.clubPlan, dias: 0, texto: `${c.planOrigen === 'prueba' ? `La prueba de ${nombre}` : `Tu plan ${nombre}`} terminó el ${f(c.planHasta)}. Vuelve al plan gratuito.`, aviso: null, contratar: true }
  }
  if (!vigente) {
    return { estado: 'sin_verificar', plan: c.clubPlan, dias, texto: `${nombre} contratado${desde}: se activa cuando el club esté verificado`, aviso: null, contratar: false }
  }
  const estado: EstadoPlanClub = c.planOrigen === 'prueba' ? 'prueba' : c.planOrigen === 'regalo' ? 'regalo' : 'pago'
  const cola = !c.planHasta || sinFechaDeFin(c.planHasta) ? ' · sin fecha de fin' : ` hasta ${f(c.planHasta)} · ${textoDias(dias)}`
  const etiqueta = estado === 'prueba' ? `${nombre} de prueba` : estado === 'regalo' ? `${nombre} regalado` : nombre
  const corto = !!c.planHasta && !sinFechaDeFin(c.planHasta) && dias <= AVISO_CLUB_DIAS
  const cuando = dias === 1 ? 'mañana' : `en ${dias} días`
  const aviso = !corto ? null : estado === 'prueba'
    ? `La prueba de tu club termina ${cuando}. Después vuelve al plan gratuito, sin ningún cobro.`
    : `El plan de tu club termina ${cuando}. Después vuelve al plan gratuito.`
  return { estado, plan: c.clubPlan, dias, texto: `${etiqueta}${desde}${cola}`.replace(/\s+/g, ' '), aviso, contratar: corto }
}

/* ---------- Contratar (solicitud por correo) ---------- */

export interface DatosSolicitud {
  club: { nombre: string; municipio?: string }
  plan: PlanClub
  periodo: Periodo
  /** Nombre o correo de quien lo pide (no se incluye el teléfono) */
  usuario: string
  /** Pistas reservables extra que se quieren contratar */
  pistasExtra?: number
}

/** Precio del plan de club elegido en el periodo (para el resumen y el correo). */
export const precioPlanClub = (plan: PlanClub, periodo: Periodo, pistasExtra = 0): number => cuotaClub(plan, periodo, pistasExtra)

/** Resumen de la solicitud de «Contratar»: asunto, cuerpo y enlace mailto al contacto de la app. */
export function solicitudContratar(d: DatosSolicitud): { asunto: string; cuerpo: string; href: string; precio: string } {
  const nombre = NOMBRE_PLAN_CLUB[d.plan]
  const precio = `${euros(precioPlanClub(d.plan, d.periodo, d.pistasExtra))}${d.periodo === 'anual' ? '/año' : '/mes'}`
  const asunto = `Palazo ${nombre}: contratar para ${d.club.nombre}`
  const cuerpo = [
    'Hola, quiero contratar un plan de club en Palazo.',
    '',
    `Club: ${d.club.nombre}${d.club.municipio ? ` (${d.club.municipio})` : ''}`,
    `Plan: ${nombre}`,
    ...(d.pistasExtra ? [`Pistas reservables: ${PISTAS_INCLUIDAS + d.pistasExtra} (${PISTAS_INCLUIDAS} incluidas + ${d.pistasExtra} extra)`] : []),
    `Periodo: ${d.periodo === 'anual' ? 'anual' : 'mensual'}`,
    `Precio: ${precio}`,
    `Usuario: ${d.usuario}`,
  ].join('\n')
  return { asunto, cuerpo, precio, href: `mailto:${CONTACTO}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}` }
}

/** Mensaje claro para un error de `empezar_prueba_club`. */
export function traducirErrorPruebaClub(msg: string, code?: string): string {
  const m = `${msg} ${code ?? ''}`.toLowerCase()
  if (/prueba_club_ya_usada|pl012/.test(m)) return 'Ya has usado tu prueba de club.'
  if (/club_prueba_usada|pl013/.test(m)) return 'Este club ya usó su prueba gratuita.'
  if (/club_con_plan|pl014/.test(m)) return 'Este club ya tiene un plan.'
  if (/club_no_editable|42501/.test(m)) return 'Solo puede probarlo quien añadió el club.'
  if (/could not find the function|does not exist|pgrst202|42883/.test(m)) return 'La prueba de club aún no está activa en el servidor.'
  return 'No se pudo empezar la prueba. Inténtalo de nuevo.'
}
