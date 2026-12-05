import { describe, expect, it } from 'vitest'
import {
  crearMensajeEstado, detallesParaRed, enlaceDirecto, esIdEmision, extraerCodigoDirecto, generarIdEmision, limpiarNombre,
  MAX_NOMBRE, MAX_PUNTOS, servidorDesdeEntorno, validarMensaje,
} from './directoMensajes'

const estado = { nombreA: 'Ana / Luis', nombreB: 'Eva / Pau', puntoOro: true, puntos: ['A', 'B', 'A'] as ('A' | 'B')[] }

describe('mensajes del directo', () => {
  it('ida y vuelta de un estado válido', () => {
    const m = validarMensaje(JSON.parse(JSON.stringify(crearMensajeEstado(estado))))
    expect(m).toEqual({ t: 'estado', ...estado })
  })
  it('acepta fin y descarta lo desconocido', () => {
    expect(validarMensaje({ t: 'fin', extra: 1 })).toEqual({ t: 'fin' })
    for (const x of [null, 5, 'x', [], {}, { t: 'otro' }]) expect(validarMensaje(x)).toBeNull()
  })
  it('descarta tipos y longitudes inválidos', () => {
    const base = { t: 'estado', ...estado }
    expect(validarMensaje({ ...base, nombreA: 3 })).toBeNull()
    expect(validarMensaje({ ...base, nombreB: '' })).toBeNull()
    expect(validarMensaje({ ...base, nombreA: 'x'.repeat(MAX_NOMBRE + 1) })).toBeNull()
    expect(validarMensaje({ ...base, puntoOro: 'si' })).toBeNull()
    expect(validarMensaje({ ...base, puntos: 'AB' })).toBeNull()
    expect(validarMensaje({ ...base, puntos: ['A', 'C'] })).toBeNull()
    expect(validarMensaje({ ...base, puntos: Array(MAX_PUNTOS + 1).fill('A') })).toBeNull()
    expect(validarMensaje({ ...base, puntos: Array(MAX_PUNTOS).fill('A') })).not.toBeNull()
  })
  it('no copia campos desconocidos y trata los nombres como texto', () => {
    const m = validarMensaje({ t: 'estado', ...estado, nombreA: '<img src=x onerror=alert(1)>', __proto__: { a: 1 }, otro: 1 })
    expect(m).toEqual({ t: 'estado', ...estado, nombreA: '<img src=x onerror=alert(1)>' })
    expect(m).not.toHaveProperty('otro')
  })
  it('limpia caracteres de control', () => {
    expect(limpiarNombre('  Ana\u0000\n ')).toBe('Ana')
    expect(limpiarNombre('\u0007')).toBeNull()
  })
})

describe('ids y enlaces', () => {
  it('genera ids legibles con prefijo', () => {
    let i = 0
    const id = generarIdEmision((n) => (i++ * 7) % n)
    expect(id).toMatch(/^palazo-[a-z0-9]{6}$/)
    expect(esIdEmision(id)).toBe(true)
  })
  it('valida ids', () => {
    expect(esIdEmision('palazo-x7k2m9')).toBe(true)
    for (const x of ['d0', 'palazo-', 'palazo-<b>', 'xpalazo-abcd1', undefined]) expect(esIdEmision(x)).toBe(false)
  })
  it('extrae el código de enlace o texto pegado', () => {
    expect(extraerCodigoDirecto('palazo-X7K2M9')).toBe('palazo-x7k2m9')
    expect(extraerCodigoDirecto(' https://javi0513.github.io/Padel/#/directo/ver/palazo-x7k2m9 ')).toBe('palazo-x7k2m9')
    expect(extraerCodigoDirecto('hola')).toBeNull()
  })
  it('construye el enlace', () => {
    expect(enlaceDirecto('https://a.io', '/Padel/', 'palazo-abc123')).toBe('https://a.io/Padel/#/directo/ver/palazo-abc123')
  })
})

describe('servidor de señalización', () => {
  it('usa el público de PeerJS sin variables', () => {
    expect(servidorDesdeEntorno({})).toEqual({})
    expect(servidorDesdeEntorno({ VITE_PEER_HOST: '  ' })).toEqual({})
  })
  it('lee las variables', () => {
    expect(servidorDesdeEntorno({ VITE_PEER_HOST: 'localhost', VITE_PEER_PORT: '9000', VITE_PEER_PATH: '/palazo', VITE_PEER_SECURE: 'false' }))
      .toEqual({ host: 'localhost', port: 9000, path: '/palazo', secure: false })
    expect(servidorDesdeEntorno({ VITE_PEER_HOST: 'p.io', VITE_PEER_PORT: 'abc', VITE_PEER_SECURE: 'TRUE' })).toEqual({ host: 'p.io', secure: true })
  })
})

describe('detalle de golpes en el directo', () => {
  const jugadores = ['Ana L.', 'Luis P.', 'Eva R.', 'Pau M.']
  const conDetalle = {
    ...estado,
    puntos: ['A', 'B', 'A'] as ('A' | 'B')[],
    jugadores,
    detalles: [
      { tipo: 'ganador', j: 0, golpe: 'remate' },
      { tipo: 'error', j: 1, golpe: 'volea' },
      null,
    ] as ({ tipo: 'ganador' | 'error'; j: 0 | 1 | 2 | 3; golpe: 'remate' | 'volea' } | null)[],
  }
  const base = () => JSON.parse(JSON.stringify({ t: 'estado', ...conDetalle }))
  it('ida y vuelta con detalle', () => {
    const m = validarMensaje(JSON.parse(JSON.stringify(crearMensajeEstado(conDetalle))))
    expect(m).toEqual({ t: 'estado', ...conDetalle })
  })
  it('sin detalle sigue siendo válido (compatibilidad)', () => {
    const m = validarMensaje({ t: 'estado', ...estado })
    expect(m).toEqual({ t: 'estado', ...estado })
    expect(m && 'detalles' in m).toBe(false)
  })
  it('rechaza enumeraciones e índices inválidos', () => {
    for (const mal of [
      { tipo: 'otro', j: 0, golpe: 'remate' },
      { tipo: 'ganador', j: 0, golpe: 'patada' },
      { tipo: 'ganador', j: 4, golpe: 'remate' },
      { tipo: 'ganador', j: '0', golpe: 'remate' },
      { tipo: 'ganador', j: -1, golpe: 'remate' },
      'x',
      [],
    ]) {
      const o = base()
      o.detalles[0] = mal
      expect(validarMensaje(o)).toBeNull()
    }
  })
  it('rechaza detalles incoherentes con el lado del punto', () => {
    const o = base()
    o.detalles[0] = { tipo: 'ganador', j: 2, golpe: 'remate' } // punto de A, ganador de B
    expect(validarMensaje(o)).toBeNull()
    const p = base()
    p.detalles[1] = { tipo: 'error', j: 3, golpe: 'volea' } // punto de B, error de B
    expect(validarMensaje(p)).toBeNull()
  })
  it('rechaza longitudes y nombres inválidos', () => {
    expect(validarMensaje({ ...base(), detalles: [null] })).toBeNull()
    expect(validarMensaje({ ...base(), jugadores: ['a', 'b', 'c'] })).toBeNull()
    expect(validarMensaje({ ...base(), jugadores: ['a', 'b', 'c', ''] })).toBeNull()
    expect(validarMensaje({ ...base(), jugadores: undefined })).toBeNull()
    expect(validarMensaje({ ...base(), detalles: undefined })).toBeNull()
  })
  it('detallesParaRed traduce ids a índices y omite lo desconocido', () => {
    const ids = ['a1', 'a2', 'b1', 'b2']
    expect(detallesParaRed(ids, undefined, 2)).toBeUndefined()
    expect(detallesParaRed(ids, [null, null], 2)).toBeUndefined()
    expect(
      detallesParaRed(ids, [{ tipo: 'ganador', jugadorId: 'b1', golpe: 'fondo' }, { tipo: 'error', jugadorId: 'zz', golpe: 'fondo' }], 3),
    ).toEqual([{ tipo: 'ganador', j: 2, golpe: 'fondo' }, null, null])
  })
})
