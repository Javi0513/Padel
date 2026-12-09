import { describe, expect, it } from 'vitest'
import { claveConversacion, ordenarConversaciones, otroDe, parOrdenado, vistaPrevia, type Conversacion } from './conversaciones'
import type { MensajeChat } from './chat'

const conv = (id: string, a: string, b: string, creadaEn = '2026-01-01T00:00:00Z'): Conversacion => ({ id, a, b, creadaEn })
const msg = (id: string, autor: string, texto: string, creadoEn: string, extra: Partial<MensajeChat> = {}): MensajeChat => ({ id, autor, texto, creadoEn, borrado: false, ...extra })

describe('orden del par', () => {
  it('es el mismo sea quien sea el que abre la conversación', () => {
    expect(parOrdenado('b', 'a')).toEqual(['a', 'b'])
    expect(parOrdenado('a', 'b')).toEqual(['a', 'b'])
    expect(claveConversacion('z', 'm')).toBe(claveConversacion('m', 'z'))
  })
  it('otroDe devuelve el interlocutor o null', () => {
    expect(otroDe(conv('c', 'a', 'b'), 'a')).toBe('b')
    expect(otroDe(conv('c', 'a', 'b'), 'b')).toBe('a')
    expect(otroDe(conv('c', 'a', 'b'), 'z')).toBeNull()
  })
})

describe('lista de conversaciones', () => {
  const cs = [conv('c1', 'me', 'a', '2026-01-01T00:00:00Z'), conv('c2', 'b', 'me', '2026-02-01T00:00:00Z'), conv('c3', 'me', 'c', '2026-03-01T00:00:00Z'), conv('c4', 'x', 'y')]
  it('mensajes más recientes primero, las vacías al final y se ignoran las ajenas', () => {
    const ultimos = { c1: msg('m1', 'a', 'hola', '2026-12-01T10:00:00Z'), c2: msg('m2', 'me', 'qué tal', '2026-12-02T10:00:00Z') }
    const r = ordenarConversaciones(cs, 'me', ultimos, { c1: 2 })
    expect(r.map((i) => i.conversacion.id)).toEqual(['c2', 'c1', 'c3'])
    expect(r.map((i) => i.otro)).toEqual(['b', 'a', 'c'])
    expect(r[1].noLeidos).toBe(2)
    expect(r[0].noLeidos).toBe(0)
    expect(r[2].ultimo).toBeNull()
  })
})

describe('vista previa', () => {
  it('distingue mío, ajeno, borrado y vacío', () => {
    expect(vistaPrevia(null, 'me')).toBe('Escribe el primer mensaje')
    expect(vistaPrevia(msg('1', 'me', 'hola', 'f'), 'me')).toBe('Tú: hola')
    expect(vistaPrevia(msg('1', 'a', 'hola', 'f'), 'me')).toBe('hola')
    expect(vistaPrevia(msg('1', 'a', 'x', 'f', { borrado: true }), 'me')).toBe('Mensaje borrado')
  })
  it('recorta los mensajes largos y colapsa saltos de línea', () => {
    expect(vistaPrevia(msg('1', 'a', 'a\n\nb', 'f'), 'me')).toBe('a b')
    const largo = vistaPrevia(msg('1', 'a', 'x'.repeat(200), 'f'), 'me', 20)
    expect([...largo]).toHaveLength(20)
    expect(largo.endsWith('…')).toBe(true)
  })
})
