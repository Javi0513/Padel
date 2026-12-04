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

function propagar(partidos: PartidoTorneo[]): PartidoTorneo[] {
  const res = partidos.map((p) => ({ ...p }))
  const rondas = Math.max(...res.map((p) => p.ronda)) + 1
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
  return res
}

/** Genera el cuadro de eliminatoria con cabezas de serie por nivel y byes para los mejores. */
export function generarEliminatoria(parejas: Pareja[], prefijoId = 'p'): PartidoTorneo[] {
  if (parejas.length < 2) return []
  const semillas = [...parejas].sort((x, y) => y.nivel - x.nivel || x.id.localeCompare(y.id))
  const size = potenciaDos(parejas.length)
  const orden = ordenSemillas(size)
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
    const sa = semillas[orden[2 * i] - 1]
    const sb = semillas[orden[2 * i + 1] - 1]
    p.a = sa?.id ?? null
    p.b = sb?.id ?? null
    if (!p.a || !p.b) {
      p.bye = true
      p.ganador = p.a ? 'A' : 'B'
    }
  }
  return propagar(partidos)
}

/** Registra un resultado y hace avanzar al ganador en el cuadro. */
export function registrarResultadoCuadro(partidos: PartidoTorneo[], id: string, sets: SetScore[]): PartidoTorneo[] {
  const ganador = ganadorDeSets(sets)
  const nuevos = partidos.map((p) => (p.id === id && p.a && p.b ? { ...p, sets, ganador } : p))
  return propagar(nuevos)
}

/** Campeón (id de pareja) de una eliminatoria terminada. */
export function campeon(partidos: PartidoTorneo[]): string | null {
  if (partidos.length === 0) return null
  const final = partidos.reduce((m, p) => (p.ronda > m.ronda ? p : m))
  return final.ganador === 'A' ? final.a : final.ganador === 'B' ? final.b : null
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
