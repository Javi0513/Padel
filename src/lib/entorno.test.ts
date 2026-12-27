import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { borrarDatosDemo, claveDe, esClaveDemo, PREFIJO_DEMO } from './entorno'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

class Mem implements Storage {
  m = new Map<string, string>()
  get length() { return this.m.size }
  clear() { this.m.clear() }
  getItem(k: string) { return this.m.get(k) ?? null }
  key(i: number) { return [...this.m.keys()][i] ?? null }
  removeItem(k: string) { this.m.delete(k) }
  setItem(k: string, v: string) { this.m.set(k, String(v)) }
}
const esReal = (k: string) => /^(palazo[.-]|padel-|sb-)/.test(k) && !k.startsWith(PREFIJO_DEMO)

describe('entorno de la demo pública', () => {
  it('claveDe antepone el prefijo solo en demo', () => {
    expect(claveDe('palazo-plan-v1', false)).toBe('palazo-plan-v1')
    expect(claveDe('palazo-plan-v1', true)).toBe('palazo-demo.palazo-plan-v1')
    expect(esClaveDemo(claveDe('padel-v1', true))).toBe(true)
  })

  it('borrarDatosDemo solo quita claves de la demo', () => {
    const a = new Mem(); a.setItem('palazo-demo.x', '1'); a.setItem('palazo-plan-v1', '1'); a.setItem('padel-v1', '1')
    borrarDatosDemo([a])
    expect([...a.m.keys()].sort()).toEqual(['padel-v1', 'palazo-plan-v1'])
  })

  it('ninguna constante de clave del código fuente queda sin pasar por clave()', () => {
    const malas: string[] = []
    const recorrer = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f)
        if (statSync(p).isDirectory()) { recorrer(p); continue }
        if (!/\.tsx?$/.test(f) || /\.test\.ts$/.test(f)) continue
        readFileSync(p, 'utf8').split('\n').forEach((l, i) => {
          if (/(?:const|let)\s+(?:CLAVE|OUTBOX_KEY|AUTH_KEY|STORAGE_KEY)\w*\s*=\s*['`](?:palazo|padel)[.-]/.test(l)) malas.push(`${p}:${i + 1}`)
        })
      }
    }
    recorrer('src')
    expect(malas).toEqual([])
  })
})

describe('en la demo pública no se escribe ninguna clave de la app real', () => {
  let ls: Mem, ss: Mem
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('VITE_DEMO_PUBLICA', '1')
    ls = new Mem(); ss = new Mem()
    vi.stubGlobal('localStorage', ls); vi.stubGlobal('sessionStorage', ss)
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

  it('usuario, tutorial, novedades, inicio, plan, coach, avisos y partidos usan palazo-demo.*', async () => {
    const { DEMO_PUBLICA } = await import('./entorno')
    expect(DEMO_PUBLICA).toBe(true)
    await import('../data/authStore')
    const store = await import('../data/store')
    store.setState((s) => ({ ...s }))
    const tut = await import('./tutorial')
    tut.guardarProgreso('p1', { t: {} }); tut.guardarArranque({ nuevo: true })
    const nov = await import('./novedades')
    nov.guardarVersionVista('0.25.0'); nov.guardarMostrarNovedades(false)
    const ini = await import('./inicio')
    ini.guardarAjuste(ini.CLAVE_ANIMACION, false); ini.decidirInicio()
    const plan = await import('../data/planEstado'); (plan as Record<string, unknown>)
    const prog = await import('../data/programados'); void prog
    const jug = await import('./jugadas'); void jug
    const pec = await import('./partidoEnCurso'); pec.cargarPartido('palazo-abc')
    for (const a of [ls, ss]) for (const k of a.m.keys()) expect(esReal(k), k).toBe(false)
    expect(ls.m.size).toBeGreaterThan(0)
    expect([...ls.m.keys()].every(esClaveDemo)).toBe(true)
  })

  it('novedades: las claves de la app real no hacen «antiguo» a un usuario de la demo, y al revés', async () => {
    const nov = await import('./novedades')
    expect(nov.esUsuarioAntiguo(['palazo-plan-v1', 'padel-v1'])).toBe(false)
    expect(nov.esUsuarioAntiguo(['palazo-demo.padel-v1'])).toBe(true)
  })
})

describe('app real', () => {
  it('no cuenta las claves de la demo como datos previos', async () => {
    vi.resetModules()
    const nov = await import('./novedades')
    expect(nov.esUsuarioAntiguo(['palazo-demo.padel-v1'])).toBe(false)
    expect(nov.esUsuarioAntiguo(['padel-v1'])).toBe(true)
  })
})

/** Claves de localStorage/sessionStorage de la app real tal y como estaban en v0.24.0 (sin `clave()`): no deben cambiar nunca sin migración. */
const CLAVES_REALES_V0_24_0 = [
  'padel-auth-v1', 'padel-outbox-v1', 'padel-remoto-v1', 'padel-v1',
  'palazo-avisos-demo', 'palazo-avisos-invitacion-', 'palazo-chat-demo-v1', 'palazo-chat-ok', 'palazo-clubes-demo-v1', 'palazo-clubes-ok',
  'palazo-coach-demo-v1', 'palazo-coach-ok', 'palazo-dispositivo-v1', 'palazo-dispositivos-demo-v1', 'palazo-jugadas-v1', 'palazo-logros-v1',
  'palazo-partido-', 'palazo-patro-directo-v1', 'palazo-plan-v1', 'palazo-programados-v1', 'palazo-push-no-disponible', 'palazo-push-vapid',
  // v0.29: reservas simuladas sin servidor
  'palazo-reservas-demo-v1',
  'palazo-retos-ok', 'palazo-social-demo-v2', 'palazo-social-ok',
  'palazo.inicio.animacion', 'palazo.inicio.sonido', 'palazo.inicio.visto', 'palazo.novedades.mostrar',
  'palazo.tutorial.arranque', 'palazo.tutorial.v1.', 'palazo.version.vista',
].sort()

describe('compatibilidad de la app real (sin migración)', () => {
  it('las claves pasadas por clave() en el código son exactamente las de v0.24.0', () => {
    const encontradas = new Set<string>()
    const recorrer = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f)
        if (statSync(p).isDirectory()) { recorrer(p); continue }
        if (!/\.tsx?$/.test(f) || /\.test\.ts$/.test(f) || f === 'entorno.ts') continue
        const src = readFileSync(p, 'utf8')
        for (const m of src.matchAll(/\b(?:clave|claveAlmacen)\(\s*(?:modoRemoto \? '([^']+)' : '([^']+)'|[`']([^`'$]+)\$?\{?[^`']*[`'])\s*\)/g)) {
          for (const k of [m[1], m[2], m[3]]) if (k) encontradas.add(k)
        }
      }
    }
    recorrer('src')
    expect([...encontradas].sort()).toEqual(CLAVES_REALES_V0_24_0)
  })

  it('en la app real clave() devuelve la misma clave y en tiempo de ejecución no hay prefijo', async () => {
    vi.resetModules()
    const e = await import('./entorno')
    expect(e.DEMO_PUBLICA).toBe(false)
    for (const k of CLAVES_REALES_V0_24_0) expect(e.clave(k)).toBe(k)
    const t = await import('./tutorial')
    expect(t.CLAVE_PROGRESO).toBe('palazo.tutorial.v1.')
    const s = await import('../data/store')
    expect(s.STORAGE_KEY).toBe('padel-v1')
    expect((await import('../data/authStore')).AUTH_KEY).toBe('padel-auth-v1')
    expect((await import('../data/sync')).OUTBOX_KEY).toBe('padel-outbox-v1')
  })
})
