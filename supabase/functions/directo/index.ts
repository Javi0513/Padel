// Palazo · Edge Function `directo` (Deno). Directo Club Pro con Cloudflare Realtime SFU.
// Se despliega con «Verify JWT» DESACTIVADO: los espectadores pueden ser anónimos (solo tienen el enlace del directo).
// Para EMITIR se valida el JWT del usuario dentro de la función (y que sea gestor de un club verificado con club_plan = 'club_pro').
// Secretos (Supabase → Edge Functions → Secrets): CF_REALTIME_APP_ID y CF_REALTIME_APP_TOKEN. El token NUNCA sale de aquí.
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los inyecta Supabase.
//
// POST con JSON { accion, ... }. Respuestas siempre 200 con { ok: true, ... } o { ok: false, codigo, mensaje }:
//   emitir    { sdp, pistas:[{mid, trackName}], directo? }  (JWT; `directo` = reconexión del mismo directo)  -> { ok, directo, sdp }            publica vídeo/audio del emisor
//   estado    { directo }                          (JWT)  -> { ok, espectadores, usoSegundos, cupoSegundos, maxEspectadores }
//   terminar  { directo }                          (JWT)  -> { ok }
//   ver       { directo }                                 -> { ok, sesion, sdp }               oferta de Cloudflare para el espectador
//   responder { directo, sesion, sdp }                    -> { ok }                            answer del espectador (renegotiate)
//   latido    { directo, sesion }                         -> { ok }  o { ok:false, codigo:'cupo_mes'|'no_activo' }  cada ~30 s
// Códigos: sin_configurar, no_autenticado, no_elegible, lleno, cupo_mes, no_activo, peticion_invalida, cf_error.

// ============================================================================================================
// MÓDULO CLOUDFLARE (aislado: si Cloudflare cambia algo de su API, SOLO hay que tocar esta sección).
// Referencia: https://developers.cloudflare.com/realtime/sfu/https-api/  (todas las rutas cuelgan de
// https://rtc.live.cloudflare.com/v1/apps/{APP_ID}/ y llevan «Authorization: Bearer {APP_TOKEN}»):
//   POST sessions/new                          -> { sessionId }
//   POST sessions/{id}/tracks/new              -> publicar (location:'local' + sessionDescription offer) o suscribirse
//                                                 (location:'remote' + sessionId del emisor + trackName)
//                                                 -> { sessionDescription:{type,sdp}, tracks:[{mid,trackName,errorCode?}], requiresImmediateRenegotiation }
//   PUT  sessions/{id}/renegotiate             -> { sessionDescription:{type:'answer',sdp} }
//   PUT  sessions/{id}/tracks/close            -> { tracks:[{mid}], force:false }
// ============================================================================================================

export const CF_BASE = 'https://rtc.live.cloudflare.com/v1'

export interface ConfigCf {
  appId: string
  token: string
  /** Para pruebas: otra base y otro fetch. */
  base?: string
  fetchFn?: typeof fetch
}
export interface PistaPublicar { mid: string; trackName: string }
export interface PistaRemota { mid: string; trackName: string }

export class ErrorCf extends Error {
  constructor(mensaje: string, public estado = 0) { super(mensaje) }
}

async function llamarCf(cfg: ConfigCf, metodo: 'POST' | 'PUT', ruta: string, cuerpo?: unknown): Promise<Record<string, unknown>> {
  const f = cfg.fetchFn ?? fetch
  let res: Response
  try {
    res = await f(`${cfg.base ?? CF_BASE}/apps/${encodeURIComponent(cfg.appId)}/${ruta}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    })
  } catch {
    throw new ErrorCf('Cloudflare no responde')
  }
  let json: unknown = null
  try { json = await res.json() } catch { /* cuerpo vacío o no JSON */ }
  if (!res.ok) throw new ErrorCf(`Cloudflare respondió ${res.status}`, res.status) // nunca se copia el cuerpo: podría contener datos de la cuenta
  // Un 200 sin cuerpo JSON es válido (renegotiate/close); lo que falte lo detectan las funciones que lo necesitan.
  const o = (typeof json === 'object' && json !== null ? json : {}) as Record<string, unknown>
  if (typeof o.errorCode === 'string' && o.errorCode) throw new ErrorCf(`Cloudflare: ${o.errorCode}`, res.status)
  return o
}

function leerDescripcion(o: Record<string, unknown>, tipo: 'answer' | 'offer'): string {
  const d = o.sessionDescription as { type?: unknown; sdp?: unknown } | undefined
  if (!d || typeof d.sdp !== 'string' || !d.sdp || d.type !== tipo) throw new ErrorCf('Cloudflare no devolvió la descripción SDP esperada')
  return d.sdp
}

function leerPistas(o: Record<string, unknown>): PistaRemota[] {
  const t = o.tracks
  if (!Array.isArray(t)) throw new ErrorCf('Cloudflare no devolvió las pistas')
  return t.map((x) => {
    const p = x as { mid?: unknown; trackName?: unknown; errorCode?: unknown; errorDescription?: unknown }
    if (typeof p.errorCode === 'string' && p.errorCode) throw new ErrorCf(`Pista rechazada: ${p.errorCode}`)
    if (typeof p.mid !== 'string' || typeof p.trackName !== 'string') throw new ErrorCf('Pista sin mid o trackName')
    return { mid: p.mid, trackName: p.trackName }
  })
}

/** Crea una sesión de Cloudflare y devuelve su id. */
export async function cfCrearSesion(cfg: ConfigCf): Promise<string> {
  const o = await llamarCf(cfg, 'POST', 'sessions/new')
  if (typeof o.sessionId !== 'string' || !o.sessionId) throw new ErrorCf('Cloudflare no devolvió sessionId')
  return o.sessionId
}

/** Emisor: publica pistas locales con la oferta SDP del navegador. Devuelve la answer SDP. */
export async function cfPublicar(cfg: ConfigCf, sesion: string, sdpOferta: string, pistas: PistaPublicar[]): Promise<{ sdp: string; pistas: PistaRemota[] }> {
  const o = await llamarCf(cfg, 'POST', `sessions/${encodeURIComponent(sesion)}/tracks/new`, {
    sessionDescription: { type: 'offer', sdp: sdpOferta },
    tracks: pistas.map((p) => ({ location: 'local', mid: p.mid, trackName: p.trackName })),
  })
  return { sdp: leerDescripcion(o, 'answer'), pistas: leerPistas(o) }
}

/** Espectador: se suscribe a pistas remotas del emisor. Cloudflare devuelve una OFERTA que el navegador debe responder. */
export async function cfSuscribir(cfg: ConfigCf, sesion: string, sesionEmisor: string, nombres: string[]): Promise<{ sdp: string; pistas: PistaRemota[] }> {
  const o = await llamarCf(cfg, 'POST', `sessions/${encodeURIComponent(sesion)}/tracks/new`, {
    tracks: nombres.map((n) => ({ location: 'remote', sessionId: sesionEmisor, trackName: n })),
  })
  return { sdp: leerDescripcion(o, 'offer'), pistas: leerPistas(o) }
}

/** Espectador: envía su answer a la oferta de Cloudflare. */
export async function cfRenegociar(cfg: ConfigCf, sesion: string, sdpRespuesta: string): Promise<void> {
  await llamarCf(cfg, 'PUT', `sessions/${encodeURIComponent(sesion)}/renegotiate`, { sessionDescription: { type: 'answer', sdp: sdpRespuesta } })
}

/** Emisor: cierra pistas (mid). `force` evita pedir otra renegociación. */
export async function cfCerrarPistas(cfg: ConfigCf, sesion: string, mids: string[]): Promise<void> {
  await llamarCf(cfg, 'PUT', `sessions/${encodeURIComponent(sesion)}/tracks/close`, { tracks: mids.map((mid) => ({ mid })), force: true })
}

// ============================================================================================================
// LÓGICA DE LA FUNCIÓN
// ============================================================================================================

const ORIGENES = ['https://javi0513.github.io']
const MAX_SDP = 64 * 1024
const NOMBRES_PISTA = ['video', 'audio']
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// deno-lint-ignore no-explicit-any
declare const Deno: any

export interface Peticion { accion?: unknown; sdp?: unknown; pistas?: unknown; directo?: unknown; sesion?: unknown }

export function esUuid(v: unknown): v is string { return typeof v === 'string' && RE_UUID.test(v) }
export function esSdp(v: unknown): v is string { return typeof v === 'string' && v.length > 10 && v.length <= MAX_SDP && v.startsWith('v=0') }

/** Valida la lista de pistas del emisor: solo video/audio, mids cortos y sin repetir. */
export function validarPistas(v: unknown): PistaPublicar[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 2) return null
  const out: PistaPublicar[] = []
  for (const x of v) {
    const p = x as { mid?: unknown; trackName?: unknown }
    if (typeof p?.mid !== 'string' || !/^[0-9]{1,3}$/.test(p.mid)) return null
    if (typeof p.trackName !== 'string' || !NOMBRES_PISTA.includes(p.trackName)) return null
    if (out.some((o) => o.mid === p.mid || o.trackName === p.trackName)) return null
    out.push({ mid: p.mid, trackName: p.trackName })
  }
  return out
}

function cabeceras(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? ''
  const permitido = ORIGENES.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)
  return {
    'Access-Control-Allow-Origin': permitido ? o : ORIGENES[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  }
}

const responder = (req: Request, cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cabeceras(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const fallo = (req: Request, codigo: string, mensaje: string) => responder(req, { ok: false, codigo, mensaje })

// deno-lint-ignore no-explicit-any
type Db = any

async function usuarioDe(req: Request, db: Db): Promise<string | null> {
  const m = /^Bearer (.+)$/i.exec(req.headers.get('authorization') ?? '')
  if (!m) return null
  const { data, error } = await db.auth.getUser(m[1])
  return error || !data?.user?.id ? null : data.user.id
}

export async function procesar(req: Request, db: Db, cfg: ConfigCf | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras(req) })
  if (req.method !== 'POST') return fallo(req, 'peticion_invalida', 'Usa POST')
  if (!cfg) return fallo(req, 'sin_configurar', 'Faltan los secretos CF_REALTIME_APP_ID y CF_REALTIME_APP_TOKEN')
  let p: Peticion
  try { p = await req.json() } catch { return fallo(req, 'peticion_invalida', 'JSON no válido') }
  if (typeof p !== 'object' || p === null) return fallo(req, 'peticion_invalida', 'JSON no válido')

  try {
    switch (p.accion) {
      case 'emitir': {
        const uid = await usuarioDe(req, db)
        if (!uid) return fallo(req, 'no_autenticado', 'Inicia sesión para emitir')
        const pistas = validarPistas(p.pistas)
        if (!pistas || !esSdp(p.sdp)) return fallo(req, 'peticion_invalida', 'Oferta o pistas no válidas')
        const { data: club } = await db.rpc('directo_cf_club_de', { p_uid: uid })
        if (!club) return fallo(req, 'no_elegible', 'Solo el gestor de un club Club Pro verificado puede emitir por Cloudflare')
        // Reconexión del emisor: con `directo` (suyo y activo) se sustituye la sesión de Cloudflare y se conserva el mismo id (el enlace no cambia).
        let reutiliza: string | null = null
        if (esUuid(p.directo)) {
          const { data: prev } = await db.from('directos_cf').select('id').eq('id', p.directo).eq('emisor_id', uid).eq('estado', 'activo').maybeSingle()
          reutiliza = prev?.id ?? null
        }
        // un único directo activo por emisor
        let cierre = db.from('directos_cf').update({ estado: 'terminado', terminado_en: new Date().toISOString() }).eq('emisor_id', uid).eq('estado', 'activo')
        if (reutiliza) cierre = cierre.neq('id', reutiliza)
        await cierre
        const sesion = await cfCrearSesion(cfg)
        const r = await cfPublicar(cfg, sesion, p.sdp, pistas)
        if (reutiliza) {
          const { error } = await db.from('directos_cf').update({ cf_session_id: sesion, pistas: r.pistas, ultimo_latido: new Date().toISOString() }).eq('id', reutiliza)
          if (error) throw new Error('No se pudo actualizar el directo')
          return responder(req, { ok: true, directo: reutiliza, sdp: r.sdp })
        }
        const { data, error } = await db.from('directos_cf').insert({ emisor_id: uid, club_id: club, cf_session_id: sesion, pistas: r.pistas }).select('id').single()
        if (error) throw new Error('No se pudo registrar el directo')
        return responder(req, { ok: true, directo: data.id, sdp: r.sdp })
      }
      case 'estado': {
        const uid = await usuarioDe(req, db)
        if (!uid) return fallo(req, 'no_autenticado', 'Inicia sesión')
        if (!esUuid(p.directo)) return fallo(req, 'peticion_invalida', 'Directo no válido')
        const { data: d } = await db.from('directos_cf').select('id, estado').eq('id', p.directo).eq('emisor_id', uid).maybeSingle()
        if (!d) return fallo(req, 'no_activo', 'Directo no encontrado')
        if (d.estado === 'activo') await db.from('directos_cf').update({ ultimo_latido: new Date().toISOString() }).eq('id', d.id)
        const { data: r } = await db.rpc('directo_cf_resumen', { p_directo: d.id })
        return responder(req, { ok: true, espectadores: r?.espectadores ?? 0, usoSegundos: r?.uso_segundos ?? 0, cupoSegundos: r?.cupo_segundos ?? 0, maxEspectadores: r?.max_espectadores ?? 0 })
      }
      case 'terminar': {
        const uid = await usuarioDe(req, db)
        if (!uid) return fallo(req, 'no_autenticado', 'Inicia sesión')
        if (!esUuid(p.directo)) return fallo(req, 'peticion_invalida', 'Directo no válido')
        const { data: d } = await db.from('directos_cf').select('id, cf_session_id, pistas, estado').eq('id', p.directo).eq('emisor_id', uid).maybeSingle()
        if (!d) return fallo(req, 'no_activo', 'Directo no encontrado')
        await db.from('directos_cf').update({ estado: 'terminado', terminado_en: new Date().toISOString() }).eq('id', d.id)
        const mids = (Array.isArray(d.pistas) ? d.pistas : []).map((x: { mid?: string }) => x.mid).filter((m: unknown): m is string => typeof m === 'string')
        if (d.estado === 'activo' && mids.length) await cfCerrarPistas(cfg, d.cf_session_id, mids).catch(() => undefined) // mejor esfuerzo
        return responder(req, { ok: true })
      }
      case 'ver': {
        if (!esUuid(p.directo)) return fallo(req, 'peticion_invalida', 'Directo no válido')
        const espectador = crypto.randomUUID()
        const { data: codigo, error } = await db.rpc('directo_cf_unirse', { p_directo: p.directo, p_sesion: espectador, p_cf_session: null })
        if (error) throw new Error('No se pudo comprobar el cupo')
        if (codigo === 'lleno') return fallo(req, 'lleno', 'Este directo está lleno')
        if (codigo === 'cupo_mes') return fallo(req, 'cupo_mes', 'Cupo mensual del club agotado')
        if (codigo !== 'ok') return fallo(req, 'no_activo', 'El directo no está activo')
        try {
          const { data: d } = await db.from('directos_cf').select('cf_session_id, pistas').eq('id', p.directo).single()
          const nombres = (Array.isArray(d.pistas) ? d.pistas : []).map((x: { trackName?: string }) => x.trackName).filter((n: unknown): n is string => typeof n === 'string')
          if (!nombres.length) throw new Error('Directo sin pistas')
          const sesion = await cfCrearSesion(cfg)
          const r = await cfSuscribir(cfg, sesion, d.cf_session_id, nombres)
          await db.from('directos_cf_espectadores').update({ cf_session_id: sesion }).eq('directo_id', p.directo).eq('espectador_sesion', espectador)
          return responder(req, { ok: true, sesion: espectador, sdp: r.sdp })
        } catch (e) {
          await db.from('directos_cf_espectadores').delete().eq('directo_id', p.directo).eq('espectador_sesion', espectador) // libera el hueco
          throw e
        }
      }
      case 'responder': {
        if (!esUuid(p.directo) || !esUuid(p.sesion) || !esSdp(p.sdp)) return fallo(req, 'peticion_invalida', 'Respuesta no válida')
        const { data: e } = await db.from('directos_cf_espectadores').select('cf_session_id').eq('directo_id', p.directo).eq('espectador_sesion', p.sesion).maybeSingle()
        if (!e?.cf_session_id) return fallo(req, 'no_activo', 'Sesión desconocida')
        await cfRenegociar(cfg, e.cf_session_id, p.sdp)
        return responder(req, { ok: true })
      }
      case 'latido': {
        if (!esUuid(p.directo) || !esUuid(p.sesion)) return fallo(req, 'peticion_invalida', 'Latido no válido')
        const { data: codigo, error } = await db.rpc('directo_cf_latido', { p_directo: p.directo, p_sesion: p.sesion })
        if (error) throw new Error('No se pudo registrar el latido')
        if (codigo === 'cupo_mes') return fallo(req, 'cupo_mes', 'Cupo mensual del club agotado')
        if (codigo !== 'ok') return fallo(req, 'no_activo', 'El directo no está activo')
        return responder(req, { ok: true })
      }
      default:
        return fallo(req, 'peticion_invalida', 'Acción desconocida')
    }
  } catch (e) {
    const mensaje = e instanceof ErrorCf ? e.message : 'Error interno'
    console.error('directo:', mensaje) // nunca se registra el token ni cuerpos de Cloudflare
    return fallo(req, 'cf_error', mensaje)
  }
}

// Arranque en Supabase (Deno). En las pruebas (Node/Vitest) este módulo solo se importa y no arranca nada.
if (typeof Deno !== 'undefined' && typeof Deno.serve === 'function') {
  const spec = 'npm:@supabase/supabase-js@2'
  const { createClient } = await import(/* @vite-ignore */ spec)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const appId = Deno.env.get('CF_REALTIME_APP_ID')
  const token = Deno.env.get('CF_REALTIME_APP_TOKEN')
  const cfg: ConfigCf | null = appId && token ? { appId, token } : null
  Deno.serve((req: Request) => procesar(req, db, cfg))
}
