import { formatoNivel } from '../lib/nivel'

export function NivelBadge({ nivel, grande }: { nivel: number; grande?: boolean }) {
  const tono = nivel < 3 ? 'n1' : nivel < 5 ? 'n2' : 'n3'
  return (
    <span className={`nivel ${tono}${grande ? ' grande' : ''}`} title={`Nivel ${formatoNivel(nivel)}`} aria-label={`Nivel ${formatoNivel(nivel)}`}>
      {formatoNivel(nivel)}
    </span>
  )
}
