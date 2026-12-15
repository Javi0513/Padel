import { describe, expect, it } from 'vitest'
import {
  coachesAdminDemo, conPlanCoachDado, etiquetaPlanCoach, filtrarCoaches, resumenCoaches, sinPlanCoach,
  aCsv, celdaCsv, clubesAdminDemo, conPlanClubDado, etiquetaPlanClub, filtrarClubes, resumenClubes, sinPlanClub, type FiltroClubAdmin, conPlanDado, diasHastaFecha, etiquetaPlan, filtrarUsuarios, ingresosMes, lunesDe, resumenDe, semanasDe, sinPlan, usuariosDemo, type UsuarioAdmin,
} from './admin'

const AHORA = Date.parse('2026-12-16T10:00:00') // miércoles
const DIA = 86400000
const hasta = (n: number) => new Date(AHORA + n * DIA).toISOString()
const u = (p: Partial<UsuarioAdmin>): UsuarioAdmin => ({
  id: 'x', correo: 'x@ejemplo.com', nombre: 'X', alta: new Date(AHORA - 40 * DIA).toISOString(), ultimoAcceso: null, confirmado: true,
  plan: 'gratis', origen: null, periodo: null, proDesde: null, proHasta: null, diasRestantes: 0, dispositivos: 1, ...p,
})

describe('filtros y chips', () => {
  const lista = [
    u({ id: 'g', nombre: 'Ángela Gómez', correo: 'angela@ejemplo.com' }),
    u({ id: 'p1', plan: 'pro', origen: 'pago', proHasta: hasta(20), periodo: 'mensual' }),
    u({ id: 'p2', plan: 'pro', origen: 'pago', proHasta: hasta(200), periodo: 'anual' }),
    u({ id: 'pr', plan: 'pro', origen: 'prueba', proHasta: hasta(3), alta: new Date(AHORA - 2 * DIA).toISOString() }),
    u({ id: 'rg', plan: 'pro', origen: 'regalo', proHasta: hasta(7) }),
    u({ id: 'cad', plan: 'pro', origen: 'pago', proHasta: hasta(-1) }),
  ]
  const ids = (f: Parameters<typeof filtrarUsuarios>[2], q = '') => filtrarUsuarios(lista, q, f, AHORA).map((x) => x.id).sort()
  it('cada filtro', () => {
    expect(ids('todos')).toHaveLength(6)
    expect(ids('gratis')).toEqual(['cad', 'g'])
    expect(ids('pro_pago')).toEqual(['p1', 'p2'])
    expect(ids('prueba')).toEqual(['pr'])
    expect(ids('regalo')).toEqual(['rg'])
    expect(ids('caducan_7_dias')).toEqual(['pr', 'rg'])
    expect(ids('nuevos_7_dias')).toEqual(['pr'])
  })
  it('búsqueda sin acentos ni mayúsculas, por nombre o correo', () => {
    expect(ids('todos', 'angela')).toEqual(['g'])
    expect(ids('todos', 'ÁNGELA gomez')).toEqual(['g'])
    expect(ids('todos', 'GÓMEZ')).toEqual(['g'])
    expect(ids('pro_pago', 'angela')).toEqual([])
  })
  it('etiquetas del chip', () => {
    expect(etiquetaPlan(lista[0])).toBe('Gratis')
    expect(etiquetaPlan(lista[1])).toBe('Pro pago')
    expect(etiquetaPlan(lista[3])).toBe('Prueba')
    expect(etiquetaPlan(lista[4])).toBe('Regalo')
  })
})

describe('resumen e ingresos', () => {
  it('ingresos: mensual × 4,99 + anual × 39,99 / 12', () => {
    expect(ingresosMes(1, 0)).toBe(4.99)
    expect(ingresosMes(0, 12)).toBe(39.99 * 1)
    expect(ingresosMes(1, 1)).toBe(8.32)
  })
  it('totales de la demo', () => {
    const r = resumenDe(usuariosDemo(AHORA), AHORA)
    expect(r.usuarios).toBe(26)
    expect(r.proPago).toBe(4)
    expect(r.enPrueba).toBe(3)
    expect(r.regalo).toBe(3)
    expect(r.caducan7).toBe(5)
    expect(r.gratis).toBe(16)
    expect(r.ingresosMes).toBe(ingresosMes(2, 2))
  })
})

describe('registros por semana', () => {
  it('el lunes de la semana', () => {
    const l = lunesDe(AHORA)
    expect(l.getDay()).toBe(1)
    expect(l.getDate()).toBe(14)
    expect(lunesDe(Date.parse('2026-12-20T23:00:00')).getDate()).toBe(14) // domingo
  })
  it('agrupa por semana natural, de la más antigua a la actual', () => {
    const lista = [
      u({ id: '1', alta: '2026-12-15T09:00:00', confirmado: true, proDesde: '2026-12-16T09:00:00' }), // esta semana
      u({ id: '2', alta: '2026-12-14T00:30:00', confirmado: false }), // lunes 00:30: esta semana
      u({ id: '3', alta: '2026-12-13T23:30:00' }), // domingo: semana anterior
      u({ id: '4', alta: '2026-11-02T10:00:00' }), // hace 6 semanas
    ]
    const s = semanasDe(lista, 12, AHORA)
    expect(s).toHaveLength(12)
    expect(s[11]).toEqual({ semana: '2026-12-14', registros: 2, confirmados: 1, pasanAPro: 1 })
    expect(s[10]).toMatchObject({ semana: '2026-12-07', registros: 1 })
    expect(s[5]).toMatchObject({ semana: '2026-11-02', registros: 1 })
    expect(s[0].semana < s[11].semana).toBe(true)
    expect(s.reduce((n, x) => n + x.registros, 0)).toBe(4)
  })
  it('la demo reparte altas en varias semanas', () => {
    const s = semanasDe(usuariosDemo(AHORA), 12, AHORA)
    expect(s.filter((x) => x.registros > 0).length).toBeGreaterThanOrEqual(6)
    expect(s.reduce((n, x) => n + x.registros, 0)).toBeGreaterThan(15)
  })
})

describe('CSV', () => {
  it('escapa comillas, separadores y saltos de línea', () => {
    expect(celdaCsv('Ana "la" Pro; ok')).toBe('"Ana ""la"" Pro; ok"')
    expect(celdaCsv('a\nb')).toBe('"a\nb"')
    expect(celdaCsv(null)).toBe('')
    expect(celdaCsv(true)).toBe('sí')
    expect(celdaCsv(7)).toBe('7')
  })
  it('evita la inyección de fórmulas', () => {
    expect(celdaCsv('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(celdaCsv('+34600')).toBe("'+34600")
    expect(celdaCsv('@cmd')).toBe("'@cmd")
  })
  it('cabecera y filas con «;»', () => {
    const csv = aCsv([u({ nombre: 'Lucía', correo: 'l@ejemplo.com', plan: 'pro', origen: 'prueba', proDesde: '2026-12-10T10:00:00Z', proHasta: '2026-12-17T10:00:00Z', diasRestantes: 1, ultimoAcceso: '2026-12-15T08:00:00Z' })])
    const [cab, fila, resto] = csv.split('\r\n')
    expect(cab).toBe('Nombre;Correo;Alta;Último acceso;Correo confirmado;Plan;Periodo;Desde;Hasta;Días restantes;Dispositivos')
    expect(fila).toMatch(/^Lucía;l@ejemplo.com;\d{4}-\d\d-\d\d;2026-12-15;sí;Prueba;;2026-12-10;2026-12-17;1;1$/)
    expect(resto).toBeUndefined()
  })
})

describe('acciones en la demo', () => {
  it('dar plan a un Gratis y alargar uno que ya es Pro', () => {
    const g = conPlanDado(u({}), 15, 'prueba', AHORA)
    expect(g).toMatchObject({ plan: 'pro', origen: 'prueba', diasRestantes: 15 })
    expect(g.proDesde).toBe(new Date(AHORA).toISOString())
    const mas = conPlanDado(g, 10, 'regalo', AHORA)
    expect(mas.diasRestantes).toBe(25)
    expect(mas.proDesde).toBe(g.proDesde)
  })
  it('un Pro de pago conserva su origen al regalarle días', () => {
    const p = conPlanDado(u({ plan: 'pro', origen: 'pago', periodo: 'anual', proDesde: hasta(-30), proHasta: hasta(100) }), 30, 'regalo', AHORA)
    expect(p).toMatchObject({ origen: 'pago', periodo: 'anual', diasRestantes: 130 })
  })
  it('quitar plan vuelve a Gratis', () => {
    expect(sinPlan(conPlanDado(u({}), 7, 'prueba', AHORA), AHORA)).toMatchObject({ plan: 'gratis', diasRestantes: 0 })
  })
  it('regalar hasta una fecha', () => {
    expect(diasHastaFecha('2026-12-26', AHORA)).toBe(11)
    expect(diasHastaFecha('2020-01-01', AHORA)).toBe(0)
    expect(diasHastaFecha('', AHORA)).toBe(0)
  })
})

describe('datos de ejemplo', () => {
  it('26 usuarios ficticios con correos @ejemplo.com y todos los estados', () => {
    const d = usuariosDemo(AHORA)
    expect(d).toHaveLength(26)
    expect(d.every((x) => x.correo.endsWith('@ejemplo.com'))).toBe(true)
    expect(new Set(d.map((x) => x.id)).size).toBe(26)
    expect(new Set(d.map((x) => etiquetaPlan(x)))).toEqual(new Set(['Gratis', 'Pro pago', 'Prueba', 'Regalo']))
  })
})

describe('clubes del panel (0014)', () => {
  const AHORA = Date.parse('2026-12-15T10:00:00Z')
  const lista = clubesAdminDemo(AHORA)
  const ids = (f: FiltroClubAdmin, q = '') => filtrarClubes(lista, q, f, AHORA).map((c) => c.id)
  it('filtra por estado del plan', () => {
    expect(ids('prueba')).toEqual(['demo-c1', 'demo-c2'])
    expect(ids('pago')).toEqual(['demo-c3'])
    expect(ids('regalo')).toEqual(['demo-c4'])
    expect(ids('caducan_7_dias')).toEqual(['demo-c1'])
    expect(ids('con_plan')).toHaveLength(4)
    expect(ids('sin_plan').sort()).toEqual(['demo-c5', 'demo-c6', 'demo-c7'])
    expect(ids('todos')).toHaveLength(7)
  })
  it('busca por club, municipio o correo del gestor sin acentos', () => {
    expect(ids('todos', 'malaga')).toEqual(['demo-c5'])
    expect(ids('todos', 'GESTOR3@')).toEqual(['demo-c3'])
  })
  it('resumen de clubes', () => {
    expect(resumenClubes(lista, AHORA)).toEqual({ clubesEnPrueba: 2, clubesPago: 1, clubesRegalo: 1, clubesCaducan7: 1 })
    expect(resumenDe([], AHORA, lista).clubesEnPrueba).toBe(2)
    expect(resumenDe([], AHORA).clubesEnPrueba).toBe(0)
  })
  it('vigente: la prueba vale sin verificar; pago sin verificar no', () => {
    expect(lista.find((c) => c.id === 'demo-c1')!.vigente).toBe(true)
    const sinVerificar = conPlanClubDado(lista.find((c) => c.id === 'demo-c7')!, 'club', 30, 'pago', AHORA)
    expect(sinVerificar.vigente).toBe(false)
    expect(etiquetaPlanClub(sinVerificar, AHORA)).toBe('Club · Pago')
  })
  it('dar plan suma días al plan en curso; quitar lo limpia pero conserva la prueba usada', () => {
    const c1 = lista.find((c) => c.id === 'demo-c1')!
    const mas = conPlanClubDado(c1, 'club_pro', 30, 'regalo', AHORA)
    expect(mas.diasRestantes).toBe(32)
    expect(mas.origen).toBe('regalo')
    expect(mas.desde).toBe(c1.desde)
    const sin = sinPlanClub(c1)
    expect(sin.plan).toBeNull()
    expect(sin.pruebaUsada).toBe(true)
    expect(etiquetaPlanClub(sin, AHORA)).toBe('Sin plan')
    expect(etiquetaPlanClub(lista.find((c) => c.id === 'demo-c5')!, AHORA)).toBe('Caducado')
  })
})

describe('coaches (0015)', () => {
  const lista = coachesAdminDemo(AHORA)
  it('filtra por plan, origen y caducidad', () => {
    expect(filtrarCoaches(lista, '', 'todos', AHORA)).toHaveLength(5)
    expect(filtrarCoaches(lista, '', 'con_plan', AHORA)).toHaveLength(3)
    expect(filtrarCoaches(lista, '', 'prueba', AHORA).map((c) => c.id)).toEqual(['demo-k1'])
    expect(filtrarCoaches(lista, '', 'pago', AHORA)).toHaveLength(1)
    expect(filtrarCoaches(lista, '', 'regalo', AHORA)).toHaveLength(1)
    expect(filtrarCoaches(lista, '', 'caducan_7_dias', AHORA).map((c) => c.id)).toEqual(['demo-k1'])
    expect(filtrarCoaches(lista, 'tres', 'todos', AHORA)).toHaveLength(1)
  })
  it('resumen y etiquetas', () => {
    expect(resumenCoaches(lista, AHORA)).toEqual({ coachesEnPrueba: 1, coachesPago: 1, coachesRegalo: 1, coachesCaducan7: 1 })
    expect(etiquetaPlanCoach(lista[0], AHORA)).toBe('Coach · Prueba')
    expect(etiquetaPlanCoach(lista[4], AHORA)).toBe('Sin plan')
  })
  it('dar y quitar plan (se suman los días si ya tiene)', () => {
    const sin = conPlanCoachDado(lista[4], 30, 'regalo', AHORA)
    expect(sin.plan).toBe(true)
    expect(sin.diasRestantes).toBe(30)
    const mas = conPlanCoachDado(lista[0], 30, 'pago', AHORA)
    expect(mas.diasRestantes).toBe(32)
    expect(sinPlanCoach(mas)).toMatchObject({ plan: false, origen: null, hasta: null })
    expect(sinPlanCoach(mas).pruebaUsada).toBe(true)
  })
})
