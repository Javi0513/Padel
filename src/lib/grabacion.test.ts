import { describe, expect, it, vi } from 'vitest'
import { estadoInicial, sumarPunto } from './puntuacion'
import {
  CLIP_MS, datosMarcador, elegirMime, elegirSegmento, extensionDeMime, formatoTiempo, guardarArchivo, nombreArchivo, segmentoCaducado, tamanoLegible,
} from './grabacion'

describe('mime', () => {
  it('prefiere mp4 si el navegador lo soporta', () => {
    expect(elegirMime((m) => m.startsWith('video/mp4'))).toMatch(/^video\/mp4/)
    expect(elegirMime(() => true)).toMatch(/^video\/mp4/)
  })
  it('si no, webm (vp9, vp8 o genérico)', () => {
    expect(elegirMime((m) => m === 'video/webm;codecs=vp9,opus')).toBe('video/webm;codecs=vp9,opus')
    expect(elegirMime((m) => m === 'video/webm')).toBe('video/webm')
  })
  it('sin soporte devuelve null', () => {
    expect(elegirMime(() => false)).toBeNull()
  })
  it('extensión según el tipo', () => {
    expect(extensionDeMime('video/mp4;codecs=avc1')).toBe('mp4')
    expect(extensionDeMime('video/webm')).toBe('webm')
    expect(extensionDeMime('')).toBe('webm')
  })
})

describe('formatos de texto', () => {
  it('tiempo', () => {
    expect(formatoTiempo(0)).toBe('00:00')
    expect(formatoTiempo(65_400)).toBe('01:05')
    expect(formatoTiempo(3_725_000)).toBe('1:02:05')
    expect(formatoTiempo(-5)).toBe('00:00')
  })
  it('nombre de archivo', () => {
    expect(nombreArchivo('palazo-partido', 'mp4', new Date(2026, 11, 5, 9, 3, 7))).toBe('palazo-partido-20261205-090307.mp4')
  })
  it('tamaño', () => {
    expect(tamanoLegible(500)).toBe('1 KB')
    expect(tamanoLegible(2048)).toBe('2 KB')
    expect(tamanoLegible(8.4 * 1024 * 1024)).toBe('8,4 MB')
  })
})

describe('buffer de jugadas (dos grabadores solapados)', () => {
  it('sin segmentos no hay nada que guardar', () => {
    expect(elegirSegmento([null, null], 1000)).toBe(-1)
  })
  it('al principio usa el único segmento (clip corto)', () => {
    expect(elegirSegmento([0, null], 5000)).toBe(0)
  })
  it('elige el más antiguo con al menos 15 s', () => {
    // A empezó hace 20 s, B hace 5 s
    expect(elegirSegmento([0, 15_000], 20_000)).toBe(0)
    // A se acaba de reiniciar a los 30 s: ahora B (15 s) es el más antiguo
    expect(elegirSegmento([30_000, 15_000], 31_000)).toBe(1)
  })
  it('ignora el segmento a punto de descartarse', () => {
    expect(elegirSegmento([0, 15_000], 30_000)).toBe(1)
  })
  it('simulación: en cualquier instante tras el arranque hay un segmento con ≥ 15 s y < 30 s', () => {
    const inicios: (number | null)[] = [0, null]
    for (let t = 0; t <= 200_000; t += 1000) {
      if (inicios[1] === null && t >= CLIP_MS) inicios[1] = t
      inicios.forEach((ini, i) => { if (ini !== null && segmentoCaducado(ini, t)) inicios[i] = t })
      if (t < CLIP_MS) continue
      const i = elegirSegmento(inicios, t)
      expect(i).toBeGreaterThanOrEqual(0)
      const edad = t - (inicios[i] as number)
      expect(edad).toBeGreaterThanOrEqual(CLIP_MS)
      expect(edad).toBeLessThan(2 * CLIP_MS)
    }
  })
})

describe('marcador incrustado', () => {
  it('deriva filas, sets y puntos del estado del partido', () => {
    let e = estadoInicial({ puntoOro: false })
    for (const l of ['A', 'A', 'B'] as const) e = sumarPunto(e, l)
    const d = datosMarcador(e, 'Ana / Bea', 'Cris / Dani')
    expect(d.filas[0]).toMatchObject({ nombre: 'Ana / Bea', juegos: 0, puntos: '30', sets: [] })
    expect(d.filas[1].puntos).toBe('15')
    expect(d.estado).toBe('')
  })
})

describe('guardarArchivo', () => {
  const blob = new Blob(['x'], { type: 'video/mp4' })
  it('comparte con File si se puede (móvil)', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const descargar = vi.fn()
    const r = await guardarArchivo(blob, 'a.mp4', { preferirCompartir: true, navegador: { canShare: () => true, share }, descargar })
    expect(r).toBe('compartido')
    expect(share).toHaveBeenCalledOnce()
    expect(descargar).not.toHaveBeenCalled()
    expect(share.mock.calls[0][0].files[0].name).toBe('a.mp4')
  })
  it('descarga si no se puede compartir archivos', async () => {
    const descargar = vi.fn()
    expect(await guardarArchivo(blob, 'a.mp4', { preferirCompartir: true, navegador: { canShare: () => false, share: vi.fn() }, descargar })).toBe('descargado')
    expect(descargar).toHaveBeenCalledWith(blob, 'a.mp4')
  })
  it('descarga en escritorio aunque exista share', async () => {
    const share = vi.fn()
    const descargar = vi.fn()
    await guardarArchivo(blob, 'a.mp4', { preferirCompartir: false, navegador: { canShare: () => true, share }, descargar })
    expect(share).not.toHaveBeenCalled()
    expect(descargar).toHaveBeenCalled()
  })
  it('si el usuario cancela el menú, no descarga', async () => {
    const descargar = vi.fn()
    const share = vi.fn().mockRejectedValue(new DOMException('cancel', 'AbortError'))
    expect(await guardarArchivo(blob, 'a.mp4', { preferirCompartir: true, navegador: { canShare: () => true, share }, descargar })).toBe('cancelado')
    expect(descargar).not.toHaveBeenCalled()
  })
  it('si share falla por otra causa, descarga', async () => {
    const descargar = vi.fn()
    const share = vi.fn().mockRejectedValue(new Error('x'))
    expect(await guardarArchivo(blob, 'a.mp4', { preferirCompartir: true, navegador: { canShare: () => true, share }, descargar })).toBe('descargado')
  })
})
