/**
 * Estado de un partido programado en juego: funciones puras (versión, puntos, detalles) + persistencia local.
 * El host guarda el estado en localStorage para no perder el marcador si se cae y vuelve; el contador `v` sube
 * con cada cambio y decide qué copia es la más reciente cuando un mando reenvía su último estado.
 */
import type { Golpe, Lado } from '../data/types'
import { reproducir, type EstadoMarcador } from './puntuacion'
import { GOLPES } from './golpes'
import {
  coherenteRed, validarMensaje, type DetalleRed, type EstadoDirecto,
} from './directoMensajes'
import { clave as claveAlmacen } from './entorno'

export interface PartidoEstado {
  v: number
  puntos: Lado[]
  /** Siempre de la misma longitud que `puntos` */
  detalles: (DetalleRed | null)[]
  terminado: boolean
}

export const partidoInicial = (): PartidoEstado => ({ v: 0, puntos: [], detalles: [], terminado: false })

export const marcadorDe = (e: PartidoEstado, oro: boolean): EstadoMarcador => reproducir({ puntoOro: oro }, e.puntos)

/** Suma un punto. null si el partido ya terminó. Un detalle incoherente con el lado se descarta. */
export function sumarPuntoPartido(e: PartidoEstado, oro: boolean, lado: Lado, detalle?: DetalleRed | null): PartidoEstado | null {
  if (e.terminado || marcadorDe(e, oro).ganador) return null
  const d = detalle && coherenteRed(detalle, lado) ? { ...detalle } : null
  return { ...e, v: e.v + 1, puntos: [...e.puntos, lado], detalles: [...e.detalles, d] }
}

export function deshacerPartido(e: PartidoEstado): PartidoEstado | null {
  if (e.terminado || e.puntos.length === 0) return null
  return { ...e, v: e.v + 1, puntos: e.puntos.slice(0, -1), detalles: e.detalles.slice(0, -1) }
}

export function terminarPartido(e: PartidoEstado): PartidoEstado | null {
  return e.terminado ? null : { ...e, v: e.v + 1, terminado: true }
}

/** Estado de red (mensaje `estado`) a partir del estado y la config. Los detalles solo viajan si hay alguno. */
export function aEstadoDirecto(e: PartidoEstado, nombres: readonly string[], oro: boolean): EstadoDirecto {
  const out: EstadoDirecto = {
    v: e.v, terminado: e.terminado, nombreA: `${nombres[0]} / ${nombres[1]}`, nombreB: `${nombres[2]} / ${nombres[3]}`,
    puntoOro: oro, puntos: [...e.puntos],
  }
  if (e.detalles.some((d) => d)) {
    out.jugadores = [...nombres]
    out.detalles = e.detalles.map((d) => (d ? { ...d } : null))
  }
  return out
}

export function desdeEstadoDirecto(d: EstadoDirecto): PartidoEstado {
  return {
    v: d.v ?? 0, puntos: [...d.puntos], terminado: !!d.terminado,
    detalles: d.detalles ? d.detalles.map((x) => (x ? { ...x } : null)) : d.puntos.map(() => null),
  }
}

/* ------------------------------ persistencia ------------------------------ */

const clave = (id: string) => claveAlmacen(`palazo-partido-${id}`)
const NOMBRES = ['a', 'b', 'c', 'd']

export function cargarPartido(id: string): PartidoEstado {
  try {
    const raw = localStorage.getItem(clave(id))
    if (!raw) return partidoInicial()
    const o = JSON.parse(raw) as Record<string, unknown>
    const m = validarMensaje({ t: 'estado', nombreA: 'a', nombreB: 'b', puntoOro: false, puntos: o.puntos, detalles: o.detalles, jugadores: NOMBRES, v: o.v, terminado: o.terminado })
    return m && m.t === 'estado' ? desdeEstadoDirecto(m) : partidoInicial()
  } catch {
    return partidoInicial()
  }
}

export function guardarPartido(id: string, e: PartidoEstado) {
  try { localStorage.setItem(clave(id), JSON.stringify(e)) } catch { /* sin espacio o modo privado */ }
}

export function borrarPartido(id: string) {
  try { localStorage.removeItem(clave(id)) } catch { /* nada */ }
}

/* ----------------------------- estadísticas en vivo ----------------------------- */

export interface EstadisticasVivo {
  puntosA: number
  puntosB: number
  total: number
  /** Racha actual de puntos seguidos */
  racha: { lado: Lado | null; n: number }
  mejorRachaA: number
  mejorRachaB: number
  juegos: [number, number]
  sets: [number, number][]
  /** Solo si se usó el modo detallado */
  golpes: null | {
    jugadores: { nombre: string; ganadores: number; errores: number; porGolpe: Record<Golpe, number> }[]
    ganadoresPorGolpe: { golpe: Golpe; ganadores: number; errores: number }[]
  }
}

export function estadisticasVivo(d: EstadoDirecto): EstadisticasVivo {
  let puntosA = 0
  let puntosB = 0
  let mejorA = 0
  let mejorB = 0
  let n = 0
  let ultimo: Lado | null = null
  for (const p of d.puntos) {
    if (p === 'A') puntosA++
    else puntosB++
    n = p === ultimo ? n + 1 : 1
    ultimo = p
    if (p === 'A') mejorA = Math.max(mejorA, n)
    else mejorB = Math.max(mejorB, n)
  }
  const m = reproducir({ puntoOro: d.puntoOro }, d.puntos)
  const cero = () => Object.fromEntries(GOLPES.map((g) => [g, 0])) as Record<Golpe, number>
  let golpes: EstadisticasVivo['golpes'] = null
  if (d.jugadores && d.detalles?.some((x) => x)) {
    const jugadores = d.jugadores.map((nombre) => ({ nombre, ganadores: 0, errores: 0, porGolpe: cero() }))
    const porGolpe = GOLPES.map((golpe) => ({ golpe, ganadores: 0, errores: 0 }))
    for (const x of d.detalles) {
      if (!x) continue
      const j = jugadores[x.j]
      const g = porGolpe.find((q) => q.golpe === x.golpe)!
      if (x.tipo === 'ganador') { j.ganadores++; j.porGolpe[x.golpe]++; g.ganadores++ } else { j.errores++; g.errores++ }
    }
    golpes = { jugadores, ganadoresPorGolpe: porGolpe.filter((g) => g.ganadores + g.errores > 0) }
  }
  return {
    puntosA, puntosB, total: d.puntos.length, racha: { lado: ultimo, n }, mejorRachaA: mejorA, mejorRachaB: mejorB,
    juegos: [m.juegos[0], m.juegos[1]], sets: m.sets.map((s) => [s[0], s[1]] as [number, number]), golpes,
  }
}
