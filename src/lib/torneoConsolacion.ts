/**
 * Eliminatoria con consolación: dos cuadros, Principal y Consolación.
 * Entran en la consolación los que pierden su PRIMER partido real: los perdedores de la primera ronda (sin bye) y,
 * los que tenían bye en la primera ronda, si pierden en la segunda. El cuadro de consolación se genera cuando se han
 * jugado todos esos primeros partidos y se siembra por nivel medio.
 */
import type { Pareja, PartidoTorneo, SetScore, Tournament } from '../data/types'
import { campeon, cuadroTerminado, generarEliminatoria, registrarResultadoCuadro } from './torneo'

/** Parejas que pierden su primer partido real y si ya se han jugado todos esos primeros partidos. */
export function perdedoresPrimerPartido(principal: PartidoTorneo[]): { listo: boolean; ids: string[] } {
  const reales = principal.filter((p) => !p.tercer)
  const r0 = reales.filter((p) => p.ronda === 0)
  const r1 = reales.filter((p) => p.ronda === 1)
  const ids: string[] = []
  let listo = r0.length > 0
  const perdedor = (p: PartidoTorneo, lado?: 'a' | 'b') => {
    const id = p.ganador === 'A' ? p.b : p.ganador === 'B' ? p.a : null
    const eraA = p.ganador === 'B'
    if (id && (!lado || (lado === 'a') === eraA)) ids.push(id)
  }
  for (const p of r0) {
    if (p.bye) continue
    if (!p.ganador) listo = false
    else perdedor(p)
  }
  for (const p of r1) {
    // Lados cuyo alimentador de la primera ronda fue un bye: ahí es su primer partido real
    const alimentador = (i: number) => r0.find((x) => x.posicion === 2 * p.posicion + i)
    const byeA = !!alimentador(0)?.bye
    const byeB = !!alimentador(1)?.bye
    if (!byeA && !byeB) continue
    if (!p.ganador) { listo = false; continue }
    const perdioA = p.ganador === 'B'
    if ((perdioA && byeA) || (!perdioA && byeB)) perdedor(p)
  }
  return { listo, ids }
}

/** Cuadro de consolación a partir de los perdedores (null si no hay al menos 2). */
export function generarConsolacion(ids: string[], parejas: Pareja[], prefijo: string, tercerPuesto = false): PartidoTorneo[] | null {
  const entrantes = parejas.filter((p) => ids.includes(p.id))
  if (entrantes.length < 2) return null
  return generarEliminatoria(entrantes, prefijo, tercerPuesto)
}

const mismos = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|')
const idsDeConsolacion = (c: PartidoTorneo[]) => c.filter((p) => p.ronda === 0 && !p.tercer).flatMap((p) => [p.a, p.b]).filter(Boolean) as string[]

/** Genera o regenera la consolación cuando cambian los perdedores de los primeros partidos. */
export function sincronizarConsolacion(t: Tournament): Tournament {
  const { listo, ids } = perdedoresPrimerPartido(t.partidos)
  const actual = t.consolacion ?? []
  if (!listo) return actual.length ? { ...t, consolacion: [] } : t
  if (actual.length && mismos(idsDeConsolacion(actual), ids)) return t
  const nuevo = generarConsolacion(ids, t.parejas, `${t.id}-c`, !!t.opciones?.tercerPuesto) ?? []
  return { ...t, consolacion: nuevo }
}

export function estadoConsolacion(t: Pick<Tournament, 'partidos' | 'consolacion'>): 'en_curso' | 'finalizado' {
  if (!cuadroTerminado(t.partidos)) return 'en_curso'
  const c = t.consolacion ?? []
  return c.length === 0 || cuadroTerminado(c) ? 'finalizado' : 'en_curso'
}

/** Registra un resultado en el cuadro principal o en el de consolación y mantiene la consolación al día. */
export function aplicarResultadoConsolacion(t: Tournament, partidoId: string, sets: SetScore[]): Tournament {
  let nuevo: Tournament
  if (t.consolacion?.some((p) => p.id === partidoId)) {
    nuevo = { ...t, consolacion: registrarResultadoCuadro(t.consolacion, partidoId, sets) }
  } else {
    nuevo = sincronizarConsolacion({ ...t, partidos: registrarResultadoCuadro(t.partidos, partidoId, sets) })
  }
  return { ...nuevo, estado: estadoConsolacion(nuevo) }
}

export const campeonConsolacion = (t: Pick<Tournament, 'consolacion'>) => (t.consolacion?.length ? campeon(t.consolacion) : null)
