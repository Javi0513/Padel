import { jugadorEsPro, useVersionPlan } from '../data/planEstado'

/** Insignia «PRO» junto al nombre. `pro` puede forzarse; si no, se consulta por id del jugador. */
export function InsigniaPro({ id, pro }: { id?: string; pro?: boolean }) {
  useVersionPlan()
  const es = pro ?? (id ? jugadorEsPro(id) : false)
  if (!es) return null
  return <span className="insignia-pro" aria-label="Plan Pro" title="Plan Pro">PRO</span>
}
