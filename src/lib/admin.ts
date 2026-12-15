import { esProAhora, type IdPlan, type OrigenPlan, type Periodo, PRECIOS } from './planes'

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

export function resumenDe(lista: UsuarioAdmin[], ahora: number = Date.now()): ResumenAdmin {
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
