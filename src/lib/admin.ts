import { clubPlanVigente, esProAhora, type IdPlan, type OrigenPlan, type Periodo, type PlanClub, PRECIOS, PRECIO_PISTA_EXTRA_MES, cuotaClub, euros } from './planes'

/**
 * Panel del administrador (/admin): tipos, filtros, resumen, semanas, CSV y datos de ejemplo del modo demo.
 * Lógica pura. Con servidor lo mismo lo calculan las RPC de supabase/migrations/0013_admin.sql (admin_usuarios,
 * admin_resumen, admin_registros_semanales); aquí se repite para la demo y para las pruebas.
 */

export type FiltroAdmin = 'todos' | 'gratis' | 'pro_pago' | 'prueba' | 'regalo' | 'caducan_7_dias' | 'nuevos_7_dias'

export const FILTROS_ADMIN: { id: FiltroAdmin; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'gratis', etiqueta: 'Gratis' },
  { id: 'pro_pago', etiqueta: 'Pro de pago' },
  { id: 'prueba', etiqueta: 'Prueba' },
  { id: 'regalo', etiqueta: 'Regalo' },
  { id: 'caducan_7_dias', etiqueta: 'Caducan en 7 días' },
  { id: 'nuevos_7_dias', etiqueta: 'Nuevos 7 días' },
]

export interface UsuarioAdmin {
  id: string
  correo: string
  nombre: string
  alta: string
  ultimoAcceso: string | null
  confirmado: boolean
  plan: IdPlan
  origen: OrigenPlan | null
  periodo: Periodo | null
  proDesde: string | null
  proHasta: string | null
  /** 0 si no es Pro ahora */
  diasRestantes: number
  dispositivos: number
}

export interface ResumenAdmin {
  usuarios: number
  confirmados: number
  nuevosHoy: number
  nuevos7: number
  nuevos30: number
  gratis: number
  proPago: number
  enPrueba: number
  regalo: number
  caducan7: number
  ingresosMes: number
  /** Planes de club en vigor (0014): en prueba, de pago, regalados y que caducan en 7 días */
  clubesEnPrueba: number
  clubesPago: number
  clubesRegalo: number
  clubesCaducan7: number
  /** Planes Coach en vigor (0015) */
  coachesEnPrueba: number
  coachesPago: number
  coachesRegalo: number
  coachesCaducan7: number
}

export interface SemanaAdmin {
  /** Lunes de la semana, AAAA-MM-DD */
  semana: string
  registros: number
  confirmados: number
  pasanAPro: number
}

const DIA = 86400000

/** Chip de plan de la lista. */
export function etiquetaPlan(u: Pick<UsuarioAdmin, 'plan' | 'origen'>): 'Gratis' | 'Pro pago' | 'Prueba' | 'Regalo' {
  if (u.plan !== 'pro') return 'Gratis'
  return u.origen === 'prueba' ? 'Prueba' : u.origen === 'regalo' ? 'Regalo' : 'Pro pago'
}

export const diasRestantesDe = (hasta: string | null, ahora: number): number => {
  if (!hasta) return 0
  const t = Date.parse(hasta)
  return Number.isFinite(t) && t > ahora ? Math.ceil((t - ahora) / DIA) : 0
}

/** Quita acentos y mayúsculas para buscar. */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function filtrarUsuarios(lista: UsuarioAdmin[], busqueda: string, filtro: FiltroAdmin, ahora: number = Date.now()): UsuarioAdmin[] {
  const q = norm(busqueda.trim())
  return lista.filter((u) => {
    if (q && !norm(u.correo).includes(q) && !norm(u.nombre).includes(q)) return false
    const pro = u.plan === 'pro' && esProAhora({ proHasta: u.proHasta, origen: u.origen, pruebaUsada: false }, ahora)
    switch (filtro) {
      case 'todos': return true
      case 'gratis': return !pro
      case 'pro_pago': return pro && u.origen === 'pago'
      case 'prueba': return pro && u.origen === 'prueba'
      case 'regalo': return pro && u.origen === 'regalo'
      case 'caducan_7_dias': return pro && Date.parse(u.proHasta!) <= ahora + 7 * DIA
      case 'nuevos_7_dias': return Date.parse(u.alta) >= ahora - 7 * DIA
    }
  }).sort((a, b) => Date.parse(b.alta) - Date.parse(a.alta))
}

/** Ingresos estimados al mes: Pro de pago mensual × 4,99 + anual × 39,99 / 12 (sin periodo se cuenta como mensual). */
export const ingresosMes = (mensual: number, anual: number): number => Math.round((mensual * PRECIOS.proMes + (anual * PRECIOS.proAnio) / 12) * 100) / 100

export function resumenDe(lista: UsuarioAdmin[], ahora: number = Date.now(), clubes: ClubAdmin[] = [], coaches: CoachAdmin[] = []): ResumenAdmin {
  const d = new Date(ahora)
  const hoy = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const cuenta = (f: FiltroAdmin) => filtrarUsuarios(lista, '', f, ahora)
  const pago = cuenta('pro_pago')
  return {
    usuarios: lista.length,
    confirmados: lista.filter((u) => u.confirmado).length,
    nuevosHoy: lista.filter((u) => Date.parse(u.alta) >= hoy).length,
    nuevos7: cuenta('nuevos_7_dias').length,
    nuevos30: lista.filter((u) => Date.parse(u.alta) >= ahora - 30 * DIA).length,
    gratis: cuenta('gratis').length,
    proPago: pago.length,
    enPrueba: cuenta('prueba').length,
    regalo: cuenta('regalo').length,
    caducan7: cuenta('caducan_7_dias').length,
    ingresosMes: ingresosMes(pago.filter((u) => u.periodo !== 'anual').length, pago.filter((u) => u.periodo === 'anual').length),
    ...resumenClubes(clubes, ahora),
    ...resumenCoaches(coaches, ahora),
  }
}

const aIsoDia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
/** Lunes (00:00 local) de la semana de una fecha. */
export function lunesDe(t: number): Date {
  const d = new Date(t)
  const dia = (d.getDay() + 6) % 7
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dia)
}

/** Registros por semana natural (lunes), de la más antigua a la actual: `n` semanas. */
export function semanasDe(lista: UsuarioAdmin[], n: number, ahora: number = Date.now()): SemanaAdmin[] {
  const lunes = lunesDe(ahora)
  const out: SemanaAdmin[] = []
  for (let i = n - 1; i >= 0; i--) {
    const ini = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() - 7 * i)
    const fin = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 7)
    const en = (iso: string | null) => !!iso && Date.parse(iso) >= ini.getTime() && Date.parse(iso) < fin.getTime()
    const nuevos = lista.filter((u) => en(u.alta))
    out.push({ semana: aIsoDia(ini), registros: nuevos.length, confirmados: nuevos.filter((u) => u.confirmado).length, pasanAPro: lista.filter((u) => en(u.proDesde)).length })
  }
  return out
}

/* ---------- CSV ---------- */

const CABECERA_CSV = ['Nombre', 'Correo', 'Alta', 'Último acceso', 'Correo confirmado', 'Plan', 'Periodo', 'Desde', 'Hasta', 'Días restantes', 'Dispositivos']

/** Una celda CSV: comillas dobles escapadas y, contra la inyección de fórmulas en Excel, un apóstrofo si empieza por = + - @. */
export function celdaCsv(v: string | number | boolean | null | undefined): string {
  let s = v === null || v === undefined ? '' : typeof v === 'boolean' ? (v ? 'sí' : 'no') : String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const dia = (iso: string | null) => (iso ? iso.slice(0, 10) : '')

/** CSV (separador «;», el de Excel en español) de la lista que se está viendo. */
export function aCsv(lista: UsuarioAdmin[]): string {
  const filas = lista.map((u) => [
    u.nombre, u.correo, dia(u.alta), dia(u.ultimoAcceso), u.confirmado, etiquetaPlan(u), u.periodo ?? '', dia(u.proDesde), dia(u.proHasta), u.diasRestantes, u.dispositivos,
  ])
  return [CABECERA_CSV, ...filas].map((f) => f.map(celdaCsv).join(';')).join('\r\n')
}

/* ---------- Datos de ejemplo (modo demo) ---------- */

const NOMBRES = ['Lucía', 'Mateo', 'Sofía', 'Hugo', 'Valeria', 'Daniel', 'Martina', 'Pablo', 'Carla', 'Álvaro', 'Julia', 'Adrián', 'Noa', 'Diego', 'Irene', 'Marcos', 'Paula', 'Iván', 'Elena', 'Rubén', 'Sara', 'Nacho', 'Alba', 'Óscar', 'Marta', 'Jorge']
const APELLIDOS = ['García', 'Martín', 'López', 'Sánchez', 'Pérez', 'Gómez', 'Ruiz', 'Díaz', 'Moreno', 'Navarro']

const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** 26 usuarios inventados (correos @ejemplo.com) con altas repartidas en ~12 semanas y todos los estados de plan. */
export function usuariosDemo(ahora: number = Date.now()): UsuarioAdmin[] {
  return NOMBRES.map((n, i) => {
    // altas: más recientes arriba; más usuarios en las últimas semanas
    const diasAtras = Math.floor((i * i) / 8 + i * 1.6 + (i % 3))
    const alta = new Date(ahora - diasAtras * DIA - (i % 5) * 3600000).toISOString()
    const apellido = APELLIDOS[(i * 7) % APELLIDOS.length]
    const base: UsuarioAdmin = {
      id: `demo-u${String(i + 1).padStart(2, '0')}`,
      correo: `${sinAcentos(n)}.${sinAcentos(apellido)}${i + 1}@ejemplo.com`,
      nombre: `${n} ${apellido}`,
      alta,
      ultimoAcceso: new Date(ahora - (i % 9) * DIA).toISOString(),
      confirmado: i % 7 !== 3,
      plan: 'gratis', origen: null, periodo: null, proDesde: null, proHasta: null, diasRestantes: 0,
      dispositivos: 1 + (i % 3),
    }
    const conPro = (origen: OrigenPlan, desdeDias: number, restan: number, periodo: Periodo | null = null): UsuarioAdmin => {
      const hasta = new Date(ahora + restan * DIA).toISOString()
      return { ...base, plan: 'pro', origen, periodo, proDesde: new Date(ahora - desdeDias * DIA).toISOString(), proHasta: hasta, diasRestantes: diasRestantesDe(hasta, ahora) }
    }
    switch (i) {
      case 2: return conPro('pago', 40, 20, 'mensual')
      case 5: return conPro('pago', 120, 245, 'anual')
      case 9: return conPro('pago', 25, 5, 'mensual')
      case 13: return conPro('pago', 200, 165, 'anual')
      case 1: return conPro('prueba', 4, 3)
      case 6: return conPro('prueba', 1, 6)
      case 11: return conPro('prueba', 6, 1)
      case 4: return conPro('regalo', 10, 20)
      case 15: return conPro('regalo', 30, 36000)
      case 18: { const u = conPro('regalo', 45, 2); return u }
      case 20: return { ...base, plan: 'gratis', origen: 'prueba', proDesde: new Date(ahora - 30 * DIA).toISOString(), proHasta: new Date(ahora - 23 * DIA).toISOString() }
      default: return base
    }
  })
}

/** Aplica «dar Pro» (prueba o regalo) a un usuario de la lista, como `admin_dar_plan`. */
export function conPlanDado(u: UsuarioAdmin, dias: number, origen: 'prueba' | 'regalo', ahora: number = Date.now()): UsuarioAdmin {
  const era = u.plan === 'pro' && esProAhora({ proHasta: u.proHasta, origen: u.origen, pruebaUsada: false }, ahora)
  const base = era ? Date.parse(u.proHasta!) : ahora
  const hasta = new Date(base + dias * DIA).toISOString()
  return {
    ...u, plan: 'pro', origen: era && u.origen === 'pago' ? 'pago' : origen, proHasta: hasta,
    proDesde: era ? (u.proDesde ?? new Date(ahora).toISOString()) : new Date(ahora).toISOString(),
    periodo: era && u.origen === 'pago' ? u.periodo : null, diasRestantes: diasRestantesDe(hasta, ahora),
  }
}

/** Aplica «quitar Pro» como `admin_quitar_plan`. */
export const sinPlan = (u: UsuarioAdmin, ahora: number = Date.now()): UsuarioAdmin => ({ ...u, plan: 'gratis', proHasta: new Date(ahora).toISOString(), diasRestantes: 0 })

/** Días desde hoy hasta una fecha AAAA-MM-DD (fin de ese día), para «Regalar hasta una fecha». Mínimo 0. */
export function diasHastaFecha(fecha: string, ahora: number = Date.now()): number {
  const t = Date.parse(`${fecha}T23:59:59`)
  return Number.isFinite(t) ? Math.max(0, Math.ceil((t - ahora) / DIA)) : 0
}

/* ---------- Clubes (0014) ---------- */

export type FiltroClubAdmin = 'todos' | 'con_plan' | 'prueba' | 'pago' | 'regalo' | 'caducan_7_dias' | 'sin_plan'

export const FILTROS_CLUB_ADMIN: { id: FiltroClubAdmin; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'con_plan', etiqueta: 'Con plan' },
  { id: 'prueba', etiqueta: 'En prueba' },
  { id: 'pago', etiqueta: 'De pago' },
  { id: 'regalo', etiqueta: 'Regalo' },
  { id: 'caducan_7_dias', etiqueta: 'Caducan en 7 días' },
  { id: 'sin_plan', etiqueta: 'Sin plan' },
]

export interface ClubAdmin {
  /** Pistas reservables extra contratadas (0019) */
  pistasExtra: number
  id: string
  nombre: string
  municipio: string
  verificado: boolean
  gestorId: string | null
  gestorCorreo: string
  gestorNombre: string
  plan: PlanClub | null
  origen: OrigenPlan | null
  desde: string | null
  hasta: string | null
  /** 0 si no tiene plan en curso o no caduca */
  diasRestantes: number
  /** El plan vale ahora (no ha caducado y, si no es prueba, el club está verificado) */
  vigente: boolean
  pruebaUsada: boolean
}

/** ¿Tiene el club un plan sin caducar? (aunque no valga aún por no estar verificado) */
export const clubConPlan = (c: Pick<ClubAdmin, 'plan' | 'hasta'>, ahora: number): boolean =>
  !!c.plan && (!c.hasta || Date.parse(c.hasta) > ahora)

export function filtrarClubes(lista: ClubAdmin[], busqueda: string, filtro: FiltroClubAdmin, ahora: number = Date.now()): ClubAdmin[] {
  const q = norm(busqueda.trim())
  return lista.filter((c) => {
    if (q && !norm(c.nombre).includes(q) && !norm(c.gestorCorreo).includes(q) && !norm(c.municipio).includes(q)) return false
    const activo = clubConPlan(c, ahora)
    switch (filtro) {
      case 'todos': return true
      case 'con_plan': return activo
      case 'sin_plan': return !activo
      case 'prueba': return activo && c.origen === 'prueba'
      case 'pago': return activo && c.origen === 'pago'
      case 'regalo': return activo && c.origen === 'regalo'
      case 'caducan_7_dias': return activo && !!c.hasta && Date.parse(c.hasta) <= ahora + 7 * DIA
    }
  }).sort((a, b) => Number(clubConPlan(b, ahora)) - Number(clubConPlan(a, ahora)) || (Date.parse(a.hasta ?? '') || Infinity) - (Date.parse(b.hasta ?? '') || Infinity) || a.nombre.localeCompare(b.nombre))
}

export function resumenClubes(lista: ClubAdmin[], ahora: number = Date.now()): Pick<ResumenAdmin, 'clubesEnPrueba' | 'clubesPago' | 'clubesRegalo' | 'clubesCaducan7'> {
  const n = (f: FiltroClubAdmin) => filtrarClubes(lista, '', f, ahora).length
  return { clubesEnPrueba: n('prueba'), clubesPago: n('pago'), clubesRegalo: n('regalo'), clubesCaducan7: n('caducan_7_dias') }
}

/** Texto de plan de un club en la lista: «Club Pro · Prueba», «Sin plan»… */
export function etiquetaPlanClub(c: Pick<ClubAdmin, 'plan' | 'origen' | 'hasta'>, ahora: number = Date.now()): string {
  if (!c.plan) return 'Sin plan'
  if (!clubConPlan(c, ahora)) return 'Caducado'
  return `${c.plan === 'club_pro' ? 'Club Pro' : 'Club'} · ${c.origen === 'prueba' ? 'Prueba' : c.origen === 'regalo' ? 'Regalo' : 'Pago'}`
}

/** ¿El plan vale ahora? (mismo cálculo que el servidor) */
export const clubVigente = (c: Pick<ClubAdmin, 'plan' | 'origen' | 'hasta' | 'verificado' | 'desde'>, ahora: number = Date.now()): boolean =>
  clubPlanVigente({ verificado: c.verificado, clubPlan: c.plan ?? undefined, planHasta: c.hasta, planOrigen: c.origen, planDesde: c.desde }, ahora) !== null

/** Aplica «dar plan de club» (prueba, pago o regalo) como `admin_plan_club`: si ya había uno en curso, se suman los días. */
export function conPlanClubDado(c: ClubAdmin, plan: PlanClub, dias: number, origen: OrigenPlan, ahora: number = Date.now()): ClubAdmin {
  const activo = clubConPlan(c, ahora)
  const base = activo && c.hasta ? Date.parse(c.hasta) : ahora
  const hasta = new Date(Math.max(base, ahora) + dias * DIA).toISOString()
  const desde = activo && c.desde ? c.desde : new Date(ahora).toISOString()
  const nuevo: ClubAdmin = { ...c, plan, origen, desde, hasta, pruebaUsada: c.pruebaUsada || origen === 'prueba' }
  return { ...nuevo, diasRestantes: diasRestantesDe(hasta, ahora), vigente: clubVigente(nuevo, ahora) }
}

/** Aplica «quitar plan de club» como `admin_quitar_plan_club` (se conserva que ya usó la prueba). */
export const sinPlanClub = (c: ClubAdmin): ClubAdmin => ({ ...c, plan: null, origen: null, desde: null, hasta: null, diasRestantes: 0, vigente: false })

/** Importe mensual de un club según su plan y sus pistas extra («29 € + 2 × 5 € = 39 €/mes»). null sin plan. */
export function importeClub(c: Pick<ClubAdmin, 'plan'>, pistasExtra: number): string | null {
  if (!c.plan) return null
  const base = cuotaClub(c.plan, 'mensual')
  const detalle = pistasExtra > 0 ? `${euros(base)} + ${pistasExtra} × ${euros(PRECIO_PISTA_EXTRA_MES)} = ` : ''
  return `${detalle}${euros(cuotaClub(c.plan, 'mensual', pistasExtra))}/mes (anual: ${euros(cuotaClub(c.plan, 'anual', pistasExtra))}/año)`
}

/** Clubes inventados para el panel de la demo (correos @ejemplo.com). */
export function clubesAdminDemo(ahora: number = Date.now()): ClubAdmin[] {
  const base = (i: number, nombre: string, municipio: string, verificado: boolean): ClubAdmin => ({
    id: `demo-c${i}`, nombre, municipio, verificado, gestorId: `demo-u${String(i + 2).padStart(2, '0')}`,
    gestorCorreo: `gestor${i}@ejemplo.com`, gestorNombre: `Gestor ${i}`, plan: null, origen: null, desde: null, hasta: null, diasRestantes: 0, vigente: false, pruebaUsada: false, pistasExtra: 0,
  })
  const con = (c: ClubAdmin, plan: PlanClub, origen: OrigenPlan, desdeDias: number, restan: number): ClubAdmin => {
    const hasta = new Date(ahora + restan * DIA).toISOString()
    const n = { ...c, plan, origen, desde: new Date(ahora - desdeDias * DIA).toISOString(), hasta, pruebaUsada: c.pruebaUsada || origen === 'prueba' }
    return { ...n, diasRestantes: diasRestantesDe(hasta, ahora), vigente: clubVigente(n, ahora) }
  }
  return [
    con(base(1, 'Club Pádel Ejemplo', 'Madrid', false), 'club_pro', 'prueba', 12, 2),
    con(base(2, 'Pádel Norte', 'Valencia', false), 'club', 'prueba', 3, 11),
    con(base(3, 'Raqueta Sur', 'Sevilla', true), 'club_pro', 'pago', 90, 275),
    con(base(4, 'Centro Pádel Demo', 'Bilbao', true), 'club', 'regalo', 10, 20),
    { ...base(5, 'Pádel Costa', 'Málaga', false), pruebaUsada: true, plan: 'club', origen: 'prueba', desde: new Date(ahora - 20 * DIA).toISOString(), hasta: new Date(ahora - 6 * DIA).toISOString() },
    base(6, 'Club La Pista', 'Zaragoza', true),
    base(7, 'Pádel Oeste', 'Valladolid', false),
  ]
}

/* ---------- Coaches (0015) ---------- */

export type FiltroCoachAdmin = FiltroClubAdmin

export const FILTROS_COACH_ADMIN: { id: FiltroCoachAdmin; etiqueta: string }[] = FILTROS_CLUB_ADMIN

export interface CoachAdmin {
  id: string
  correo: string
  nombre: string
  /** Plan Coach propio (prueba, pago o regalo), o null */
  plan: boolean
  origen: OrigenPlan | null
  desde: string | null
  hasta: string | null
  /** 0 si no tiene plan en curso */
  diasRestantes: number
  alumnos: number
  pruebaUsada: boolean
  /** El plan viene de un club con plan (no es propio) */
  porClub?: boolean
}

export const coachConPlan = (c: Pick<CoachAdmin, 'plan' | 'hasta'>, ahora: number): boolean => c.plan && !!c.hasta && Date.parse(c.hasta) > ahora

export function filtrarCoaches(lista: CoachAdmin[], busqueda: string, filtro: FiltroCoachAdmin, ahora: number = Date.now()): CoachAdmin[] {
  const q = norm(busqueda.trim())
  return lista.filter((c) => {
    if (q && !norm(c.nombre).includes(q) && !norm(c.correo).includes(q)) return false
    const activo = coachConPlan(c, ahora)
    switch (filtro) {
      case 'todos': return true
      case 'con_plan': return activo
      case 'sin_plan': return !activo
      case 'prueba': return activo && c.origen === 'prueba'
      case 'pago': return activo && c.origen === 'pago'
      case 'regalo': return activo && c.origen === 'regalo'
      case 'caducan_7_dias': return activo && !!c.hasta && Date.parse(c.hasta) <= ahora + 7 * DIA
    }
  }).sort((a, b) => Number(coachConPlan(b, ahora)) - Number(coachConPlan(a, ahora)) || (Date.parse(a.hasta ?? '') || Infinity) - (Date.parse(b.hasta ?? '') || Infinity) || a.nombre.localeCompare(b.nombre))
}

export function resumenCoaches(lista: CoachAdmin[], ahora: number = Date.now()): Pick<ResumenAdmin, 'coachesEnPrueba' | 'coachesPago' | 'coachesRegalo' | 'coachesCaducan7'> {
  const n = (f: FiltroCoachAdmin) => filtrarCoaches(lista, '', f, ahora).length
  return { coachesEnPrueba: n('prueba'), coachesPago: n('pago'), coachesRegalo: n('regalo'), coachesCaducan7: n('caducan_7_dias') }
}

export function etiquetaPlanCoach(c: Pick<CoachAdmin, 'plan' | 'origen' | 'hasta' | 'porClub'>, ahora: number = Date.now()): string {
  if (!c.plan) return c.porClub ? 'Incluido por club' : 'Sin plan'
  if (!coachConPlan(c, ahora)) return 'Caducado'
  return `Coach · ${c.origen === 'prueba' ? 'Prueba' : c.origen === 'regalo' ? 'Regalo' : 'Pago'}`
}

/** Aplica «dar plan Coach» como `admin_plan_coach`: si ya había uno en curso, se suman los días. */
export function conPlanCoachDado(c: CoachAdmin, dias: number, origen: OrigenPlan, ahora: number = Date.now()): CoachAdmin {
  const activo = coachConPlan(c, ahora)
  const base = activo && c.hasta ? Date.parse(c.hasta) : ahora
  const hasta = new Date(Math.max(base, ahora) + dias * DIA).toISOString()
  const desde = activo && c.desde ? c.desde : new Date(ahora).toISOString()
  return { ...c, plan: true, origen, desde, hasta, diasRestantes: diasRestantesDe(hasta, ahora), pruebaUsada: c.pruebaUsada || origen === 'prueba' }
}

export const sinPlanCoach = (c: CoachAdmin): CoachAdmin => ({ ...c, plan: false, origen: null, desde: null, hasta: null, diasRestantes: 0 })

/** Coaches inventados para el panel de la demo (correos @ejemplo.com). */
export function coachesAdminDemo(ahora: number = Date.now()): CoachAdmin[] {
  const base = (i: number, nombre: string, alumnos: number): CoachAdmin => ({ id: `demo-k${i}`, correo: `coach${i}@ejemplo.com`, nombre, plan: false, origen: null, desde: null, hasta: null, diasRestantes: 0, alumnos, pruebaUsada: false })
  const con = (c: CoachAdmin, origen: OrigenPlan, desdeDias: number, restan: number): CoachAdmin => {
    const hasta = new Date(ahora + restan * DIA).toISOString()
    return { ...c, plan: true, origen, desde: new Date(ahora - desdeDias * DIA).toISOString(), hasta, diasRestantes: diasRestantesDe(hasta, ahora), pruebaUsada: c.pruebaUsada || origen === 'prueba' }
  }
  return [
    con(base(1, 'Coach Ejemplo Uno', 14), 'prueba', 12, 2),
    con(base(2, 'Coach Ejemplo Dos', 9), 'pago', 60, 305),
    con(base(3, 'Coach Ejemplo Tres', 7), 'regalo', 10, 20),
    { ...base(4, 'Coach Ejemplo Cuatro', 5), pruebaUsada: true },
    base(5, 'Coach Ejemplo Cinco', 3),
  ]
}
