import { decidirNovedadesArranque } from './lib/novedades'

/**
 * Se importa PRIMERO en main.tsx: ES evalúa los módulos en orden, así que esto se calcula antes de que
 * el store local cree sus datos (si no, todo usuario nuevo parecería antiguo).
 */
export const decisionNovedades = decidirNovedadesArranque()
