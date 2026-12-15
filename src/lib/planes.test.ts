import { describe, expect, it } from 'vitest'
import {
  FILAS_COMPARATIVA_COACH, MAX_ALUMNOS_GRATIS, NOTA_COACH, PRUEBA_COACH_DIAS, ahorroAnualEuros,
  CUPOS_DIRECTO_CF, FILAS_COMPARATIVA, LIMITES, NOTA_CLUB, TEXTO_DIRECTO_CLUB_PRO, precioDe, MAX_ESPECTADORES, PRECIOS, PRUEBA_DIAS, SIN_PLAN, ahorroAnualPct, calcularProHasta, conPrueba, diasRestantes, diaCorto, equivalenteMensualAnual,
  esProAhora, esRetoActivo, esTorneoActivo, euros, jugadasRestantes, limiteDeError, mensajeLimite, parejasPorTorneo, planDe, puedeCrearPena, puedeCrearReto,
  puedeCrearTorneo, puedeEmpezarPrueba, puedeGuardarJugada, puedeInscribir, textoDispositivos, textoPlanActual, type InfoPlan,
} from './planes'

const AHORA = Date.parse('2026-12-12T10:00:00Z')

describe('límites por plan', () => {
  it('Gratis y Pro son los decididos', () => {
    expect(LIMITES.gratis).toMatchObject({ dispositivos: 2, jugadasPorPartido: 5, torneosActivos: 2, jugadoresPorTorneo: 32, penasCreadas: 1, retosActivos: 3, estadisticasAvanzadas: false })
    expect(LIMITES.pro).toMatchObject({ dispositivos: 5, jugadasPorPartido: null, torneosActivos: null, jugadoresPorTorneo: 128, penasCreadas: null, retosActivos: null, estadisticasAvanzadas: true })
    expect(parejasPorTorneo('gratis')).toBe(16)
    expect(parejasPorTorneo('pro')).toBe(64)
  })
  it('los espectadores del directo no dependen del plan (límite técnico P2P)', () => {
    expect(MAX_ESPECTADORES).toBe(8)
    expect(Object.keys(LIMITES.gratis)).not.toContain('espectadores')
  })
  it('torneos activos: 2 en Gratis, sin límite en Pro y en clubes con plan', () => {
    expect(puedeCrearTorneo('gratis', 0)).toBe(true)
    expect(puedeCrearTorneo('gratis', 1)).toBe(true)
    expect(puedeCrearTorneo('gratis', 2)).toBe(false)
    expect(puedeCrearTorneo('gratis', 2, true)).toBe(true)
    expect(puedeCrearTorneo('pro', 50)).toBe(true)
  })
  it('jugadores por torneo: 32 en Gratis (16 parejas), 128 en Pro', () => {
    expect(puedeInscribir('gratis', 30, 2)).toBe(true)
    expect(puedeInscribir('gratis', 32, 1)).toBe(false)
    expect(puedeInscribir('gratis', 31, 2)).toBe(false)
    expect(puedeInscribir('gratis', 40, 2, true)).toBe(true)
    expect(puedeInscribir('pro', 126, 2)).toBe(true)
    expect(puedeInscribir('pro', 127, 2)).toBe(false)
  })
  it('peñas: 1 en Gratis; retos: 3 en Gratis; ilimitados en Pro', () => {
    expect(puedeCrearPena('gratis', 0)).toBe(true)
    expect(puedeCrearPena('gratis', 1)).toBe(false)
    expect(puedeCrearPena('pro', 9)).toBe(true)
    expect(puedeCrearReto('gratis', 2)).toBe(true)
    expect(puedeCrearReto('gratis', 3)).toBe(false)
    expect(puedeCrearReto('pro', 30)).toBe(true)
  })
  it('jugadas guardadas: 5 por partido en Gratis', () => {
    expect(puedeGuardarJugada('gratis', 4)).toBe(true)
    expect(puedeGuardarJugada('gratis', 5)).toBe(false)
    expect(puedeGuardarJugada('pro', 500)).toBe(true)
    expect(jugadasRestantes('gratis', 3)).toBe(2)
    expect(jugadasRestantes('gratis', 9)).toBe(0)
    expect(jugadasRestantes('pro', 9)).toBeNull()
  })
  it('qué cuenta como activo', () => {
    expect(['inscripcion', 'en_curso', 'finalizado'].map(esTorneoActivo)).toEqual([true, true, false])
    expect(['propuesto', 'contrapropuesta', 'abierto', 'confirmado', 'jugado', 'rechazado', 'cancelado', 'caducado'].map(esRetoActivo)).toEqual([true, true, true, true, false, false, false, false])
  })
})

describe('prueba y estado del plan', () => {
  it('sin plan = Gratis; con pro_hasta futuro = Pro; caducado vuelve a Gratis', () => {
    expect(planDe(SIN_PLAN, AHORA)).toBe('gratis')
    expect(planDe(null, AHORA)).toBe('gratis')
    const pro: InfoPlan = { proHasta: '2026-12-20T10:00:00Z', origen: 'prueba', pruebaUsada: true }
    expect(planDe(pro, AHORA)).toBe('pro')
    expect(planDe(pro, Date.parse('2026-12-20T10:00:01Z'))).toBe('gratis')
    expect(esProAhora({ ...pro, proHasta: 'basura' }, AHORA)).toBe(false)
  })
  it('pro_hasta de la prueba = ahora + 7 días', () => {
    expect(PRUEBA_DIAS).toBe(7)
    expect(calcularProHasta(AHORA)).toBe('2026-12-19T10:00:00.000Z')
    expect(conPrueba(AHORA)).toEqual({ proHasta: '2026-12-19T10:00:00.000Z', origen: 'prueba', pruebaUsada: true, proDesde: '2026-12-12T10:00:00.000Z', periodo: null })
  })
  it('la prueba solo se empieza una vez y no si ya eres Pro', () => {
    expect(puedeEmpezarPrueba(SIN_PLAN, AHORA)).toBe(true)
    const tras = conPrueba(AHORA)
    expect(puedeEmpezarPrueba(tras, AHORA)).toBe(false)
    // caducada: sigue sin poder repetirla
    expect(puedeEmpezarPrueba(tras, AHORA + 30 * 86400000)).toBe(false)
    expect(puedeEmpezarPrueba({ proHasta: '2099-01-01T00:00:00Z', origen: 'regalo', pruebaUsada: false }, AHORA)).toBe(false)
  })
  it('textos del plan actual', () => {
    expect(textoPlanActual(SIN_PLAN, AHORA)).toBe('Gratis')
    expect(textoPlanActual({ proHasta: '2027-01-12T12:00:00Z', origen: 'pago', pruebaUsada: true }, AHORA)).toBe('Pro hasta el 12 ene')
    expect(diaCorto('2026-12-05T12:00:00Z')).toBe('5 dic')
    expect(diasRestantes(conPrueba(AHORA), AHORA)).toBe(7)
    expect(diasRestantes(SIN_PLAN, AHORA)).toBe(0)
  })
})

describe('precios', () => {
  it('formato y ahorro anual', () => {
    expect(euros(PRECIOS.proMes)).toBe('4,99 €')
    expect(euros(PRECIOS.proAnio)).toBe('39,99 €')
    expect(euros(PRECIOS.clubMes)).toBe('29 €')
    expect(euros(PRECIOS.clubProMes)).toBe('49 €')
    expect(euros(PRECIOS.clubAnio)).toBe('290 €')
    expect(euros(PRECIOS.clubProAnio)).toBe('490 €')
    expect(ahorroAnualPct()).toBe(33)
    expect(equivalenteMensualAnual()).toBe('3,33 €')
  })
  it('precio por periodo y ahorro calculado (no fijo) de cada plan', () => {
    expect(precioDe('pro', 'mensual')).toBe(4.99)
    expect(precioDe('pro', 'anual')).toBe(39.99)
    expect(precioDe('club', 'mensual')).toBe(29)
    expect(precioDe('club', 'anual')).toBe(290)
    expect(precioDe('clubPro', 'mensual')).toBe(49)
    expect(precioDe('clubPro', 'anual')).toBe(490)
    expect(ahorroAnualPct('club')).toBe(17)
    expect(ahorroAnualPct('clubPro')).toBe(17)
    expect(equivalenteMensualAnual('club')).toBe('24,17 €')
    expect(equivalenteMensualAnual('clubPro')).toBe('40,83 €')
  })
  it('el texto de Club Pro usa el cupo real y no habla de IVA ni de «próximamente»', () => {
    expect(TEXTO_DIRECTO_CLUB_PRO).toBe('Directo para muchos espectadores: hasta 300 por directo y 600 horas de espectador al mes')
    expect(CUPOS_DIRECTO_CF).toEqual({ espectadoresPorDirecto: 300, horasMes: 600 })
    expect(NOTA_CLUB).toContain('300')
    expect(NOTA_CLUB).toContain('600')
    expect(`${NOTA_CLUB} ${TEXTO_DIRECTO_CLUB_PRO}`).not.toMatch(/IVA|próximamente/i)
  })
})

describe('mensajes y errores del servidor', () => {
  it('cada límite tiene título y texto con su número', () => {
    expect(mensajeLimite('torneos').texto).toContain('2 torneos')
    expect(mensajeLimite('parejas').texto).toContain('16 parejas')
    expect(mensajeLimite('parejas').texto).toContain('64 parejas')
    expect(mensajeLimite('penas').texto).toContain('1 peña')
    expect(mensajeLimite('retos').texto).toContain('3 retos')
    expect(mensajeLimite('jugadas').texto).toContain('5 jugadas')
  })
  it('traduce los códigos de error del servidor', () => {
    expect(limiteDeError({ message: 'plan_limite_torneos' })).toBe('torneos')
    expect(limiteDeError(new Error('xx plan_limite_parejas yy'))).toBe('parejas')
    expect(limiteDeError('plan_limite_penas')).toBe('penas')
    expect(limiteDeError({ message: 'plan_limite_retos', code: 'PL004' })).toBe('retos')
    expect(limiteDeError({ message: 'otro error' })).toBeNull()
    expect(limiteDeError(null)).toBeNull()
  })
  it('pantalla de límite de dispositivos', () => {
    expect(textoDispositivos('gratis').titulo).toBe('Tu cuenta Gratis ya está abierta en 2 dispositivos')
    expect(textoDispositivos('gratis').texto).toContain('5')
    expect(textoDispositivos('pro').titulo).toContain('5 dispositivos')
  })
  it('la tabla comparativa no vende los espectadores como diferencia entre planes', () => {
    expect(FILAS_COMPARATIVA.some((f) => /espectador/i.test(f.etiqueta))).toBe(false)
    expect(FILAS_COMPARATIVA.find((f) => /dispositivos/i.test(f.etiqueta))).toMatchObject({ gratis: '2', pro: '5' })
  })
})

describe('plan Coach', () => {
  it('precios, ahorro y prueba (sin IVA en los textos)', () => {
    expect(precioDe('coach', 'mensual')).toBe(9.99)
    expect(precioDe('coach', 'anual')).toBe(99)
    expect(ahorroAnualEuros('coach')).toBe('20,88 €')
    expect(ahorroAnualPct('coach')).toBe(17)
    expect(equivalenteMensualAnual('coach')).toBe('8,25 €')
    expect(PRUEBA_COACH_DIAS).toBe(14)
    expect(MAX_ALUMNOS_GRATIS).toBe(5)
  })
  it('límite de alumnos: mensaje, botón y código de servidor', () => {
    expect(mensajeLimite('alumnos').boton).toBe('Hazte Coach')
    expect(limiteDeError({ message: 'plan_limite_alumnos' })).toBe('alumnos')
  })
  it('comparativa y nota', () => {
    expect(FILAS_COMPARATIVA_COACH.find((f) => f.etiqueta === 'Alumnos activos')).toMatchObject({ gratis: '5' })
    expect(NOTA_COACH).toContain('9,99 €/mes')
    expect(NOTA_COACH).toContain('99 €/año')
    expect(NOTA_COACH + JSON.stringify(FILAS_COMPARATIVA_COACH)).not.toMatch(/\bIVA\b/i)
  })
})
