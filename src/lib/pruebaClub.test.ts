import { describe, expect, it } from 'vitest'
import { clubExentoDePlan } from './clubes'
import { puedePatrocinadores } from './patrocinadores'
import { clubPlanVigente, PRUEBA_CLUB_DIAS } from './planes'
import {
  clubesGestionados, finPruebaClub, modoBotonClub, puedeProbarClub, solicitudContratar, traducirErrorPruebaClub, tuPlanClub, type ClubConPlan,
} from './pruebaClub'

const DIA = 86400000
const AHORA = Date.parse('2026-12-15T10:00:00Z')
const iso = (dias: number) => new Date(AHORA + dias * DIA).toISOString()
const club = (extra: Partial<ClubConPlan> = {}): ClubConPlan => ({ id: 'c1', nombre: 'Club Uno', municipio: 'Madrid', creadoPor: 'yo', verificado: false, ...extra })

describe('clubPlanVigente', () => {
  it('prueba sin verificar vale; pago o regalo sin verificar no', () => {
    expect(clubPlanVigente({ verificado: false, clubPlan: 'club_pro', planOrigen: 'prueba', planHasta: iso(5) }, AHORA)).toBe('club_pro')
    expect(clubPlanVigente({ verificado: false, clubPlan: 'club', planOrigen: 'pago', planHasta: iso(5) }, AHORA)).toBeNull()
    expect(clubPlanVigente({ verificado: false, clubPlan: 'club', planOrigen: 'regalo' }, AHORA)).toBeNull()
  })
  it('verificado con plan vale, con o sin fecha de fin (planes puestos a mano)', () => {
    expect(clubPlanVigente({ verificado: true, clubPlan: 'club' }, AHORA)).toBe('club')
    expect(clubPlanVigente({ verificado: true, clubPlan: 'club_pro', planOrigen: 'pago', planHasta: iso(1) }, AHORA)).toBe('club_pro')
  })
  it('caduca: ni verificado ni prueba valen pasada la fecha', () => {
    expect(clubPlanVigente({ verificado: true, clubPlan: 'club', planHasta: iso(-1) }, AHORA)).toBeNull()
    expect(clubPlanVigente({ verificado: false, clubPlan: 'club', planOrigen: 'prueba', planHasta: iso(-0.01) }, AHORA)).toBeNull()
  })
  it('sin plan o sin club es null', () => {
    expect(clubPlanVigente({ verificado: true }, AHORA)).toBeNull()
    expect(clubPlanVigente(undefined, AHORA)).toBeNull()
  })
})

describe('exención de límites y patrocinadores usan el plan vigente', () => {
  const prueba = { verificado: false, clubPlan: 'club' as const, planOrigen: 'prueba' as const, planHasta: iso(3) }
  it('clubExentoDePlan', () => {
    expect(clubExentoDePlan(prueba, AHORA)).toBe(true)
    expect(clubExentoDePlan({ ...prueba, planHasta: iso(-1) }, AHORA)).toBe(false)
    expect(clubExentoDePlan({ ...prueba, planOrigen: 'pago' }, AHORA)).toBe(false)
    expect(clubExentoDePlan({ verificado: true, clubPlan: 'club' }, AHORA)).toBe(true)
    expect(clubExentoDePlan(null, AHORA)).toBe(false)
  })
  it('puedePatrocinadores', () => {
    expect(puedePatrocinadores('gratis', prueba, AHORA)).toBe(true)
    expect(puedePatrocinadores('gratis', { ...prueba, planHasta: iso(-1) }, AHORA)).toBe(false)
    expect(puedePatrocinadores('pro', null, AHORA)).toBe(true)
  })
})

describe('puedeProbarClub y modoBotonClub', () => {
  it('solo el creador, una vez por usuario y por club y sin plan en curso', () => {
    expect(puedeProbarClub(club(), 'yo', false, AHORA).ok).toBe(true)
    expect(puedeProbarClub(club(), 'otro', false, AHORA).ok).toBe(false)
    expect(puedeProbarClub(club(), null, false, AHORA).ok).toBe(false)
    expect(puedeProbarClub(club(), 'yo', true, AHORA).motivo).toContain('Ya has usado')
    expect(puedeProbarClub(club({ pruebaUsada: true }), 'yo', false, AHORA).motivo).toContain('ya usó')
    expect(puedeProbarClub(club({ clubPlan: 'club', planHasta: iso(4), planOrigen: 'pago' }), 'yo', false, AHORA).motivo).toContain('ya tiene un plan')
    // un plan caducado no impide la prueba (si el club no la usó)
    expect(puedeProbarClub(club({ clubPlan: 'club', planHasta: iso(-4), planOrigen: 'pago' }), 'yo', false, AHORA).ok).toBe(true)
  })
  it('el botón es «probar» sin clubes o con alguno elegible, y «contratar» si ya la usó o ninguno puede', () => {
    expect(modoBotonClub([], 'yo', false, AHORA)).toBe('probar')
    expect(modoBotonClub([club()], 'yo', false, AHORA)).toBe('probar')
    expect(modoBotonClub([club()], 'yo', true, AHORA)).toBe('contratar')
    expect(modoBotonClub([club({ pruebaUsada: true })], 'yo', false, AHORA)).toBe('contratar')
    expect(modoBotonClub([club({ pruebaUsada: true }), club({ id: 'c2' })], 'yo', false, AHORA)).toBe('probar')
    expect(modoBotonClub([club({ creadoPor: 'otro' })], 'yo', false, AHORA)).toBe('probar')
  })
  it('clubesGestionados', () => {
    expect(clubesGestionados([club(), club({ id: 'c2', creadoPor: 'otro' })], 'yo').map((c) => c.id)).toEqual(['c1'])
    expect(clubesGestionados([club()], undefined)).toEqual([])
  })
  it('la prueba dura 14 días', () => {
    expect(PRUEBA_CLUB_DIAS).toBe(14)
    expect(Date.parse(finPruebaClub(AHORA)) - AHORA).toBe(14 * DIA)
  })
})

describe('tuPlanClub', () => {
  it('prueba activa con fechas y días', () => {
    const t = tuPlanClub(club({ clubPlan: 'club_pro', planOrigen: 'prueba', planDesde: iso(-1), planHasta: iso(13) }), AHORA)
    expect(t.estado).toBe('prueba')
    expect(t.texto).toMatch(/^Club Pro de prueba desde .+ hasta .+ · quedan 13 días$/)
    expect(t.aviso).toBeNull()
    expect(t.contratar).toBe(false)
  })
  it('avisa con 3 días o menos y ofrece contratar', () => {
    const t = tuPlanClub(club({ clubPlan: 'club', planOrigen: 'prueba', planDesde: iso(-11), planHasta: iso(2.5) }), AHORA)
    expect(t.dias).toBe(3)
    expect(t.aviso).toContain('termina en 3 días')
    expect(t.contratar).toBe(true)
    expect(tuPlanClub(club({ clubPlan: 'club', planOrigen: 'prueba', planHasta: iso(0.5) }), AHORA).aviso).toContain('mañana')
  })
  it('caducado, sin plan, sin verificar y regalo sin fin', () => {
    const cad = tuPlanClub(club({ clubPlan: 'club', planOrigen: 'prueba', planHasta: iso(-2) }), AHORA)
    expect(cad.estado).toBe('caducado')
    expect(cad.texto).toContain('La prueba de Club terminó el')
    expect(cad.contratar).toBe(true)
    expect(tuPlanClub(club(), AHORA).estado).toBe('sin_plan')
    const sv = tuPlanClub(club({ clubPlan: 'club', planOrigen: 'pago', planHasta: iso(30) }), AHORA)
    expect(sv.estado).toBe('sin_verificar')
    expect(sv.texto).toContain('verificado')
    const reg = tuPlanClub(club({ verificado: true, clubPlan: 'club_pro', planOrigen: 'regalo', planHasta: '2099-01-01T00:00:00Z' }), AHORA)
    expect(reg.estado).toBe('regalo')
    expect(reg.texto).toContain('sin fecha de fin')
    expect(reg.aviso).toBeNull()
  })
})

describe('solicitudContratar', () => {
  it('prepara el correo con club, plan, periodo, precio y usuario, sin teléfono', () => {
    const s = solicitudContratar({ club: { nombre: 'Club Uno', municipio: 'Madrid' }, plan: 'club_pro', periodo: 'anual', usuario: 'Ana <ana@x.com>' })
    expect(s.asunto).toBe('Palazo Club Pro: contratar para Club Uno')
    expect(s.cuerpo).toContain('Club: Club Uno (Madrid)')
    expect(s.cuerpo).toContain('Plan: Club Pro')
    expect(s.cuerpo).toContain('Periodo: anual')
    expect(s.cuerpo).toContain('Precio: 490 €/año')
    expect(s.cuerpo).toContain('Usuario: Ana <ana@x.com>')
    expect(s.cuerpo.toLowerCase()).not.toContain('teléfono')
    expect(s.href.startsWith('mailto:javiai322026@gmail.com?subject=')).toBe(true)
    expect(decodeURIComponent(s.href)).toContain('Club Uno')
  })
  it('mensual', () => {
    expect(solicitudContratar({ club: { nombre: 'X' }, plan: 'club', periodo: 'mensual', usuario: 'u' }).precio).toBe('29 €/mes')
  })
})

describe('traducirErrorPruebaClub', () => {
  it('traduce los códigos del servidor', () => {
    expect(traducirErrorPruebaClub('prueba_club_ya_usada')).toContain('Ya has usado')
    expect(traducirErrorPruebaClub('x', 'PL013')).toContain('Este club ya usó')
    expect(traducirErrorPruebaClub('club_con_plan')).toContain('ya tiene un plan')
    expect(traducirErrorPruebaClub('club_no_editable')).toContain('quien añadió')
    expect(traducirErrorPruebaClub('could not find the function')).toContain('aún no está activa')
    expect(traducirErrorPruebaClub('otro')).toContain('Inténtalo')
  })
})
