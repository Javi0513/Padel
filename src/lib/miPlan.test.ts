import { describe, expect, it } from 'vitest'
import { AVISO_PRUEBA_DIAS, diasHasta, estadoPlan, fechaConAnio, sinFechaDeFin, textoDias, tuPlan } from './miPlan'
import type { InfoPlan } from './planes'

const AHORA = Date.parse('2026-12-15T10:00:00Z')
const dia = (n: number) => new Date(AHORA + n * 86400000).toISOString()
const ALTA = '2026-06-01T10:00:00.000Z'

describe('días restantes', () => {
  it('cuenta días enteros hacia arriba y nunca es negativo', () => {
    expect(diasHasta(dia(5), AHORA)).toBe(5)
    expect(diasHasta(new Date(AHORA + 3600000).toISOString(), AHORA)).toBe(1)
    expect(diasHasta(dia(-1), AHORA)).toBe(0)
    expect(diasHasta(null, AHORA)).toBe(0)
    expect(diasHasta('no es fecha', AHORA)).toBe(0)
  })
  it('singular y plural', () => {
    expect(textoDias(1)).toBe('queda 1 día')
    expect(textoDias(12)).toBe('quedan 12 días')
  })
  it('fechas con año', () => {
    expect(fechaConAnio('2026-06-01T10:00:00Z')).toBe('1 jun 2026')
    expect(sinFechaDeFin('2099-01-01T00:00:00Z')).toBe(true)
    expect(sinFechaDeFin('2030-01-01T00:00:00Z')).toBe(false)
  })
})

describe('estado del plan', () => {
  const pro = (origen: InfoPlan['origen'], hasta: string): InfoPlan => ({ proHasta: hasta, origen, pruebaUsada: false, proDesde: '2026-12-01T10:00:00Z' })
  it('Gratis, pago, prueba, regalo y caducado', () => {
    expect(estadoPlan(null, AHORA)).toBe('gratis')
    expect(estadoPlan({ proHasta: null, origen: null, pruebaUsada: false }, AHORA)).toBe('gratis')
    expect(estadoPlan(pro('pago', dia(10)), AHORA)).toBe('pago')
    expect(estadoPlan(pro('prueba', dia(10)), AHORA)).toBe('prueba')
    expect(estadoPlan(pro('regalo', dia(10)), AHORA)).toBe('regalo')
    expect(estadoPlan(pro('pago', dia(-2)), AHORA)).toBe('caducado')
  })
})

describe('textos de «Tu plan»', () => {
  it('Gratis: desde el alta, y la cuenta creada', () => {
    const t = tuPlan(null, ALTA, AHORA)
    expect(t.cuenta).toBe('Cuenta creada el 1 jun 2026')
    expect(t.plan).toBe('Plan Gratis desde 1 jun 2026')
    expect(t.aviso).toBeNull()
  })
  it('Pro de pago: desde, hasta, días y periodo', () => {
    const t = tuPlan({ proHasta: dia(20), origen: 'pago', pruebaUsada: false, proDesde: '2026-11-25T10:00:00Z', periodo: 'anual' }, ALTA, AHORA)
    expect(t.plan).toBe('Pro desde 25 nov 2026 hasta 4 ene 2027 · quedan 20 días · Plan anual')
    expect(tuPlan({ proHasta: dia(20), origen: 'pago', pruebaUsada: false, proDesde: '2026-11-25T10:00:00Z', periodo: 'mensual' }, ALTA, AHORA).plan).toContain('· Plan mensual')
  })
  it('Pro sin pro_desde (servidor sin 0013): solo hasta', () => {
    expect(tuPlan({ proHasta: dia(20), origen: 'pago', pruebaUsada: false }, ALTA, AHORA).plan).toBe('Pro hasta 4 ene 2027 · quedan 20 días')
  })
  it('prueba: textos y aviso con 3 días o menos', () => {
    const base = { origen: 'prueba' as const, pruebaUsada: true, proDesde: '2026-12-10T10:00:00Z' }
    const t5 = tuPlan({ ...base, proHasta: dia(5) }, ALTA, AHORA)
    expect(t5.plan).toBe('Prueba Pro desde 10 dic 2026 hasta 20 dic 2026 · quedan 5 días')
    expect(t5.aviso).toBeNull()
    expect(AVISO_PRUEBA_DIAS).toBe(3)
    expect(tuPlan({ ...base, proHasta: dia(3) }, ALTA, AHORA).aviso).toContain('en 3 días')
    expect(tuPlan({ ...base, proHasta: dia(1) }, ALTA, AHORA).aviso).toContain('mañana')
  })
  it('regalo: con fecha y sin fecha de fin (2099 o más)', () => {
    expect(tuPlan({ proHasta: dia(30), origen: 'regalo', pruebaUsada: false, proDesde: '2026-12-01T10:00:00Z' }, ALTA, AHORA).plan).toBe('Pro regalado desde 1 dic 2026 hasta 14 ene 2027')
    expect(tuPlan({ proHasta: '2099-12-31T00:00:00Z', origen: 'regalo', pruebaUsada: false, proDesde: '2026-12-01T10:00:00Z' }, ALTA, AHORA).plan).toBe('Pro regalado desde 1 dic 2026 · sin fecha de fin')
  })
  it('caducado: «Tu Pro terminó el …»', () => {
    const t = tuPlan({ proHasta: '2026-12-10T10:00:00Z', origen: 'pago', pruebaUsada: true }, ALTA, AHORA)
    expect(t.estado).toBe('caducado')
    expect(t.plan).toBe('Tu Pro terminó el 10 dic 2026')
  })
})
