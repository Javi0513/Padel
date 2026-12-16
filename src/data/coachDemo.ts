/**
 * Datos de ejemplo de Coach para el modo demo (sin servidor). Todo es ficticio y usa los jugadores del seed:
 *  - «Mi coach» (alumno): la cuenta demo es alumna de p9, con clases, ejercicios, notas, un grupo con chat y una jugada comentada.
 *  - «Coach de ejemplo» (coach): la cuenta demo, con 8 alumnos (p1–p8), 2 grupos, clases de esta semana, ejercicios, notas y una jugada.
 */
import { inicioSemana, type ClaseCoach, type EjercicioCoach, type GrupoClase, type JugadaCompartida, type NotaCoach, type PerfilCoach, type RelacionAlumno } from '../lib/coach'

export interface DatosCoach {
  perfiles: Record<string, PerfilCoach>
  relaciones: RelacionAlumno[]
  grupos: GrupoClase[]
  clases: ClaseCoach[]
  notas: NotaCoach[]
  ejercicios: EjercicioCoach[]
  jugadas: JugadaCompartida[]
}

export const COACH_EXTERNO_DEMO = 'p9'
export const GRUPO_EXTERNO_DEMO = 'gc-demo-ext'
export const GRUPO_DEMO_1 = 'gc-demo-1'
export const GRUPO_DEMO_2 = 'gc-demo-2'

const DIA = 86400000
/** Día de esta semana (0 = lunes) a una hora local, en ISO. `semanas` desplaza la semana. */
const semana = (dia: number, h: number, m: number, semanas = 0, ahora = Date.now()): string => {
  const d = inicioSemana(ahora)
  d.setDate(d.getDate() + dia + 7 * semanas)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}
/** Relativo a ahora: `dias` días y una hora local. */
const enDias = (dias: number, h: number, m: number, ahora = Date.now()): string => {
  const d = new Date(ahora + dias * DIA)
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}
const hace = (dias: number, ahora = Date.now()) => new Date(ahora - dias * DIA).toISOString()

/** Coach externo (p9) del que la cuenta demo es alumna. */
export function sembrarCoachDemo(d: DatosCoach, yo = 'me', ahora = Date.now()) {
  const c = COACH_EXTERNO_DEMO
  d.perfiles[c] = {
    usuario: c, bio: 'Entrenadora con 10 años de experiencia. Técnica, táctica y preparación de torneos para todos los niveles.', nivelMin: 2, nivelMax: 6,
    zona: 'Madrid norte', precioIndividual: 30, precioGrupal: 15, contacto: true, activo: true, clubes: ['club-1'], clubesGestor: [],
  }
  d.relaciones.push(
    { id: 'rel-demo-ext', coach: c, alumno: yo, estado: 'activo', desde: hace(60, ahora) },
    { id: 'rel-demo-ext-1', coach: c, alumno: 'p1', estado: 'activo', desde: hace(40, ahora) },
    { id: 'rel-demo-ext-2', coach: c, alumno: 'p2', estado: 'activo', desde: hace(20, ahora) },
  )
  d.grupos.push({ id: GRUPO_EXTERNO_DEMO, coach: c, nombre: 'Perfeccionamiento jueves', descripcion: 'Grupo de nivel medio: técnica y situaciones de partido.', miembros: [yo, 'p1', 'p2'] })
  const asist = (alumnos: string[], conf: ('voy' | 'pendiente' | 'no_voy')[], lista?: ('asistio' | 'falto')[]) =>
    alumnos.map((alumno, i) => ({ alumno, confirmacion: conf[i] ?? 'pendiente', asistencia: lista?.[i] ?? null }))
  const grupoAl = [yo, 'p1', 'p2']
  d.clases.push(
    { id: 'clase-demo-ext-0', coach: c, tipo: 'grupo', grupoId: GRUPO_EXTERNO_DEMO, alumnoId: null, titulo: 'Perfeccionamiento jueves', inicio: enDias(-6, 19, 0, ahora), duracionMin: 60, clubId: 'club-1', lugar: 'Pista 2', plazas: 6, estado: 'realizada', serie: 'serie-demo-ext', asistentes: asist(grupoAl, ['voy', 'voy', 'voy'], ['asistio', 'asistio', 'falto']) },
    { id: 'clase-demo-ext-1', coach: c, tipo: 'grupo', grupoId: GRUPO_EXTERNO_DEMO, alumnoId: null, titulo: 'Perfeccionamiento jueves', inicio: enDias(1, 19, 0, ahora), duracionMin: 60, clubId: 'club-1', lugar: 'Pista 2', plazas: 6, estado: 'programada', serie: 'serie-demo-ext', asistentes: asist(grupoAl, ['pendiente', 'voy', 'pendiente']) },
    { id: 'clase-demo-ext-2', coach: c, tipo: 'individual', grupoId: null, alumnoId: yo, titulo: 'Clase individual: saque y volea', inicio: enDias(3, 10, 30, ahora), duracionMin: 60, clubId: 'club-1', lugar: 'Pista 4', plazas: null, estado: 'programada', serie: null, asistentes: asist([yo], ['pendiente']) },
    { id: 'clase-demo-ext-3', coach: c, tipo: 'grupo', grupoId: GRUPO_EXTERNO_DEMO, alumnoId: null, titulo: 'Perfeccionamiento jueves', inicio: enDias(8, 19, 0, ahora), duracionMin: 60, clubId: 'club-1', lugar: 'Pista 2', plazas: 6, estado: 'programada', serie: 'serie-demo-ext', asistentes: asist(grupoAl, ['pendiente', 'pendiente', 'pendiente']) },
  )
  d.ejercicios.push(
    { id: 'ej-demo-ext-1', coach: c, alumno: yo, titulo: 'Bandeja cruzada', descripcion: '3 series de 20 bandejas cruzadas contra la pared, buscando profundidad.', estado: 'pendiente', hechoEn: null, creado: hace(5, ahora) },
    { id: 'ej-demo-ext-2', coach: c, alumno: yo, titulo: 'Saque en cruz', descripcion: '30 saques al cuadro de saque, apuntando a la T.', estado: 'hecho', hechoEn: hace(2, ahora), creado: hace(9, ahora) },
    { id: 'ej-demo-ext-3', coach: c, alumno: yo, titulo: 'Posición de espera en la red', descripcion: 'Practica el paso adelante tras cada globo del rival.', estado: 'pendiente', hechoEn: null, creado: hace(1, ahora) },
  )
  d.notas.push(
    { id: 'nota-demo-ext-1', coach: c, alumno: yo, tipo: 'mejora', visibilidad: 'alumno', texto: 'Sube a la red un paso antes tras el saque y no esperes a la bola.', creado: hace(6, ahora) },
    { id: 'nota-demo-ext-2', coach: c, alumno: yo, tipo: 'nota', visibilidad: 'alumno', texto: 'Muy buena evolución del revés. Seguimos con la bandeja la próxima semana.', creado: hace(3, ahora) },
    { id: 'nota-demo-ext-3', coach: c, alumno: yo, tipo: 'nota', visibilidad: 'privada', texto: 'Pierde confianza en los puntos largos: trabajar respiración.', creado: hace(3, ahora) },
  )
  d.jugadas.push({
    id: 'jug-demo-ext-1', alumno: yo, coach: c, titulo: 'Remate a la bajada', enlace: 'https://youtu.be/ejemplo12345', ruta: null, tamano: null, creado: hace(4, ahora),
    comentarios: [
      { id: 'com-demo-ext-1', autor: c, texto: 'Buen golpe, pero abres tarde el brazo. Prepara antes de que baje la bola.', segundo: 6, creado: hace(3, ahora) },
      { id: 'com-demo-ext-2', autor: c, texto: 'Al final recuperas bien la posición.', segundo: 12, creado: hace(3, ahora) },
    ],
  })
}

/** Coach de ejemplo: la cuenta demo como coach (8 alumnos, 2 grupos, clases de esta semana…). */
export function sembrarEjemploCoach(d: DatosCoach, yo: string, ahora = Date.now()) {
  d.perfiles[yo] = {
    usuario: yo, bio: 'Coach de pádel con 8 años de experiencia. Grupos de iniciación y avanzado, y clases individuales.', nivelMin: 1.5, nivelMax: 5.5, zona: 'Madrid',
    precioIndividual: 35, precioGrupal: 15, contacto: false, activo: true, clubes: ['club-1', 'club-2'], clubesGestor: d.perfiles[yo]?.clubesGestor ?? [],
  }
  const alumnos = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']
  d.relaciones = d.relaciones.filter((r) => r.coach !== yo)
  alumnos.forEach((a, i) => d.relaciones.push({ id: `rel-ej-${a}`, coach: yo, alumno: a, estado: 'activo', desde: hace(120 - i * 12, ahora) }))
  d.relaciones.push({ id: 'rel-ej-sol', coach: yo, alumno: 'p10', estado: 'solicitud', desde: null })
  const g1 = alumnos.slice(0, 4)
  const g2 = alumnos.slice(4)
  d.grupos = d.grupos.filter((g) => g.coach !== yo)
  d.grupos.push(
    { id: GRUPO_DEMO_1, coach: yo, nombre: 'Iniciación martes 19:00', descripcion: 'Fundamentos: golpes básicos, posición y reglas.', miembros: g1 },
    { id: GRUPO_DEMO_2, coach: yo, nombre: 'Avanzado jueves 20:30', descripcion: 'Táctica, bandeja y víbora, situaciones de partido.', miembros: g2 },
  )
  d.clases = d.clases.filter((c) => c.coach !== yo)
  const pasada = (iso: string) => Date.parse(iso) + 3600000 < ahora
  const serie = (id: string, grupoId: string, titulo: string, dia: number, h: number, m: number, alumnosG: string[], lugar: string) => {
    for (let s = -1; s <= 2; s++) {
      const inicio = semana(dia, h, m, s, ahora)
      const hecha = pasada(inicio)
      d.clases.push({
        id: `${id}-${s + 1}`, coach: yo, tipo: 'grupo', grupoId, alumnoId: null, titulo, inicio, duracionMin: 60, clubId: 'club-1', lugar, plazas: 6, estado: hecha ? 'realizada' : 'programada', serie: id,
        asistentes: alumnosG.map((alumno, i) => ({ alumno, confirmacion: hecha || i % 3 !== 2 ? 'voy' : 'pendiente', asistencia: hecha ? (i === 3 && s === -1 ? 'falto' : 'asistio') : null })),
      })
    }
  }
  serie('serie-ej-1', GRUPO_DEMO_1, 'Iniciación martes 19:00', 1, 19, 0, g1, 'Pista 1')
  serie('serie-ej-2', GRUPO_DEMO_2, 'Avanzado jueves 20:30', 3, 20, 30, g2, 'Pista 3')
  const indiv = (id: string, alumno: string, titulo: string, inicio: string, hecha: boolean | null) => d.clases.push({
    id, coach: yo, tipo: 'individual', grupoId: null, alumnoId: alumno, titulo, inicio, duracionMin: 60, clubId: 'club-1', lugar: 'Pista 4', plazas: null,
    estado: hecha ? 'realizada' : 'programada', serie: null, asistentes: [{ alumno, confirmacion: hecha === null ? 'pendiente' : 'voy', asistencia: hecha ? 'asistio' : null }],
  })
  // Una clase de ayer sin pase de lista (para probarlo) y dos más esta semana
  indiv('clase-ej-ayer', 'p3', 'Clase individual: bandeja', enDias(-1, 18, 0, ahora), null)
  indiv('clase-ej-i1', 'p2', 'Clase individual: saque', enDias(2, 11, 0, ahora), null)
  indiv('clase-ej-i2', 'p6', 'Clase individual: revés', enDias(4, 10, 0, ahora), null)
  const ej = (id: string, alumno: string, titulo: string, descripcion: string, hecho: boolean, dias: number): EjercicioCoach =>
    ({ id, coach: yo, alumno, titulo, descripcion, estado: hecho ? 'hecho' : 'pendiente', hechoEn: hecho ? hace(dias - 1, ahora) : null, creado: hace(dias, ahora) })
  d.ejercicios = d.ejercicios.filter((e) => e.coach !== yo)
  d.ejercicios.push(
    ej('ej-ej-1', 'p1', 'Bandeja contra la pared', '3 series de 20 repeticiones, buscando profundidad.', false, 4),
    ej('ej-ej-2', 'p1', 'Saque en cruz', '30 saques apuntando a la T.', true, 9),
    ej('ej-ej-3', 'p2', 'Volea de revés', '5 minutos de voleas a una mano con el compañero.', false, 3),
    ej('ej-ej-4', 'p3', 'Posición en la red', 'Pasos laterales tras cada globo.', true, 7),
    ej('ej-ej-5', 'p5', 'Víbora cruzada', '20 víboras a cada lado con bola alta.', false, 2),
    ej('ej-ej-6', 'p6', 'Salida de pared', '15 salidas de pared de fondo.', false, 5),
  )
  d.notas = d.notas.filter((n) => n.coach !== yo)
  const nota = (id: string, alumno: string, tipo: NotaCoach['tipo'], visibilidad: NotaCoach['visibilidad'], texto: string, dias: number): NotaCoach => ({ id, coach: yo, alumno, tipo, visibilidad, texto, creado: hace(dias, ahora) })
  d.notas.push(
    nota('nota-ej-1', 'p1', 'nota', 'privada', 'Se pone nervioso en los puntos largos. Trabajar respiración y rutina entre puntos.', 5),
    nota('nota-ej-2', 'p1', 'mejora', 'alumno', 'Subir a la red tras el saque y cerrar el punto antes.', 5),
    nota('nota-ej-3', 'p2', 'nota', 'alumno', 'Gran avance con la volea de derecha. Siguiente paso: la de revés.', 2),
    nota('nota-ej-4', 'p5', 'nota', 'privada', 'Viene de tenis: corregir el agarre en las voleas.', 8),
    nota('nota-ej-5', 'p6', 'mejora', 'alumno', 'Menos fuerza en el drive: más control y colocación.', 3),
  )
  d.jugadas = d.jugadas.filter((j) => j.coach !== yo)
  d.jugadas.push(
    { id: 'jug-ej-1', alumno: 'p2', coach: yo, titulo: 'Bandeja de revés', enlace: 'https://drive.google.com/file/d/ejemplo-p2/view', ruta: null, tamano: null, creado: hace(1, ahora), comentarios: [] },
    { id: 'jug-ej-2', alumno: 'p5', coach: yo, titulo: 'Salida de pared', enlace: 'https://www.icloud.com/iclouddrive/ejemplo-p5', ruta: null, tamano: null, creado: hace(3, ahora),
      comentarios: [{ id: 'com-ej-1', autor: yo, texto: 'Buena lectura de la pared. Da un paso más atrás antes de golpear.', segundo: 5, creado: hace(2, ahora) }] },
  )
}
