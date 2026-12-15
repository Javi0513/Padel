import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NOVEDADES } from './novedades'
import { BIENVENIDA, GUIAS, PASOS, SIN_TUTORIAL, TUTORIALES, VERSIONES } from './tutoriales'
import { compararVersiones } from '../lib/novedades'
import { pasosDe, type ContextoTutorial } from '../lib/tutorial'

const SRC = new URL('..', import.meta.url).pathname
const todos: ContextoTutorial = { social: true, clubes: true, coach: true, iphone: true }
const ninguno: ContextoTutorial = { social: false, clubes: false, coach: false, iphone: false }

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    if (n === 'node_modules') return []
    return statSync(p).isDirectory() ? ficheros(p) : /\.(tsx?|css)$/.test(n) && !/\.test\./.test(n) && !p.endsWith('data/tutoriales.ts') ? [p] : []
  })
}

describe('catálogo y tutoriales', () => {
  it('los ids son únicos y todos los pasos referenciados existen', () => {
    const ids = TUTORIALES.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const t of TUTORIALES) for (const p of t.pasos) expect(PASOS[p], `${t.id} → ${p}`).toBeDefined()
  })
  it('la bienvenida tiene entre 8 y 12 pasos y las guías entre 4 y 8 (con todo disponible)', () => {
    expect(pasosDe(BIENVENIDA, PASOS, todos).length).toBeGreaterThanOrEqual(8)
    expect(BIENVENIDA.pasos.length).toBeLessThanOrEqual(12)
    for (const g of GUIAS) {
      const n = pasosDe(g, PASOS, todos).length
      expect(n, g.id).toBeGreaterThanOrEqual(4)
      expect(n, g.id).toBeLessThanOrEqual(8)
    }
  })
  it('la bienvenida acaba en la guía de uso del perfil', () => {
    expect(BIENVENIDA.pasos.at(-1)).toBe('perfil.guia')
    expect(PASOS['perfil.guia'].texto).toContain('Perfil → Guía de uso')
  })
  it('los textos son cortos (máx. 2 frases) y los pasos no se repiten dentro de un tutorial', () => {
    for (const p of Object.values(PASOS)) {
      expect(p.texto.split(/(?<=[.!?])\s+/).length, p.id).toBeLessThanOrEqual(2)
      expect(p.titulo.length, p.id).toBeLessThanOrEqual(40)
    }
    for (const t of TUTORIALES) expect(new Set(t.pasos).size, t.id).toBe(t.pasos.length)
  })
  it('sin social ni clubes sigue habiendo pasos suficientes en la bienvenida', () => {
    expect(pasosDe(BIENVENIDA, PASOS, ninguno).length).toBeGreaterThanOrEqual(8)
  })
  it('los pasos de iPhone solo salen en iPhone', () => {
    const avisos = GUIAS.find((g) => g.id === 'guia-avisos')!
    expect(pasosDe(avisos, PASOS, todos).some((p) => p.id === 'avisos.iphone1')).toBe(true)
    expect(pasosDe(avisos, PASOS, { ...todos, iphone: false }).some((p) => p.id === 'avisos.iphone1')).toBe(false)
  })
})

describe('mantenimiento: cada versión tiene su tutorial', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string }
  const tieneTutorial = (v: string) => VERSIONES.some((t) => t.version === v)

  it('la versión de package.json tiene tutorial, o un motivo explícito de «sin tutorial»', () => {
    const enNovedades = NOVEDADES.some((n) => n.version === pkg.version)
    if (!enNovedades) return
    const motivo = SIN_TUTORIAL[pkg.version]
    expect(tieneTutorial(pkg.version) || !!motivo, `Falta el tutorial de la ${pkg.version} en src/data/tutoriales.ts (o su motivo en SIN_TUTORIAL)`).toBe(true)
  })
  it('todas las versiones desde la 0.10 con novedades tienen tutorial o motivo, y no ambas cosas', () => {
    for (const n of NOVEDADES.filter((x) => compararVersiones(x.version, '0.10.0') >= 0)) {
      const t = tieneTutorial(n.version), m = SIN_TUTORIAL[n.version]
      expect(t || !!m, n.version).toBe(true)
      expect(t && !!m, `${n.version} no puede tener tutorial y motivo a la vez`).toBe(false)
    }
    for (const [v, motivo] of Object.entries(SIN_TUTORIAL)) expect(motivo.length, v).toBeGreaterThan(10)
  })
  it('cada tutorial de versión corresponde a una entrada de novedades', () => {
    for (const t of VERSIONES) expect(NOVEDADES.some((n) => n.version === t.version), t.id).toBe(true)
  })
})

describe('los objetivos existen como data-tour en el código', () => {
  const codigo = ficheros(SRC).map((f) => readFileSync(f, 'utf8')).join('\n')
  const declarados = new Set([...codigo.matchAll(/data-tour=(?:"([^"]+)"|\{[^}]*?'([^']+)'[^}]*\}|\{"([^"]+)"\})/g)].map((m) => m[1] ?? m[2] ?? m[3]))
  // Atributos pasados como prop `tour="..."` (Tarjeta) o `tour: '...'` (Tabs)
  for (const m of codigo.matchAll(/\btour(?:=|: ?)\{?[^'"\n]*?['"]([a-z0-9-]+)['"]/g)) declarados.add(m[1])

  it('todos los `objetivo` de los pasos están declarados', () => {
    const faltan: string[] = []
    for (const p of Object.values(PASOS)) {
      if (!p.objetivo) continue
      const m = /^\[data-tour="([^"]+)"\]$/.exec(p.objetivo)
      expect(m, `${p.id}: selector no válido`).not.toBeNull()
      if (m && !declarados.has(m[1])) faltan.push(`${p.id} → ${m[1]}`)
    }
    expect(faltan).toEqual([])
  })
  it('los data-tour que usan las acciones (pulsar) también existen', () => {
    const usados = [...readFileSync(join(SRC, 'data/tutoriales.ts'), 'utf8').matchAll(/pulsar\(`?'?([a-z0-9${}\-'`]+)/g)].map((m) => m[1])
    const nombres = new Set<string>()
    for (const u of usados) {
      if (u.includes('jugar-tab-')) { ['cerca', 'abiertos', 'emparejar'].forEach((x) => nombres.add(`jugar-tab-${x}`)); continue }
      if (u === 'boton' || u === 'hoja-cerrar') { nombres.add('hoja-cerrar'); continue }
      nombres.add(u.replace(/['`]/g, ''))
    }
    const falta = [...nombres, 'jugar-crear-abierto', 'torneos-crear'].filter((n) => !declarados.has(n))
    expect(falta).toEqual([])
  })
})
