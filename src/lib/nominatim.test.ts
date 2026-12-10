import { describe, expect, it, vi } from 'vitest'
import { buscarDireccion, ErrorBusqueda, esperarTurno, INTERVALO_NOMINATIM_MS, parsearRespuesta, reiniciarTurnoNominatim, urlBusqueda } from './nominatim'

describe('nominatim', () => {
  it('la URL solo lleva el texto buscado y limita resultados y país', () => {
    const u = new URL(urlBusqueda('  Calle Mayor 1, Madrid '))
    expect(u.origin + u.pathname).toBe('https://nominatim.openstreetmap.org/search')
    expect(u.searchParams.get('q')).toBe('Calle Mayor 1, Madrid')
    expect(u.searchParams.get('limit')).toBe('5')
    expect(u.searchParams.get('countrycodes')).toBe('es')
    expect([...u.searchParams.keys()].sort()).toEqual(['accept-language', 'addressdetails', 'countrycodes', 'format', 'limit', 'q'])
  })
  it('parsea resultados y descarta los que no tienen coordenadas', () => {
    const r = parsearRespuesta([
      { lat: '40.4', lon: '-3.7', display_name: 'Calle Mayor 1, Madrid, España', address: { road: 'Calle Mayor', house_number: '1', city: 'Madrid' } },
      { lat: 'x', lon: '1' }, { lat: '95', lon: '0' }, null, { lat: '41', lon: '-2', display_name: 'Algún sitio, Soria' },
    ])
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ lat: 40.4, lng: -3.7, municipio: 'Madrid', direccion: 'Calle Mayor 1, Madrid' })
    expect(r[1].direccion).toBe('Algún sitio, Soria')
    expect(parsearRespuesta({})).toEqual([])
  })
  it('respeta 1 petición por segundo', async () => {
    reiniciarTurnoNominatim()
    let t = 1_000_000
    const dormir = vi.fn(async (ms: number) => { t += ms })
    await esperarTurno(() => t, dormir)
    expect(dormir).not.toHaveBeenCalled()
    t += 300
    await esperarTurno(() => t, dormir)
    expect(dormir).toHaveBeenCalledTimes(1)
    expect(dormir.mock.calls[0][0]).toBe(INTERVALO_NOMINATIM_MS - 300)
    reiniciarTurnoNominatim()
  })
  it('buscarDireccion pide un mínimo de texto y traduce los fallos', async () => {
    reiniciarTurnoNominatim()
    await expect(buscarDireccion('ab')).rejects.toBeInstanceOf(ErrorBusqueda)
    const ok = vi.fn(async () => new Response(JSON.stringify([{ lat: '40', lon: '-3', display_name: 'X' }]), { status: 200 }))
    expect(await buscarDireccion('Calle larga', ok as unknown as typeof fetch)).toHaveLength(1)
    expect((ok.mock.calls[0] as unknown[])[1]).toMatchObject({ credentials: 'omit' })
    reiniciarTurnoNominatim()
    const mal = vi.fn(async () => { throw new TypeError('network') })
    await expect(buscarDireccion('Calle larga', mal as unknown as typeof fetch)).rejects.toThrow(/No se pudo buscar/)
    reiniciarTurnoNominatim()
  })
})
