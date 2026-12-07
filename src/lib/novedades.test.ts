import { describe, expect, it } from 'vitest'
import { NOVEDADES, type Novedad } from '../data/novedades'
import {
  CLAVE_VERSION_VISTA, compararVersiones, decidirNovedades, esRutaEmision, esRutaSinNovedades, esUsuarioAntiguo,
  historialCompleto, parseVersion, seleccionarNovedades, versionActual, type EntradaNovedades,
} from './novedades'
import { construirDing, DURACION_DING } from './sonidoNovedades'

const base: EntradaNovedades = { hash: '', vista: '0.8.0', actual: '0.9.2', claves: [], activado: true }

describe('semver', () => {
  it('parsea y compara numéricamente', () => {
    expect(parseVersion('0.9.2')).toEqual([0, 9, 2])
    expect(parseVersion('basura')).toBeNull()
    expect(compararVersiones('0.9.2', '0.9.10')).toBe(-1)
    expect(compararVersiones('0.10.0', '0.9.9')).toBe(1)
    expect(compararVersiones('1.0.0', '0.99.99')).toBe(1)
    expect(compararVersiones('0.9.2', '0.9.2')).toBe(0)
    expect(compararVersiones('v0.9.2', '0.9.2')).toBe(0)
  })
  it('extrae la versión de __APP_VERSION__', () => {
    expect(versionActual('0.9.2 · abc1234')).toBe('0.9.2')
    expect(versionActual('')).toBe('0.0.0')
  })
})

describe('datos', () => {
  it('están ordenados, con 2-4 puntos y fecha ISO', () => {
    expect(NOVEDADES.map((n) => n.version)).toEqual(historialCompleto().map((n) => n.version))
    for (const n of NOVEDADES) {
      expect(n.puntos.length).toBeGreaterThanOrEqual(2)
      expect(n.puntos.length).toBeLessThanOrEqual(4)
      expect(n.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })
  it('la última entrada coincide con la versión de la app (package.json)', async () => {
    const pkg = JSON.parse((await import('node:fs')).readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }
    expect(NOVEDADES[0].version).toBe(pkg.version)
  })
})

describe('seleccionarNovedades', () => {
  const v = (version: string): Novedad => ({ version, fecha: '2026-01-01', titulo: version, puntos: ['a', 'b'] })
  const todas = ['0.9.2', '0.9.1', '0.9.0', '0.8.0', '0.7.0'].map(v)
  it('solo > vista y ≤ actual, de nueva a antigua', () => {
    expect(seleccionarNovedades('0.9.0', '0.9.2', todas).entradas.map((n) => n.version)).toEqual(['0.9.2', '0.9.1'])
    expect(seleccionarNovedades('0.9.0', '0.9.1', todas).entradas.map((n) => n.version)).toEqual(['0.9.1'])
  })
  it('máximo 3: las 3 últimas y hayMas', () => {
    const r = seleccionarNovedades('0.7.0', '0.9.2', todas)
    expect(r.entradas.map((n) => n.version)).toEqual(['0.9.2', '0.9.1', '0.9.0'])
    expect(r.hayMas).toBe(true)
    expect(seleccionarNovedades('0.8.0', '0.9.2', todas).hayMas).toBe(false)
  })
})

describe('usuario nuevo / antiguo', () => {
  it('detecta datos previos de la app', () => {
    expect(esUsuarioAntiguo([])).toBe(false)
    expect(esUsuarioAntiguo([CLAVE_VERSION_VISTA, 'palazo.novedades.mostrar'])).toBe(false)
    expect(esUsuarioAntiguo(['otra-app'])).toBe(false)
    for (const k of ['padel-v1', 'padel-remoto-v1', 'padel-auth-v1', 'padel-outbox-v1', 'palazo-programados-v1', 'palazo.inicio.animacion', 'sb-x-auth-token']) {
      expect(esUsuarioAntiguo([k])).toBe(true)
    }
  })
  it('usuario nuevo: no muestra y registra la versión actual (incluso en ruta pública)', () => {
    expect(decidirNovedades({ ...base, vista: null })).toEqual({ accion: 'nada', guardar: '0.9.2' })
    expect(decidirNovedades({ ...base, vista: null, hash: '#/directo/ver/abc' })).toEqual({ accion: 'nada', guardar: '0.9.2' })
  })
  it('usuario antiguo sin clave: se trata como 0.9.1 y ve solo 0.9.2', () => {
    const d = decidirNovedades({ ...base, vista: null, claves: ['padel-v1'] })
    expect(d.accion).toBe('mostrar')
    if (d.accion === 'mostrar') { expect(d.entradas.map((n) => n.version)).toEqual(['0.9.2']); expect(d.hayMas).toBe(false) }
  })
  it('vista 0.8.0 → 0.9.2, 0.9.1 y 0.9.0', () => {
    const d = decidirNovedades(base)
    expect(d.accion === 'mostrar' && d.entradas.map((n) => n.version)).toEqual(['0.9.2', '0.9.1', '0.9.0'])
  })
  it('vista antigua lejana: 3 últimas y «Ver todas»', () => {
    const d = decidirNovedades({ ...base, vista: '0.5.0' })
    expect(d.accion === 'mostrar' && d.hayMas).toBe(true)
  })
  it('ya vista (igual o mayor): nada', () => {
    expect(decidirNovedades({ ...base, vista: '0.9.2' })).toEqual({ accion: 'nada', guardar: null })
    expect(decidirNovedades({ ...base, vista: '0.9.9' })).toEqual({ accion: 'nada', guardar: null })
  })
  it('valor guardado corrupto con datos previos: como antiguo', () => {
    expect(decidirNovedades({ ...base, vista: 'xx', claves: ['padel-v1'] }).accion).toBe('mostrar')
  })
  it('ajuste desactivado: no muestra y avanza la versión vista', () => {
    expect(decidirNovedades({ ...base, activado: false })).toEqual({ accion: 'nada', guardar: '0.9.2' })
  })
})

describe('rutas excluidas', () => {
  it('enlaces públicos y emisión', () => {
    for (const h of ['#/directo/ver/abc', '#/directo/equipo/a/t', '#/directo/anotar/c', '#/directo/resultado/d', '#/directo/emitir', '#/directo/p1/emitir', '#/directo/programado/x']) {
      expect(esRutaSinNovedades(h)).toBe(true)
      expect(decidirNovedades({ ...base, hash: h })).toEqual({ accion: 'nada', guardar: null })
    }
    expect(esRutaEmision('#/directo/p1/emitir')).toBe(true)
  })
  it('rutas normales sí', () => {
    for (const h of ['', '#/', '#/perfil', '#/directo', '#/directo/programar', '#/torneos/t1']) expect(esRutaSinNovedades(h)).toBe(false)
  })
})

describe('construirDing', () => {
  it('dura ≤ 0,4 s y programa las notas sin errores', () => {
    const paradas: number[] = []
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime(x: number) { if (x <= 0) throw new Error('exp<=0') }, linearRampToValueAtTime() {}, cancelScheduledValues() {} })
    const nodo = (extra: object = {}) => ({ connect(d: unknown) { return d }, start() {}, stop(t: number) { paradas.push(t) }, ...extra })
    const ctx = {
      currentTime: 0, destination: {},
      createGain: () => nodo({ gain: param() }),
      createOscillator: () => nodo({ type: '', frequency: param() }),
      createDynamicsCompressor: () => nodo({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    } as unknown as BaseAudioContext
    const s = construirDing(ctx)
    expect(s.duracion).toBeLessThanOrEqual(0.4)
    expect(DURACION_DING).toBeLessThanOrEqual(0.4)
    expect(Math.max(...paradas)).toBeLessThanOrEqual(0.4)
  })
})
