import { useEffect, useRef } from 'react'
import { useToast } from '../components/Toast'
import type { DetallePunto } from './types'
import { cuentaActual, useAuth } from './authStore'
import { registrarDirectoProgramado } from './acciones'
import { actualizarProgramado, buscarProgramado, type Programado } from './programados'
import { getState } from './store'
import type { EstadoDirecto } from '../lib/directoMensajes'
import { textoSets } from '../lib/formato'
import { reproducir, setsFinales } from '../lib/puntuacion'

export type ResultadoRegistro = { tipo: 'registrado'; matchId: string; subido: boolean } | { tipo: 'local' } | null

/**
 * Registra un partido programado terminado en el dispositivo del creador (el que tiene el programado guardado).
 * Con los cuatro jugadores de la app se guarda como siempre; con nombres libres (o jugadores desconocidos) el
 * resultado solo se conserva en el programado («Terminados» de Directo). No hace nada si ya estaba terminado.
 */
export function registrarProgramado(prog: Programado, e: EstadoDirecto): ResultadoRegistro {
  const actual = buscarProgramado(prog.id)
  if (!actual || actual.estado === 'terminado' || e.puntos.length === 0) return null
  const m = reproducir({ puntoOro: actual.oro }, e.puntos)
  const final = { sets: textoSets(setsFinales(m)), ganador: m.ganador }
  const ids = actual.jugadorIds
  const jugadores = getState().players
  if (ids.length === 4 && ids.every((i): i is string => !!i && jugadores.some((p) => p.id === i)) && new Set(ids).size === 4) {
    const idsOk = ids as [string, string, string, string]
    const detalles = e.detalles?.map((d): DetallePunto | null => (d ? { tipo: d.tipo, jugadorId: idsOk[d.j], golpe: d.golpe } : null))
    const r = registrarDirectoProgramado({ ids: idsOk, puntoOro: actual.oro, club: actual.club, pista: actual.pista, fecha: actual.fecha, puntos: e.puntos, detalles })
    actualizarProgramado(actual.id, { estado: 'terminado', matchId: r.match.id, final })
    return { tipo: 'registrado', matchId: r.match.id, subido: r.subido }
  }
  actualizarProgramado(actual.id, { estado: 'terminado', matchId: null, final })
  return { tipo: 'local' }
}

/**
 * Al terminar el partido, si ESTE dispositivo es el del creador (tiene el programado) y hay sesión,
 * registra el resultado. Vale con cualquier rol: host, mando, equipo o familia.
 */
export function useRegistroProgramado(id: string, datos: EstadoDirecto | null, terminado: boolean) {
  const toast = useToast()
  const auth = useAuth()
  const hecho = useRef(false)
  const sesion = !!cuentaActual(auth)
  useEffect(() => {
    if (hecho.current || !terminado || !datos || !sesion) return
    const prog = buscarProgramado(id)
    if (!prog || prog.estado === 'terminado') return
    hecho.current = true
    const r = registrarProgramado(prog, datos)
    if (r?.tipo === 'registrado') toast(r.subido ? 'Partido registrado en tu cuenta' : 'Partido guardado en este dispositivo')
    else if (r?.tipo === 'local') toast('Partido terminado: resultado guardado en este dispositivo')
  }, [id, datos, terminado, sesion, toast])
}
