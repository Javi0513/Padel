import { describe, expect, it } from 'vitest'
import {
  aBase64Url, codificarConfig, codificarResultado, concederRol, decodificarConfig, decodificarResultado, deBase64Url, enlacesPartido,
  generarToken, hashToken, nombresPareja, parejaCorta, type ConfigPartido,
} from './partidoProgramado'
import { RE_TOKEN } from './directoMensajes'

const ID = 'palazo-abcde23456'
async function crear() {
  const tokenA = generarToken()
  const tokenE = generarToken()
  const config: ConfigPartido = {
    id: ID, jugadores: ['Hugo M.', 'Ana ñ', 'Luis <b>', 'Eva "x"'], oro: true, club: 'Club Ñandú', pista: 'Pista 3',
    fecha: '2026-12-20T18:30:00.000Z', hA: await hashToken(tokenA), hE: await hashToken(tokenE),
  }
  return { tokenA, tokenE, config }
}

describe('tokens', () => {
  it('160 bits, formato válido y distintos', () => {
    const a = generarToken()
    const b = generarToken()
    expect(a).toMatch(RE_TOKEN)
    expect(a.length).toBeGreaterThanOrEqual(27)
    expect(a).not.toBe(b)
    // 20 bytes -> 27 caracteres base64url: 160 bits
    expect(Math.floor((a.length * 6) / 8)).toBeGreaterThanOrEqual(16)
  })
  it('el hash es determinista y distinto del token', async () => {
    const t = generarToken()
    expect(await hashToken(t)).toBe(await hashToken(t))
    expect(await hashToken(t)).not.toBe(t)
    expect(await hashToken(t)).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })
})

describe('concesión de rol por token', () => {
  it('concede solo el rol que corresponde al token', async () => {
    const { tokenA, tokenE, config } = await crear()
    const h = { hA: config.hA, hE: config.hE }
    expect(await concederRol('espectador', undefined, h)).toBe('espectador')
    expect(await concederRol('anotador', tokenA, h)).toBe('anotador')
    expect(await concederRol('equipo', tokenE, h)).toBe('equipo')
  })
  it('rechaza sin token, con token ajeno o cruzado', async () => {
    const { tokenA, tokenE, config } = await crear()
    const h = { hA: config.hA, hE: config.hE }
    expect(await concederRol('anotador', undefined, h)).toBe('rechazado')
    expect(await concederRol('anotador', tokenE, h)).toBe('rechazado')
    expect(await concederRol('equipo', tokenA, h)).toBe('rechazado')
    expect(await concederRol('anotador', generarToken(), h)).toBe('rechazado')
    expect(await concederRol('anotador', 'corto', h)).toBe('rechazado')
    expect(await concederRol('anotador', tokenA.slice(0, -1) + (tokenA.endsWith('A') ? 'B' : 'A'), h)).toBe('rechazado')
  })
})

describe('config del anotador en el enlace', () => {
  it('ida y vuelta con caracteres especiales', async () => {
    const { tokenA, config } = await crear()
    const r = decodificarConfig(codificarConfig(config, tokenA))
    expect(r).toEqual({ config, tokenA })
  })
  it('base64url sin relleno ni caracteres de URL problemáticos', () => {
    const t = aBase64Url('¿Qué? ñ>>>???')
    expect(t).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(deBase64Url(t)).toBe('¿Qué? ñ>>>???')
    expect(deBase64Url('***')).toBeNull()
  })
  it('rechaza basura, versiones y campos manipulados', async () => {
    const { tokenA, config } = await crear()
    expect(decodificarConfig('')).toBeNull()
    expect(decodificarConfig('abc')).toBeNull()
    expect(decodificarConfig(aBase64Url('no json'))).toBeNull()
    const ok = JSON.parse(deBase64Url(codificarConfig(config, tokenA))!)
    const con = (patch: Record<string, unknown>) => decodificarConfig(aBase64Url(JSON.stringify({ ...ok, ...patch })))
    expect(con({})).not.toBeNull()
    expect(con({ v: 2 })).toBeNull()
    expect(con({ i: 'otro-id' })).toBeNull()
    expect(con({ j: ['a', 'b', 'c'] })).toBeNull()
    expect(con({ j: ['a', 'b', 'c', ''] })).toBeNull()
    expect(con({ o: 2 })).toBeNull()
    expect(con({ f: 'ayer' })).toBeNull()
    expect(con({ a: 'x' })).toBeNull()
    expect(con({ k: 'corto' })).toBeNull()
    expect(con({ c: 'x'.repeat(200) })).toBeNull()
    expect(decodificarConfig('A'.repeat(5000))).toBeNull()
  })
})

describe('enlaces', () => {
  it('familia sin token, equipo con tokenE y anotador con config; los tokens son distintos', async () => {
    const { tokenA, tokenE, config } = await crear()
    const e = enlacesPartido('https://x.app', '/padel/', config, tokenA, tokenE)
    expect(e.familia).toBe(`https://x.app/padel/#/directo/ver/${ID}`)
    expect(e.familia).not.toContain(tokenA)
    expect(e.familia).not.toContain(tokenE)
    expect(e.equipo).toBe(`https://x.app/padel/#/directo/equipo/${ID}/${tokenE}`)
    expect(e.equipo).not.toContain(tokenA)
    expect(e.anotador.startsWith('https://x.app/padel/#/directo/anotar/')).toBe(true)
    expect(e.anotador).not.toContain(tokenE) // solo lleva el hash del de equipo
    expect(tokenA).not.toBe(tokenE)
    const r = decodificarConfig(e.anotador.split('/anotar/')[1])
    expect(r?.tokenA).toBe(tokenA)
  })
  it('nombres de pareja', () => {
    expect(nombresPareja(['A', 'B', 'C', 'D'])).toEqual(['A / B', 'C / D'])
    expect(parejaCorta('Hugo M.', 'Ana López')).toBe('Hugo / Ana')
  })
})

describe('resultado para el organizador', () => {
  it('ida y vuelta con detalle', async () => {
    const { tokenA, config } = await crear()
    const puntos = ['A', 'A', 'B'] as const
    const detalles = [{ tipo: 'ganador' as const, j: 0 as const, golpe: 'remate' as const }, null, { tipo: 'error' as const, j: 1 as const, golpe: 'volea' as const }]
    const r = decodificarResultado(codificarResultado(config, tokenA, puntos, detalles))
    expect(r?.tokenA).toBe(tokenA)
    expect(r?.config.id).toBe(ID)
    expect(r?.config.jugadores).toEqual(config.jugadores)
    expect(r?.estado.puntos).toEqual(['A', 'A', 'B'])
    expect(r?.estado.detalles).toEqual(detalles)
    expect(r?.estado.terminado).toBe(true)
  })
  it('sin detalle y rechazo de datos incoherentes', async () => {
    const { tokenA, config } = await crear()
    expect(decodificarResultado(codificarResultado(config, tokenA, ['A', 'B']))?.estado.detalles).toBeUndefined()
    const o = JSON.parse(deBase64Url(codificarResultado(config, tokenA, ['A']))!)
    const con = (p: Record<string, unknown>) => decodificarResultado(aBase64Url(JSON.stringify({ ...o, ...p })))
    expect(con({ x: 'ABX' })).toBeNull()
    expect(con({ d: [['g', 2, 'remate']] })).toBeNull() // ganador de B en punto de A
    expect(con({ d: [['g', 0, 'patada']] })).toBeNull()
    expect(con({ d: [] })).toBeNull()
    expect(con({ k: 'x' })).toBeNull()
    expect(decodificarResultado('zzz')).toBeNull()
  })
})
