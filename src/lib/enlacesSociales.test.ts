import { describe, expect, it } from 'vitest'
import { codigoPenaValido, enlaceJugador, enlacePena, normalizarCodigo, parsearEnlace, rutaDeEnlace } from './enlacesSociales'

const BASE = 'https://palazo.app/'

describe('enlaces sociales', () => {
  it('genera el enlace de jugador con ?add=1 y el de peña', () => {
    expect(enlaceJugador('u-123', BASE)).toBe('https://palazo.app/#/jugador/u-123?add=1')
    expect(enlaceJugador('u1', 'https://palazo.app/#/perfil')).toBe('https://palazo.app/#/jugador/u1?add=1')
    expect(enlacePena('abcd 1234', BASE)).toBe('https://palazo.app/#/pena/unirse/ABCD1234')
  })
  it('ida y vuelta: lo generado se interpreta igual', () => {
    expect(parsearEnlace(enlaceJugador('u-123', BASE))).toEqual({ tipo: 'jugador', id: 'u-123', add: true })
    expect(parsearEnlace(enlacePena('GETAFE26', BASE))).toEqual({ tipo: 'pena', codigo: 'GETAFE26' })
  })
  it('acepta rutas sueltas y distingue add', () => {
    expect(parsearEnlace('#/jugador/p3')).toEqual({ tipo: 'jugador', id: 'p3', add: false })
    expect(parsearEnlace('/jugador/p3?add=1')).toEqual({ tipo: 'jugador', id: 'p3', add: true })
    expect(parsearEnlace('  https://x.es/app/#/jugador/p3?add=1  ')).toEqual({ tipo: 'jugador', id: 'p3', add: true })
  })
  it('un código de peña suelto se normaliza', () => {
    expect(parsearEnlace('getafe-26')).toEqual({ tipo: 'pena', codigo: 'GETAFE26' })
    expect(parsearEnlace(' abc12345 ')).toEqual({ tipo: 'pena', codigo: 'ABC12345' })
  })
  it('rechaza lo que no es de Palazo', () => {
    for (const t of ['', '   ', 'hola', 'https://google.com', '#/torneos/t1', '#/jugador/', '#/jugador/a b', '#/pena/unirse/x', '123456', 'ab']) expect(parsearEnlace(t)).toBeNull()
  })
  it('valida y normaliza códigos', () => {
    expect(normalizarCodigo(' ab-cd 12 ')).toBe('ABCD12')
    expect(codigoPenaValido('ABCD12')).toBe(true)
    expect(codigoPenaValido('abc')).toBe(false)
    expect(codigoPenaValido('ABCD1234567890')).toBe(false)
  })
  it('convierte el enlace en ruta interna', () => {
    expect(rutaDeEnlace({ tipo: 'jugador', id: 'p3', add: true })).toBe('/jugador/p3?add=1')
    expect(rutaDeEnlace({ tipo: 'jugador', id: 'p3', add: false })).toBe('/jugador/p3')
    expect(rutaDeEnlace({ tipo: 'pena', codigo: 'GETAFE26' })).toBe('/pena/unirse/GETAFE26')
  })
})

describe('enlaces de coach', () => {
  it('se generan y se reconocen', () => {
    expect(parsearEnlace('https://palazo.app/#/coach/unirse/abc123')).toEqual({ tipo: 'coach', codigo: 'ABC123' })
    expect(rutaDeEnlace({ tipo: 'coach', codigo: 'ABC123' })).toBe('/coach/unirse/ABC123')
  })
})
