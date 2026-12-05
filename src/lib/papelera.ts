import type { AppState, ElementoPapelera, Match, OpenMatch, Tournament, TipoPapelera } from '../data/types'

export const TTL_PAPELERA_MS = 24 * 3600 * 1000

type Parte = Pick<AppState, 'matches' | 'abiertos' | 'torneos' | 'papelera'>

const idElemento = (tipo: TipoPapelera, id: string) => `${tipo}:${id}`

/** Saca un elemento de su lista y lo pone en la papelera. Si no existe, devuelve el estado igual. */
export function moverAPapelera<S extends Parte>(s: S, tipo: TipoPapelera, id: string, por: string, ahora = Date.now()): S {
  const eliminadoEn = new Date(ahora).toISOString()
  const base = { id: idElemento(tipo, id), eliminadoEn, por }
  const sinDuplicar = s.papelera.filter((e) => e.id !== base.id)
  if (tipo === 'partido') {
    const dato = s.matches.find((m) => m.id === id)
    if (!dato) return s
    return { ...s, matches: s.matches.filter((m) => m.id !== id), papelera: [...sinDuplicar, { ...base, tipo, dato }] }
  }
  if (tipo === 'abierto') {
    const dato = s.abiertos.find((o) => o.id === id)
    if (!dato) return s
    return { ...s, abiertos: s.abiertos.filter((o) => o.id !== id), papelera: [...sinDuplicar, { ...base, tipo, dato }] }
  }
  const dato = s.torneos.find((t) => t.id === id)
  if (!dato) return s
  return { ...s, torneos: s.torneos.filter((t) => t.id !== id), papelera: [...sinDuplicar, { ...base, tipo, dato }] }
}

/** Devuelve un elemento de la papelera a su lista (id del elemento de papelera, p. ej. `partido:m1`). */
export function restaurar<S extends Parte>(s: S, idPapelera: string): S {
  const e = s.papelera.find((x) => x.id === idPapelera)
  if (!e) return s
  const papelera = s.papelera.filter((x) => x.id !== idPapelera)
  switch (e.tipo) {
    case 'partido':
      return { ...s, papelera, matches: s.matches.some((m) => m.id === e.dato.id) ? s.matches : [...s.matches, e.dato as Match] }
    case 'abierto':
      return { ...s, papelera, abiertos: s.abiertos.some((o) => o.id === e.dato.id) ? s.abiertos : [e.dato as OpenMatch, ...s.abiertos] }
    case 'torneo':
      return { ...s, papelera, torneos: s.torneos.some((t) => t.id === e.dato.id) ? s.torneos : [e.dato as Tournament, ...s.torneos] }
  }
}

/** Elimina definitivamente lo que lleva en la papelera más de `ttl` ms. */
export function purgar<S extends Pick<AppState, 'papelera'>>(s: S, ahora = Date.now(), ttl = TTL_PAPELERA_MS): S {
  const papelera = s.papelera.filter((e) => ahora - Date.parse(e.eliminadoEn) < ttl)
  return papelera.length === s.papelera.length ? s : { ...s, papelera }
}

/** Milisegundos que le quedan a un elemento antes de purgarse (≥ 0). */
export const msRestantes = (e: ElementoPapelera, ahora = Date.now(), ttl = TTL_PAPELERA_MS) =>
  Math.max(0, ttl - (ahora - Date.parse(e.eliminadoEn)))

export function tituloElemento(e: ElementoPapelera): string {
  if (e.tipo === 'torneo') return e.dato.nombre
  if (e.tipo === 'abierto') return `Partido abierto en ${e.dato.club}`
  return 'Partido'
}
