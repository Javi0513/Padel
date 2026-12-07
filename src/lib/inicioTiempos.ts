/** Línea de tiempo de la animación de inicio (segundos). Compartida por la animación y el sonido para que vayan sincronizados. */
export const T = {
  lineaPista: 0.0,
  bolaEntra: 0.1,
  palaEmpieza: 0.4,
  impacto: 0.62,
  destelloFin: 0.7, // ~80 ms de destello
  sacudidaFin: 0.9,
  logo: 0.72,
  eslogan: 1.1,
  firma: 1.26,
  fundido: 1.78,
  fin: 2.08,
  /** Versión reducida (prefers-reduced-motion) */
  redLogo: 0.1,
  redLogoFin: 0.7,
  redEslogan: 0.8,
  redFundido: 1.3,
  redFin: 1.6,
} as const
