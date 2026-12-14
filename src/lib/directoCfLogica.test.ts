import { describe, expect, it } from 'vitest'
import {
  avisoFallbackEmisor, canalDirectoCf, cfDeBusqueda, enlaceDirectoCf, esActivo, esBloqueoCf, esperaReconexionMs, evaluarCupo, leerRespuestaFuncion, mensajeBloqueoCf,
  modoEmision, modoVision, SEGUNDOS_CUPO_MES, segundosDeLatido, textoUsoMes,
} from './directoCfLogica'

const UUID = '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b'

describe('cupos del directo Club Pro', () => {
  it('300 espectadores simultáneos por directo', () => {
    expect(evaluarCupo(0, 0)).toBe('ok')
    expect(evaluarCupo(299, 0)).toBe('ok')
    expect(evaluarCupo(300, 0)).toBe('lleno')
    expect(evaluarCupo(450, 0)).toBe('lleno')
  })
  it('600 horas de espectador al mes por club', () => {
    expect(SEGUNDOS_CUPO_MES).toBe(2_160_000)
    expect(evaluarCupo(0, SEGUNDOS_CUPO_MES - 1)).toBe('ok')
    expect(evaluarCupo(0, SEGUNDOS_CUPO_MES)).toBe('cupo_mes')
    expect(evaluarCupo(300, SEGUNDOS_CUPO_MES)).toBe('cupo_mes') // el cupo mensual manda sobre el aforo
  })
  it('un latido suma el tiempo desde el anterior con tope de 60 s', () => {
    expect(segundosDeLatido(30)).toBe(30)
    expect(segundosDeLatido(30.9)).toBe(30)
    expect(segundosDeLatido(600)).toBe(60)
    expect(segundosDeLatido(-5)).toBe(0)
  })
  it('activo = latido de hace menos de 60 s', () => {
    expect(esActivo(59)).toBe(true)
    expect(esActivo(60)).toBe(false)
  })
  it('texto del uso del mes', () => {
    expect(textoUsoMes(0)).toBe('0 h de 600 h')
    expect(textoUsoMes(5400)).toBe('1,5 h de 600 h')
    expect(textoUsoMes(12 * 3600 + 600)).toBe('12 h de 600 h')
  })
  it('mensajes de bloqueo para el espectador', () => {
    expect(mensajeBloqueoCf('lleno')).toBe('Este directo está lleno')
    expect(mensajeBloqueoCf('cupo_mes')).toBe('Cupo mensual del club agotado')
    expect(mensajeBloqueoCf('cf_error')).toBeNull()
    expect(esBloqueoCf('lleno') && esBloqueoCf('cupo_mes') && !esBloqueoCf('no_activo') && !esBloqueoCf('red')).toBe(true)
  })
})

describe('modo CF / PeerJS', () => {
  const base = { servidor: true, elegible: true, conVideo: true, conRoles: false }
  it('Cloudflare solo con servidor, club Club Pro, vídeo y sin mandos remotos', () => {
    expect(modoEmision(base)).toBe('cf')
    expect(modoEmision({ ...base, servidor: false })).toBe('peerjs') // modo demo/local
    expect(modoEmision({ ...base, elegible: false })).toBe('peerjs')
    expect(modoEmision({ ...base, conVideo: false })).toBe('peerjs')
    expect(modoEmision({ ...base, conRoles: true })).toBe('peerjs')
  })
  it('el espectador usa Cloudflare solo si el enlace lleva ?cf= y hay servidor', () => {
    expect(modoVision(UUID, true)).toBe('cf')
    expect(modoVision(UUID, false)).toBe('peerjs')
    expect(modoVision(null, true)).toBe('peerjs')
  })
  it('lee ?cf= del enlace y descarta valores raros', () => {
    expect(cfDeBusqueda(`cf=${UUID}`)).toBe(UUID)
    expect(cfDeBusqueda(`cf=${UUID.toUpperCase()}`)).toBe(UUID)
    expect(cfDeBusqueda('cf=hola')).toBeNull()
    expect(cfDeBusqueda('')).toBeNull()
  })
  it('enlace y canal', () => {
    expect(enlaceDirectoCf('https://a.io', '/Padel/', 'palazo-abc123', UUID)).toBe(`https://a.io/Padel/#/directo/ver/palazo-abc123?cf=${UUID}`)
    expect(canalDirectoCf('palazo-abc123')).toBe('directo-cf:palazo-abc123')
  })
  it('aviso al caer a PeerJS: ninguno si simplemente no es Club Pro', () => {
    expect(avisoFallbackEmisor('no_elegible')).toBeNull()
    expect(avisoFallbackEmisor('sin_configurar')).toContain('no está configurado')
    expect(avisoFallbackEmisor('cf_error')).toContain('modo normal')
    expect(avisoFallbackEmisor('red')).toContain('modo normal')
  })
  it('reconexión: espera creciente con tope', () => {
    expect([1, 2, 3, 9].map(esperaReconexionMs)).toEqual([2000, 4000, 6000, 10000])
  })
})

describe('respuesta de la función', () => {
  it('ok conserva los datos', () => {
    expect(leerRespuestaFuncion({ ok: true, directo: UUID })).toEqual({ ok: true, datos: { ok: true, directo: UUID } })
  })
  it('errores con código conocido', () => {
    expect(leerRespuestaFuncion({ ok: false, codigo: 'lleno', mensaje: 'x' })).toEqual({ ok: false, codigo: 'lleno', mensaje: 'x' })
  })
  it('lo desconocido se trata como cf_error', () => {
    expect(leerRespuestaFuncion({ ok: false, codigo: 'raro' })).toMatchObject({ ok: false, codigo: 'cf_error' })
    expect(leerRespuestaFuncion(null)).toMatchObject({ ok: false, codigo: 'cf_error' })
    expect(leerRespuestaFuncion('texto')).toMatchObject({ ok: false, codigo: 'cf_error' })
  })
})
