import { describe, expect, it, vi } from 'vitest'
import {
  asuntoInforme, autorizar, enviarCorreo, esc, graficoSemanas, htmlInforme, igualesSeguro, procesar, REMITENTE, RESEND_URL, textoInforme,
  type Config, type DatosInforme,
} from '../../supabase/functions/informe/index'

const DATOS: DatosInforme = {
  generado: '2026-12-14T07:00:00Z', desde: '2026-12-07T07:00:00Z', dias: 7,
  totales: { usuarios: 120, confirmados: 100, nuevos: 2, pro_pago: 5, en_prueba: 3, regalo: 1, caducan_7_dias: 2, ingresos_mes: 31.5 },
  nuevos: [
    { nombre: 'Lucía García', correo: 'lucia@ejemplo.com', alta: '2026-12-10T10:00:00Z', confirmado: true },
    { nombre: '<script>alert(1)</script>', correo: 'x"y@ejemplo.com', alta: '2026-12-11T10:00:00Z', confirmado: false },
  ],
  pruebas: [{ nombre: 'Mateo Ruiz', correo: 'mateo@ejemplo.com', hasta: '2026-12-18T10:00:00Z' }],
  caducan: [{ nombre: 'Sofía López', correo: 'sofia@ejemplo.com', hasta: '2026-12-19T10:00:00Z', origen: 'pago' }],
  semanas: [{ semana: '2026-11-30', registros: 4 }, { semana: '2026-12-07', registros: 8 }, { semana: '2026-12-14', registros: 0 }],
  coaches_prueba: [{ nombre: 'Coach Uno', correo: 'coach@ejemplo.com', hasta: '2026-12-20T10:00:00Z' }],
  coaches_caducan: [{ nombre: 'Coach Dos', correo: 'coach2@ejemplo.com', hasta: '2026-12-19T10:00:00Z', origen: 'regalo' }],
  admins: ['admin@ejemplo.com', 'otro@ejemplo.com'],
}
const UID = '11111111-2222-3333-4444-555555555555'
const resp = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status, headers: { 'Content-Type': 'application/json' } })

describe('plantilla del informe', () => {
  const html = htmlInforme(DATOS)
  it('incluye totales, secciones y el estilo de los correos de Palazo', () => {
    expect(html).toContain('Así va Palazo')
    expect(html).toContain('31,50 €')
    for (const t of ['Usuarios nuevos (2)', 'Pruebas activas (1)', 'Caducan en 7 días (1)', 'Registros por semana', 'Coaches en prueba (1)', 'Planes de coach que caducan en 7 días (1)', 'Lucía García', 'mateo@ejemplo.com']) expect(html).toContain(t)
    expect(html).toContain('#A6F800')
    expect(html).toContain('bgcolor="#0d110d"')
  })
  it('escapa lo que escriben los usuarios (nombres y correos)', () => {
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('x&quot;y@ejemplo.com')
    expect(esc(`<&>"'`)).toBe('&lt;&amp;&gt;&quot;&#39;')
  })
  it('gráfico en tabla: una fila por semana y barra proporcional', () => {
    const g = graficoSemanas(DATOS.semanas)
    expect(g.match(/<tr><td width="64"/g)).toHaveLength(3)
    expect(g).toContain('width="100%"')
    expect(g).toContain('width="50%"')
  })
  it('asunto y texto plano', () => {
    expect(asuntoInforme(DATOS)).toBe('Palazo · informe semanal: 2 registros nuevos, 120 usuarios')
    expect(asuntoInforme({ ...DATOS, totales: { ...DATOS.totales, nuevos: 1 } })).toContain('1 registro nuevo')
    expect(textoInforme(DATOS)).toContain('Pro de pago: 5')
  })
  it('sin datos no se rompe', () => {
    const h = htmlInforme({ ...DATOS, nuevos: [], pruebas: [], caducan: [], semanas: [] })
    expect(h).toContain('Esta semana no se ha registrado nadie.')
  })
})

describe('envío con Resend (simulado)', () => {
  it('POST a la API con Bearer, remitente de Palazo y un destinatario', async () => {
    const f = vi.fn().mockResolvedValue(resp({ id: 'e1' }))
    const r = await enviarCorreo(f, 'RE_CLAVE', 'admin@ejemplo.com', DATOS)
    expect(r).toEqual({ ok: true, estado: 200 })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe(RESEND_URL)
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer RE_CLAVE')
    const cuerpo = JSON.parse(init.body)
    expect(cuerpo.from).toBe(REMITENTE)
    expect(REMITENTE).toBe('Palazo <palazo@mail.monetizaplus.com>')
    expect(cuerpo.to).toEqual(['admin@ejemplo.com'])
    expect(cuerpo.subject).toBe(asuntoInforme(DATOS))
    expect(cuerpo.html).toContain('Así va Palazo')
  })
  it('informa del fallo de Resend', async () => {
    const f = vi.fn().mockResolvedValue(resp({ message: 'x' }, 422))
    expect(await enviarCorreo(f, 'k', 'a@ejemplo.com', DATOS)).toEqual({ ok: false, estado: 422 })
  })
})

/** fetch simulado de Supabase + Resend. */
function mundo(o: { secreto?: string; admin?: boolean; sesionValida?: boolean; datosOk?: boolean; resendEstado?: number } = {}) {
  const llamadas: { url: string; init?: RequestInit }[] = []
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    llamadas.push({ url, init })
    if (url.includes('/rest/v1/admin_config')) return resp([{ valor: o.secreto ?? 'SECRETO-BUENO' }])
    if (url.includes('/auth/v1/user')) return o.sesionValida === false ? resp({}, 401) : resp({ id: UID, email: 'jefe@ejemplo.com' })
    if (url.includes('/rest/v1/admins')) return resp(o.admin === false ? [] : [{ user_id: UID }])
    if (url.includes('/rpc/informe_datos')) return o.datosOk === false ? resp({}, 500) : resp(DATOS)
    if (url === RESEND_URL) return resp({ id: 'e' }, o.resendEstado ?? 200)
    return resp({}, 404)
  })
  const cfg: Config = { supabaseUrl: 'https://p.supabase.co', serviceKey: 'SERVICE', resendKey: 'RE_CLAVE', fetchFn }
  const enviados = () => llamadas.filter((l) => l.url === RESEND_URL).map((l) => JSON.parse(String(l.init!.body)).to[0])
  return { cfg, fetchFn, enviados }
}
const post = (h: Record<string, string> = {}) => new Request('https://x/functions/v1/informe', { method: 'POST', headers: h, body: '{"accion":"enviar"}' })

describe('protección de la función', () => {
  it('sin secreto ni sesión: 401 y no envía nada', async () => {
    const m = mundo()
    const r = await procesar(post(), m.cfg)
    expect(r.status).toBe(401)
    expect(m.enviados()).toEqual([])
  })
  it('secreto equivocado: 401', async () => {
    const m = mundo()
    expect((await procesar(post({ 'x-informe-secreto': 'MALO' }), m.cfg)).status).toBe(401)
    expect(m.enviados()).toEqual([])
  })
  it('secreto correcto: envía a TODOS los administradores', async () => {
    const m = mundo()
    const r = await procesar(post({ 'x-informe-secreto': 'SECRETO-BUENO' }), m.cfg)
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ codigo: 'ok', enviados: 2, fallidos: 0 })
    expect(m.enviados()).toEqual(['admin@ejemplo.com', 'otro@ejemplo.com'])
  })
  it('sesión de administrador: envía solo a su correo', async () => {
    const m = mundo()
    const r = await procesar(post({ authorization: 'Bearer JWT_ADMIN' }), m.cfg)
    expect(r.status).toBe(200)
    expect(m.enviados()).toEqual(['jefe@ejemplo.com'])
  })
  it('sesión de un usuario que no es administrador: 401', async () => {
    const m = mundo({ admin: false })
    expect((await procesar(post({ authorization: 'Bearer JWT_USUARIO' }), m.cfg)).status).toBe(401)
    expect(m.enviados()).toEqual([])
  })
  it('JWT inválido o clave anónima: 401', async () => {
    const m = mundo({ sesionValida: false })
    expect((await procesar(post({ authorization: 'Bearer ANON' }), m.cfg)).status).toBe(401)
  })
  it('sin RESEND_API_KEY: 503 con código claro (y solo para quien está autorizado)', async () => {
    const m = mundo()
    const r = await procesar(post({ 'x-informe-secreto': 'SECRETO-BUENO' }), { ...m.cfg, resendKey: null })
    expect(r.status).toBe(503)
    expect(await r.json()).toMatchObject({ codigo: 'sin_clave_resend' })
    const sin = await procesar(post(), { ...m.cfg, resendKey: null })
    expect(sin.status).toBe(401)
  })
  it('Resend falla: 502 error_resend', async () => {
    const m = mundo({ resendEstado: 500 })
    const r = await procesar(post({ 'x-informe-secreto': 'SECRETO-BUENO' }), m.cfg)
    expect(r.status).toBe(502)
    expect(await r.json()).toMatchObject({ codigo: 'error_resend', enviados: 0, fallidos: 2 })
  })
  it('no se pueden leer los datos: 502 error_datos', async () => {
    const m = mundo({ datosOk: false })
    const r = await procesar(post({ 'x-informe-secreto': 'SECRETO-BUENO' }), m.cfg)
    expect(await r.json()).toMatchObject({ codigo: 'error_datos' })
  })
  it('solo POST, y OPTIONS para CORS', async () => {
    const m = mundo()
    expect((await procesar(new Request('https://x/', { method: 'GET' }), m.cfg)).status).toBe(405)
    expect((await procesar(new Request('https://x/', { method: 'OPTIONS' }), m.cfg)).status).toBe(204)
  })
  it('comparación de secretos y autorizar()', async () => {
    expect(igualesSeguro('abc', 'abc')).toBe(true)
    expect(igualesSeguro('abc', 'abd')).toBe(false)
    expect(igualesSeguro('abc', 'abcd')).toBe(false)
    expect(await autorizar(post({ 'x-informe-secreto': 'SECRETO-BUENO' }), mundo().cfg)).toEqual({ modo: 'todos' })
  })
})

describe('informe: ingresos de clubes (0019)', () => {
  const clubes_planes = [{ nombre: 'Club <X>', plan: 'club', origen: 'pago', pistas_extra: 2, ingresos_mes: 39 }]
  it('salen si el servidor los da, escapados', () => {
    const d = { ...DATOS, totales: { ...DATOS.totales, clubes_ingresos_mes: 39 }, clubes_planes }
    expect(htmlInforme(d)).toContain('Ingresos de clubes: 39,00 € al mes')
    expect(htmlInforme(d)).toContain('Club &lt;X&gt;')
    expect(textoInforme(d)).toContain('2 pistas extra')
  })
  it('sin 0019 no aparece la sección', () => {
    expect(htmlInforme(DATOS)).not.toContain('Ingresos de clubes')
  })
})
