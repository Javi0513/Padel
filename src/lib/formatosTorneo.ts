import type { FormatoTorneo, Tournament } from '../data/types'
import { formatoNivel } from './nivel'

export interface InfoFormato {
  id: FormatoTorneo
  nombre: string
  /** Una línea de explicación para el selector de creación */
  descripcion: string
}

export const GRUPOS_FORMATO: { titulo: string; formatos: InfoFormato[] }[] = [
  {
    titulo: 'Por parejas fijas',
    formatos: [
      { id: 'eliminatoria', nombre: 'Eliminatoria', descripcion: 'Cuadro directo: el que pierde queda fuera. Cabezas de serie por nivel y byes si no es potencia de 2.' },
      { id: 'liguilla', nombre: 'Liguilla (todos contra todos)', descripcion: 'Cada pareja juega contra todas las demás; gana la mejor clasificación.' },
      { id: 'grupos', nombre: 'Grupos + cuadro final', descripcion: 'Liguilla por grupos y cuadro final con los mejores. Pensado para categorías por nivel.' },
      { id: 'abierto', nombre: 'Abierto', descripcion: 'Sin categorías: parejas equilibradas (fuerte con flojo), todos contra todos y cuadro final.' },
      { id: 'consolacion', nombre: 'Eliminatoria con consolación', descripcion: 'Dos cuadros: quien pierde su primer partido pasa al cuadro de consolación y sigue jugando.' },
      { id: 'rey', nombre: 'Rey de la pista', descripcion: 'Parejas fijas por pistas: las ganadoras suben y las perdedoras bajan.' },
    ],
  },
  {
    titulo: 'Sociales (rotativos)',
    formatos: [
      { id: 'americano', nombre: 'Americano', descripcion: 'Cada jugador cambia de compañero en cada ronda y suma los puntos que anota.' },
      { id: 'mexicano', nombre: 'Mexicano', descripcion: 'Las parejas de cada ronda se forman según la clasificación: 1º+4º contra 2º+3º.' },
    ],
  },
]

export const INFO_FORMATO = Object.fromEntries(GRUPOS_FORMATO.flatMap((g) => g.formatos).map((f) => [f.id, f])) as Record<FormatoTorneo, InfoFormato>

/** Formatos de parejas fijas que se resuelven con un cuadro de eliminatoria (admiten tercer y cuarto puesto). */
export const tieneCuadro = (f: FormatoTorneo) => f === 'eliminatoria' || f === 'consolacion' || f === 'abierto' || f === 'grupos'
/** Formatos de parejas fijas cuyos partidos se juegan por sets (admiten reglas de partido). */
export const jueganPorSets = (f: FormatoTorneo) => f !== 'americano' && f !== 'mexicano' && f !== 'rey'
/** Formatos de parejas fijas (no sociales rotativos) */
export const esParejasFijas = (f: FormatoTorneo) => f !== 'americano' && f !== 'mexicano'

/** «Nivel 2–6», «Nivel libre» o «Sin categorías por nivel» según el torneo. */
export function textoNivel(t: Pick<Tournament, 'formato' | 'nivelMin' | 'nivelMax'>): string {
  if (t.formato === 'abierto') return 'Sin categorías por nivel'
  if (t.nivelMin <= 1 && t.nivelMax >= 7) return 'Nivel libre'
  return `Nivel ${formatoNivel(t.nivelMin)}–${formatoNivel(t.nivelMax)}`
}

export const NOMBRE_SEXO: Record<NonNullable<NonNullable<Tournament['opciones']>['sexo']>, string> = {
  libre: 'Sin especificar',
  masculino: 'Masculino',
  femenino: 'Femenino',
  mixto: 'Mixto',
}

/** Torneo con límite de nivel para elegir compañero (los libres y el Abierto no filtran). */
export const tieneRangoNivel = (t: Pick<Tournament, 'formato' | 'nivelMin' | 'nivelMax'>) => t.formato !== 'abierto' && !(t.nivelMin <= 1 && t.nivelMax >= 7)

/** Semilla de cada pareja (1 = la de más nivel medio), igual que la siembra de la eliminatoria. */
export function semillasPorNivel(parejas: { id: string; nivel: number }[]): Record<string, number> {
  const orden = [...parejas].sort((x, y) => y.nivel - x.nivel || x.id.localeCompare(y.id))
  return Object.fromEntries(orden.map((p, i) => [p.id, i + 1]))
}
