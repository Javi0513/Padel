import { describe, expect, it } from 'vitest'
import { calcularPatroDirecto } from './usePatroDirecto'
import { AJUSTES_PATRO_INICIALES } from '../data/patrocinadores'
import type { Club } from './clubes'
import type { Patrocinador } from './patrocinadores'
import type { Tournament } from '../data/types'

const logo = (n: string): Patrocinador => ({ id: n, url: `https://x.supabase.co/storage/v1/object/public/patrocinadores/u/${n}.webp` })
const club = (id: string, extra: Partial<Club> = {}): Club => ({ id, nombre: `Club ${id}`, direccion: 'Calle 1', municipio: 'Madrid', lat: 40, lng: -3, pistas: 4, tipo: 'indoor', servicios: [], creadoPor: 'gestor', verificado: true, ...extra })
const torneo = (id: string, extra: Partial<Tournament> = {}): Tournament => ({ id, nombre: `Torneo ${id}`, formato: 'eliminatoria', fecha: '2026-12-20T10:00:00Z', club: '', nivelMin: 1, nivelMax: 7, estado: 'inscripcion', creador: 'gestor', parejas: [], sueltos: [], partidos: [], ...extra })

const clubes = [club('c1', { clubPlan: 'club', patrocinadores: [logo('c1a'), logo('c1b')] }), club('c2', { patrocinadores: [logo('c2a')] })]
const base = { ajustes: AJUSTES_PATRO_INICIALES, clubes, torneos: [] as Tournament[], uid: 'gestor', plan: 'gratis' as const }

describe('patrocinadores de un directo: club → torneo → directo y plan', () => {
  it('hereda los del club del partido (por id o por nombre) y los emite si el plan lo permite', () => {
    const r = calcularPatroDirecto({ ...base, clubId: 'c1' })
    expect(r.efectivos.map((p) => p.id)).toEqual(['c1a', 'c1b'])
    expect(r.permitido).toBe(true) // gestor de un club verificado con plan
    expect(r.emitir).toEqual({ mostrar: true, lista: r.efectivos })
    expect(calcularPatroDirecto({ ...base, clubTexto: 'Club c1' }).efectivos).toHaveLength(2)
  })
  it('un usuario Gratis que no gestiona un club con plan no emite logos, aunque el club los tenga', () => {
    const r = calcularPatroDirecto({ ...base, uid: 'otro', clubId: 'c1' })
    expect(r.permitido).toBe(false)
    expect(r.emitir.lista).toEqual([])
    expect(r.emitir.mostrar).toBe(false)
  })
  it('Pro puede aunque el club no tenga plan', () => {
    const r = calcularPatroDirecto({ ...base, uid: 'otro', plan: 'pro', clubId: 'c2' })
    expect(r.permitido).toBe(true)
    expect(r.emitir.lista.map((p) => p.id)).toEqual(['c2a'])
  })
  it('el interruptor apaga la emisión sin perder la lista', () => {
    const r = calcularPatroDirecto({ ...base, ajustes: { ...AJUSTES_PATRO_INICIALES, mostrar: false }, clubId: 'c1' })
    expect(r.efectivos).toHaveLength(2)
    expect(r.emitir.lista).toEqual([])
  })
  it('hereda del torneo elegido (si es mío), y este del club si no personalizó', () => {
    const torneos = [torneo('t1', { clubId: 'c1', patrocinadores: [logo('t1a')] }), torneo('t2', { clubId: 'c1' }), torneo('t3', { creador: 'otro', patrocinadores: [logo('t3a')] })]
    const a = (torneoId: string) => ({ ...AJUSTES_PATRO_INICIALES, torneoId })
    expect(calcularPatroDirecto({ ...base, torneos, ajustes: a('t1'), clubId: 'c2' }).efectivos.map((p) => p.id)).toEqual(['t1a'])
    expect(calcularPatroDirecto({ ...base, torneos, ajustes: a('t2'), clubId: 'c2' }).efectivos.map((p) => p.id)).toEqual(['c1a', 'c1b'])
    // un torneo ajeno no se puede elegir: cae a los del club del partido
    expect(calcularPatroDirecto({ ...base, torneos, ajustes: a('t3'), clubId: 'c2' }).efectivos.map((p) => p.id)).toEqual(['c2a'])
    expect(calcularPatroDirecto({ ...base, torneos, ajustes: a('t1') }).torneos.map((t) => t.id)).toEqual(['t1', 't2'])
  })
  it('un torneo personalizado vacío significa «ninguno»', () => {
    const torneos = [torneo('t1', { clubId: 'c1', patrocinadores: [] })]
    expect(calcularPatroDirecto({ ...base, torneos, ajustes: { ...AJUSTES_PATRO_INICIALES, torneoId: 't1' } }).efectivos).toEqual([])
  })
  it('los logos propios del directo mandan sobre todo', () => {
    const r = calcularPatroDirecto({ ...base, clubId: 'c1', ajustes: { mostrar: true, fuente: 'propios', propios: [logo('p1')] } })
    expect(r.efectivos.map((p) => p.id)).toEqual(['p1'])
    expect(r.emitir.lista).toHaveLength(1)
  })
})
