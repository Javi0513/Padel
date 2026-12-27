import { describe, expect, it } from 'vitest'
import {
  apertura, calcularDisponibilidad, comprobarReserva, configInicial, cuadrante, diaSemana, estadoCelda, fechaMadrid, formasDe, horaMadrid,
  ibanValido, jugadorPuedeCancelar, limpiarConfig, madridAMs, precioReserva, sumarDias, traducirErrorReserva, validarConfig,
  type ConfigReservas, type Ocupacion, type Pista,
} from './reservas'

const pista: Pista = { id: 'p1', nombre: 'Pista 1', cubierta: true, activa: true }
const cfg = (x: Partial<ConfigReservas> = {}): ConfigReservas => ({
  ...configInicial(), activo: true,
  tarifas: [
    { dias: [1, 2, 3, 4, 5], desde: '17:00', hasta: '24:00', precios: { '60': 20, '90': 28 } },
    { dias: [1, 2, 3, 4, 5, 6, 7], desde: '00:00', hasta: '24:00', precios: { '60': 12.5, '90': 18 } },
  ],
  ...x,
})
// miércoles 6 de enero de 2027
const FECHA = '2027-01-06'
const AHORA = madridAMs('2027-01-04', '12:00')
const ocupa = (desde: string, hasta: string, estado: Ocupacion['estado'] = 'pendiente_pago'): Ocupacion =>
  ({ pista_id: 'p1', inicio: new Date(madridAMs(FECHA, desde)).toISOString(), fin: new Date(madridAMs(FECHA, hasta)).toISOString(), estado })

describe('zona horaria de Madrid', () => {
  it('convierte en invierno y en verano', () => {
    expect(new Date(madridAMs('2027-01-06', '09:00')).toISOString()).toBe('2027-01-06T08:00:00.000Z')
    expect(new Date(madridAMs('2027-07-06', '09:00')).toISOString()).toBe('2027-07-06T07:00:00.000Z')
    expect(new Date(madridAMs('2027-01-06', '24:00')).toISOString()).toBe('2027-01-06T23:00:00.000Z')
    expect(fechaMadrid(Date.parse('2027-01-05T23:30:00Z'))).toBe('2027-01-06')
    expect(horaMadrid(Date.parse('2027-01-05T23:30:00Z'))).toBe('00:30')
  })
  it('en el cambio de hora coincide con PostgreSQL', () => {
    // marzo: la madrugada dura una hora menos; octubre: una más (mismos valores que la prueba en PostgreSQL)
    const h = { '7': { abre: '00:00', cierra: '06:00' } }
    const marzo = apertura(h, '2027-03-28')!
    const octubre = apertura(h, '2027-10-31')!
    expect((marzo.cierra - marzo.abre) / 3600000).toBe(5)
    expect((octubre.cierra - octubre.abre) / 3600000).toBe(7)
    expect(new Date(madridAMs('2027-03-28', '02:30')).toISOString()).toBe('2027-03-28T01:30:00.000Z')
    expect(new Date(madridAMs('2027-10-31', '02:30')).toISOString()).toBe('2027-10-31T01:30:00.000Z')
    expect(new Date(madridAMs('2027-03-28', '10:00')).toISOString()).toBe('2027-03-28T08:00:00.000Z')
  })
  it('suma días y día de la semana', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(sumarDias('2027-03-27', 1)).toBe('2027-03-28')
    expect(diaSemana('2027-01-04')).toBe(1)
    expect(diaSemana('2027-01-10')).toBe(7)
  })
})

describe('precio y huecos', () => {
  it('vale la primera tarifa que encaja por día, hora de inicio y duración', () => {
    const t = cfg().tarifas
    expect(precioReserva(t, 3, '17:00', 60)).toBe(20)
    expect(precioReserva(t, 3, '16:30', 60)).toBe(12.5)
    expect(precioReserva(t, 6, '18:00', 90)).toBe(18)
    expect(precioReserva(t, 3, '18:00', 120)).toBeNull()
  })
  it('marca ocupado lo que se solapa y no pasa del cierre', () => {
    const d = calcularDisponibilidad(cfg(), [pista], [ocupa('10:00', '11:30')], FECHA, AHORA)
    const h = (hora: string) => d.pistas[0].huecos.find((x) => x.hora === hora)!.precios
    expect(h('09:00')).toEqual({ '60': 12.5 })
    expect(h('10:00')).toEqual({})
    expect(h('11:00')).toEqual({})
    expect(h('11:30')).toEqual({ '60': 12.5, '90': 18 })
    expect(h('22:00')).toEqual({ '60': 20 })
    expect(h('22:30')).toEqual({})
  })
  it('una reserva cancelada no ocupa; hoy no salen horas pasadas', () => {
    const d = calcularDisponibilidad(cfg(), [pista], [ocupa('10:00', '11:00', 'cancelada')], FECHA, madridAMs(FECHA, '09:45'))
    expect(d.pistas[0].huecos[0].hora).toBe('10:00')
    expect(d.pistas[0].huecos[0].precios['60']).toBe(12.5)
  })
  it('día cerrado y fuera de antelación', () => {
    expect(calcularDisponibilidad(cfg({ horario: { '1': { abre: '09:00', cierra: '10:00' } } }), [pista], [], FECHA, AHORA).motivo).toBe('cerrado')
    expect(calcularDisponibilidad(cfg({ antelacion_dias: 1 }), [pista], [], FECHA, AHORA).motivo).toBe('antelacion')
  })
})

describe('reservar', () => {
  const base = (x: Partial<Parameters<typeof comprobarReserva>[0]> = {}) =>
    comprobarReserva({ config: cfg(), pista, ocupado: [], inicio: madridAMs(FECHA, '17:00'), duracion: 90, forma: 'club', misFuturas: 0, ahora: AHORA, ...x })
  const error = (r: ReturnType<typeof base>) => (r.ok ? 'ok' : r.error)
  it('calcula el precio', () => { expect(base()).toEqual({ ok: true, precio: 28 }) })
  it('rechaza con el mismo código que el servidor', () => {
    expect(error(base({ duracion: 45 }))).toBe('reserva_duracion')
    expect(error(base({ inicio: AHORA - 1000 }))).toBe('reserva_pasada')
    expect(error(base({ inicio: madridAMs('2027-03-03', '17:00') }))).toBe('reserva_antelacion')
    expect(error(base({ inicio: madridAMs(FECHA, '17:15') }))).toBe('reserva_fuera_horario')
    expect(error(base({ inicio: madridAMs(FECHA, '22:00') }))).toBe('reserva_fuera_horario')
    expect(error(base({ forma: 'bizum' }))).toBe('reserva_forma_pago')
    expect(error(base({ misFuturas: 3 }))).toBe('reserva_maximo')
    expect(error(base({ ocupado: [ocupa('18:00', '19:00')] }))).toBe('reserva_solapada')
    expect(error(base({ ocupado: [ocupa('16:00', '17:00')] }))).toBe('ok')
  })
})

describe('estados', () => {
  it('cancelación dentro del plazo', () => {
    const r = { estado: 'pendiente_pago' as const, inicio: new Date(madridAMs(FECHA, '17:00')).toISOString(), horas_cancelacion: 24 }
    expect(jugadorPuedeCancelar(r, madridAMs('2027-01-05', '17:00'))).toBe(true)
    expect(jugadorPuedeCancelar(r, madridAMs('2027-01-05', '17:01'))).toBe(false)
    expect(jugadorPuedeCancelar({ ...r, estado: 'cancelada' }, AHORA)).toBe(false)
  })
  it('estado de cada celda del cuadrante', () => {
    expect(estadoCelda(undefined)).toBe('libre')
    expect(estadoCelda({ tipo: 'reserva', estado: 'pendiente_pago' })).toBe('pendiente')
    expect(estadoCelda({ tipo: 'reserva', estado: 'pagada' })).toBe('pagada')
    expect(estadoCelda({ tipo: 'bloqueo', estado: 'pendiente_pago' })).toBe('bloqueo')
    expect(estadoCelda({ tipo: 'reserva', estado: 'cancelada' })).toBe('libre')
  })
  it('el cuadrante agrupa las filas de cada reserva', () => {
    const r = ocupa('10:00', '11:30')
    const q = cuadrante(cfg().horario, 30, [pista], [r], FECHA)
    expect(q.horas.length).toBe(28)
    expect(q.columnas[0][2]).toMatchObject({ filas: 3 })
    expect(q.columnas[0][3]).toBeNull()
    expect(q.columnas[0][5]).toMatchObject({ filas: 1 })
  })
})

describe('validación de la configuración', () => {
  it('la inicial activada es válida', () => { expect(validarConfig({ ...configInicial(), activo: true }, [pista])).toEqual({}) })
  it('IBAN, Bizum y enlace', () => {
    expect(ibanValido('ES9121000418450200051332')).toBe(true)
    expect(ibanValido('ES0021000418450200051332')).toBe(false)
    expect(limpiarConfig(cfg({ pago_bizum: '600 123 456', pago_iban: 'es91 2100 0418 4502 0005 1332' }))).toMatchObject({ pago_bizum: '600123456', pago_iban: 'ES9121000418450200051332' })
    const e = validarConfig(cfg({ pago_bizum: '12345', pago_iban: 'ES00', pago_enlace: 'http://a.com' }), [pista])
    expect(Object.keys(e).sort()).toEqual(['pago_bizum', 'pago_enlace', 'pago_iban', 'pago_titular'])
  })
  it('activar exige pista, horario, tarifa y forma de pago', () => {
    const e = validarConfig(cfg({ horario: {}, tarifas: [], pago_club: false }), [{ ...pista, activa: false }])
    expect(Object.keys(e).sort()).toEqual(['horario', 'pago', 'pistas', 'tarifas'])
    expect(formasDe(cfg({ pago_club: false }))).toEqual([])
  })
  it('rechaza franjas al revés y números fuera de rango', () => {
    const e = validarConfig(cfg({ horario: { '1': { abre: '22:00', cierra: '09:00' } }, antelacion_dias: 0, max_futuras: 99, horas_cancelacion: -1, duraciones: [] }), [pista])
    expect(Object.keys(e).sort()).toEqual(['antelacion_dias', 'duraciones', 'horario', 'horas_cancelacion', 'max_futuras'])
  })
  it('traduce los errores del servidor', () => {
    expect(traducirErrorReserva('reserva_solapada', 'PL036')).toContain('ocupada')
    expect(traducirErrorReserva('club_sin_verificar', 'PL043')).toContain('tiene que estar verificado')
    expect(traducirErrorReserva('Could not find the function public.reservar', 'PGRST202')).toContain('aún no están activas')
  })
})
