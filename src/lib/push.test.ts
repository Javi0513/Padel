import { describe, expect, it } from 'vitest'
import {
  base64UrlAUint8Array, esErrorNoDisponible, esIOS, evaluarSoporte, normalizarPreferencias, urlFuncionPush, type EntornoPush,
} from './push'

const base: EntornoPush = {
  secure: true, tienePushManager: true, tieneNotification: true, tieneServiceWorker: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120', platform: 'Linux armv8l', maxTouchPoints: 5, standalone: false,
}
const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari', platform: 'iPhone' }

describe('soporte de avisos', () => {
  it('Android/escritorio con todo disponible: ok', () => expect(evaluarSoporte(base)).toBe('ok'))
  it('sin contexto seguro o sin PushManager: no soportado', () => {
    expect(evaluarSoporte({ ...base, secure: false })).toBe('no-soportado')
    expect(evaluarSoporte({ ...base, tienePushManager: false })).toBe('no-soportado')
    expect(evaluarSoporte({ ...base, tieneNotification: false })).toBe('no-soportado')
    expect(evaluarSoporte({ ...base, tieneServiceWorker: false })).toBe('no-soportado')
  })
  it('iPhone sin instalar pide añadirla a la pantalla de inicio, aunque no exista PushManager', () => {
    expect(evaluarSoporte({ ...base, ...iphone, tienePushManager: false })).toBe('ios-sin-instalar')
  })
  it('iPhone instalada (standalone): ok', () => expect(evaluarSoporte({ ...base, ...iphone, standalone: true })).toBe('ok'))
  it('detecta iPadOS que se presenta como Mac', () => {
    expect(esIOS({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
    expect(esIOS({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
  })
})

describe('base64UrlAUint8Array', () => {
  it('convierte base64url (con - y _, sin relleno)', () => {
    expect([...base64UrlAUint8Array('AQID')]).toEqual([1, 2, 3])
    expect([...base64UrlAUint8Array('-_8')]).toEqual([251, 255])
    expect([...base64UrlAUint8Array('AQI')]).toEqual([1, 2])
  })
  it('una clave VAPID pública (65 bytes) mide 65', () => {
    const bytes = new Uint8Array(65).map((_, i) => (i * 7) % 256)
    const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect([...base64UrlAUint8Array(b64)]).toEqual([...bytes])
  })
})

describe('esErrorNoDisponible', () => {
  it('reconoce función o tablas inexistentes', () => {
    expect(esErrorNoDisponible({ status: 404 })).toBe(true)
    expect(esErrorNoDisponible({ code: '42P01' })).toBe(true)
    expect(esErrorNoDisponible({ code: '42883' })).toBe(true)
    expect(esErrorNoDisponible({ code: 'PGRST205' })).toBe(true)
    expect(esErrorNoDisponible({ code: 'PGRST202' })).toBe(true)
    expect(esErrorNoDisponible({ message: 'Could not find the table public.push_preferencias in the schema cache' })).toBe(true)
  })
  it('no confunde otros errores', () => {
    expect(esErrorNoDisponible({ code: '42501' })).toBe(false)
    expect(esErrorNoDisponible({ status: 500 })).toBe(false)
    expect(esErrorNoDisponible(null)).toBe(false)
    expect(esErrorNoDisponible('x')).toBe(false)
  })
})

describe('preferencias', () => {
  it('sin fila: todo activado', () => expect(normalizarPreferencias(null)).toEqual({ confirmaciones: true, partidos: true, torneos: true, mensajes: true, amigos: true, retos_logros: true, clubes: true, coach: true, reservas: true }))
  it('respeta los false y rellena lo que falte', () => {
    expect(normalizarPreferencias({ partidos: false, torneos: 'no' })).toEqual({ confirmaciones: true, partidos: false, torneos: true, mensajes: true, amigos: true, retos_logros: true, clubes: true, coach: true, reservas: true })
  })
})

describe('urlFuncionPush', () => {
  it('compone la URL de la función', () => {
    expect(urlFuncionPush('https://x.supabase.co/')).toBe('https://x.supabase.co/functions/v1/push')
    expect(urlFuncionPush(undefined)).toBeNull()
  })
})
