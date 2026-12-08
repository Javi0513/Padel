import { describe, expect, it, vi } from 'vitest'
import type { Match, Player } from '../data/types'
import { compartirHistoria, datosHistoriaPartido, etiquetaTipoPartido, ladoDe, nombreHistoria, recortarNombre, textoNivel, textoSetsHistoria, veredictoPara } from './historia'

const jug = (id: string, nombre: string, nivel = 4.4): Player => ({ id, nombre, nivel }) as Player
const players = [jug('a', 'Alex Ruiz'), jug('b', 'Bea Gil'), jug('c', 'Carlos Muñoz'), jug('d', 'Diana')]
const partido = (p: Partial<Match> = {}): Match =>
  ({ id: 'm', fecha: '2026-12-05T10:00:00Z', parejaA: ['a', 'b'], parejaB: ['c', 'd'], sets: [[6, 4], [6, 3]], ganador: 'A', estado: 'finalizado', tipo: 'competitivo', cambioNivel: { a: 0.08 }, ...p }) as Match

describe('historia (lógica pura)', () => {
  it('recorta nombres', () => {
    expect(recortarNombre('Alex R.')).toBe('Alex R.')
    expect(recortarNombre('Maximiliano Fernández', 10)).toBe('Maximilia…')
    expect(nombreHistoria('Alex Ruiz Pérez')).toBe('Alex R.')
    expect(nombreHistoria('diana')).toBe('diana')
    expect(nombreHistoria('')).toBe('—')
  })
  it('formatea sets desde cada lado', () => {
    expect(textoSetsHistoria([[6, 4], [3, 6]])).toBe('6-4 3-6')
    expect(textoSetsHistoria([[6, 4], [3, 6]], 'B')).toBe('4-6 6-3')
  })
  it('victoria, derrota o neutro', () => {
    expect(veredictoPara('A', 'A')).toBe('victoria')
    expect(veredictoPara('A', 'B')).toBe('derrota')
    expect(veredictoPara('A', null)).toBe('neutro')
    expect(veredictoPara(null, 'A')).toBe('neutro')
    expect(ladoDe(partido(), 'c')).toBe('B')
    expect(ladoDe(partido(), 'z')).toBeNull()
  })
  it('texto de nivel', () => {
    expect(textoNivel(4.38, 0.08, 'confirmado')).toEqual({ texto: 'Nivel 4,30 → 4,38', tendencia: 'sube' })
    expect(textoNivel(4.2, -0.1, 'confirmado')?.tendencia).toBe('baja')
    expect(textoNivel(4.38, 0.08, 'pendiente')).toEqual({ texto: 'Pendiente de confirmar', tendencia: 'pendiente' })
    expect(textoNivel(4.38, undefined, 'confirmado')).toBeNull()
    expect(textoNivel(4.38, 0.08, 'anulado')).toBeNull()
  })
  it('etiqueta de tipo', () => {
    expect(etiquetaTipoPartido({ tipo: 'amistoso' })).toBe('Amistoso')
    expect(etiquetaTipoPartido({ tipo: 'competitivo' })).toBe('Competitivo')
    expect(etiquetaTipoPartido({ competitionId: 't1' })).toBe('Torneo')
  })
  it('datos del partido según quién comparte', () => {
    const d = datosHistoriaPartido(partido({ duracionMin: 62 }), players, 'a', 'sábado 5')
    expect(d.parejaA).toEqual(['Alex R.', 'Bea G.'])
    expect(d.veredicto).toBe('victoria')
    expect(d.nivel?.texto).toBe('Nivel 4,32 → 4,40')
    expect(d.extras).toEqual(['Competitivo', '62 min'])
    expect(datosHistoriaPartido(partido(), players, 'c', 'x').veredicto).toBe('derrota')
    const ajeno = datosHistoriaPartido(partido(), players, 'z', 'x')
    expect(ajeno.veredicto).toBe('neutro')
    expect(ajeno.nivel).toBeNull()
    expect(datosHistoriaPartido(partido({ confirmacion: 'pendiente' }), players, 'a', 'x').nivel?.tendencia).toBe('pendiente')
    expect(datosHistoriaPartido(partido({ tipo: 'amistoso' }), players, 'a', 'x').nivel).toBeNull()
  })
})

describe('compartirHistoria', () => {
  const blob = new Blob(['x'], { type: 'image/png' })
  it('comparte con archivo si se puede', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const descargar = vi.fn()
    expect(await compartirHistoria(blob, 't', 'x', { navegador: { canShare: () => true, share }, descargar })).toBe('compartido')
    expect(share.mock.calls[0][0].files[0].name).toBe('palazo-resultado.png')
    expect(descargar).not.toHaveBeenCalled()
  })
  it('descarga si no se puede compartir archivos', async () => {
    const descargar = vi.fn()
    expect(await compartirHistoria(blob, 't', 'x', { navegador: { canShare: () => false, share: vi.fn() }, descargar })).toBe('descargado')
    expect(descargar).toHaveBeenCalledOnce()
  })
  it('AbortError = cancelado, sin descargar', async () => {
    const descargar = vi.fn()
    const share = vi.fn().mockRejectedValue(new DOMException('x', 'AbortError'))
    expect(await compartirHistoria(blob, 't', 'x', { navegador: { canShare: () => true, share }, descargar })).toBe('cancelado')
    expect(descargar).not.toHaveBeenCalled()
  })
  it('otro error: descarga', async () => {
    const descargar = vi.fn()
    const share = vi.fn().mockRejectedValue(new DOMException('x', 'NotAllowedError'))
    expect(await compartirHistoria(blob, 't', 'x', { navegador: { canShare: () => true, share }, descargar })).toBe('descargado')
    expect(descargar).toHaveBeenCalledOnce()
  })
})
