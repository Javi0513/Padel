import { describe, expect, it } from 'vitest'
import { importeClub } from './admin'
import { AVISO_PRUEBA_PISTAS, NOTA_CLUB, PISTAS_INCLUIDAS, PRECIO_PISTA_EXTRA_ANO, PRECIO_PISTA_EXTRA_MES, cuotaClub, pistasReservablesMax, textoPistasClub, type InfoPlanClub } from './planes'
import { solicitudContratar } from './pruebaClub'
import { pistasQueCuentan, superaMaximoPistas, traducirErrorReserva } from './reservas'

const AHORA = Date.parse('2026-12-27T12:00:00Z')
const club = (x: Partial<InfoPlanClub>): InfoPlanClub => ({ verificado: true, clubPlan: 'club', planOrigen: 'pago', planHasta: null, ...x })
const ocho = Array.from({ length: 8 }, (_, i) => ({ nombre: `Pista ${i + 1}`, activa: true }))

describe('precio por pista (0.30)', () => {
  it('4 incluidas, +5 €/mes o +50 €/año por pista extra, sin IVA en los textos', () => {
    expect([PISTAS_INCLUIDAS, PRECIO_PISTA_EXTRA_MES, PRECIO_PISTA_EXTRA_ANO]).toEqual([4, 5, 50])
    expect(textoPistasClub()).toBe('Reservas hasta 4 pistas · +5 €/mes por pista extra')
    expect(textoPistasClub('anual')).toBe('Reservas hasta 4 pistas · +50 €/año por pista extra')
    expect(AVISO_PRUEBA_PISTAS).toBe('Tras la prueba: 4 pistas incluidas y +5 €/mes por cada pista extra')
    expect(`${textoPistasClub()} ${AVISO_PRUEBA_PISTAS} ${NOTA_CLUB}`).not.toMatch(/IVA/)
  })
  it('cuota con pistas extra', () => {
    expect(cuotaClub('club', 'mensual')).toBe(29)
    expect(cuotaClub('club', 'mensual', 4)).toBe(49)
    expect(cuotaClub('club_pro', 'anual', 2)).toBe(590)
    expect(importeClub({ plan: 'club' }, 2)).toBe('29 € + 2 × 5 € = 39 €/mes (anual: 390 €/año)')
    expect(importeClub({ plan: null }, 2)).toBeNull()
  })
  it('máximo: sin límite en la prueba, 4 + extra con plan y 0 sin plan', () => {
    expect(pistasReservablesMax(club({ planOrigen: 'prueba', planHasta: '2027-01-05T00:00:00Z' }), 0, AHORA)).toBeNull()
    expect(pistasReservablesMax(club({}), 0, AHORA)).toBe(4)
    expect(pistasReservablesMax(club({ clubPlan: 'club_pro' }), 3, AHORA)).toBe(7)
    expect(pistasReservablesMax(club({ planOrigen: 'prueba', planHasta: '2026-12-01T00:00:00Z' }), 3, AHORA)).toBe(0)
    expect(pistasReservablesMax(club({ clubPlan: undefined }), 3, AHORA)).toBe(0)
  })
  it('cuentan las primeras activas en su orden', () => {
    const lista = [{ ...ocho[0], activa: false }, ...ocho.slice(1)]
    expect(pistasQueCuentan(lista, 4).map((p) => p.nombre)).toEqual(['Pista 2', 'Pista 3', 'Pista 4', 'Pista 5'])
    expect(pistasQueCuentan(ocho, null)).toHaveLength(8)
  })
  it('solo se rechaza al activar o al añadir pistas por encima', () => {
    const base = { activo: true, max: 4, antesActivo: true, antesActivas: 8 }
    expect(superaMaximoPistas({ ...base, activas: 8 })).toBe(false)
    expect(superaMaximoPistas({ ...base, activas: 7 })).toBe(false)
    expect(superaMaximoPistas({ ...base, activas: 9 })).toBe(true)
    expect(superaMaximoPistas({ ...base, activas: 8, antesActivo: false })).toBe(true)
    expect(superaMaximoPistas({ ...base, activas: 8, activo: false })).toBe(false)
    expect(superaMaximoPistas({ ...base, activas: 20, max: null })).toBe(false)
  })
  it('«Contratar más pistas» lleva el número de pistas en el correo', () => {
    const s = solicitudContratar({ club: { nombre: 'Club X' }, plan: 'club', periodo: 'mensual', usuario: 'u', pistasExtra: 4 })
    expect(s.cuerpo).toContain('Pistas reservables: 8 (4 incluidas + 4 extra)')
    expect(s.precio).toBe('49 €/mes')
    expect(solicitudContratar({ club: { nombre: 'Club X' }, plan: 'club', periodo: 'anual', usuario: 'u' }).cuerpo).not.toContain('Pistas reservables')
  })
  it('errores nuevos en español', () => {
    expect(traducirErrorReserva('pistas_limite', 'PL044')).toMatch(/pistas/)
    expect(traducirErrorReserva('reserva_pista_no_admite', 'PL045')).toMatch(/no admite reservas/)
  })
})
