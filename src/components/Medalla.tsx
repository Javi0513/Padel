import { svgMedalla } from '../lib/medallas'
import type { NivelLogro } from '../data/logros'

/** Medalla de un logro (icono SVG propio). `bloqueada` la muestra en gris. */
export function Medalla({ glifo, nivel, bloqueada = false, size = 64, className = '' }: { glifo: string; nivel: NivelLogro; bloqueada?: boolean; size?: number; className?: string }) {
  return (
    <span
      className={`medalla${bloqueada ? ' bloqueada' : ''} ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svgMedalla(glifo, nivel, bloqueada) }}
    />
  )
}
