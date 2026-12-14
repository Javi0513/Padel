import { describe, expect, it } from 'vitest'
import { esCodigoInvalido, esReautenticacion, traducirErrorCuenta, validarCambioEmail, validarCambioPassword, validarCodigo } from './cuenta'

describe('validarCambioPassword', () => {
  it('aplica las reglas del registro', () => {
    expect(validarCambioPassword('', '')).toMatch(/Introduce/)
    expect(validarCambioPassword('abc1', 'abc1')).toMatch(/Mínimo 8/)
    expect(validarCambioPassword('abcdefgh', 'abcdefgh')).toMatch(/número/)
    expect(validarCambioPassword('12345678', '12345678')).toMatch(/letra/)
  })
  it('exige que coincidan', () => {
    expect(validarCambioPassword('Padel2026', 'Padel2027')).toBe('Las contraseñas no coinciden.')
    expect(validarCambioPassword('Padel2026', 'Padel2026')).toBeNull()
  })
})

describe('validarCambioEmail', () => {
  it('valida formato, que sea distinto y que coincida', () => {
    expect(validarCambioEmail('a@b.es', 'malo', 'malo')).toMatch(/no es válido/)
    expect(validarCambioEmail('a@b.es', ' A@B.es ', 'a@b.es')).toMatch(/ya es el correo/)
    expect(validarCambioEmail('a@b.es', 'n@b.es', 'x@b.es')).toBe('Los correos no coinciden.')
    expect(validarCambioEmail('a@b.es', 'N@b.es', 'n@B.es')).toBeNull()
  })
})

describe('validarCodigo', () => {
  it('pide 6 dígitos', () => {
    expect(validarCodigo('')).toMatch(/Introduce/)
    expect(validarCodigo('12a456')).toMatch(/6 dígitos/)
    expect(validarCodigo(' 123456 ')).toBeNull()
  })
})

describe('errores de cuenta', () => {
  it('detecta la reautenticación', () => {
    expect(esReautenticacion({ code: 'reauthentication_needed' })).toBe(true)
    expect(esReautenticacion({ message: 'Password update requires reauthentication' })).toBe(true)
    expect(esReautenticacion({ message: 'Reauthentication needed' })).toBe(true)
    expect(esReautenticacion({ code: 'weak_password' })).toBe(false)
  })
  it('detecta un código inválido', () => {
    expect(esCodigoInvalido({ code: 'reauthentication_not_valid' })).toBe(true)
    expect(esCodigoInvalido({ message: 'Reauthentication nonce is not valid' })).toBe(true)
  })
  it('traduce al español', () => {
    expect(traducirErrorCuenta({ code: 'same_password' })).toMatch(/distinta/)
    expect(traducirErrorCuenta({ code: 'weak_password' })).toMatch(/débil/)
    expect(traducirErrorCuenta({ code: 'email_exists' })).toMatch(/Ya existe/)
    expect(traducirErrorCuenta({ code: 'session_not_found' })).toMatch(/sesión ha caducado/)
    expect(traducirErrorCuenta({ message: 'Failed to fetch' })).toMatch(/Sin conexión/)
    expect(traducirErrorCuenta({ code: 'over_email_send_rate_limit' })).toMatch(/Demasiados/)
    expect(traducirErrorCuenta({ code: 'reauthentication_not_valid' })).toMatch(/código/)
    expect(traducirErrorCuenta({})).toMatch(/No se pudo/)
  })
})
