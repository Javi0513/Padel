import { describe, expect, it } from 'vitest'
import type { Match, Player } from '../data/types'
import {
  PERFIL_VACIO, alumnosActivos, claseCompleta, clasesDeSemana, datosDePerfil, ejerciciosPendientes, enlaceCoachCodigo, enlaceCoachPerfil, esAlumnoDe, fechasSemanales, inicioSemana,
  idYoutube, leerSegundo, miniaturaYoutube, misCoaches, nombreSitioVideo, notasVisiblesPara, perfilDesdeDatos, planCoachPropio, planCoachVigente, plazasOcupadas, proximasClases, puedeAceptarAlumno, puedeConfirmar,
  puedeEmpezarPruebaCoach, puedePasarLista, puntosMiniGrafico, resumenAlumno, solicitudesDe, textoNiveles, textoPlanCoach, textoPrecios, textoSegundo,
  traducirErrorCoach, validarClase, validarEnlaceJugada, validarPerfilCoach, type ClaseCoach, type DatosClase, type NotaCoach, type RelacionAlumno,
} from './coach'

const AHORA = Date.parse('2026-12-15T10:00:00Z')
const H = 3600000
const D = 86400000

const clase = (o: Partial<ClaseCoach> = {}): ClaseCoach => ({
  id: 'c1', coach: 'k', tipo: 'grupo', grupoId: 'g', alumnoId: null, titulo: '', inicio: new Date(AHORA + 24 * H).toISOString(), duracionMin: 60, clubId: null, lugar: '', plazas: null,
  estado: 'programada', serie: null, asistentes: [{ alumno: 'a', confirmacion: 'pendiente', asistencia: null }, { alumno: 'b', confirmacion: 'voy', asistencia: null }], ...o,
})

describe('ficha del coach', () => {
  it('valida bio, niveles, precios y clubes', () => {
    expect(validarPerfilCoach(PERFIL_VACIO)).toEqual({})
    expect(validarPerfilCoach({ ...PERFIL_VACIO, bio: 'x'.repeat(301) }).bio).toBeTruthy()
    expect(validarPerfilCoach({ ...PERFIL_VACIO, nivelMin: 5, nivelMax: 3 }).nivelMax).toBeTruthy()
    expect(validarPerfilCoach({ ...PERFIL_VACIO, precioIndividual: '-3' }).precioIndividual).toBeTruthy()
    expect(validarPerfilCoach({ ...PERFIL_VACIO, precioGrupal: 'abc' }).precioGrupal).toBeTruthy()
    expect(validarPerfilCoach({ ...PERFIL_VACIO, precioGrupal: '12,5' })).toEqual({})
    expect(validarPerfilCoach({ ...PERFIL_VACIO, clubes: ['1', '2', '3', '4', '5', '6'] }).clubes).toBeTruthy()
  })
  it('convierte datos en ficha y de vuelta', () => {
    const p = perfilDesdeDatos('u', { ...PERFIL_VACIO, bio: ' Hola ', precioIndividual: '25,5', precioGrupal: '', clubes: ['a', 'a', 'b'] })
    expect(p).toMatchObject({ usuario: 'u', bio: 'Hola', precioIndividual: 25.5, precioGrupal: null, clubes: ['a', 'b'], activo: true })
    expect(datosDePerfil(p).precioIndividual).toBe('25.5')
  })
  it('textos de precios y niveles', () => {
    expect(textoPrecios({ precioIndividual: null, precioGrupal: null })).toBe('Precio a consultar')
    expect(textoPrecios({ precioIndividual: 25, precioGrupal: 12.5 })).toBe('25 € la clase individual · 12,50 € la clase grupal')
    expect(textoNiveles({ nivelMin: 1, nivelMax: 7 })).toBe('Todos los niveles')
    expect(textoNiveles({ nivelMin: 2, nivelMax: 4.5 })).toBe('Niveles 2,0 a 4,5')
  })
})

describe('alumnos y límite del plan Gratis', () => {
  const rel: RelacionAlumno[] = [
    { id: '1', coach: 'k', alumno: 'a', estado: 'activo', desde: null }, { id: '2', coach: 'k', alumno: 'b', estado: 'solicitud', desde: null },
    { id: '3', coach: 'z', alumno: 'a', estado: 'activo', desde: null },
  ]
  it('filtra activos, solicitudes y coaches de un alumno (puede tener varios)', () => {
    expect(alumnosActivos(rel, 'k')).toHaveLength(1)
    expect(solicitudesDe(rel, 'k')).toHaveLength(1)
    expect(misCoaches(rel, 'a')).toEqual(['k', 'z'])
    expect(esAlumnoDe(rel, 'k', 'a')).toBe(true)
    expect(esAlumnoDe(rel, 'k', 'b')).toBe(false)
  })
  it('Gratis acepta hasta 5; con plan, sin límite', () => {
    expect(puedeAceptarAlumno(4, null)).toBe(true)
    expect(puedeAceptarAlumno(5, null)).toBe(false)
    expect(puedeAceptarAlumno(50, 'coach')).toBe(true)
    expect(puedeAceptarAlumno(50, 'club')).toBe(true)
  })
})

describe('plan Coach y prueba', () => {
  const vivo = { desde: null, hasta: new Date(AHORA + 3 * D).toISOString(), origen: 'prueba' as const, pruebaUsada: true }
  const caducado = { desde: null, hasta: new Date(AHORA - D).toISOString(), origen: 'prueba' as const, pruebaUsada: true }
  it('plan propio, por club y caducado', () => {
    expect(planCoachPropio(vivo, AHORA)).toBe(true)
    expect(planCoachPropio(caducado, AHORA)).toBe(false)
    expect(planCoachVigente(vivo, false, AHORA)).toBe('coach')
    expect(planCoachVigente(caducado, true, AHORA)).toBe('club')
    expect(planCoachVigente(null, false, AHORA)).toBeNull()
  })
  it('una prueba por usuario y solo sin plan propio', () => {
    expect(puedeEmpezarPruebaCoach({ desde: null, hasta: null, origen: null, pruebaUsada: false }, AHORA)).toBe(true)
    expect(puedeEmpezarPruebaCoach(caducado, AHORA)).toBe(false)
    expect(puedeEmpezarPruebaCoach({ ...vivo, pruebaUsada: false }, AHORA)).toBe(false)
  })
  it('textos del plan', () => {
    expect(textoPlanCoach(vivo, 'coach', 2, AHORA)).toContain('quedan 3 días')
    expect(textoPlanCoach(null, 'club', 9, AHORA)).toContain('incluido por tu club')
    expect(textoPlanCoach(null, null, 3, AHORA)).toBe('Plan Gratis: 3 de 5 alumnos')
  })
})

describe('clases', () => {
  it('confirmación, plazas y pase de lista', () => {
    const c = clase({ plazas: 1 })
    expect(plazasOcupadas(c)).toBe(1)
    expect(claseCompleta(c)).toBe(true)
    expect(claseCompleta(clase())).toBe(false)
    expect(puedeConfirmar(c, AHORA)).toBe(true)
    expect(puedeConfirmar(clase({ estado: 'cancelada' }), AHORA)).toBe(false)
    expect(puedeConfirmar(clase({ inicio: new Date(AHORA - 3 * H).toISOString() }), AHORA)).toBe(false)
    expect(puedePasarLista(clase(), AHORA)).toBe(false)
    expect(puedePasarLista(clase({ inicio: new Date(AHORA + 30 * 60000).toISOString() }), AHORA)).toBe(true)
    expect(puedePasarLista(clase({ inicio: new Date(AHORA - D).toISOString() }), AHORA)).toBe(true)
    expect(puedePasarLista(clase({ estado: 'cancelada', inicio: new Date(AHORA - D).toISOString() }), AHORA)).toBe(false)
  })
  it('próximas clases: ordenadas, sin canceladas ni pasadas', () => {
    const l = [clase({ id: 'x', inicio: new Date(AHORA + 3 * D).toISOString() }), clase({ id: 'y', inicio: new Date(AHORA + D).toISOString() }), clase({ id: 'z', estado: 'cancelada' }), clase({ id: 'w', inicio: new Date(AHORA - 5 * D).toISOString() })]
    expect(proximasClases(l, 'a', AHORA).map((c) => c.id)).toEqual(['y', 'x'])
    expect(proximasClases(l, 'ajeno', AHORA)).toEqual([])
    expect(proximasClases(l, 'k', AHORA, 1)).toHaveLength(1)
  })
  it('semana de lunes a domingo y repetición semanal', () => {
    const lunes = inicioSemana(Date.parse('2026-12-16T12:00:00')) // miércoles
    expect(lunes.getDay()).toBe(1)
    const l = [clase({ id: 'm', inicio: new Date(2026, 11, 14, 19).toISOString() }), clase({ id: 'v', inicio: new Date(2026, 11, 18, 19).toISOString() }), clase({ id: 'sig', inicio: new Date(2026, 11, 21, 19).toISOString() })]
    const dias = clasesDeSemana(l, Date.parse('2026-12-16T12:00:00'))
    expect(dias[0].map((c) => c.id)).toEqual(['m'])
    expect(dias[4].map((c) => c.id)).toEqual(['v'])
    expect(dias.flat()).toHaveLength(2)
    const f = fechasSemanales(new Date(2026, 11, 15, 19).toISOString(), 4)
    expect(f).toHaveLength(4)
    expect(new Date(f[3]).getDate()).toBe(5)
    expect(fechasSemanales('2026-12-15T19:00:00Z', 99)).toHaveLength(26)
    expect(fechasSemanales('2026-12-15T19:00:00Z', 0)).toHaveLength(1)
  })
  it('valida una clase', () => {
    const ok: DatosClase = { tipo: 'grupo', grupoId: 'g', alumnoId: null, titulo: '', inicio: '2026-12-20T19:00:00Z', duracionMin: 60, clubId: null, lugar: '', plazas: null, semanas: 8 }
    expect(validarClase(ok)).toBeNull()
    expect(validarClase({ ...ok, grupoId: null })).toBeTruthy()
    expect(validarClase({ ...ok, tipo: 'individual' })).toBeTruthy()
    expect(validarClase({ ...ok, inicio: 'x' })).toBeTruthy()
    expect(validarClase({ ...ok, semanas: 27 })).toBeTruthy()
    expect(validarClase({ ...ok, plazas: 0 })).toBeTruthy()
    expect(validarClase({ ...ok, duracionMin: 5 })).toBeTruthy()
  })
})

describe('estadísticas de un alumno', () => {
  const jugador = { id: 'a', nivel: 3.4, fiabilidad: 70, historialNivel: [{ fecha: '1', nivel: 3 }, { fecha: '2', nivel: 3.2 }, { fecha: '3', nivel: 3.4 }] } as Player
  it('asistencia, última clase y evolución', () => {
    const c1 = clase({ id: '1', estado: 'realizada', inicio: new Date(AHORA - 10 * D).toISOString(), asistentes: [{ alumno: 'a', confirmacion: 'voy', asistencia: 'asistio' }] })
    const c2 = clase({ id: '2', estado: 'realizada', inicio: new Date(AHORA - 3 * D).toISOString(), asistentes: [{ alumno: 'a', confirmacion: 'voy', asistencia: 'asistio' }] })
    const c3 = clase({ id: '3', estado: 'realizada', inicio: new Date(AHORA - 2 * D).toISOString(), asistentes: [{ alumno: 'a', confirmacion: 'pendiente', asistencia: 'falto' }] })
    const r = resumenAlumno(jugador, 'k', [] as Match[], [c1, c2, c3], AHORA)
    expect(r.asistenciaPct).toBe(67)
    expect(r.clasesRealizadas).toBe(3)
    expect(r.ultimaClase).toBe(c2.inicio)
    expect(r.difNivel).toBe(0.4)
    expect(r.partidos30).toBe(0)
    expect(resumenAlumno(jugador, 'k', [], [], AHORA).asistenciaPct).toBeNull()
  })
  it('mini gráfico', () => {
    expect(puntosMiniGrafico([{ nivel: 3 }], 60, 20)).toBe('')
    const pts = puntosMiniGrafico([{ nivel: 3 }, { nivel: 4 }], 60, 20).split(' ')
    expect(pts).toEqual(['3.0,17.0', '57.0,3.0'])
  })
})

describe('notas, ejercicios y jugadas', () => {
  const n = (o: Partial<NotaCoach>): NotaCoach => ({ id: 'n', coach: 'k', alumno: 'a', tipo: 'nota', visibilidad: 'privada', texto: 't', creado: '', ...o })
  it('el alumno solo ve las notas compartidas; el coach, las suyas', () => {
    const l = [n({ id: '1' }), n({ id: '2', visibilidad: 'alumno' }), n({ id: '3', alumno: 'b', visibilidad: 'alumno' })]
    expect(notasVisiblesPara(l, 'a').map((x) => x.id)).toEqual(['2'])
    expect(notasVisiblesPara(l, 'k')).toHaveLength(3)
  })
  it('ejercicios pendientes', () => {
    expect(ejerciciosPendientes([{ estado: 'pendiente' }, { estado: 'hecho' }, { estado: 'pendiente' }] as never)).toBe(2)
  })
  it('valida el enlace del vídeo: https, ≤ 500 y sin espacios', () => {
    expect(validarEnlaceJugada('https://youtu.be/abc123XYZ_-')).toBeNull()
    expect(validarEnlaceJugada('  https://drive.google.com/file/d/1/view  ')).toBeNull()
    expect(validarEnlaceJugada('')).toBeTruthy()
    expect(validarEnlaceJugada('http://youtu.be/abc')).toContain('https://')
    expect(validarEnlaceJugada('youtu.be/abc')).toContain('https://')
    expect(validarEnlaceJugada('javascript:alert(1)')).toContain('https://')
    expect(validarEnlaceJugada('https://a.com/mi vídeo')).toContain('espacios')
    expect(validarEnlaceJugada('https://a.com/' + 'x'.repeat(486))).toBeNull()
    expect(validarEnlaceJugada('https://a.com/' + 'x'.repeat(487))).toContain('largo')
    expect(validarEnlaceJugada('https://')).toBeTruthy()
    expect(validarEnlaceJugada('https://localhost')).toBeTruthy()
  })
  it('reconoce YouTube y su miniatura', () => {
    expect(idYoutube('https://www.youtube.com/watch?v=abc123XYZ_-&t=3')).toBe('abc123XYZ_-')
    expect(idYoutube('https://youtu.be/abc123XYZ_-?si=1')).toBe('abc123XYZ_-')
    expect(idYoutube('https://m.youtube.com/shorts/abc123XYZ_-')).toBe('abc123XYZ_-')
    expect(idYoutube('https://drive.google.com/file/d/abc123XYZ_-/view')).toBeNull()
    expect(idYoutube('https://www.youtube.com/watch?v=<script>')).toBeNull()
    expect(miniaturaYoutube('https://youtu.be/abc123XYZ_-')).toBe('https://i.ytimg.com/vi/abc123XYZ_-/hqdefault.jpg')
    expect(miniaturaYoutube('https://www.icloud.com/x')).toBeNull()
  })
  it('nombre del sitio del vídeo', () => {
    expect(nombreSitioVideo('https://youtu.be/abc123XYZ_-')).toBe('YouTube')
    expect(nombreSitioVideo('https://drive.google.com/file/d/1/view')).toBe('Google Drive')
    expect(nombreSitioVideo('https://www.icloud.com/iclouddrive/x')).toBe('iCloud')
    expect(nombreSitioVideo('https://www.dropbox.com/s/x')).toBe('Dropbox')
    expect(nombreSitioVideo('https://www.instagram.com/reel/x')).toBe('Instagram')
    expect(nombreSitioVideo('https://ejemplo.org/v')).toBe('ejemplo.org')
  })
  it('segundos del comentario', () => {
    expect(textoSegundo(65)).toBe('1:05')
    expect(leerSegundo('1:05')).toBe(65)
    expect(leerSegundo('12')).toBe(12)
    expect(leerSegundo('')).toBeNull()
    expect(leerSegundo('1:75')).toBeNull()
    expect(leerSegundo('abc')).toBeNull()
  })
})

describe('enlaces y errores', () => {
  it('enlaces', () => {
    expect(enlaceCoachPerfil('u 1', 'https://palazo.app/#/x')).toBe('https://palazo.app/#/coach/u%201')
    expect(enlaceCoachCodigo(' ab12 ', 'https://palazo.app/')).toBe('https://palazo.app/#/coach/unirse/AB12')
  })
  it('traduce los errores del servidor', () => {
    expect(traducirErrorCoach('plan_limite_alumnos')).toContain('5 alumnos')
    expect(traducirErrorCoach('x', 'PL022')).toContain('no puede aceptar')
    expect(traducirErrorCoach('clase_completa')).toBe('La clase está completa.')
    expect(traducirErrorCoach('prueba_coach_ya_usada')).toContain('prueba')
    expect(traducirErrorCoach('codigo_invalido')).toContain('caducado')
    expect(traducirErrorCoach('could not find the function')).toContain('aún no está activo')
    expect(traducirErrorCoach('boom')).toContain('Inténtalo')
  })
})
