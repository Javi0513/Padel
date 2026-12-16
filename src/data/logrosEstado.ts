/**
 * Estado de los logros en el cliente: cálculo local a partir de los datos de la app (data/logros.ts), qué medallas ya se han
 * visto (para celebrar solo las nuevas), fechas de desbloqueo y sincronización con el servidor (logros_sincronizar, 0007).
 * Sin la migración 0007 el guardado en servidor se desactiva sin errores y los logros siguen calculándose en local.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useYo } from '../hooks'
import { esErrorNoDisponible } from '../lib/push'
import { modoRemoto, supabase } from '../lib/supabase'
import { DEMO_ID } from './types'
import {
  claveLogro, estadoLogros, fechaConseguido, logroPorId, medallasConseguidas, mejoresDeGuardados, mejoresMedallas,
  type DatosLogros, type EstadoLogro, type MedallaConseguida, type NivelLogro,
} from './logros'
import { useSocial } from './socialEstado'
import { getClubes, useClubes } from './clubes'
import { useStore } from './store'
import { clave, DEMO_PUBLICA } from '../lib/entorno'

/* ------------------------------ Datos ------------------------------ */

export function useDatosLogros(): DatosLogros {
  const yo = useYo()
  const { matches, torneos, hitos } = useStore()
  const social = useSocial()
  const { clubes, disponible } = useClubes()
  return useMemo(
    () => ({ yo: yo.id, nivel: yo.nivel, matches, torneos, retos: social.retosDisponible ? social.retos : [], penas: social.penas, amigos: social.amigos, hitos: hitos[yo.id], clubes: disponible ? clubes : [] }),
    [yo.id, yo.nivel, matches, torneos, social.retos, social.retosDisponible, social.penas, social.amigos, hitos, clubes, disponible],
  )
}

export function useEstadoLogros(): EstadoLogro[] {
  const d = useDatosLogros()
  return useMemo(() => estadoLogros(d), [d])
}

/* ------------------------------ Lo ya visto y las fechas (localStorage) ------------------------------ */

const CLAVE = clave('palazo-logros-v1')
interface Guardado { visto: string[]; fechas: Record<string, string> }
type Todo = Record<string, Guardado>

let todo: Todo | null = null
const oyentes = new Set<() => void>()
let version = 0

function leer(): Todo {
  if (todo) return todo
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Todo | null
    todo = raw && typeof raw === 'object' ? raw : {}
  } catch { todo = {} }
  return todo
}
function escribir(id: string, g: Guardado) {
  leer()[id] = g
  version++
  try { localStorage.setItem(CLAVE, JSON.stringify(todo)) } catch { /* sin almacenamiento */ }
  oyentes.forEach((o) => o())
}
const suscribir = (o: () => void) => { oyentes.add(o); return () => { oyentes.delete(o) } }
const instantanea = () => version

/** En la demo, el primer reto ganado se deja sin ver para que se pueda probar la celebración. */
const SIN_VER_EN_DEMO = DEMO_PUBLICA ? [] : [claveLogro('retos_ganados', 'bronce')] // en la demo pública la primera impresión es limpia: nada se celebra al abrir

/** Hace la primera foto de lo conseguido: no se celebra lo que ya se tenía antes de estrenar los logros. */
function baseline(yo: string, claves: string[]) {
  if (leer()[yo]) return
  const demo = !modoRemoto && yo === DEMO_ID
  const fechasDemo: Record<string, string> = {}
  if (demo) {
    const hace = (d: number) => new Date(Date.now() - d * 86400000).toISOString()
    claves.forEach((k, i) => { fechasDemo[k] = hace(3 + i * 4) })
  }
  escribir(yo, { visto: claves.filter((k) => !(demo && SIN_VER_EN_DEMO.includes(k))), fechas: fechasDemo })
}

export interface NuevoLogro { def: MedallaConseguida['def']; nivel: NivelLogro }

/** Medallas conseguidas y todavía no celebradas (vacío mientras no haya foto inicial). */
export function useNuevosLogros(): { nuevos: NuevoLogro[]; marcarVisto: (def: string, nivel: NivelLogro) => void } {
  const yo = useYo()
  const estados = useEstadoLogros()
  useSyncExternalStore(suscribir, instantanea, instantanea)
  const claves = useMemo(() => medallasConseguidas(estados).map((m) => claveLogro(m.def.id, m.nivel)), [estados])
  const clavesKey = claves.join('|')
  const g = leer()[yo.id]
  // La foto inicial espera a que se carguen amigos, peñas y retos (llegan después de los partidos) para no celebrar lo que ya se tenía.
  useEffect(() => {
    if (leer()[yo.id]) return
    const t = setTimeout(() => baseline(yo.id, clavesKey ? clavesKey.split('|') : []), 2500)
    return () => clearTimeout(t)
  }, [yo.id, clavesKey])
  const nuevos = g ? medallasConseguidas(estados).filter((m) => !g.visto.includes(claveLogro(m.def.id, m.nivel))) : []
  return {
    nuevos,
    marcarVisto: (def, nivel) => {
      const act = leer()[yo.id] ?? { visto: [], fechas: {} }
      const k = claveLogro(def, nivel)
      if (act.visto.includes(k)) return
      escribir(yo.id, { visto: [...act.visto, k], fechas: act.fechas[k] ? act.fechas : { ...act.fechas, [k]: new Date().toISOString() } })
    },
  }
}

/** Fecha de desbloqueo guardada en el dispositivo (para lo que no se puede deducir de los partidos) */
export const fechaLocal = (yo: string, def: string, nivel: NivelLogro): string | null => leer()[yo]?.fechas[claveLogro(def, nivel)] ?? null

/* ------------------------------ Servidor ------------------------------ */

export interface LogroGuardado { logro: string; nivel: NivelLogro; desbloqueadoEn: string }
let servidorDisponible: boolean | null = null
const cache = new Map<string, { datos: LogroGuardado[]; t: number }>()
const oyentesServidor = new Set<() => void>()
let versionServidor = 0
const avisarServidor = () => { versionServidor++; oyentesServidor.forEach((o) => o()) }

/** Lee los logros guardados en el servidor de un jugador (cualquier usuario autenticado puede verlos). */
export async function cargarLogrosServidor(usuario: string): Promise<LogroGuardado[] | null> {
  if (!modoRemoto || !supabase || servidorDisponible === false) return null
  try {
    const { data, error } = await supabase.from('logros_usuario').select('logro, nivel, desbloqueado_en').eq('usuario', usuario)
    if (error) throw error
    const datos = ((data ?? []) as { logro: string; nivel: NivelLogro; desbloqueado_en: string }[])
      .filter((x) => logroPorId(x.logro))
      .map((x) => ({ logro: x.logro, nivel: x.nivel, desbloqueadoEn: x.desbloqueado_en }))
    servidorDisponible = true
    cache.set(usuario, { datos, t: Date.now() })
    avisarServidor()
    return datos
  } catch (e) {
    if (esErrorNoDisponible(e)) { servidorDisponible = false; avisarServidor() }
    return null
  }
}

let sincronizando: Promise<void> | null = null
/** Pide al servidor que recalcule y guarde mis logros (no envía datos: no se puede falsificar). Sin 0007 no hace nada. */
export async function sincronizarLogros(yo: string): Promise<void> {
  if (!modoRemoto || !supabase || servidorDisponible === false) return
  if (sincronizando) return sincronizando
  const sb = supabase
  sincronizando = (async () => {
    try {
      const { error } = await sb.rpc('logros_sincronizar')
      if (error) throw error
      servidorDisponible = true
      await cargarLogrosServidor(yo)
    } catch (e) {
      if (esErrorNoDisponible(e)) { servidorDisponible = false; avisarServidor() }
    } finally { sincronizando = null }
  })()
  return sincronizando
}

export const useLogrosGuardados = (usuario: string): LogroGuardado[] | null => {
  useSyncExternalStore((o) => { oyentesServidor.add(o); return () => { oyentesServidor.delete(o) } }, () => versionServidor, () => versionServidor)
  return cache.get(usuario)?.datos ?? null
}

/** Fecha de desbloqueo de una medalla propia: servidor > deducida de los partidos > guardada en el dispositivo */
export function fechaDeMedalla(d: DatosLogros, def: MedallaConseguida['def'], nivel: NivelLogro, guardados: LogroGuardado[] | null): string | null {
  const s = guardados?.find((x) => x.logro === def.id && x.nivel === nivel)?.desbloqueadoEn
  if (s) return s
  const meta = def.niveles.find((n) => n.nivel === nivel)?.meta ?? 1
  return fechaConseguido(def, meta, d) ?? fechaLocal(d.yo, def.id, nivel)
}

/**
 * Mejores medallas de un jugador para su ficha: las propias se calculan en local; las ajenas salen del servidor
 * (logros_usuario) o, en la demo, de sus partidos (solo los logros que el servidor sabría validar).
 */
export function useMedallasDe(id: string, n = 5): MedallaConseguida[] | null {
  const yo = useYo()
  const { matches, torneos } = useStore()
  const social = useSocial()
  const propios = useEstadoLogros()
  const guardados = useLogrosGuardados(id)
  const esYo = id === yo.id
  const { players } = useStore()
  useEffect(() => { if (modoRemoto && !esYo) void cargarLogrosServidor(id) }, [id, esYo])
  return useMemo(() => {
    if (esYo) return mejoresMedallas(propios, n)
    if (modoRemoto) return guardados ? mejoresDeGuardados(guardados, n) : null
    const jugador = players.find((p) => p.id === id)
    if (!jugador) return []
    const datos: DatosLogros = { yo: id, nivel: jugador.nivel, matches, torneos, retos: social.retos, penas: social.penas, amigos: [], clubes: getClubes().clubes }
    return mejoresMedallas(estadoLogros(datos).filter((e) => e.def.servidor), n)
  }, [esYo, propios, guardados, id, n, players, matches, torneos, social.retos, social.penas])
}

/** Mantiene sincronizado el servidor: al abrir y cada vez que aparece una medalla nueva. */
export function useSincronizarLogros(nNuevos: number) {
  const yo = useYo()
  const [inicial, setInicial] = useState(false)
  useEffect(() => {
    if (!modoRemoto) return
    void cargarLogrosServidor(yo.id).then(() => { void sincronizarLogros(yo.id); setInicial(true) })
  }, [yo.id])
  useEffect(() => { if (inicial && nNuevos > 0) void sincronizarLogros(yo.id) }, [inicial, nNuevos, yo.id])
}
