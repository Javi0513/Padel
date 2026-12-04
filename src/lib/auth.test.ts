import { describe, expect, it } from 'vitest'
import {
  PBKDF2_ITERACIONES, aBase64, deBase64, fortaleza, generarSalt, hashPassword, normalizarEmail, validarEmail, validarPassword, verificarPassword,
} from './auth'

describe('validarEmail', () => {
  it('acepta emails válidos', () => {
    expect(validarEmail('demo@palazo.app')).toBeNull()
    expect(validarEmail('  Ana.Lopez+x@mail.co.uk ')).toBeNull()
  })
  it('rechaza vacíos y mal formados', () => {
    expect(validarEmail('')).toMatch(/Introduce/)
    for (const e of ['a', 'a@b', 'a@b.', '@b.com', 'a b@c.com', 'a@@b.com']) expect(validarEmail(e)).not.toBeNull()
  })
  it('normaliza sin mayúsculas ni espacios', () => {
    expect(normalizarEmail('  Demo@Palazo.app ')).toBe('demo@palazo.app')
  })
})

describe('validarPassword / fortaleza', () => {
  it('exige 8 caracteres, letra y número', () => {
    expect(validarPassword('')).not.toBeNull()
    expect(validarPassword('Ab1')).toMatch(/8/)
    expect(validarPassword('12345678')).toMatch(/letra/)
    expect(validarPassword('abcdefgh')).toMatch(/número/)
    expect(validarPassword('Padel2026')).toBeNull()
  })
  it('la fortaleza crece con la complejidad', () => {
    expect(fortaleza('').nivel).toBe(0)
    expect(fortaleza('abc').nivel).toBe(1)
    expect(fortaleza('abcdefg1').nivel).toBeLessThanOrEqual(2)
    expect(fortaleza('Padel2026!largo').nivel).toBe(4)
    expect(fortaleza('Padel2026').nivel).toBeGreaterThan(fortaleza('abcdefg1').nivel - 1)
  })
})

describe('hash de contraseña (PBKDF2)', () => {
  it('usa 100000 iteraciones y base64', () => {
    expect(PBKDF2_ITERACIONES).toBe(100000)
    const b = new Uint8Array([0, 1, 2, 250, 255])
    expect(Array.from(deBase64(aBase64(b)))).toEqual(Array.from(b))
  })
  it('salt aleatorio de 16 bytes', () => {
    const a = generarSalt()
    expect(deBase64(a).length).toBe(16)
    expect(generarSalt()).not.toBe(a)
  })
  it('es determinista con el mismo salt y no contiene la contraseña', async () => {
    const salt = generarSalt()
    const h1 = await hashPassword('Padel2026', salt)
    expect(await hashPassword('Padel2026', salt)).toBe(h1)
    expect(h1).not.toContain('Padel2026')
    expect(deBase64(h1).length).toBe(32)
  })
  it('verifica correcta e incorrecta', async () => {
    const salt = generarSalt()
    const h = await hashPassword('Padel2026', salt)
    expect(await verificarPassword('Padel2026', salt, h)).toBe(true)
    expect(await verificarPassword('padel2026', salt, h)).toBe(false)
    expect(await verificarPassword('Padel2026', generarSalt(), h)).toBe(false)
  })
  it('la cuenta demo del seed verifica con Padel2026', async () => {
    expect(await verificarPassword('Padel2026', 'SmF2aUFJZGVtb1NhbHQxNg==', 'sOqP6xGXs+pV4aoc2dNWywg1nOdvwVJHxJkI1UHN4zw=')).toBe(true)
  })
})
