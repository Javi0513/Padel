import { esProAhora, type InfoPlan, type Periodo } from './planes'

/**
 * Bloque «Tu plan» (Perfil → Cuenta y /planes): desde cuándo y hasta cuándo tiene el usuario su plan.
 * Lógica pura (sin React ni red) para poder probarla.
 */

export type EstadoPlan = 'gratis' | 'pago' | 'prueba' | 'regalo' | 'caducado'

/** Un regalo con fecha de fin en 2099 o después se muestra como «sin fecha de fin». */
export const ANIO_SIN_FIN = 2099
/** Días que faltan para el fin de la prueba a partir de los que se avisa. */
export const AVISO_PRUEBA_DIAS = 3

const f = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
/** «1 jun 2026» */
export const fechaConAnio = (iso: string): string => f.format(new Date(iso)).replace(/\./g, '')

/** Días enteros (hacia arriba) hasta una fecha; 0 si ya pasó o no es válida. */
export function diasHasta(iso: string | null | undefined, ahora: number = Date.now()): number {
  if (!iso) return 0
  const t = Date.parse(iso)
  return Number.isFinite(t) && t > ahora ? Math.ceil((t - ahora) / 86400000) : 0
}

export const textoDias = (n: number): string => (n === 1 ? 'queda 1 día' : `quedan ${n} días`)

export const sinFechaDeFin = (iso: string | null | undefined): boolean => !!iso && new Date(iso).getUTCFullYear() >= ANIO_SIN_FIN

export function estadoPlan(info: InfoPlan | null | undefined, ahora: number = Date.now()): EstadoPlan {
  if (esProAhora(info, ahora)) return info!.origen === 'prueba' ? 'prueba' : info!.origen === 'regalo' ? 'regalo' : 'pago'
  return info?.proHasta ? 'caducado' : 'gratis'
}

export interface TuPlan {
  estado: EstadoPlan
  /** «Cuenta creada el 1 jun 2026» */
  cuenta: string
  /** Línea principal del plan. */
  plan: string
  /** Aviso destacado (prueba a punto de terminar), o null. */
  aviso: string | null
  dias: number
}

export function tuPlan(info: InfoPlan | null | undefined, alta: string | null | undefined, ahora: number = Date.now()): TuPlan {
  const estado = estadoPlan(info, ahora)
  const dias = diasHasta(info?.proHasta, ahora)
  const fecha = (iso: string | null | undefined) => (iso ? fechaConAnio(iso) : '')
  const desde = info?.proDesde ? `desde ${fecha(info.proDesde)} ` : ''
  const periodo = (p: Periodo | null | undefined) => (p === 'anual' ? ' · Plan anual' : p === 'mensual' ? ' · Plan mensual' : '')
  const cuenta = alta ? `Cuenta creada el ${fecha(alta)}` : ''
  let plan: string
  let aviso: string | null = null
  switch (estado) {
    case 'gratis':
      plan = alta ? `Plan Gratis desde ${fecha(alta)}` : 'Plan Gratis'
      break
    case 'pago':
      plan = `Pro ${desde}hasta ${fecha(info!.proHasta)} · ${textoDias(dias)}${periodo(info!.periodo)}`
      break
    case 'prueba':
      plan = `Prueba Pro ${desde}hasta ${fecha(info!.proHasta)} · ${textoDias(dias)}`
      if (dias <= AVISO_PRUEBA_DIAS) aviso = `Tu prueba termina ${dias === 1 ? 'mañana' : `en ${dias} días`}. Después vuelves a Gratis automáticamente, sin ningún cobro.`
      break
    case 'regalo':
      plan = sinFechaDeFin(info!.proHasta) ? `Pro regalado ${desde}· sin fecha de fin` : `Pro regalado ${desde}hasta ${fecha(info!.proHasta)}`
      break
    case 'caducado':
      plan = `Tu Pro terminó el ${fecha(info!.proHasta)}`
      break
  }
  return { estado, cuenta, plan: plan.replace(/\s+/g, ' '), aviso, dias }
}
