/**
 * Partidos programados del dispositivo (con sus enlaces). Se guardan aparte del estado principal de la app
 * (clave propia en localStorage) para no tocar el esquema ni la sincronización con Supabase.
 */
import { useSyncExternalStore } from 'react'
import type { ConfigPartido } from '../lib/partidoProgramado'
import { generarToken, hashToken } from '../lib/partidoProgramado'
import { generarIdPartido } from '../lib/directoMensajes'
import { clave } from '../lib/entorno'

export interface Programado extends ConfigPartido {
  tokenA: string
  tokenE: string
  /** Id de jugador de la app en cada hueco (null = nombre libre) */
  jugadorIds: (string | null)[]
  creado: string
  estado: 'programado' | 'terminado'
  /** Club del catálogo (v0.15); el texto `club` se conserva siempre */
  clubId?: string
  /** Partido registrado en la app (null si hay nombres libres: queda solo aquí) */
  matchId?: string | null
  /** Resultado de un partido terminado no registrable en la app (jugadores libres) */
  final?: { sets: string; ganador: 'A' | 'B' | null }
}

export const CLAVE_PROGRAMADOS = clave('palazo-programados-v1')

function cargar(): Programado[] {
  try {
    const raw = localStorage.getItem(CLAVE_PROGRAMADOS)
    const a: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(a) ? (a as Programado[]).filter((p) => p && typeof p.id === 'string' && typeof p.tokenA === 'string') : []
  } catch {
    return []
  }
}

let lista: Programado[] = cargar()
const oyentes = new Set<() => void>()

function fijar(nueva: Programado[]) {
  lista = nueva
  try { localStorage.setItem(CLAVE_PROGRAMADOS, JSON.stringify(lista)) } catch { /* sin espacio o modo privado */ }
  oyentes.forEach((o) => o())
}

export const listarProgramados = () => lista
export const buscarProgramado = (id: string) => lista.find((p) => p.id === id)

export const useProgramados = () =>
  useSyncExternalStore((l) => { oyentes.add(l); return () => oyentes.delete(l) }, listarProgramados, listarProgramados)

const aleatorio = (n: number) => {
  const b = new Uint32Array(1)
  crypto.getRandomValues(b)
  return b[0] % n
}

export interface DatosProgramar {
  jugadores: [string, string, string, string]
  jugadorIds: (string | null)[]
  oro: boolean
  club?: string
  clubId?: string
  pista?: string
  fecha: string
}

export async function crearProgramado(d: DatosProgramar): Promise<Programado> {
  const tokenA = generarToken()
  const tokenE = generarToken()
  const p: Programado = {
    id: generarIdPartido(aleatorio), jugadores: d.jugadores, jugadorIds: d.jugadorIds, oro: d.oro, fecha: d.fecha,
    ...(d.club ? { club: d.club } : {}), ...(d.clubId ? { clubId: d.clubId } : {}), ...(d.pista ? { pista: d.pista } : {}),
    hA: await hashToken(tokenA), hE: await hashToken(tokenE), tokenA, tokenE,
    creado: new Date().toISOString(), estado: 'programado',
  }
  fijar([p, ...lista])
  return p
}

export function actualizarProgramado(id: string, patch: Partial<Programado>) {
  fijar(lista.map((p) => (p.id === id ? { ...p, ...patch } : p)))
}

export function eliminarProgramado(id: string) {
  fijar(lista.filter((p) => p.id !== id))
}
