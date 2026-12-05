import { describe, expect, it } from 'vitest'
import { configSupabase, modoRemoto, supabase } from './supabase'
import { esErrorDeRed, etiquetaError, traducirErrorAuth } from './errores'

describe('selección de modo', () => {
  it('sin variables, o con una sola, es modo local', () => {
    expect(configSupabase({})).toBeNull()
    expect(configSupabase({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(configSupabase({ VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
    expect(configSupabase({ VITE_SUPABASE_URL: '  ', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull()
  })
  it('con las dos variables hay servidor', () => {
    expect(configSupabase({ VITE_SUPABASE_URL: ' https://x.supabase.co ', VITE_SUPABASE_ANON_KEY: 'k' })).toEqual({ url: 'https://x.supabase.co', key: 'k' })
  })
  it('en los tests (sin variables) el cliente es null y el modo es local', () => {
    expect(supabase).toBeNull()
    expect(modoRemoto).toBe(false)
  })
})

describe('errores', () => {
  it('distingue red de errores permanentes', () => {
    expect(esErrorDeRed({ message: 'TypeError: Failed to fetch', code: '' })).toBe(true)
    expect(esErrorDeRed(new Error('NetworkError when attempting to fetch resource.'))).toBe(true)
    expect(esErrorDeRed({ message: 'new row violates row-level security policy', code: '42501' })).toBe(false)
    expect(esErrorDeRed({ message: 'fuera_de_rango', code: '42501' })).toBe(false)
    expect(esErrorDeRed({ message: 'Failed to fetch', status: 400 })).toBe(false)
  })
  it('traduce mensajes', () => {
    expect(etiquetaError({ message: 'partido_completo' })).toMatch(/completo/)
    expect(etiquetaError({ message: 'Failed to fetch' })).toMatch(/Sin conexión/)
    expect(etiquetaError({ message: 'x', code: '42501' })).toMatch(/permiso/)
    expect(traducirErrorAuth({ message: 'Invalid login credentials' })).toBe('Email o contraseña incorrectos.')
    expect(traducirErrorAuth({ message: 'Email not confirmed' })).toMatch(/Confirma tu correo/)
    expect(traducirErrorAuth({ message: 'x', code: 'over_email_send_rate_limit' })).toMatch(/Demasiados/)
  })
})
