// Palazo · Edge Function `informe` (Deno). Informe semanal para los administradores, por correo (Resend).
// Se despliega con «Verify JWT» DESACTIVADO (la llama pg_cron sin sesión) y se protege DENTRO:
//   · Cabecera `x-informe-secreto` = el secreto que genera 0013_admin.sql (tabla privada admin_config)
//     -> envía el informe a TODOS los administradores (lo usa pg_cron los lunes a las 08:00 de Madrid).
//   · O `Authorization: Bearer <sesión de un administrador>` (botón «Enviarme el informe ahora» de /admin)
//     -> envía el informe solo a ese administrador.
//   Cualquier otra petición recibe 401 y no se envía nada.
// Secretos (Supabase -> Edge Functions -> Secrets): RESEND_API_KEY (clave de Resend con permiso «Sending access»).
// Los inyecta Supabase: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. Sin RESEND_API_KEY responde 503 {codigo:'sin_clave_resend'}.
// Solo usa fetch (sin librerías) para poder pegar el archivo tal cual en el panel y probarlo con Vitest.

// deno-lint-ignore no-explicit-any
declare const Deno: any

export const REMITENTE = 'Palazo <palazo@mail.monetizaplus.com>'
export const RESEND_URL = 'https://api.resend.com/emails'
const ORIGENES = ['https://javi0513.github.io']

export interface Persona { nombre: string; correo: string | null; alta?: string; confirmado?: boolean; hasta?: string; origen?: string | null }
export interface DatosInforme {
  generado: string
  desde: string
  dias: number
  totales: { usuarios: number; confirmados: number; nuevos: number; pro_pago: number; en_prueba: number; regalo: number; caducan_7_dias: number; ingresos_mes: number; clubes_ingresos_mes?: number }
  nuevos: Persona[]
  pruebas: Persona[]
  caducan: Persona[]
  /** 0014: pruebas de club en curso (nombre = club, correo = gestor) y planes de club que caducan en 7 días; ausentes en servidores sin 0014 */
  clubes_prueba?: Persona[]
  clubes_caducan?: Persona[]
  /** 0015: pruebas de coach en curso y planes de coach que caducan en 7 días; ausentes en servidores sin 0015 */
  coaches_prueba?: Persona[]
  coaches_caducan?: Persona[]
  /** 0019: clubes con plan en curso, sus pistas extra y la cuota mensual estimada; ausente en servidores sin 0019 */
  clubes_planes?: { nombre: string; plan: string; origen: string; pistas_extra: number; ingresos_mes: number }[]
  semanas: { semana: string; registros: number }[]
  admins: string[]
}

/* ---------- Plantilla ---------- */

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const fFecha = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', year: 'numeric' })
const fCorta = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' })
export const fecha = (iso: string) => fFecha.format(new Date(iso)).replace(/\./g, '')
const corta = (iso: string) => fCorta.format(new Date(iso)).replace(/\./g, '')
export const euros = (n: number) => `${n.toFixed(2).replace('.', ',')} €`

const FUENTE = "font-family:'Segoe UI',Helvetica,Arial,sans-serif;"

export function asuntoInforme(d: DatosInforme): string {
  const n = d.totales.nuevos
  return `Palazo · informe semanal: ${n} ${n === 1 ? 'registro nuevo' : 'registros nuevos'}, ${d.totales.usuarios} usuarios`
}

const tarjeta = (valor: string, etiqueta: string) =>
  `<td width="33%" align="center" valign="top" style="padding:6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="#141a14" style="background-color:#141a14;border:1px solid #243016;border-radius:12px;padding:12px 4px;"><div style="${FUENTE}font-size:24px;line-height:28px;font-weight:800;color:#A6F800;">${esc(valor)}</div><div style="${FUENTE}font-size:11px;line-height:15px;color:#9ba39b;">${esc(etiqueta)}</div></td></tr></table></td>`

const titulo = (t: string) => `<h2 style="margin:26px 0 10px 0;${FUENTE}font-size:16px;line-height:22px;font-weight:800;color:#eef2ee;">${esc(t)}</h2>`

function lista(filas: Persona[], vacio: string, extra: (p: Persona) => string, max = 30): string {
  if (!filas.length) return `<p style="margin:0;${FUENTE}font-size:14px;line-height:21px;color:#8c968c;">${esc(vacio)}</p>`
  const trs = filas.slice(0, max).map((p) =>
    `<tr><td style="padding:7px 0;border-bottom:1px solid #1d2a14;${FUENTE}font-size:14px;line-height:19px;color:#eef2ee;">${esc(p.nombre || 'Sin nombre')}<br><span style="font-size:12px;color:#8c968c;">${esc(p.correo ?? '')}</span></td><td align="right" valign="top" style="padding:7px 0;border-bottom:1px solid #1d2a14;${FUENTE}font-size:13px;line-height:19px;color:#b9c4b5;white-space:nowrap;">${esc(extra(p))}</td></tr>`).join('')
  const resto = filas.length > max ? `<p style="margin:8px 0 0 0;${FUENTE}font-size:12px;color:#8c968c;">y ${filas.length - max} más (míralos en el panel /admin)</p>` : ''
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${trs}</table>${resto}`
}

/** Gráfico de barras en HTML de tabla (los clientes de correo no admiten SVG): una fila por semana, con la barra y el número. */
export function graficoSemanas(semanas: { semana: string; registros: number }[]): string {
  const max = Math.max(1, ...semanas.map((s) => s.registros))
  const filas = semanas.map((s, i) => {
    const w = Math.round((s.registros / max) * 100)
    const actual = i === semanas.length - 1
    return `<tr><td width="64" style="padding:3px 8px 3px 0;${FUENTE}font-size:12px;line-height:18px;color:#9ba39b;white-space:nowrap;">${esc(corta(`${s.semana}T12:00:00Z`))}</td><td style="padding:3px 0;"><table role="presentation" width="${Math.max(w, 1)}%" cellpadding="0" cellspacing="0" border="0"><tr><td height="14" bgcolor="${actual ? '#A6F800' : '#6CC000'}" style="background-color:${actual ? '#A6F800' : '#6CC000'};border-radius:4px;font-size:1px;line-height:14px;">&nbsp;</td></tr></table></td><td width="34" align="right" style="padding:3px 0 3px 8px;${FUENTE}font-size:12px;line-height:18px;color:#eef2ee;">${s.registros}</td></tr>`
  }).join('')
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" aria-label="Registros por semana">${filas}</table>`
}

type ClubPlan = NonNullable<DatosInforme['clubes_planes']>[number]
const origenPlan = (o: string | null | undefined) => (o === 'pago' ? 'Pago' : o === 'regalo' ? 'Regalo' : 'Prueba')
const detalleClub = (c: ClubPlan) =>
  `${c.plan === 'club_pro' ? 'Club Pro' : 'Club'} · ${origenPlan(c.origen)} · ${c.pistas_extra} ${c.pistas_extra === 1 ? 'pista extra' : 'pistas extra'} · ${euros(c.ingresos_mes)}/mes`

/** Sección de ingresos de clubes (vacía en servidores sin 0019). */
function seccionClubes(d: DatosInforme): string {
  if (!d.clubes_planes) return ''
  const filas = d.clubes_planes.map((c) => ({ nombre: c.nombre, correo: detalleClub(c) }))
  return `${titulo(`Ingresos de clubes: ${euros(d.totales.clubes_ingresos_mes ?? 0)} al mes (estimados)`)}
          ${lista(filas, 'Ningún club tiene plan en curso.', () => '')}`
}

/** Plantilla HTML del informe (mismo estilo que supabase/correos/). Todo lo que viene de usuarios va escapado. */
export function htmlInforme(d: DatosInforme): string {
  const t = d.totales
  const rango = `${fecha(d.desde)} – ${fecha(d.generado)}`
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <title>${esc(asuntoInforme(d))}</title>
</head>
<body style="margin:0;padding:0;background-color:#080b08;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;">${t.nuevos} registros nuevos esta semana · ${t.usuarios} usuarios · ${t.pro_pago} Pro de pago</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#080b08" style="background-color:#080b08;">
    <tr><td align="center" bgcolor="#080b08" style="background-color:#080b08;padding:28px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
        <tr><td align="center" style="padding:6px 0 24px 0;">
          <img src="https://javi0513.github.io/Padel/correo/palazo-logo.png" width="200" height="52" alt="Palazo" style="display:block;border:0;width:200px;height:52px;margin:0 auto;">
          <div style="${FUENTE}font-size:11px;line-height:16px;letter-spacing:3px;color:#7a8086;text-transform:uppercase;padding-top:8px;">Informe semanal</div>
        </td></tr>
        <tr><td bgcolor="#0d110d" style="background-color:#0d110d;border:1px solid #243016;border-radius:20px;padding:28px 24px;">
          <h1 style="margin:0 0 4px 0;${FUENTE}font-size:22px;line-height:28px;font-weight:800;color:#eef2ee;">Así va Palazo</h1>
          <p style="margin:0 0 14px 0;${FUENTE}font-size:14px;line-height:21px;color:#b9c4b5;">${esc(rango)}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>${tarjeta(String(t.nuevos), 'registros esta semana')}${tarjeta(String(t.usuarios), 'usuarios en total')}${tarjeta(String(t.confirmados), 'con correo confirmado')}</tr>
            <tr>${tarjeta(String(t.pro_pago), 'Pro de pago')}${tarjeta(String(t.en_prueba), 'pruebas activas')}${tarjeta(String(t.caducan_7_dias), 'caducan en 7 días')}</tr>
          </table>
          <p style="margin:12px 0 0 0;${FUENTE}font-size:13px;line-height:20px;color:#b9c4b5;">Ingresos estimados al mes: <strong style="color:#A6F800;">${esc(euros(t.ingresos_mes))}</strong> <span style="color:#7a8086;">(estimación a partir de los Pro de pago, no es contabilidad)</span></p>
          ${titulo('Registros por semana')}
          ${graficoSemanas(d.semanas)}
          ${titulo(`Usuarios nuevos (${d.nuevos.length})`)}
          ${lista(d.nuevos, 'Esta semana no se ha registrado nadie.', (p) => `${p.alta ? corta(p.alta) : ''}${p.confirmado ? '' : ' · sin confirmar'}`)}
          ${titulo(`Pruebas activas (${d.pruebas.length})`)}
          ${lista(d.pruebas, 'No hay pruebas en curso.', (p) => (p.hasta ? `hasta el ${corta(p.hasta)}` : ''))}
          ${titulo(`Caducan en 7 días (${d.caducan.length})`)}
          ${lista(d.caducan, 'No caduca ningún Pro esta semana.', (p) => `${p.origen === 'pago' ? 'Pago' : p.origen === 'regalo' ? 'Regalo' : 'Prueba'} · ${p.hasta ? corta(p.hasta) : ''}`)}
          ${titulo(`Clubes en prueba (${(d.clubes_prueba ?? []).length})`)}
          ${lista(d.clubes_prueba ?? [], 'No hay clubes en prueba.', (p) => `${p.origen === 'club_pro' ? 'Club Pro' : 'Club'} · hasta el ${p.hasta ? corta(p.hasta) : ''}`)}
          ${titulo(`Planes de club que caducan en 7 días (${(d.clubes_caducan ?? []).length})`)}
          ${lista(d.clubes_caducan ?? [], 'No caduca ningún plan de club esta semana.', (p) => `${p.origen === 'pago' ? 'Pago' : p.origen === 'regalo' ? 'Regalo' : 'Prueba'} · ${p.hasta ? corta(p.hasta) : ''}`)}
          ${seccionClubes(d)}
          ${titulo(`Coaches en prueba (${(d.coaches_prueba ?? []).length})`)}
          ${lista(d.coaches_prueba ?? [], 'No hay coaches en prueba.', (p) => `hasta el ${p.hasta ? corta(p.hasta) : ''}`)}
          ${titulo(`Planes de coach que caducan en 7 días (${(d.coaches_caducan ?? []).length})`)}
          ${lista(d.coaches_caducan ?? [], 'No caduca ningún plan de coach esta semana.', (p) => `${p.origen === 'pago' ? 'Pago' : p.origen === 'regalo' ? 'Regalo' : 'Prueba'} · ${p.hasta ? corta(p.hasta) : ''}`)}
        </td></tr>
        <tr><td align="center" style="padding:22px 20px 8px 20px;">
          <p style="margin:0 0 12px 0;${FUENTE}font-size:12px;line-height:19px;color:#7a8086;">Recibes este correo porque eres administrador de Palazo. Contiene correos de usuarios: no lo reenvíes. Puedes ver y gestionar todo en Perfil → Administración.</p>
          <p style="margin:0;${FUENTE}font-size:12px;line-height:19px;color:#5c6370;">Palazo, by <span style="color:#A6F800;">JaviAI</span></p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

/** Versión en texto plano (para clientes sin HTML). */
export function textoInforme(d: DatosInforme): string {
  const t = d.totales
  return [
    `Palazo · informe semanal (${fecha(d.desde)} – ${fecha(d.generado)})`,
    `Registros esta semana: ${t.nuevos} · Usuarios: ${t.usuarios} (confirmados ${t.confirmados})`,
    `Pro de pago: ${t.pro_pago} · Pruebas activas: ${t.en_prueba} · Regalos: ${t.regalo} · Caducan en 7 días: ${t.caducan_7_dias}`,
    `Ingresos estimados al mes: ${euros(t.ingresos_mes)}`,
    `Clubes en prueba: ${(d.clubes_prueba ?? []).length} · Planes de club que caducan en 7 días: ${(d.clubes_caducan ?? []).length}`,
    `Coaches en prueba: ${(d.coaches_prueba ?? []).length} · Planes de coach que caducan en 7 días: ${(d.coaches_caducan ?? []).length}`,
    ...(d.clubes_planes ? [`Ingresos de clubes al mes (estimados): ${euros(d.totales.clubes_ingresos_mes ?? 0)}`, ...d.clubes_planes.map((c) => `- ${c.nombre}: ${detalleClub(c)}`)] : []),
    '', 'Nuevos:', ...d.nuevos.slice(0, 30).map((p) => `- ${p.nombre} <${p.correo ?? ''}>`),
  ].join('\n')
}

/* ---------- Envío con Resend ---------- */

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>

export async function enviarCorreo(fetchFn: Fetch, clave: string, para: string, d: DatosInforme): Promise<{ ok: boolean; estado: number }> {
  const r = await fetchFn(RESEND_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: REMITENTE, to: [para], subject: asuntoInforme(d), html: htmlInforme(d), text: textoInforme(d) }),
  })
  return { ok: r.ok, estado: r.status }
}

/* ---------- Petición ---------- */

export interface Config { supabaseUrl: string; serviceKey: string; resendKey: string | null; fetchFn: Fetch }

function cabeceras(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? ''
  const permitido = ORIGENES.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)
  return {
    'Access-Control-Allow-Origin': permitido ? o : ORIGENES[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info, x-informe-secreto',
    'Vary': 'Origin',
  }
}

const json = (req: Request, cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cabeceras(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

/** Comparación en tiempo constante (el secreto no se filtra por el tiempo de respuesta). */
export function igualesSeguro(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type Quien = { modo: 'todos' } | { modo: 'yo'; correo: string } | null

/** Quién llama: el cron (secreto compartido), un administrador con sesión, o nadie. */
export async function autorizar(req: Request, cfg: Config): Promise<Quien> {
  const h = { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}` }
  const secreto = req.headers.get('x-informe-secreto')
  if (secreto) {
    const r = await cfg.fetchFn(`${cfg.supabaseUrl}/rest/v1/admin_config?clave=eq.informe_secreto&select=valor`, { headers: h })
    if (!r.ok) return null
    const filas = (await r.json()) as { valor: string }[]
    return filas[0]?.valor && igualesSeguro(filas[0].valor, secreto) ? { modo: 'todos' } : null
  }
  const auth = req.headers.get('authorization') ?? ''
  const token = /^Bearer (.+)$/i.exec(auth)?.[1]
  if (!token) return null
  const u = await cfg.fetchFn(`${cfg.supabaseUrl}/auth/v1/user`, { headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${token}` } })
  if (!u.ok) return null
  const usuario = (await u.json()) as { id?: string; email?: string }
  if (!usuario.id || !RE_UUID.test(usuario.id) || !usuario.email) return null
  const a = await cfg.fetchFn(`${cfg.supabaseUrl}/rest/v1/admins?user_id=eq.${usuario.id}&select=user_id`, { headers: h })
  if (!a.ok) return null
  const filas = (await a.json()) as unknown[]
  return filas.length ? { modo: 'yo', correo: usuario.email } : null
}

export async function procesar(req: Request, cfg: Config): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras(req) })
  if (req.method !== 'POST') return json(req, { codigo: 'metodo_no_permitido' }, 405)
  const quien = await autorizar(req, cfg)
  if (!quien) return json(req, { codigo: 'no_autorizado' }, 401)
  if (!cfg.resendKey) return json(req, { codigo: 'sin_clave_resend', mensaje: 'Falta el secreto RESEND_API_KEY en Supabase (Edge Functions → Secrets).' }, 503)

  const r = await cfg.fetchFn(`${cfg.supabaseUrl}/rest/v1/rpc/informe_datos`, {
    method: 'POST',
    headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_dias: 7 }),
  })
  if (!r.ok) return json(req, { codigo: 'error_datos', mensaje: 'No se pudieron leer los datos (¿está ejecutada la migración 0013?).' }, 502)
  const datos = (await r.json()) as DatosInforme

  const destinos = quien.modo === 'yo' ? [quien.correo] : datos.admins
  if (!destinos.length) return json(req, { codigo: 'sin_admins', mensaje: 'No hay administradores con correo.' }, 409)

  let enviados = 0
  let fallidos = 0
  for (const para of destinos) {
    try {
      const e = await enviarCorreo(cfg.fetchFn, cfg.resendKey, para, datos)
      if (e.ok) enviados++; else fallidos++
    } catch { fallidos++ }
  }
  if (!enviados) return json(req, { codigo: 'error_resend', enviados, fallidos }, 502)
  return json(req, { codigo: 'ok', enviados, fallidos })
}

// Arranque en Supabase (Deno). En las pruebas (Vitest) no existe `Deno` y aquí no arranca nada.
if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  Deno.serve((req: Request) =>
    procesar(req, {
      supabaseUrl: Deno.env.get('SUPABASE_URL')!,
      serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      resendKey: Deno.env.get('RESEND_API_KEY') ?? null,
      fetchFn: (u: string, i?: RequestInit) => fetch(u, i),
    }),
  )
}
