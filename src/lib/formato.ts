import { idActual } from '../data/authStore'
import type { Player, SetScore } from '../data/types'

const f = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', opts)
const fFechaCorta = f({ weekday: 'short', day: 'numeric', month: 'short' })
const fFechaLarga = f({ weekday: 'long', day: 'numeric', month: 'long' })
const fHora = f({ hour: '2-digit', minute: '2-digit' })
const fMes = f({ month: 'short' })
const fDiaMes = f({ day: 'numeric', month: 'short' })

export const fechaCorta = (iso: string) => fFechaCorta.format(new Date(iso))
export const fechaLarga = (iso: string) => fFechaLarga.format(new Date(iso))
export const hora = (iso: string) => fHora.format(new Date(iso))
export const fechaHora = (iso: string) => `${fechaCorta(iso)} · ${hora(iso)}`
export const mesCorto = (iso: string) => fMes.format(new Date(iso))
export const diaMes = (iso: string) => fDiaMes.format(new Date(iso))

export const km = (d: number) => (d < 10 ? `${d.toFixed(1)} km` : `${Math.round(d)} km`)
export const pct = (x: number) => `${Math.round(x * 100)} %`
export const textoSets = (sets: SetScore[]) => sets.map(([a, b]) => `${a}-${b}`).join('  ')

export const nombreCorto = (p?: Player) => (p ? (p.id === idActual() ? 'Tú' : p.nombre.split(' ')[0] + ' ' + (p.nombre.split(' ')[1]?.[0] ?? '') + '.') : '—')

export function nombrePareja(ids: readonly string[], players: Player[]) {
  return ids.map((id) => nombreCorto(players.find((p) => p.id === id))).join(' / ')
}

/** Valor para <input type="date"> y <input type="time"> en hora local. */
export const aInputFecha = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const aInputHora = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
export const desdeInputs = (fecha: string, h: string) => new Date(`${fecha}T${h}:00`).toISOString()

/** «Hugo M.»: nombre y inicial del primer apellido (sin «Tú»). */
export const nombreAbreviado = (p?: Player) => {
  if (!p) return '—'
  const [n, a] = p.nombre.split(' ')
  return a ? `${n} ${a[0]}.` : n
}

/** «22,50 €» */
export const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`
