/**
 * Retos de ejemplo de la cuenta demo (sin servidor): uno recibido, uno enviado pendiente, uno confirmado, uno ganado y uno
 * perdido con revancha disponible. Los partidos y el partido abierto que necesitan se añaden al estado principal una sola vez (por id).
 */
import { nuevoReto, type PlazaReto, type Reto } from '../lib/retos'
import { getState, setState } from './store'
import { DEMO_ID, type Match, type OpenMatch } from './types'

const CLUB = 'Club Pádel Chamartín'
const DIA = 86400000
const hora = (dias: number, h: number, min = 0) => {
  const d = new Date(Date.now() + dias * DIA)
  d.setUTCHours(h, min, 0, 0)
  return d.toISOString()
}
const hace = (dias: number) => new Date(Date.now() - dias * DIA).toISOString()
const plaza = (id: string, lado: 'A' | 'B', estado: PlazaReto['estado'] = 'aceptado'): PlazaReto => ({ id, lado, estado })

/** Ids de los cinco jugadores con los que se montan los retos (amigos de la demo, completados si faltan). */
function elegir(amigos: string[]): string[] {
  const ids = [...amigos]
  const extra = getState().players.filter((p) => p.id !== DEMO_ID && p.id !== 'eliminado' && !ids.includes(p.id))
  while (ids.length < 5 && extra.length) ids.push(extra.shift()!.id)
  return ids
}

export function sembrarRetosDemo(amigos: string[]): Reto[] {
  const a = elegir(amigos)
  if (a.length < 5) return []
  const [p3, p5, p7, p9, p11] = a
  const base = (id: string, retador: string, retado: string, extra: Partial<Reto>): Reto => ({ ...nuevoReto(id, { retador, retado, tipo: 'competitivo' }, hace(1)), ...extra })
  return [
    // Recibido: p5 me reta con p7 (que ya aceptó); falta que yo responda
    base('reto-demo-1', p5, DEMO_ID, {
      plazas: [plaza(p5, 'A'), plaza(p7, 'A'), plaza(DEMO_ID, 'B', 'pendiente')], fecha: hora(3, 18, 30), club: CLUB, mensaje: '¿Jugamos el jueves? Os toca perder.',
      creadoEn: hace(0.4), actualizadoEn: hace(0.4),
    }),
    // Enviado: yo reto a p9 con p3 de compañero, fecha a convenir
    base('reto-demo-2', DEMO_ID, p9, {
      plazas: [plaza(DEMO_ID, 'A'), plaza(p3, 'A'), plaza(p9, 'B', 'pendiente')], fecha: null, club: null, mensaje: 'Revancha de la liga, cuando os venga bien.',
      creadoEn: hace(1.2), actualizadoEn: hace(1.2),
    }),
    // Confirmado: yo + p3 contra p7 + p11, con partido abierto completo
    base('reto-demo-3', DEMO_ID, p7, {
      plazas: [plaza(DEMO_ID, 'A'), plaza(p3, 'A'), plaza(p7, 'B'), plaza(p11, 'B')], fecha: hora(2, 19, 0), club: CLUB, estado: 'confirmado', partidoId: 'oreto3',
      mensaje: 'A las 21:00, pista cubierta.', creadoEn: hace(3), actualizadoEn: hace(1),
    }),
    // Ganado: yo + p3 vencieron a p5 + p9
    base('reto-demo-4', DEMO_ID, p5, {
      plazas: [plaza(DEMO_ID, 'A'), plaza(p3, 'A'), plaza(p5, 'B'), plaza(p9, 'B')], fecha: hace(6), club: CLUB, estado: 'jugado', matchId: 'mreto4', creadoEn: hace(9), actualizadoEn: hace(6),
    }),
    // Perdido: p7 + p11 nos ganaron a mí y a p5; la revancha está disponible
    base('reto-demo-5', p7, DEMO_ID, {
      plazas: [plaza(p7, 'A'), plaza(p11, 'A'), plaza(DEMO_ID, 'B'), plaza(p5, 'B')], fecha: hace(12), club: CLUB, estado: 'jugado', matchId: 'mreto5', creadoEn: hace(15), actualizadoEn: hace(12),
    }),
  ]
}

/** Partidos y partido abierto que cuentan los retos sembrados (se añaden una sola vez, por id). */
export function asegurarPartidosRetosDemo(retos: Reto[]) {
  const s = getState()
  const por = (id: string) => retos.find((r) => r.id === id)
  const nuevos: Match[] = []
  const p4 = por('reto-demo-4')
  const p5 = por('reto-demo-5')
  const mk = (id: string, r: Reto, ganador: 'A' | 'B', sets: [number, number][]): Match => {
    const a = r.plazas.filter((x) => x.lado === 'A').map((x) => x.id) as [string, string]
    const b = r.plazas.filter((x) => x.lado === 'B').map((x) => x.id) as [string, string]
    const cambio: Record<string, number> = {}
    for (const j of ganador === 'A' ? a : b) cambio[j] = 0.07
    for (const j of ganador === 'A' ? b : a) cambio[j] = -0.05
    return { id, fecha: r.fecha ?? hace(6), parejaA: a, parejaB: b, sets, ganador, estado: 'finalizado', tipo: 'competitivo', club: r.club ?? CLUB, confirmacion: 'confirmado', cambioNivel: cambio }
  }
  if (p4 && !s.matches.some((m) => m.id === 'mreto4')) nuevos.push(mk('mreto4', p4, 'A', [[6, 3], [4, 6], [6, 4]]))
  if (p5 && !s.matches.some((m) => m.id === 'mreto5')) nuevos.push(mk('mreto5', p5, 'A', [[6, 2], [6, 4]]))
  const p3 = por('reto-demo-3')
  const abierto: OpenMatch | null = p3 && !s.abiertos.some((o) => o.id === 'oreto3')
    ? { id: 'oreto3', creador: DEMO_ID, fecha: p3.fecha!, club: CLUB, lat: 40.46, lng: -3.68, nivelMin: 1, nivelMax: 7, jugadores: p3.plazas.map((x) => x.id), tipo: 'competitivo', duracionMin: 90, solicitudes: [] }
    : null
  if (nuevos.length || abierto) setState((x) => ({ ...x, matches: [...x.matches, ...nuevos], abiertos: abierto ? [...x.abiertos, abierto] : x.abiertos }))
}
