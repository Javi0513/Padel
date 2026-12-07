import type { Lado, PartidoTorneo, SetScore, Pareja } from '../data/types'

/** Orden de siembra estándar para un cuadro de tamaño potencia de 2 (1 vs último, etc.). */
export function ordenSemillas(size: number): number[] {
  let orden = [1, 2]
  while (orden.length < size) {
    const total = orden.length * 2 + 1
    orden = orden.flatMap((s) => [s, total - s])
  }
  return orden
}

export function potenciaDos(n: number): number {
  let p = 1
  while (p < n) p *= 2
  return p
}

export function numRondas(parejas: number): number {
  return Math.log2(potenciaDos(Math.max(2, parejas)))
}

export function nombreRonda(ronda: number, total: number): string {
  const resto = total - ronda
  if (resto === 1) return 'Final'
  if (resto === 2) return 'Semifinales'
  if (resto === 3) return 'Cuartos'
  if (resto === 4) return 'Octavos'
  return `Ronda ${ronda + 1}`
}

/** Ganador de un partido a partir de sets (más sets; si empatan, más juegos). */
export function ganadorDeSets(sets: SetScore[]): Lado | null {
  let a = 0
  let b = 0
  let ja = 0
  let jb = 0
  for (const [x, y] of sets) {
    if (x > y) a++
    else if (y > x) b++
    ja += x
    jb += y
  }
  if (a !== b) return a > b ? 'A' : 'B'
  if (ja !== jb) return ja > jb ? 'A' : 'B'
  return null
}

export function propagar(partidos: PartidoTorneo[]): PartidoTorneo[] {
  const res = partidos.map((p) => ({ ...p }))
  const rondas = Math.max(...res.filter((p) => !p.tercer).map((p) => p.ronda)) + 1
  for (let r = 0; r < rondas - 1; r++) {
    for (const p of res.filter((x) => x.ronda === r)) {
      const sig = res.find((x) => x.ronda === r + 1 && x.posicion === Math.floor(p.posicion / 2))
      if (!sig) continue
      const id = p.ganador === 'A' ? p.a : p.ganador === 'B' ? p.b : null
      const lado = p.posicion % 2 === 0 ? 'a' : 'b'
      if (sig[lado] !== id) {
        sig[lado] = id
        if (sig.ganador) {
          // el resultado previo ya no es válido si cambia un participante
          sig.sets = []
          sig.ganador = null
        }
      }
    }
  }
  // Tercer y cuarto puesto: juegan los perdedores de las semifinales
  const tercer = res.find((p) => p.tercer)
  if (tercer && rondas >= 2) {
    const semis = res.filter((p) => !p.tercer && p.ronda === rondas - 2).sort((x, y) => x.posicion - y.posicion)
    const perdedor = (p?: PartidoTorneo) => (p?.ganador === 'A' ? p.b : p?.ganador === 'B' ? p.a : null)
    const [a, b] = [perdedor(semis[0]), perdedor(semis[1])]
    if (tercer.a !== a || tercer.b !== b) {
      tercer.a = a
      tercer.b = b
      tercer.sets = []
      tercer.ganador = null
    }
  }
  return res
}

/**
 * Construye un cuadro de eliminatoria a partir de las plazas de la primera ronda (potencia de 2):
 * las plazas 2i y 2i+1 forman el partido i; una plaza `null` es un bye para su rival.
 */
export function construirCuadro(plazas: (string | null)[], prefijoId = 'p', tercerPuesto = false): PartidoTorneo[] {
  const size = plazas.length
  const rondas = Math.log2(size)
  const partidos: PartidoTorneo[] = []
  for (let r = 0; r < rondas; r++) {
    const n = size / 2 ** (r + 1)
    for (let i = 0; i < n; i++) {
      partidos.push({ id: `${prefijoId}-${r}-${i}`, ronda: r, posicion: i, a: null, b: null, sets: [], ganador: null })
    }
  }
  for (let i = 0; i < size / 2; i++) {
    const p = partidos.find((x) => x.ronda === 0 && x.posicion === i) as PartidoTorneo
    p.a = plazas[2 * i]
    p.b = plazas[2 * i + 1]
    if (!p.a || !p.b) {
      p.bye = true
      p.ganador = p.a ? 'A' : 'B'
    }
  }
  // Con 4 plazas y una semifinal con bye no hay perdedor que juegue el tercer puesto
  const semiConBye = size === 4 && partidos.some((p) => p.ronda === 0 && p.bye)
  if (tercerPuesto && size >= 4 && !semiConBye) {
    partidos.push({ id: `${prefijoId}-3p`, ronda: rondas - 1, posicion: 1, a: null, b: null, sets: [], ganador: null, tercer: true })
  }
  return propagar(partidos)
}

/** Cuadro por siembra estándar: `ids` ordenados de mejor a peor semilla; los mejores reciben bye si no es potencia de 2. */
export function generarCuadroPorSemillas(ids: string[], prefijoId = 'p', tercerPuesto = false): PartidoTorneo[] {
  if (ids.length < 2) return []
  const orden = ordenSemillas(potenciaDos(ids.length))
  return construirCuadro(orden.map((s) => ids[s - 1] ?? null), prefijoId, tercerPuesto)
}

/** Genera el cuadro de eliminatoria con cabezas de serie por nivel y byes para los mejores. */
export function generarEliminatoria(parejas: Pareja[], prefijoId = 'p', tercerPuesto = false): PartidoTorneo[] {
  const semillas = [...parejas].sort((x, y) => y.nivel - x.nivel || x.id.localeCompare(y.id))
  return generarCuadroPorSemillas(semillas.map((p) => p.id), prefijoId, tercerPuesto)
}

/** Registra un resultado y hace avanzar al ganador en el cuadro. */
export function registrarResultadoCuadro(partidos: PartidoTorneo[], id: string, sets: SetScore[]): PartidoTorneo[] {
  const ganador = ganadorDeSets(sets)
  const nuevos = partidos.map((p) => (p.id === id && p.a && p.b ? { ...p, sets, ganador } : p))
  return propagar(nuevos)
}

/** Campeón (id de pareja) de una eliminatoria terminada. */
export function campeon(partidos: PartidoTorneo[]): string | null {
  const reales = partidos.filter((p) => !p.tercer)
  if (reales.length === 0) return null
  const final = reales.reduce((m, p) => (p.ronda > m.ronda ? p : m))
  return final.ganador === 'A' ? final.a : final.ganador === 'B' ? final.b : null
}

/** Tercer puesto (id de pareja) si el cuadro lo tiene y ya se jugó. */
export function tercerPuesto(partidos: PartidoTorneo[]): string | null {
  const p = partidos.find((x) => x.tercer)
  return p?.ganador === 'A' ? p.a : p?.ganador === 'B' ? p.b : null
}

/** Un cuadro está terminado cuando hay campeón y, si lo hay, se ha jugado el tercer puesto. */
export function cuadroTerminado(partidos: PartidoTorneo[]): boolean {
  if (!campeon(partidos)) return false
  const t = partidos.find((x) => x.tercer)
  return !t || !!t.ganador
}

export interface JornadaRR {
  jornada: number
  partidos: [string, string][]
}

/** Calendario round-robin (método del círculo). Con número impar, uno descansa cada jornada. */
export function generarCalendarioLiguilla(ids: string[]): JornadaRR[] {
  const lista: (string | null)[] = [...ids]
  if (lista.length % 2 === 1) lista.push(null)
  const n = lista.length
  const jornadas: JornadaRR[] = []
  for (let r = 0; r < n - 1; r++) {
    const partidos: [string, string][] = []
    for (let i = 0; i < n / 2; i++) {
      const a = lista[i]
      const b = lista[n - 1 - i]
      if (a && b) partidos.push(r % 2 === 0 ? [a, b] : [b, a])
    }
    jornadas.push({ jornada: r + 1, partidos })
    // rota todos menos el primero
    lista.splice(1, 0, lista.pop() as string | null)
  }
  return jornadas
}

export function generarPartidosLiguilla(parejas: Pareja[], prefijoId = 'l'): PartidoTorneo[] {
  return generarCalendarioLiguilla(parejas.map((p) => p.id)).flatMap((j) =>
    j.partidos.map(([a, b], i) => ({
      id: `${prefijoId}-${j.jornada - 1}-${i}`,
      ronda: j.jornada - 1,
      posicion: i,
      a,
      b,
      sets: [] as SetScore[],
      ganador: null as Lado | null,
    })),
  )
}
