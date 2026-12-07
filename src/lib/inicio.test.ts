import { describe, expect, it } from 'vitest'
import { debeMostrarSplash, esRutaSinSplash, resolverAjustes, type EntradaInicio } from './inicio'

const base: EntradaInicio = { hash: '', vistoEnSesion: false, esRecarga: false, ajustes: { animacion: true, sonido: true } }

describe('debeMostrarSplash', () => {
  it('se muestra en un arranque en frío', () => {
    expect(debeMostrarSplash(base)).toBe(true)
    expect(debeMostrarSplash({ ...base, hash: '#/bienvenida' })).toBe(true)
    expect(debeMostrarSplash({ ...base, hash: '#/torneos/t1' })).toBe(true)
  })
  it('una vez por sesión', () => {
    expect(debeMostrarSplash({ ...base, vistoEnSesion: true })).toBe(false)
  })
  it('no en recargas (p. ej. actualización del service worker)', () => {
    expect(debeMostrarSplash({ ...base, esRecarga: true })).toBe(false)
  })
  it('no si el usuario la desactiva', () => {
    expect(debeMostrarSplash({ ...base, ajustes: { animacion: false, sonido: true } })).toBe(false)
  })
  it('no en las rutas públicas de directo', () => {
    for (const h of ['#/directo/ver/abc', '#/directo/equipo/abc/tok', '#/directo/anotar/cfg', '#/directo/resultado/datos', '#/directo/ver/abc?x=1']) {
      expect(debeMostrarSplash({ ...base, hash: h })).toBe(false)
    }
  })
  it('sí en otras rutas de directo', () => {
    for (const h of ['#/directo', '#/directo/emitir', '#/directo/programar', '#/directo/verano']) expect(esRutaSinSplash(h)).toBe(false)
  })
})

describe('resolverAjustes', () => {
  it('por defecto todo activo', () => {
    expect(resolverAjustes(null, null, false)).toEqual({ animacion: true, sonido: true })
  })
  it('respeta los valores guardados', () => {
    expect(resolverAjustes('0', '0', false)).toEqual({ animacion: false, sonido: false })
    expect(resolverAjustes('1', '0', false)).toEqual({ animacion: true, sonido: false })
  })
  it('con movimiento reducido el sonido solo suena si el usuario lo activó', () => {
    expect(resolverAjustes(null, null, true)).toEqual({ animacion: true, sonido: false })
    expect(resolverAjustes(null, '0', true).sonido).toBe(false)
    expect(resolverAjustes(null, '1', true).sonido).toBe(true)
  })
})
