import { describe, expect, it } from 'vitest'
import { invitacionesLiga, ligaDeJugador, retirarEquipo } from './liga'
import { crearLigaInvitacion, generarSeed } from '../data/seed'
import { esModeradorSala, esParticipante, participantesSala, rutaChat, salaDeRuta, type DatosSala } from './chat'
import { migrarEstado } from '../data/migracion'
import { DEMO_ID } from '../data/types'
import type { Pena } from './penas'

const AHORA = Date.parse('2026-12-04T12:00:00Z')

describe('invitaciones de liga', () => {
  const seed = generarSeed(AHORA)
  const inv = crearLigaInvitacion(seed.players, AHORA)!
  it('la liga de ejemplo llega con una invitación pendiente de p4', () => {
    expect(inv.invitacion).toEqual({ de: 'p4' })
    expect(seed.ligas.some((l) => l.id === inv.id)).toBe(true)
  })
  it('una liga con invitación pendiente no cuenta como «mi liga» hasta aceptarla', () => {
    expect(ligaDeJugador([inv], DEMO_ID)).toBeUndefined()
    expect(invitacionesLiga([inv], DEMO_ID).map((l) => l.id)).toEqual([inv.id])
    const aceptada = { ...inv, invitacion: undefined }
    expect(ligaDeJugador([aceptada], DEMO_ID)?.id).toBe(inv.id)
    expect(invitacionesLiga([aceptada], DEMO_ID)).toEqual([])
  })
  it('la liga principal sigue siendo la de siempre', () => {
    expect(ligaDeJugador(seed.ligas, DEMO_ID)?.id).not.toBe(inv.id)
  })
  it('salir de la liga retira mi equipo y sus partidos', () => {
    const l = retirarEquipo({ ...inv, invitacion: undefined })
    expect(l.miEquipoId).toBe('')
    expect(l.equipos.some((e) => e.id === inv.miEquipoId)).toBe(false)
    expect(l.partidos.every((p) => p.equipoA !== inv.miEquipoId && p.equipoB !== inv.miEquipoId)).toBe(true)
    expect(l.equipos).toHaveLength(inv.equipos.length - 1)
    expect(ligaDeJugador([l], DEMO_ID)).toBeUndefined()
  })
})

describe('migración v6 -> v7', () => {
  it('añade la liga de ejemplo con invitación a los datos demo existentes, una sola vez', () => {
    const s = generarSeed(AHORA)
    const viejo = JSON.parse(JSON.stringify({ ...s, version: 6, ligas: s.ligas.filter((l) => !l.invitacion) })) as typeof s
    const m = migrarEstado(viejo, AHORA)!
    expect(m.ligas.filter((l) => l.invitacion)).toHaveLength(1)
    expect(migrarEstado(m, AHORA)!.ligas.filter((l) => l.invitacion)).toHaveLength(1)
  })
  it('sin ligas (modo con servidor) no inventa ninguna', () => {
    const s = generarSeed(AHORA)
    expect(migrarEstado({ ...JSON.parse(JSON.stringify(s)), version: 6, ligas: [] }, AHORA)!.ligas).toEqual([])
  })
})

describe('salas directas y de peña', () => {
  const pena: Pena = {
    id: 'g1', nombre: 'P', emoji: '🎾', color: '#3B7500', ciudad: '', descripcion: '', creador: 'a', creadaEn: 'f',
    miembros: [{ id: 'a', rol: 'admin', desde: 'f' }, { id: 'b', rol: 'miembro', desde: 'f' }],
  }
  const datos: DatosSala = { abiertos: [], torneos: [], conversaciones: [{ id: 'c1', a: 'a', b: 'b', creadaEn: 'f' }], penas: [pena] }
  it('las rutas aceptan los cuatro tipos', () => {
    expect(salaDeRuta('d', 'c1')).toEqual({ tipo: 'd', id: 'c1' })
    expect(salaDeRuta('g', 'g1')).toEqual({ tipo: 'g', id: 'g1' })
    expect(rutaChat({ tipo: 'g', id: 'g1' })).toBe('/chat/g/g1')
    expect(salaDeRuta('x', 'g1')).toBeNull()
  })
  it('solo participan los dos de la conversación y los miembros de la peña', () => {
    expect(esParticipante({ tipo: 'd', id: 'c1' }, 'a', datos)).toBe(true)
    expect(esParticipante({ tipo: 'd', id: 'c1' }, 'b', datos)).toBe(true)
    expect(esParticipante({ tipo: 'd', id: 'c1' }, 'z', datos)).toBe(false)
    expect(esParticipante({ tipo: 'd', id: 'nada' }, 'a', datos)).toBe(false)
    expect(esParticipante({ tipo: 'g', id: 'g1' }, 'b', datos)).toBe(true)
    expect(esParticipante({ tipo: 'g', id: 'g1' }, 'z', datos)).toBe(false)
    expect(participantesSala({ tipo: 'd', id: 'c1' }, datos)).toEqual(['a', 'b'])
    expect(participantesSala({ tipo: 'g', id: 'g1' }, datos)).toEqual(['a', 'b'])
  })
  it('en la peña modera el admin; en un directo, nadie', () => {
    expect(esModeradorSala({ tipo: 'g', id: 'g1' }, 'a', datos)).toBe(true)
    expect(esModeradorSala({ tipo: 'g', id: 'g1' }, 'b', datos)).toBe(false)
    expect(esModeradorSala({ tipo: 'd', id: 'c1' }, 'a', datos)).toBe(false)
  })
})
