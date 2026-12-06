import { describe, expect, it } from 'vitest'
import {
  crearMensajeEstado, detallesParaRed, enlaceDirecto, esIdEmision, extraerCodigoDirecto, generarIdEmision, limpiarNombre,
  MAX_NOMBRE, MAX_PUNTOS, MAX_VERSION, MAX_REC_MS, generarIdPartido, servidorDesdeEntorno, validarMensaje,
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

describe('mensajes de roles, órdenes y estado versionado', () => {
  const tok = 'a'.repeat(27)
  it('hello: espectador sin token; equipo y anotador con token de formato estricto', () => {
    expect(validarMensaje({ t: 'hello', rol: 'espectador' })).toEqual({ t: 'hello', rol: 'espectador' })
    expect(validarMensaje({ t: 'hello', rol: 'anotador', token: tok })).toEqual({ t: 'hello', rol: 'anotador', token: tok })
    expect(validarMensaje({ t: 'hello', rol: 'equipo', token: tok, extra: 1 })).toEqual({ t: 'hello', rol: 'equipo', token: tok })
    expect(validarMensaje({ t: 'hello', rol: 'espectador', token: tok })).toBeNull()
    expect(validarMensaje({ t: 'hello', rol: 'admin' })).toBeNull()
    expect(validarMensaje({ t: 'hello', rol: 'anotador', token: 'corto' })).toBeNull()
    expect(validarMensaje({ t: 'hello', rol: 'anotador', token: 'a'.repeat(65) })).toBeNull()
    expect(validarMensaje({ t: 'hello', rol: 'anotador', token: 'a b'.repeat(8) })).toBeNull()
    expect(validarMensaje({ t: 'hello', rol: 'anotador', token: 5 })).toBeNull()
  })
  it('rol concedido', () => {
    for (const rol of ['espectador', 'equipo', 'anotador', 'rechazado']) expect(validarMensaje({ t: 'rol', rol })).toEqual({ t: 'rol', rol })
    expect(validarMensaje({ t: 'rol', rol: 'dios' })).toBeNull()
    expect(validarMensaje({ t: 'rol' })).toBeNull()
  })
  it('órdenes: punto (con y sin detalle), deshacer, terminar y grabación', () => {
    const o = (orden: unknown) => validarMensaje({ t: 'orden', orden })
    expect(o({ o: 'punto', lado: 'A' })).toEqual({ t: 'orden', orden: { o: 'punto', lado: 'A' } })
    expect(o({ o: 'punto', lado: 'B', detalle: { tipo: 'ganador', j: 2, golpe: 'remate', x: 1 } })).toEqual({ t: 'orden', orden: { o: 'punto', lado: 'B', detalle: { tipo: 'ganador', j: 2, golpe: 'remate' } } })
    expect(o({ o: 'punto', lado: 'A', detalle: null })).toEqual({ t: 'orden', orden: { o: 'punto', lado: 'A' } })
    expect(o({ o: 'deshacer' })).toEqual({ t: 'orden', orden: { o: 'deshacer' } })
    expect(o({ o: 'terminar', basura: 1 })).toEqual({ t: 'orden', orden: { o: 'terminar' } })
    for (const a of ['grabar', 'pausar', 'reanudar', 'parar', 'guardar', 'jugada']) expect(o({ o: 'rec', a })).toEqual({ t: 'orden', orden: { o: 'rec', a } })
  })
  it('órdenes inválidas se descartan', () => {
    const o = (orden: unknown) => validarMensaje({ t: 'orden', orden })
    expect(o(null)).toBeNull()
    expect(o({ o: 'borrar' })).toBeNull()
    expect(o({ o: 'punto', lado: 'C' })).toBeNull()
    expect(o({ o: 'punto' })).toBeNull()
    expect(o({ o: 'punto', lado: 'A', detalle: { tipo: 'ganador', j: 2, golpe: 'remate' } })).toBeNull() // ganador de B en punto de A
    expect(o({ o: 'punto', lado: 'A', detalle: { tipo: 'ganador', j: 4, golpe: 'remate' } })).toBeNull()
    expect(o({ o: 'punto', lado: 'A', detalle: { tipo: 'ganador', j: 0, golpe: 'patada' } })).toBeNull()
    expect(o({ o: 'rec', a: 'formatear' })).toBeNull()
    expect(validarMensaje({ t: 'orden' })).toBeNull()
  })
  it('estado versionado: v y terminado con rangos estrictos', () => {
    const base = { t: 'estado', ...estado }
    expect(validarMensaje({ ...base, v: 0 })).toEqual({ ...base, v: 0 })
    expect(validarMensaje({ ...base, v: 12, terminado: true })).toEqual({ ...base, v: 12, terminado: true })
    expect(validarMensaje({ ...base, v: MAX_VERSION })).not.toBeNull()
    for (const v of [-1, 1.5, MAX_VERSION + 1, '3', NaN, null]) expect(validarMensaje({ ...base, v })).toBeNull()
    expect(validarMensaje({ ...base, terminado: 'si' })).toBeNull()
    const m = validarMensaje(JSON.parse(JSON.stringify(crearMensajeEstado({ ...estado, v: 5, terminado: false }))))
    expect(m).toEqual({ ...base, v: 5, terminado: false })
  })
  it('estado de grabación del host', () => {
    expect(validarMensaje({ t: 'rec', estado: 'grabando', ms: 1500 })).toEqual({ t: 'rec', estado: 'grabando', ms: 1500 })
    expect(validarMensaje({ t: 'rec', estado: 'otro', ms: 1 })).toBeNull()
    expect(validarMensaje({ t: 'rec', estado: 'pausado', ms: -1 })).toBeNull()
    expect(validarMensaje({ t: 'rec', estado: 'pausado', ms: MAX_REC_MS + 1 })).toBeNull()
    expect(validarMensaje({ t: 'rec', estado: 'pausado', ms: 1.5 })).toBeNull()
  })
  it('id de partido: palazo- + 10 caracteres válidos', () => {
    const id = generarIdPartido((n) => n - 1)
    expect(id).toMatch(/^palazo-[a-z0-9]{10}$/)
    expect(esIdEmision(id)).toBe(true)
  })
})
