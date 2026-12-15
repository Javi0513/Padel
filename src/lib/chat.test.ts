import { describe, expect, it } from 'vitest'
import {
  MAX_TEXTO, agruparPorDia, claveSala, contarNoLeidos, esChatNoDisponible, esErrorReintentable, esModeradorSala, esParticipante, etiquetaDia,
  fusionarMensaje, recortarAviso, salaDeRuta, textoContador, totalNoLeidos, traducirErrorChat, validarTexto, type MensajeChat,
} from './chat'
import type { OpenMatch, Tournament } from '../data/types'

const local = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString()
const msg = (id: string, autor: string, creadoEn: string, extra: Partial<MensajeChat> = {}): MensajeChat => ({ id, autor, texto: id, creadoEn, borrado: false, ...extra })

describe('validación de longitud', () => {
  it('rechaza vacío y solo espacios', () => {
    expect(validarTexto('')).toEqual({ ok: false, motivo: 'vacio' })
    expect(validarTexto('  \n ')).toEqual({ ok: false, motivo: 'vacio' })
  })
  it('recorta espacios y acepta hasta 500 caracteres', () => {
    expect(validarTexto('  hola  ')).toEqual({ ok: true, texto: 'hola' })
    expect(validarTexto('a'.repeat(MAX_TEXTO)).ok).toBe(true)
    expect(validarTexto('a'.repeat(MAX_TEXTO + 1))).toEqual({ ok: false, motivo: 'largo' })
  })
  it('cuenta caracteres, no unidades UTF-16', () => {
    expect(validarTexto('🎾'.repeat(MAX_TEXTO)).ok).toBe(true)
  })
})

describe('recorte del texto del aviso', () => {
  it('no toca los textos cortos y junta saltos de línea', () => {
    expect(recortarAviso('Llevo bolas')).toBe('Llevo bolas')
    expect(recortarAviso('hola\n\n  qué   tal')).toBe('hola qué tal')
  })
  it('recorta con puntos suspensivos sin pasarse del máximo', () => {
    const r = recortarAviso('x'.repeat(300), 140)
    expect([...r]).toHaveLength(140)
    expect(r.endsWith('…')).toBe(true)
    expect(recortarAviso('x'.repeat(140), 140)).toHaveLength(140)
  })
})

describe('agrupar por día', () => {
  const ahora = new Date(2026, 11, 9, 20, 0)
  it('separa por día natural, ordena y pone Hoy / Ayer / fecha', () => {
    const g = agruparPorDia([
      msg('c', 'a', local(2026, 12, 9, 10)), msg('a', 'a', local(2026, 12, 7, 18)), msg('b', 'b', local(2026, 12, 8, 23, 59)), msg('d', 'b', local(2026, 12, 9, 11)),
    ], ahora)
    expect(g.map((x) => x.etiqueta)).toEqual(['lun 7 dic', 'Ayer', 'Hoy'])
    expect(g[2].items.map((i) => i.mensaje.id)).toEqual(['c', 'd'])
  })
  it('marca el primero de cada racha del mismo autor (y reinicia al cambiar de día)', () => {
    const g = agruparPorDia([
      msg('1', 'a', local(2026, 12, 8, 10)), msg('2', 'a', local(2026, 12, 8, 11)), msg('3', 'b', local(2026, 12, 8, 12)), msg('4', 'b', local(2026, 12, 9, 9)),
    ], ahora)
    expect(g[0].items.map((i) => i.primero)).toEqual([true, false, true])
    expect(g[1].items[0].primero).toBe(true)
  })
  it('lista vacía y año distinto', () => {
    expect(agruparPorDia([], ahora)).toEqual([])
    expect(etiquetaDia(local(2025, 3, 2), ahora)).toBe('dom 2 mar 2025')
  })
})

describe('fusionar mensajes (eco de realtime)', () => {
  it('actualiza por id sin duplicar y mantiene el orden', () => {
    const a = msg('a', 'x', local(2026, 12, 9, 10), { estado: 'enviando' })
    const b = msg('b', 'y', local(2026, 12, 9, 9))
    const r = fusionarMensaje([a, b].sort((p, q) => p.creadoEn.localeCompare(q.creadoEn)), { ...a, estado: undefined, borrado: true })
    expect(r.map((m) => m.id)).toEqual(['b', 'a'])
    expect(r[1].borrado).toBe(true)
    expect(r[1].estado).toBeUndefined()
  })
})

describe('contador de no leídos', () => {
  const ms = [msg('1', 'yo', '2026-12-09T10:00:00Z'), msg('2', 'otro', '2026-12-09T10:05:00Z'), msg('3', 'otro', '2026-12-09T10:10:00Z'), msg('4', 'otro', '2026-12-09T10:15:00Z', { borrado: true })]
  it('sin marca de leído cuentan todos los ajenos no borrados', () => expect(contarNoLeidos(ms, 'yo', null)).toBe(2))
  it('solo los posteriores a la marca', () => expect(contarNoLeidos(ms, 'yo', '2026-12-09T10:07:00Z')).toBe(1))
  it('ignora los propios pendientes y los ya leídos', () => {
    expect(contarNoLeidos([msg('5', 'otro', '2026-12-09T11:00:00Z', { estado: 'enviando' })], 'yo', null)).toBe(0)
    expect(contarNoLeidos(ms, 'yo', '2026-12-09T12:00:00Z')).toBe(0)
  })
  it('total e insignia', () => {
    expect(totalNoLeidos({ 'p:1': 2, 't:2': 3 })).toBe(5)
    expect(textoContador(7)).toBe('7')
    expect(textoContador(120)).toBe('99+')
  })
})

describe('traducción de errores', () => {
  it('códigos propios de 0005', () => {
    expect(traducirErrorChat({ code: 'CH429', message: 'chat_limite' })).toMatch(/demasiado rápido/)
    expect(traducirErrorChat({ message: 'chat_limite' })).toMatch(/demasiado rápido/)
    expect(traducirErrorChat({ code: 'CH422' })).toMatch(/vacío/)
    expect(traducirErrorChat({ code: 'CH413' })).toMatch(/largo/)
  })
  it('permisos, red y genérico', () => {
    expect(traducirErrorChat({ code: '42501', message: 'new row violates row-level security policy' })).toMatch(/Ya no puedes escribir/)
    expect(traducirErrorChat(new TypeError('Failed to fetch'))).toMatch(/Sin conexión/)
    expect(traducirErrorChat({ message: 'otra cosa' })).toBe('No se pudo enviar el mensaje.')
  })
  it('reintentable salvo rechazos definitivos', () => {
    expect(esErrorReintentable({ code: 'CH429' })).toBe(true)
    expect(esErrorReintentable(new TypeError('Failed to fetch'))).toBe(true)
    expect(esErrorReintentable({ code: '42501' })).toBe(false)
  })
  it('tabla inexistente = chat no disponible', () => {
    expect(esChatNoDisponible({ code: '42P01' })).toBe(true)
    expect(esChatNoDisponible({ code: 'PGRST205' })).toBe(true)
    expect(esChatNoDisponible({ status: 404 })).toBe(true)
    expect(esChatNoDisponible({ code: 'CH429' })).toBe(false)
  })
})

describe('participantes', () => {
  const abierto = { id: 'o1', creador: 'c', jugadores: ['c', 'j'], solicitudes: ['s'] } as OpenMatch
  const torneo = { id: 't1', creador: 'org', estado: 'inscripcion', parejas: [{ id: 'p', jugadores: ['a', 'b'], nivel: 3 }], sueltos: ['x'] } as Tournament
  const datos = { abiertos: [abierto], torneos: [torneo, { ...torneo, id: 't2', estado: 'finalizado' } as Tournament] }
  it('partido: creador y apuntados sí; quien solo pidió plaza o ajeno, no', () => {
    const sala = { tipo: 'p', id: 'o1' } as const
    expect(esParticipante(sala, 'c', datos)).toBe(true)
    expect(esParticipante(sala, 'j', datos)).toBe(true)
    expect(esParticipante(sala, 's', datos)).toBe(false)
    expect(esParticipante(sala, 'z', datos)).toBe(false)
    expect(esModeradorSala(sala, 'c', datos)).toBe(true)
    expect(esModeradorSala(sala, 'j', datos)).toBe(false)
  })
  it('torneo: organizador e inscritos (pareja y sueltos); en local cualquiera salvo finalizado', () => {
    const sala = { tipo: 't', id: 't1' } as const
    for (const u of ['org', 'a', 'b', 'x']) expect(esParticipante(sala, u, datos)).toBe(true)
    expect(esParticipante(sala, 'z', datos)).toBe(false)
    expect(esParticipante(sala, 'z', datos, true)).toBe(true)
    expect(esParticipante({ tipo: 't', id: 't2' }, 'z', datos, true)).toBe(false)
    expect(esModeradorSala(sala, 'org', datos)).toBe(true)
  })
})

describe('chat de grupo de clase', () => {
  const datos = { abiertos: [], torneos: [], gruposClase: [{ id: 'gc', coach: 'k', miembros: ['a', 'b'] }] }
  const sala = { tipo: 'c', id: 'gc' } as const
  it('participan el coach y los miembros; el coach modera', () => {
    for (const u of ['k', 'a', 'b']) expect(esParticipante(sala, u, datos)).toBe(true)
    expect(esParticipante(sala, 'z', datos)).toBe(false)
    expect(esModeradorSala(sala, 'k', datos)).toBe(true)
    expect(esModeradorSala(sala, 'a', datos)).toBe(false)
    expect(salaDeRuta('c', 'gc')).toEqual(sala)
    expect(claveSala(sala)).toBe('c:gc')
  })
})

describe('salas y rutas', () => {
  it('clave y ruta', () => {
    expect(claveSala({ tipo: 'p', id: 'abc' })).toBe('p:abc')
    expect(salaDeRuta('t', 'x')).toEqual({ tipo: 't', id: 'x' })
    expect(salaDeRuta('z', 'x')).toBeNull()
    expect(salaDeRuta('p', undefined)).toBeNull()
  })
})
