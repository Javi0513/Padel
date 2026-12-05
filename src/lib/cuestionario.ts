import { clampNivel } from './nivel'

export interface OpcionPregunta {
  texto: string
  puntos: number
}

export interface Pregunta {
  id: string
  texto: string
  opciones: OpcionPregunta[]
}

const op = (texto: string, puntos: number): OpcionPregunta => ({ texto, puntos })

export const PREGUNTAS: Pregunta[] = [
  { id: 'anios', texto: '¿Cuántos años llevas jugando al pádel?', opciones: [op('Es mi primera vez o menos de 1 año', 0), op('1–2 años', 1), op('3–5 años', 2), op('6–10 años', 3), op('Más de 10 años', 4)] },
  { id: 'frecuencia', texto: '¿Con qué frecuencia juegas?', opciones: [op('Menos de una vez al mes', 0), op('1–2 veces al mes', 1), op('Una vez por semana', 2), op('2–3 veces por semana', 3), op('4 o más veces por semana', 4)] },
  { id: 'competicion', texto: '¿Compites o tienes licencia federativa?', opciones: [op('No, juego por diversión', 0), op('Ligas o rankings de club', 2), op('Torneos amateur habituales', 3), op('Federado, competición regional o nacional', 4)] },
  { id: 'bandeja', texto: '¿Cómo dominas la bandeja y la víbora?', opciones: [op('Aún no las uso', 0), op('Bandeja básica, con pocos errores', 1), op('Bandeja constante y dirigida', 2), op('Bandeja y víbora con intención', 3), op('Dominio de ambas, con variantes (rulo, x3, x4)', 4)] },
  { id: 'pared', texto: '¿Cómo resuelves la salida de pared?', opciones: [op('Me cuesta mucho', 0), op('La devuelvo a veces', 1), op('La devuelvo casi siempre', 2), op('La uso a mi favor (contrapared, globo)', 3), op('Ataco desde la pared con seguridad', 4)] },
  { id: 'red', texto: '¿Cómo juegas en la red?', opciones: [op('Casi siempre me quedo al fondo', 0), op('Subo, pero con dudas', 1), op('Volea básica y control', 2), op('Volea dirigida y buen posicionamiento', 3), op('Domino la red: volea, remate y definición', 4)] },
  { id: 'torneos', texto: '¿Qué experiencia tienes en torneos?', opciones: [op('Ninguna', 0), op('He jugado 1–3 torneos', 1), op('Varios torneos al año', 2), op('Muchos, y he ganado categorías', 3), op('Circuito regional o nacional', 4)] },
  { id: 'raqueta', texto: '¿Practicas o has practicado otros deportes de raqueta?', opciones: [op('Ninguno', 0), op('Tenis, squash o bádminton de forma ocasional', 1), op('Con nivel intermedio', 2), op('Con nivel alto o competición', 3)] },
]

export type Respuestas = Record<string, number>

export const PUNTOS_MAX = PREGUNTAS.reduce((t, p) => t + Math.max(...p.opciones.map((o) => o.puntos)), 0)

export const cuestionarioCompleto = (r: Partial<Respuestas>) => PREGUNTAS.every((p) => r[p.id] !== undefined)

/**
 * Nivel inicial (1.0–7.0, un decimal) a partir de las respuestas: índice de la opción elegida en cada pregunta.
 * Las preguntas sin responder puntúan 0.
 */
export function nivelDesdeCuestionario(respuestas: Partial<Respuestas>): number {
  const puntos = PREGUNTAS.reduce((t, p) => t + (p.opciones[respuestas[p.id] ?? -1]?.puntos ?? 0), 0)
  const x = Math.pow(puntos / PUNTOS_MAX, 1.15)
  return Math.round(clampNivel(1 + 6 * x) * 10) / 10
}

export const RANGOS = [
  { min: 1, max: 2, nombre: 'Iniciación', desc: 'Estás empezando: aprendes golpes básicos y reglas.' },
  { min: 2, max: 3, nombre: 'Intermedio bajo', desc: 'Mantienes el peloteo y empiezas a usar paredes.' },
  { min: 3, max: 4, nombre: 'Intermedio', desc: 'Juegas con regularidad, con volea y bandeja básicas.' },
  { min: 4, max: 5, nombre: 'Intermedio alto', desc: 'Buena táctica, víbora y remate, pocos errores.' },
  { min: 5, max: 6, nombre: 'Avanzado', desc: 'Juego completo y potente; compites en torneos.' },
  { min: 6, max: 7, nombre: 'Competición', desc: 'Nivel de competición federada o profesional.' },
]

export const rangoDe = (n: number) => RANGOS.find((r) => n >= r.min && n < r.max) ?? RANGOS[RANGOS.length - 1]
