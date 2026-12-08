// Palazo · Edge Function `push` (Deno). Envía los avisos push pendientes de `notificaciones_cola`.
// Se despliega con «Verify JWT» DESACTIVADO, así que es pública: por eso solo hace cosas inocuas e idempotentes.
//   GET  ?accion=clave  -> { clave } la clave pública VAPID (la función genera el par la primera vez y lo guarda en push_config)
//   POST (sin cuerpo o {"accion":"enviar"}) -> procesa la cola y devuelve { enviados, fallidos, borradas }
// Nunca devuelve la clave privada ni datos de usuarios. Usa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (los inyecta Supabase).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const ORIGENES = ['https://javi0513.github.io']
const SUJETO = 'https://javi0513.github.io/Padel/'
const LOTE = 200
const SIMULTANEOS = 10

// deno-lint-ignore no-explicit-any
const db: any = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

function cabeceras(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? ''
  const permitido = ORIGENES.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)
  return {
    'Access-Control-Allow-Origin': permitido ? o : ORIGENES[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  }
}

function json(req: Request, cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), { status, headers: { ...cabeceras(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
}

interface Vapid { publica: string; privada: string }
let vapidCache: Vapid | null = null

/** Lee las claves VAPID; si no existen las genera y las guarda (carrera segura: gana la primera que se inserta). */
async function vapid(): Promise<Vapid> {
  if (vapidCache) return vapidCache
  const leer = async (): Promise<Vapid | null> => {
    const { data, error } = await db.from('push_config').select('clave, valor').in('clave', ['vapid_publica', 'vapid_privada'])
    if (error) throw new Error(`push_config: ${error.message}`)
    const m = new Map<string, string>((data ?? []).map((f: { clave: string; valor: string }) => [f.clave, f.valor]))
    const publica = m.get('vapid_publica'), privada = m.get('vapid_privada')
    return publica && privada ? { publica, privada } : null
  }
  let v = await leer()
  if (!v) {
    const k = webpush.generateVAPIDKeys()
    const { error } = await db.from('push_config').upsert(
      [{ clave: 'vapid_publica', valor: k.publicKey }, { clave: 'vapid_privada', valor: k.privateKey }],
      { onConflict: 'clave', ignoreDuplicates: true },
    )
    if (error) throw new Error(`push_config: ${error.message}`)
    v = await leer()
  }
  if (!v) throw new Error('sin claves VAPID')
  vapidCache = v
  return v
}

interface Aviso { id: number; usuario: string; titulo: string; cuerpo: string; url: string; etiqueta: string | null }
interface Suscripcion { id: string; endpoint: string; p256dh: string; auth: string }

async function procesarCola(): Promise<{ enviados: number; fallidos: number; borradas: number; avisos: number }> {
  const v = await vapid()
  webpush.setVapidDetails(SUJETO, v.publica, v.privada)

  // Reserva atómica del lote (skip locked): dos ejecuciones simultáneas no envían lo mismo.
  const { data, error } = await db.rpc('push_reclamar', { p_limite: LOTE })
  if (error) throw new Error(`push_reclamar: ${error.message}`)
  const avisos: Aviso[] = data ?? []
  if (!avisos.length) return { enviados: 0, fallidos: 0, borradas: 0, avisos: 0 }

  const usuarios = [...new Set(avisos.map((a) => a.usuario))]
  const { data: subs, error: e2 } = await db.from('push_suscripciones').select('id, usuario, endpoint, p256dh, auth').in('usuario', usuarios)
  if (e2) throw new Error(`push_suscripciones: ${e2.message}`)
  const porUsuario = new Map<string, Suscripcion[]>()
  for (const s of (subs ?? []) as (Suscripcion & { usuario: string })[]) porUsuario.set(s.usuario, [...(porUsuario.get(s.usuario) ?? []), s])

  let enviados = 0, fallidos = 0
  const muertas = new Set<string>()
  const tareas: (() => Promise<void>)[] = []
  for (const a of avisos) {
    const carga = JSON.stringify({ titulo: a.titulo, cuerpo: a.cuerpo, url: a.url, etiqueta: a.etiqueta })
    for (const s of porUsuario.get(a.usuario) ?? []) {
      tareas.push(async () => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, carga, { TTL: 86400, urgency: 'high' })
          enviados++
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode
          if (code === 404 || code === 410) muertas.add(s.id)
          fallidos++
        }
      })
    }
  }
  // Envío con concurrencia limitada
  let i = 0
  await Promise.all(Array.from({ length: SIMULTANEOS }, async () => {
    while (i < tareas.length) await tareas[i++]()
  }))

  // Se marcan todos como enviados (también los de usuarios sin dispositivo o con error temporal: un aviso caducado no sirve).
  const { error: e3 } = await db.from('notificaciones_cola').update({ enviado_en: new Date().toISOString() }).in('id', avisos.map((a) => a.id))
  if (e3) throw new Error(`marcar enviados: ${e3.message}`)
  if (muertas.size) await db.from('push_suscripciones').delete().in('id', [...muertas])
  return { enviados, fallidos, borradas: muertas.size, avisos: avisos.length }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras(req) })
  try {
    const url = new URL(req.url)
    if (req.method === 'GET') {
      if (url.searchParams.get('accion') === 'clave') return json(req, { clave: (await vapid()).publica })
      return json(req, { ok: true })
    }
    if (req.method === 'POST') {
      let accion = 'enviar'
      try {
        const texto = await req.text()
        if (texto) accion = String((JSON.parse(texto) as { accion?: unknown }).accion ?? 'enviar')
      } catch { /* cuerpo vacío o no JSON: se trata como «enviar» */ }
      if (accion !== 'enviar') return json(req, { error: 'accion_desconocida' }, 400)
      return json(req, await procesarCola())
    }
    return json(req, { error: 'metodo_no_permitido' }, 405)
  } catch (e) {
    console.error(e)
    // Sin detalles internos hacia fuera
    return json(req, { error: 'error_interno' }, 500)
  }
})
