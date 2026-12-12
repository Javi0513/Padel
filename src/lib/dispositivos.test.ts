import { describe, expect, it } from 'vitest'
import { leerRegistro, nombreDispositivo, nuevoIdDispositivo, textoUltimaVez } from './dispositivos'

describe('nombreDispositivo', () => {
  it('detecta sistema y navegador sin datos personales', () => {
    expect(nombreDispositivo('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')).toBe('iPhone · Safari')
    expect(nombreDispositivo('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')).toBe('Windows · Chrome')
    expect(nombreDispositivo('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36 Edg/120')).toBe('Windows · Edge')
    expect(nombreDispositivo('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36')).toBe('Android · Chrome')
    expect(nombreDispositivo('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:121.0) Gecko/20100101 Firefox/121.0')).toBe('Mac · Firefox')
    expect(nombreDispositivo('')).toBe('Dispositivo · Navegador')
  })
})

describe('id y textos', () => {
  it('el id tiene 24 caracteres válidos para el servidor (8-64)', () => {
    const id = nuevoIdDispositivo()
    expect(id).toMatch(/^d[a-z0-9]{23}$/)
    expect(nuevoIdDispositivo()).not.toBe(id)
  })
  it('textoUltimaVez', () => {
    const t = Date.parse('2026-12-12T12:00:00Z')
    expect(textoUltimaVez('2026-12-12T11:59:30Z', t)).toBe('ahora')
    expect(textoUltimaVez('2026-12-12T11:30:00Z', t)).toBe('hace 30 min')
    expect(textoUltimaVez('2026-12-12T09:00:00Z', t)).toBe('hace 3 h')
    expect(textoUltimaVez('2026-12-11T09:00:00Z', t)).toBe('ayer')
    expect(textoUltimaVez('2026-12-08T12:00:00Z', t)).toBe('hace 4 días')
  })
})

describe('leerRegistro', () => {
  it('convierte la respuesta del servidor', () => {
    const r = leerRegistro({ estado: 'limite', limite: 2, dispositivos: [{ id: 'a', nombre: 'iPhone · Safari', ultima_vez: '2026-12-12T10:00:00Z' }, { nombre: 'sin id' }] })
    expect(r).toEqual({ estado: 'limite', limite: 2, dispositivos: [{ id: 'a', nombre: 'iPhone · Safari', ultimaVez: '2026-12-12T10:00:00Z' }] })
  })
  it('rechaza formatos raros', () => {
    expect(leerRegistro(null)).toBeNull()
    expect(leerRegistro({ estado: 'otro' })).toBeNull()
    expect(leerRegistro('ok')).toBeNull()
  })
})
