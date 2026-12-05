/** Avisos (toasts) emitidos fuera de React, p. ej. desde la capa de sincronización. */
type Oyente = (msg: string) => void
const oyentes = new Set<Oyente>()

export function avisar(msg: string) {
  oyentes.forEach((o) => o(msg))
}

export function suscribirAvisos(o: Oyente) {
  oyentes.add(o)
  return () => { oyentes.delete(o) }
}
