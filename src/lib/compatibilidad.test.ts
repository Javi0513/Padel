import { describe, expect, it } from 'vitest'
import { claveFranja, compatibilidad, disponibleEn, franjasDesdeTexto, relacionLado, solapamientoDisponibilidad, sugerirCompatibles, type PerfilCompat } from './compatibilidad'

const TARDES = [0, 1, 2, 3, 4].map((d) => claveFranja(d, 'tar'))
const MANANAS = [5, 6].map((d) => claveFranja(d, 'man'))
const base: PerfilCompat = { id: 'yo', nivel: 4, lat: 40.4, lng: -3.7, posicion: 'drive', franjas: TARDES }
const otro = (p: Partial<PerfilCompat> = {}): PerfilCompat => ({ ...base, id: 'x', ...p })

describe('compatibilidad', () => {
  it('relación de lado', () => {
    expect(relacionLado('drive', 'revés')).toBe('complementario')
    expect(relacionLado('revés', 'drive')).toBe('complementario')
    expect(relacionLado('drive', 'drive')).toBe('mismo')
    expect(relacionLado('indiferente', 'drive')).toBe('neutro')
    expect(relacionLado('revés', 'indiferente')).toBe('neutro')
  })
  it('solapamiento de disponibilidad', () => {
    expect(solapamientoDisponibilidad(TARDES, TARDES)).toBe(1)
    expect(solapamientoDisponibilidad(TARDES, MANANAS)).toBe(0)
    expect(solapamientoDisponibilidad(TARDES, TARDES.slice(0, 2))).toBe(1)
    expect(solapamientoDisponibilidad([], TARDES)).toBe(0.5)
  })
  it('puntuación 0–100: el compañero perfecto puntúa muy alto', () => {
    const c = compatibilidad(base, otro({ posicion: 'revés' }))
    expect(c.puntuacion).toBeGreaterThanOrEqual(95)
    expect(c.puntuacion).toBeLessThanOrEqual(100)
  })
  it('más diferencia de nivel, menos puntuación', () => {
    const cerca = compatibilidad(base, otro({ nivel: 4.2 })).puntuacion
    const lejos = compatibilidad(base, otro({ nivel: 6 })).puntuacion
    expect(cerca).toBeGreaterThan(lejos)
  })
  it('más distancia, menos puntuación', () => {
    expect(compatibilidad(base, otro()).puntuacion).toBeGreaterThan(compatibilidad(base, otro({ lat: 40.9, lng: -3.2 })).puntuacion)
  })
  it('más solapamiento, más puntuación', () => {
    expect(compatibilidad(base, otro()).puntuacion).toBeGreaterThan(compatibilidad(base, otro({ franjas: MANANAS })).puntuacion)
  })
  it('lado: complementario suma, mismo resta poco, indiferente neutro', () => {
    const comp = compatibilidad(base, otro({ posicion: 'revés' })).puntuacion
    const neutro = compatibilidad(base, otro({ posicion: 'indiferente' })).puntuacion
    const mismo = compatibilidad(base, otro({ posicion: 'drive' })).puntuacion
    expect(comp).toBeGreaterThan(neutro)
    expect(neutro).toBeGreaterThan(mismo)
    expect(comp - mismo).toBeLessThanOrEqual(15)
  })
  it('etiquetas', () => {
    expect(compatibilidad(base, otro({ posicion: 'revés', nivel: 4.4 })).etiqueta).toBe('Compañero ideal')
    expect(compatibilidad(base, otro({ posicion: 'drive', nivel: 4.2 })).etiqueta).toBe('Rival ideal')
    expect(compatibilidad(base, otro({ posicion: 'revés', nivel: 6 })).etiqueta).toBeNull()
    expect(compatibilidad(base, otro({ posicion: 'indiferente', nivel: 6.5 })).etiqueta).toBeNull()
  })
  it('sugerirCompatibles ordena por puntuación, excluye a yo y limita', () => {
    const cs = [
      otro({ id: 'a', nivel: 6, posicion: 'drive' }),
      otro({ id: 'b', nivel: 4.1, posicion: 'revés' }),
      otro({ id: 'c', nivel: 4.3, posicion: 'drive' }),
      { ...base },
    ]
    const r = sugerirCompatibles(base, cs, 2)
    expect(r.map((x) => x.jugador.id)).toEqual(['b', 'c'])
  })
  it('franjas desde texto antiguo', () => {
    const t = franjasDesdeTexto('Tardes entre semana y sábados')
    expect(t).toContain(claveFranja(0, 'tar'))
    expect(t).toContain(claveFranja(5, 'tar'))
    expect(t).not.toContain(claveFranja(6, 'tar'))
    expect(t).not.toContain(claveFranja(0, 'man'))
    expect(franjasDesdeTexto('Flexible')).toHaveLength(28)
    expect(franjasDesdeTexto('Sábados por la mañana')).toEqual([claveFranja(5, 'man')])
    expect(franjasDesdeTexto('')).toEqual([])
  })
  it('disponibleEn filtra por día y/o franja', () => {
    expect(disponibleEn(TARDES, 0, 'tar')).toBe(true)
    expect(disponibleEn(TARDES, 5, null)).toBe(false)
    expect(disponibleEn(TARDES, null, 'tar')).toBe(true)
    expect(disponibleEn(TARDES, null, 'man')).toBe(false)
    expect(disponibleEn([], null, null)).toBe(true)
  })
})
