import { beforeEach, describe, expect, it, vi } from 'vitest'
import { empezarPruebaClub, fijarUsuarioClubes, getClubes, reiniciarPruebaClubDemo, restablecerClubesDemo } from './clubes'
import { clubPlanVigente } from '../lib/planes'
import { tuPlanClub } from '../lib/pruebaClub'
import { crearClub } from './clubes'

// Modo demo (sin servidor): la prueba de club se simula en localStorage.
const club = (id: string) => getClubes().clubes.find((c) => c.id === id)!

beforeEach(() => {
  const memoria = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v), removeItem: (k: string) => void memoria.delete(k), clear: () => memoria.clear() })
  restablecerClubesDemo()
  fijarUsuarioClubes(null)
  fijarUsuarioClubes('me')
})

describe('prueba de club (demo)', () => {
  it('activa 14 días en un club propio sin verificar', async () => {
    expect(getClubes().pruebaClubUsada).toBe(false)
    const r = await empezarPruebaClub('club-6', 'club_pro')
    expect(r.ok).toBe(true)
    const c = club('club-6')
    expect(c.verificado).toBe(false)
    expect(c.clubPlan).toBe('club_pro')
    expect(c.planOrigen).toBe('prueba')
    expect(clubPlanVigente(c)).toBe('club_pro')
    expect(tuPlanClub(c).estado).toBe('prueba')
    expect(tuPlanClub(c).dias).toBe(14)
    expect(getClubes().pruebaClubUsada).toBe(true)
  })

  it('una sola prueba por usuario (aunque el club sea otro) y por club', async () => {
    expect((await empezarPruebaClub('club-6', 'club')).ok).toBe(true)
    const otro = await crearClub({ nombre: 'Club Nuevo Demo', direccion: 'Calle 2', municipio: 'Madrid', lat: 41.1, lng: -3.1, pistas: 3, tipo: 'mixto', servicios: [] })
    expect(otro.ok).toBe(true)
    const r = await empezarPruebaClub(otro.ok ? otro.valor.id : '', 'club_pro')
    expect(r.ok).toBe(false)
    expect(r.ok ? '' : r.error).toContain('Ya has usado')
    expect((await empezarPruebaClub('club-6', 'club')).ok).toBe(false)
  })

  it('un club ajeno no se puede probar', async () => {
    const r = await empezarPruebaClub('club-5', 'club')
    expect(r.ok).toBe(false)
    expect(club('club-5').clubPlan).toBeUndefined()
  })

  it('se conserva al recargar y «Reiniciar» lo borra', async () => {
    await empezarPruebaClub('club-6', 'club_pro')
    fijarUsuarioClubes(null)
    fijarUsuarioClubes('me')
    expect(club('club-6').clubPlan).toBe('club_pro')
    reiniciarPruebaClubDemo()
    expect(club('club-6').clubPlan).toBeUndefined()
    expect(getClubes().pruebaClubUsada).toBe(false)
    expect((await empezarPruebaClub('club-6', 'club')).ok).toBe(true)
  })
})
