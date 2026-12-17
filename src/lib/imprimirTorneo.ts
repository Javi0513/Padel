import type { PartidoSocial, PartidoTorneo, SetScore, Tournament } from '../data/types'
import { categoriasDe, tieneCategorias, vistaCategoria } from './categorias'
import { calcularClasificacion } from './clasificacion'
import { claveSocial, programarTorneo, type Programacion } from './horarios'
import { NOMBRE_FORMATO, clasificacionSocial, esFormatoSocial } from './formatosSociales'
import { campeon, nombreRonda } from './torneo'
import { campeonAbierto, esFormatoGrupos, nombreGrupo, tablasAbierto } from './torneoAbierto'

/**
 * Datos de la vista imprimible de un torneo («Imprimir cuadro y horarios»). Función pura: no toca el store ni el navegador;
 * los nombres y la fecha llegan ya formateados. La pantalla solo pinta lo que devuelve esto.
 */

export interface PartidoImp {
  id: string
  /** Nombre de la categoría ('' si el torneo no tiene categorías) */
  categoria: string
  /** «Cuartos», «Jornada 2», «Ronda 3»… */
  ronda: string
  a: string
  b: string
  /** Resultado ya jugado («6-4  6-3», «21-15»); '' si queda por jugar */
  resultado: string
  jugado: boolean
  /** Falta saber uno o los dos equipos (se sabrán al acabar la ronda anterior) */
  porDeterminar: boolean
  pista?: number
  hora?: string
  turno?: number
  /** Cómo se anota a mano el resultado: sets (cuadros, liguilla, grupos) o puntos (americano, mexicano, rey) */
  anota: 'sets' | 'puntos'
}

export interface RondaImp { titulo: string; partidos: PartidoImp[]; descansan?: string }
/** `cuadro` = eliminatoria (rondas en columnas); `lista` = jornadas, grupos o rondas sociales */
export interface BloqueImp { titulo: string; tipo: 'cuadro' | 'lista'; rondas: RondaImp[] }
export interface TablaImp { titulo: string; columnas: string[]; filas: string[][] }

export interface CategoriaImp {
  nombre: string
  formato: string
  estado: 'inscripcion' | 'en_curso' | 'finalizado'
  /** Parejas inscritas (o jugadores, en americano y mexicano) */
  inscritos: string[]
  bloques: BloqueImp[]
  tablas: TablaImp[]
  campeon?: string
}

export interface TurnoImp { titulo: string; partidos: PartidoImp[] }

export interface TorneoImp {
  nombre: string
  club: string
  fecha: string
  /** «Eliminatoria», o «3 categorías» si hay varias */
  formato: string
  categorias: CategoriaImp[]
  /** Calendario por turno y pista (o por ronda si el torneo no tiene pistas y horas) */
  calendario: TurnoImp[]
  /** `true` si los turnos salen de las pistas del torneo; `false` si se agrupan por ronda */
  conHorario: boolean
  jugados: number
  pendientes: number
}

export interface OpcionesImprimir {
  /** Nombre legible de un jugador */
  nombreJugador: (id: string) => string
  /** Fecha del torneo ya formateada */
  fecha: string
}

const PENDIENTE = 'Por determinar'
const textoSets = (sets: SetScore[]) => sets.map(([a, b]) => `${a}-${b}`).join('  ')

export function datosImprimibles(t: Tournament, o: OpcionesImprimir): TorneoImp {
  const programa = programarTorneo(t)
  const multi = tieneCategorias(t)
  const todos: PartidoImp[] = []
  const categorias = categoriasDe(t).map((c) => {
    const v = vistaCategoria(t, c.id)
    const nombreCat = multi ? c.nombre : ''
    const nombreP = (id: string | null): string => {
      if (!id) return PENDIENTE
      const p = v.parejas.find((x) => x.id === id)
      return p ? p.jugadores.map(o.nombreJugador).join(' / ') : o.nombreJugador(id)
    }
    const prog = (clave: string): Pick<PartidoImp, 'pista' | 'hora' | 'turno'> => {
      const g: Programacion | undefined = programa.get(clave)
      return g ? { pista: g.pista, turno: g.turno, ...(g.hora ? { hora: g.hora } : {}) } : {}
    }
    const nuevo = (p: PartidoTorneo, ronda: string): PartidoImp => {
      const jugado = !!p.ganador && p.sets.length > 0
      const imp: PartidoImp = {
        id: p.id, categoria: nombreCat, ronda, a: nombreP(p.a), b: nombreP(p.b),
        resultado: jugado ? textoSets(p.sets) : '', jugado, porDeterminar: !p.a || !p.b, anota: 'sets', ...prog(p.id),
      }
      todos.push(imp)
      return imp
    }
    /** Rondas de un cuadro de eliminatoria (sin byes), con el partido por el tercer puesto al final. */
    const rondasCuadro = (ps: PartidoTorneo[]): RondaImp[] => {
      const reales = ps.filter((p) => !p.bye)
      const normales = ps.filter((p) => !p.tercer)
      const total = normales.length ? Math.max(...normales.map((p) => p.ronda)) + 1 : 0
      const rondas = [...new Set(normales.map((p) => p.ronda))].sort((x, y) => x - y)
      const res: RondaImp[] = rondas
        .map((r) => ({ titulo: nombreRonda(r, total), partidos: reales.filter((p) => !p.tercer && p.ronda === r).sort((x, y) => x.posicion - y.posicion).map((p) => nuevo(p, nombreRonda(r, total))) }))
        .filter((r) => r.partidos.length)
      const tercer = reales.filter((p) => p.tercer)
      if (tercer.length) res.push({ titulo: 'Tercer y cuarto puesto', partidos: tercer.map((p) => nuevo(p, 'Tercer y cuarto puesto')) })
      return res
    }

    const bloques: BloqueImp[] = []
    const tablas: TablaImp[] = []
    let inscritos: string[] = []
    let campeonNombre: string | undefined

    if (esFormatoSocial(v.formato)) {
      const individual = v.formato !== 'rey'
      inscritos = individual
        ? [...v.sueltos, ...v.parejas.flatMap((p) => p.jugadores)].map(o.nombreJugador)
        : v.parejas.map((p) => nombreP(p.id))
      const nombreSocial = (id: string) => (individual ? o.nombreJugador(id) : nombreP(id))
      const nombres = (ids: string[]) => ids.map(nombreSocial).join(' / ')
      const rondas = v.rondasSociales ?? []
      bloques.push({
        titulo: 'Rondas', tipo: 'lista',
        rondas: rondas.map((r) => ({
          titulo: `Ronda ${r.numero}`,
          ...(r.descansan.length ? { descansan: nombres(r.descansan) } : {}),
          partidos: r.partidos.map((p: PartidoSocial) => {
            const jugado = p.pa !== null && p.pb !== null
            const imp: PartidoImp = {
              id: claveSocial(v.id, r.numero, p.pista), categoria: nombreCat, ronda: `Ronda ${r.numero}`, a: nombres(p.a), b: nombres(p.b),
              resultado: jugado ? `${p.pa}-${p.pb}` : '', jugado, porDeterminar: false, anota: 'puntos', ...prog(claveSocial(v.id, r.numero, p.pista)),
            }
            if (imp.pista === undefined) imp.pista = p.pista
            if (imp.turno === undefined) imp.turno = r.numero - 1
            todos.push(imp)
            return imp
          }),
        })),
      })
      const filas = clasificacionSocial(v.formato, v.participantesSociales ?? [], rondas)
      if (filas.length) {
        tablas.push({
          titulo: 'Clasificación', columnas: ['#', individual ? 'Jugador' : 'Pareja', 'Pts', 'PJ', 'Dif'],
          filas: filas.map((f) => [String(f.posicion), nombreSocial(f.id), String(f.puntos), String(f.pj), f.diferencia > 0 ? `+${f.diferencia}` : String(f.diferencia)]),
        })
        if (v.estado === 'finalizado') campeonNombre = nombreSocial(filas[0].id)
      }
    } else {
      inscritos = [...v.parejas.map((p) => nombreP(p.id)), ...v.sueltos.map(o.nombreJugador)]
      if (v.estado !== 'inscripcion') {
        if (v.formato === 'liguilla') {
          const jornadas = [...new Set(v.partidos.map((p) => p.ronda))].sort((x, y) => x - y)
          bloques.push({ titulo: 'Jornadas', tipo: 'lista', rondas: jornadas.map((j) => ({ titulo: `Jornada ${j + 1}`, partidos: v.partidos.filter((p) => p.ronda === j && !p.bye).map((p) => nuevo(p, `Jornada ${j + 1}`)) })) })
          const filas = calcularClasificacion(v.parejas.map((p) => p.id), v.partidos.filter((p) => p.a && p.b).map((p) => ({ a: p.a!, b: p.b!, sets: p.sets, ganador: p.ganador })))
          tablas.push({ titulo: 'Clasificación', columnas: ['#', 'Pareja', 'PJ', 'PG', 'Sets', 'Pts'], filas: filas.map((f) => [String(f.posicion), nombreP(f.id), String(f.pj), String(f.pg), `${f.setsF}-${f.setsC}`, String(f.puntos)]) })
        } else if (esFormatoGrupos(v.formato)) {
          const tab = tablasAbierto(v)
          const rondasGrupos: RondaImp[] = tab.map((_, gi) => {
            const ps = v.partidos.filter((p) => (p.grupo ?? 0) === gi && !p.bye).sort((x, y) => x.ronda - y.ronda || x.posicion - y.posicion)
            return { titulo: nombreGrupo(gi), partidos: ps.map((p) => nuevo(p, nombreGrupo(gi))) }
          })
          bloques.push({ titulo: 'Fase de grupos', tipo: 'lista', rondas: rondasGrupos })
          tab.forEach((filas, gi) => tablas.push({
            titulo: `Clasificación · ${nombreGrupo(gi)}`, columnas: ['#', 'Pareja', 'PJ', 'PG', 'Sets', 'Juegos'],
            filas: filas.map((f) => [String(f.posicion), nombreP(f.id), String(f.pj), String(f.pg), `${f.setsF}-${f.setsC}`, `${f.juegosF}-${f.juegosC}`]),
          }))
          if (v.cuadroFinal?.length) bloques.push({ titulo: 'Cuadro final', tipo: 'cuadro', rondas: rondasCuadro(v.cuadroFinal) })
        } else {
          bloques.push({ titulo: v.formato === 'consolacion' ? 'Cuadro principal' : 'Cuadro', tipo: 'cuadro', rondas: rondasCuadro(v.partidos) })
          if (v.formato === 'consolacion' && v.consolacion?.length) bloques.push({ titulo: 'Consolación', tipo: 'cuadro', rondas: rondasCuadro(v.consolacion) })
        }
        const ganador = v.formato === 'eliminatoria' || v.formato === 'consolacion' ? campeon(v.partidos) : esFormatoGrupos(v.formato) ? campeonAbierto(v) : null
        if (ganador) campeonNombre = nombreP(ganador)
        if (v.formato === 'liguilla' && v.estado === 'finalizado' && tablas[0]?.filas[0]) campeonNombre = tablas[0].filas[0][1]
      }
    }
    return { nombre: nombreCat, formato: NOMBRE_FORMATO[v.formato], estado: v.estado, inscritos, bloques, tablas, ...(campeonNombre ? { campeon: campeonNombre } : {}) } satisfies CategoriaImp
  })

  const conHorario = todos.some((p) => p.turno !== undefined) && programa.size > 0
  const calendario = construirCalendario(todos, conHorario)
  return {
    nombre: t.nombre,
    club: t.club,
    fecha: o.fecha,
    formato: multi && categorias.length > 1 ? `${categorias.length} categorías` : NOMBRE_FORMATO[t.formato],
    categorias,
    calendario,
    conHorario,
    jugados: todos.filter((p) => p.jugado).length,
    pendientes: todos.filter((p) => !p.jugado).length,
  }
}

/** Calendario: por turno (con hora y pista) si el torneo tiene pistas; si no, un grupo por categoría y ronda. */
function construirCalendario(todos: PartidoImp[], conHorario: boolean): TurnoImp[] {
  if (conHorario) {
    const turnos = [...new Set(todos.map((p) => p.turno ?? -1))].sort((a, b) => a - b)
    return turnos.map((n) => {
      const ps = todos.filter((p) => (p.turno ?? -1) === n).sort((a, b) => (a.pista ?? 99) - (b.pista ?? 99))
      const hora = ps.find((p) => p.hora)?.hora
      return { titulo: n < 0 ? 'Sin turno asignado' : `Turno ${n + 1}${hora ? ` · ${hora}` : ''}`, partidos: ps }
    })
  }
  const claves: string[] = []
  const grupos = new Map<string, PartidoImp[]>()
  for (const p of todos) {
    const k = [p.categoria, p.ronda].filter(Boolean).join(' · ') || 'Partidos'
    if (!grupos.has(k)) { grupos.set(k, []); claves.push(k) }
    grupos.get(k)!.push(p)
  }
  return claves.map((k) => ({ titulo: k, partidos: grupos.get(k)! }))
}
