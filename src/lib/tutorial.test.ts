import { describe, expect, it } from 'vitest'
import {
  aplicarResultado, arranqueDeNovedades, cadenaNovedades, calcularPosicion, esIphone, fusionarArranque, inicializarProgreso, marcar, parsearProgreso,
  pendientes, progresoVacio, textoAviso, tutorialPermitido, tutorialesDeVersiones, type ContextoTutorial, type EntradaPosicion, type Tutorial,
} from './tutorial'

const ctx: ContextoTutorial = { social: true, clubes: true, coach: true, iphone: false }
const v = (version: string, requiere?: Tutorial['requiere']): Tutorial => ({ id: `v${version}`, tipo: 'version', version, titulo: version, resumen: '', pasos: ['x'], requiere })
const TUTS: Tutorial[] = [v('0.16.0'), v('0.15.0', (c) => c.clubes), v('0.14.0'), v('0.13.0'), { id: 'bienvenida', tipo: 'bienvenida', titulo: 'B', resumen: '', pasos: ['x'] }]

describe('tutoriales de versión', () => {
  it('desde < versión ≤ hasta, de la más antigua a la más nueva, ignorando los que no son de versión', () => {
    expect(tutorialesDeVersiones('0.14.0', '0.16.0', TUTS).map((t) => t.id)).toEqual(['v0.15.0', 'v0.16.0'])
    expect(tutorialesDeVersiones('0.15.0', '0.16.0', TUTS).map((t) => t.id)).toEqual(['v0.16.0'])
    expect(tutorialesDeVersiones('0.16.0', '0.16.0', TUTS)).toEqual([])
  })
  it('respeta `requiere` del tutorial (p. ej. sin clubes en el servidor)', () => {
    expect(tutorialesDeVersiones('0.14.0', '0.16.0', TUTS, { ...ctx, clubes: false }).map((t) => t.id)).toEqual(['v0.16.0'])
  })
  it('compara numéricamente (0.9 < 0.10)', () => {
    const lista = [v('0.10.0'), v('0.9.0')]
    expect(tutorialesDeVersiones('0.9.0', '0.10.0', lista).map((t) => t.id)).toEqual(['v0.10.0'])
  })
})

describe('progreso', () => {
  it('«saltado» nunca rebaja un «visto»; «visto» sí sustituye a «saltado»', () => {
    let p = marcar(progresoVacio(), 'a', 'visto')
    p = marcar(p, 'a', 'saltado')
    expect(p.t.a).toBe('visto')
    p = marcar(marcar(progresoVacio(), 'b', 'saltado'), 'b', 'visto')
    expect(p.t.b).toBe('visto')
  })
  it('aplica el resultado de una ejecución', () => {
    const p = aplicarResultado(progresoVacio(), { vistos: ['a'], saltados: ['b', 'c'] })
    expect(p.t).toEqual({ a: 'visto', b: 'saltado', c: 'saltado' })
  })
  it('pendientes: solo posteriores a `desde`, sin marcar y hasta la versión actual', () => {
    const p = { ...progresoVacio(), desde: '0.14.0' }
    expect(pendientes(p, '0.16.0', TUTS, ctx).map((t) => t.id)).toEqual(['v0.15.0', 'v0.16.0'])
    expect(pendientes(marcar(p, 'v0.15.0', 'visto'), '0.16.0', TUTS, ctx).map((t) => t.id)).toEqual(['v0.16.0'])
    expect(pendientes(marcar(p, 'v0.15.0', 'saltado'), '0.16.0', TUTS, ctx).map((t) => t.id)).toEqual(['v0.16.0'])
    expect(pendientes(progresoVacio(), '0.16.0', TUTS, ctx)).toEqual([]) // sin `desde` aún no cuenta nada
  })
  it('persistencia: parsea con tolerancia a datos corruptos', () => {
    expect(parsearProgreso(null)).toEqual(progresoVacio())
    expect(parsearProgreso('{no json')).toEqual(progresoVacio())
    expect(parsearProgreso(JSON.stringify({ t: { a: 'visto', b: 'x', c: 'saltado' }, desde: '0.15.0', oferta: 'bienvenida' }))).toEqual({ t: { a: 'visto', c: 'saltado' }, desde: '0.15.0', oferta: 'bienvenida' })
    expect(parsearProgreso(JSON.stringify({ t: {}, desde: 'basura', oferta: 'otra' }))).toEqual(progresoVacio())
  })
})

describe('qué se ofrece (usuario nuevo / actualiza)', () => {
  it('instalación nueva: ofrece la Bienvenida y cuentan como vistas todas las versiones actuales', () => {
    const { progreso, consumeArranque } = inicializarProgreso(progresoVacio(), { nuevo: true }, '0.16.0', TUTS)
    expect(progreso).toEqual({ t: {}, desde: '0.16.0', oferta: 'bienvenida' })
    expect(consumeArranque).toBe(true)
    expect(pendientes(progreso, '0.16.0', TUTS, ctx)).toEqual([])
    expect(pendientes(progreso, '0.17.0', [...TUTS, v('0.17.0')], ctx).map((t) => t.id)).toEqual(['v0.17.0'])
  })
  it('viene de 0.15.0: oferta de novedades + guía y cadena con la 0.16', () => {
    const { progreso } = inicializarProgreso(progresoVacio(), { desde: '0.15.0' }, '0.16.0', TUTS)
    expect(progreso).toEqual({ t: {}, desde: '0.15.0', oferta: 'actualizacion' })
    expect(cadenaNovedades(progreso, '0.16.0', TUTS, ctx).map((t) => t.id)).toEqual(['v0.16.0'])
  })
  it('viene de 0.13.0: se encadenan las tres versiones nuevas, de antigua a nueva', () => {
    const { progreso } = inicializarProgreso(progresoVacio(), { desde: '0.13.0' }, '0.16.0', TUTS)
    expect(cadenaNovedades(progreso, '0.16.0', TUTS, ctx).map((t) => t.id)).toEqual(['v0.14.0', 'v0.15.0', 'v0.16.0'])
  })
  it('actualiza sin ningún tutorial en el rango: no hay oferta', () => {
    const { progreso } = inicializarProgreso(progresoVacio(), { desde: '0.16.0' }, '0.16.0', TUTS)
    expect(progreso.oferta).toBeUndefined()
  })
  it('otra cuenta en un dispositivo ya usado: sin oferta, solo verá las novedades futuras', () => {
    const { progreso, consumeArranque } = inicializarProgreso(progresoVacio(), null, '0.16.0', TUTS)
    expect(progreso).toEqual({ t: {}, desde: '0.16.0' })
    expect(consumeArranque).toBe(false)
  })
  it('un usuario ya inicializado no cambia', () => {
    const p = { t: {}, desde: '0.14.0' }
    expect(inicializarProgreso(p, { nuevo: true }, '0.16.0', TUTS).progreso).toBe(p)
  })
  it('cadenaNovedades usa el rango pedido si ya no queda nada pendiente', () => {
    const p = { ...progresoVacio(), desde: '0.15.0', t: { 'v0.16.0': 'visto' as const } }
    expect(cadenaNovedades(p, '0.16.0', TUTS, ctx)).toEqual([])
    expect(cadenaNovedades(p, '0.16.0', TUTS, ctx, '0.15.0').map((t) => t.id)).toEqual(['v0.16.0'])
  })
})

describe('arranque', () => {
  it('sin datos previos: nuevo; con versión vista anterior: desde; al día: nada', () => {
    expect(arranqueDeNovedades({ vista: null, antiguo: false, actual: '0.16.0' })).toEqual({ nuevo: true })
    expect(arranqueDeNovedades({ vista: '0.15.0', antiguo: true, actual: '0.16.0' })).toEqual({ desde: '0.15.0' })
    expect(arranqueDeNovedades({ vista: null, antiguo: true, actual: '0.16.0' })).toEqual({ desde: '0.9.1' })
    expect(arranqueDeNovedades({ vista: '0.16.0', antiguo: true, actual: '0.16.0' })).toBeNull()
  })
  it('fusiona conservando «nuevo» y el «desde» más antiguo', () => {
    expect(fusionarArranque(null, { desde: '0.15.0' })).toEqual({ desde: '0.15.0' })
    expect(fusionarArranque({ desde: '0.14.0' }, { desde: '0.15.0' })).toEqual({ desde: '0.14.0' })
    expect(fusionarArranque({ nuevo: true }, { desde: '0.15.0' })).toEqual({ nuevo: true, desde: '0.15.0' })
    expect(fusionarArranque({ desde: '0.9.1' }, null)).toEqual({ desde: '0.9.1' })
  })
})

describe('aviso de Inicio', () => {
  it('texto para una o varias versiones', () => {
    expect(textoAviso([v('0.16.0')])).toBe('Novedades de la 0.16: ver tutorial')
    expect(textoAviso([v('0.14.0'), v('0.16.0')])).toBe('Novedades de la 0.14 a la 0.16: ver tutoriales')
    expect(textoAviso([])).toBe('')
  })
})

describe('cuándo se puede mostrar', () => {
  const ok = (hash: string, escribiendo = false) => tutorialPermitido({ hash, escribiendo })
  it('sí en las pantallas normales y en la configuración de emisión', () => {
    for (const h of ['#/', '#/jugar', '#/perfil', '#/guia', '#/directo', '#/directo/emitir', '#/directo/programar', '#/chat/p/abc']) expect(ok(h), h).toBe(true)
  })
  it('no en enlaces públicos, emisión, partido programado en curso ni con el teclado abierto', () => {
    for (const h of ['#/directo/ver/abc', '#/directo/equipo/abc/tok', '#/directo/anotar/xyz', '#/directo/resultado/abc', '#/directo/programado/abc', '#/directo/m1/emitir']) expect(ok(h), h).toBe(false)
    expect(ok('#/chat/p/abc', true)).toBe(false)
  })
})

describe('esIphone', () => {
  it('detecta iPhone, iPad y iPadOS que se hace pasar por Mac', () => {
    expect(esIphone('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 5, 'iPhone')).toBe(true)
    expect(esIphone('Mozilla/5.0 (Macintosh)', 5, 'MacIntel')).toBe(true)
    expect(esIphone('Mozilla/5.0 (Macintosh)', 0, 'MacIntel')).toBe(false)
    expect(esIphone('Mozilla/5.0 (Linux; Android 14)', 5, 'Linux armv8l')).toBe(false)
  })
})

describe('calcularPosicion', () => {
  const base: EntradaPosicion = { vp: { w: 390, h: 844 }, seguro: { t: 47, r: 0, b: 98, l: 0 }, tarjeta: { w: 360, h: 190 }, objetivo: null }
  const dentro = (c: ReturnType<typeof calcularPosicion>, e: EntradaPosicion) => {
    expect(c.x).toBeGreaterThanOrEqual(e.seguro.l - 0.01)
    expect(c.x + c.w).toBeLessThanOrEqual(e.vp.w - e.seguro.r + 0.01)
    expect(c.y).toBeGreaterThanOrEqual(e.seguro.t - 0.01)
    expect(c.y + Math.min(e.tarjeta.h, c.maxAlto)).toBeLessThanOrEqual(e.vp.h - e.seguro.b + 0.01)
  }
  const solapa = (c: ReturnType<typeof calcularPosicion>, e: EntradaPosicion) => {
    const o = e.objetivo!, h = Math.min(e.tarjeta.h, c.maxAlto)
    return c.x < o.x + o.w && c.x + c.w > o.x && c.y < o.y + o.h && c.y + h > o.y
  }

  it('sin objetivo: centrada dentro del área libre', () => {
    const c = calcularPosicion(base)
    expect(c.lado).toBe('centro')
    dentro(c, base)
    expect(Math.abs((c.x + c.w / 2) - 195)).toBeLessThan(1)
  })
  it('objetivo arriba: la tarjeta va debajo; objetivo abajo (junto a la barra): va encima', () => {
    const arriba: EntradaPosicion = { ...base, objetivo: { x: 20, y: 90, w: 350, h: 60 } }
    const c1 = calcularPosicion(arriba)
    expect(c1.lado).toBe('abajo'); dentro(c1, arriba); expect(solapa(c1, arriba)).toBe(false)
    const abajo: EntradaPosicion = { ...base, objetivo: { x: 20, y: 640, w: 350, h: 60 } }
    const c2 = calcularPosicion(abajo)
    expect(c2.lado).toBe('arriba'); dentro(c2, abajo); expect(solapa(c2, abajo)).toBe(false)
  })
  it('respeta la preferencia si cabe y la ignora si no', () => {
    const e: EntradaPosicion = { ...base, objetivo: { x: 20, y: 400, w: 100, h: 50 }, pref: 'arriba' }
    expect(calcularPosicion(e).lado).toBe('arriba')
    const justo: EntradaPosicion = { ...base, objetivo: { x: 20, y: 80, w: 100, h: 40 }, pref: 'arriba' }
    const c = calcularPosicion(justo)
    expect(c.lado).toBe('abajo'); dentro(c, justo)
  })
  it('la barra inferior (zona segura) nunca queda tapada: el objetivo en la barra manda la tarjeta arriba', () => {
    const nav: EntradaPosicion = { ...base, objetivo: { x: 0, y: 750, w: 390, h: 94 } }
    const c = calcularPosicion(nav)
    expect(c.lado).toBe('arriba'); dentro(c, nav); expect(solapa(c, nav)).toBe(false)
  })
  it('barra lateral (escritorio): objetivo alto a la izquierda → tarjeta a su derecha', () => {
    const e: EntradaPosicion = { vp: { w: 1280, h: 800 }, seguro: { t: 0, r: 0, b: 0, l: 220 }, tarjeta: { w: 360, h: 200 }, objetivo: { x: 0, y: 0, w: 220, h: 800 } }
    const c = calcularPosicion(e)
    expect(c.lado).toBe('derecha'); dentro(c, e); expect(solapa(c, e)).toBe(false)
  })
  it('horizontal en móvil (844×390): cabe sin salirse', () => {
    const e: EntradaPosicion = { vp: { w: 844, h: 390 }, seguro: { t: 0, r: 47, b: 0, l: 47 }, tarjeta: { w: 360, h: 170 }, objetivo: { x: 300, y: 100, w: 200, h: 60 } }
    const c = calcularPosicion(e)
    dentro(c, e); expect(solapa(c, e)).toBe(false)
  })
  it('objetivo pegado al borde: la tarjeta se mantiene dentro en horizontal', () => {
    const e: EntradaPosicion = { ...base, objetivo: { x: 330, y: 300, w: 60, h: 44 } }
    const c = calcularPosicion(e); dentro(c, e)
  })
  it('objetivo más alto que la pantalla: se resalta solo su parte de arriba y la tarjeta cabe debajo', () => {
    const e: EntradaPosicion = { ...base, objetivo: { x: 0, y: 60, w: 390, h: 700 } }
    const c = calcularPosicion(e)
    expect(c.tapa).toBe(false); dentro(c, e)
    expect(c.foco!.h).toBeLessThan(700); expect(c.foco!.y).toBeGreaterThanOrEqual(59)
    expect(solapa(c, { ...e, objetivo: c.foco })).toBe(false)
  })
  it('objetivo mediano sin sitio para la tarjeta entera: recorta el resaltado en vez de apretar la tarjeta', () => {
    const e: EntradaPosicion = { ...base, tarjeta: { w: 360, h: 400 }, objetivo: { x: 20, y: 100, w: 350, h: 400 } }
    const c = calcularPosicion(e)
    dentro(c, e); expect(c.foco).not.toBeNull()
    expect(solapa(c, { ...e, objetivo: c.foco })).toBe(false)
    expect(c.maxAlto).toBeGreaterThanOrEqual(e.tarjeta.h)
  })
  it('sin ningún hueco útil (objetivo que ocupa todo): la tarjeta se superpone dentro del área libre', () => {
    const e: EntradaPosicion = { ...base, tarjeta: { w: 360, h: 640 }, objetivo: { x: 0, y: 60, w: 390, h: 700 } }
    const c = calcularPosicion(e)
    expect(c.tapa).toBe(true); dentro(c, e)
  })
  it('objetivo fuera de la pantalla: se centra', () => {
    expect(calcularPosicion({ ...base, objetivo: { x: 0, y: 2000, w: 100, h: 40 } }).lado).toBe('centro')
  })
  it('pantalla diminuta: la tarjeta se encoge a lo disponible', () => {
    const e: EntradaPosicion = { vp: { w: 300, h: 300 }, seguro: { t: 0, r: 0, b: 60, l: 0 }, tarjeta: { w: 360, h: 500 }, objetivo: null }
    const c = calcularPosicion(e)
    expect(c.w).toBeLessThanOrEqual(276); expect(c.maxAlto).toBeLessThanOrEqual(228)
  })
})
