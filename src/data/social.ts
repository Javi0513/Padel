/**
 * Amigos, invitaciones, mensajes directos y peñas: acciones y almacenamiento.
 * Con Supabase usa las tablas y funciones de 0006_social.sql (y Realtime); sin él (modo local/demo) todo vive en
 * localStorage con datos de ejemplo (amigos, una solicitud, una invitación y la peña «Los del jueves») y se simula
 * que los demás responden. Si el servidor aún no tiene la migración, `disponible` queda en false y las secciones
 * sociales se ocultan sin errores.
 */
import { dispararEnvio, esErrorNoDisponible } from '../lib/push'
import { modoRemoto, supabase } from '../lib/supabase'
import { traducirErrorSocial, type InvitacionPartido, type SolicitudAmistad } from '../lib/amistad'
import type { Conversacion } from '../lib/conversaciones'
import { parOrdenado } from '../lib/conversaciones'
import { normalizarCodigo } from '../lib/enlacesSociales'
import { MAX_MIEMBROS_PENA, siguienteAdmin, validarPena, type DatosPena, type InvitacionPena, type Pena } from '../lib/penas'
import { avisar } from './avisos'
import { mostrarLimite } from './limites'
import { limiteDeError } from '../lib/planes'
import { asegurarPartidosRetosDemo, sembrarRetosDemo } from './retosDemo'
import type { Reto } from '../lib/retos'
import { restablecerChatDemo } from './chat'
import { getState, setState } from './store'
import { getSocial, ponerSocial, recordarDisponible, recordarRetosDisponible, socialVacio, type EstadoSocial } from './socialEstado'
import { programarRefresco } from './sync'
import { DEMO_ID, type Match, type OpenMatch } from './types'
import { clave } from '../lib/entorno'

export type Res<T = void> = { ok: true; valor: T } | { ok: false; error: string }
export const ok = <T,>(valor: T): Res<T> => ({ ok: true, valor })
export const fallo = (error: string): Res<never> => ({ ok: false, error })

export const uidSocial = (p: string) => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${p}${Date.now().toString(36)}${Math.random().toString(16).slice(2, 8)}`)
export const ahoraIso = () => new Date().toISOString()
export const nombrePila = (id: string) => getState().players.find((p) => p.id === id)?.nombre.split(' ')[0] ?? 'Alguien'

/* ====================================================================== */
/* Usuario actual: arranca (o detiene) la carga según el modo               */
/* ====================================================================== */

let usuario: string | null = null
/** Jugador de la sesión social (null sin sesión) */
export const usuarioSocial = () => usuario

/** Llamar al cambiar de sesión (App.tsx). Con servidor carga y escucha Realtime; sin él carga los datos de demo. */
export function fijarUsuarioSocial(id: string | null) {
  if (usuario === id) return
  detenerRemoto()
  usuario = id
  ponerSocial(() => ({ ...socialVacio(), yo: id, disponible: modoRemoto ? getSocial().disponible : true, retosDisponible: modoRemoto ? getSocial().retosDisponible : true }))
  if (!id) return
  if (modoRemoto) iniciarRemoto(id)
  else cargarDemoUsuario(id)
}

/* ====================================================================== */
/* Modo demo (localStorage)                                                */
/* ====================================================================== */

type DatosDemo = Pick<EstadoSocial, 'amigos' | 'recibidas' | 'enviadas' | 'bloqueados' | 'invitacionesPartido' | 'conversaciones' | 'penas' | 'invitacionesPena' | 'retos'> & {
  /** Códigos de invitación creados: código -> id de peña */
  codigos: Record<string, string>
}
const CLAVE_DEMO = clave('palazo-social-demo-v2')
export const DEMO_PENA_ID = 'pena-jueves'
export const DEMO_CODIGO_PENA = 'GETAFE26'
let demoTodos: Record<string, DatosDemo> | null = null

const vacioDemo = (): DatosDemo => ({ amigos: [], recibidas: [], enviadas: [], bloqueados: [], invitacionesPartido: [], conversaciones: [], penas: [], invitacionesPena: [], retos: [], codigos: {} })

function leerDemo(): Record<string, DatosDemo> {
  if (demoTodos) return demoTodos
  try {
    const raw = JSON.parse(localStorage.getItem(CLAVE_DEMO) ?? 'null') as Record<string, DatosDemo> | null
    if (raw && typeof raw === 'object') demoTodos = raw
  } catch { /* se siembra de nuevo */ }
  return (demoTodos ??= {})
}
const guardarDemo = () => { try { localStorage.setItem(CLAVE_DEMO, JSON.stringify(demoTodos ?? {})) } catch { /* sin almacenamiento */ } }

export const demoActual = (): DatosDemo => leerDemo()[usuario ?? ''] ?? vacioDemo()
export function mutarDemo(f: (d: DatosDemo) => DatosDemo) {
  if (!usuario) return
  leerDemo()[usuario] = f(demoActual())
  guardarDemo()
  publicarDemo()
}
function publicarDemo() {
  const { codigos: _c, ...datos } = demoActual()
  void _c
  ponerSocial((e) => ({ ...e, ...datos, disponible: true, cargado: true }))
}

const par = (x: string, y: string): Conversacion => {
  const [a, b] = parOrdenado(x, y)
  return { id: `conv-${a}-${b}`, a, b, creadaEn: ahoraIso() }
}

/** Datos de ejemplo de la cuenta demo: amigos, una solicitud, una invitación a partido y a peña, y la peña «Los del jueves». */
function sembrarDemo(): DatosDemo {
  const { players, abiertos } = getState()
  const hay = (id: string) => players.some((p) => p.id === id)
  const hace = (dias: number) => new Date(Date.now() - dias * 86400000).toISOString()
  const amigos = ['p3', 'p5', 'p7', 'p9', 'p11'].filter(hay)
  const candidato = abiertos.find((o) => o.creador !== DEMO_ID && !o.penaId && !o.jugadores.includes(DEMO_ID) && o.jugadores.length < 4 && (players[0].nivel >= o.nivelMin && players[0].nivel <= o.nivelMax))
    ?? abiertos.find((o) => o.creador !== DEMO_ID && !o.penaId && !o.jugadores.includes(DEMO_ID) && o.jugadores.length < 4)
  if (candidato && !amigos.includes(candidato.creador)) amigos.push(candidato.creador)
  const solicitante = ['p14', 'p15', 'p16', 'p17'].find((id) => hay(id) && !amigos.includes(id))
  const miembros = [DEMO_ID, ...amigos.slice(0, 5)]
  const resto = players.filter((p) => p.id !== DEMO_ID && !miembros.includes(p.id) && p.id !== 'eliminado')
  while (miembros.length < 6 && resto.length) miembros.push(resto.shift()!.id)
  const quien9 = amigos.includes('p9') ? 'p9' : amigos[0]
  const d: DatosDemo = {
    amigos,
    recibidas: solicitante ? [{ id: 'sol-demo-1', de: solicitante, para: DEMO_ID, creadaEn: hace(0.2) }] : [],
    enviadas: [],
    bloqueados: [],
    invitacionesPartido: candidato ? [{ id: 'invp-demo-1', partidoId: candidato.id, de: candidato.creador, para: DEMO_ID, creadaEn: hace(0.05) }] : [],
    conversaciones: ['p3', 'p5'].filter((i) => amigos.includes(i)).map((i) => ({ ...par(DEMO_ID, i), creadaEn: hace(20) })),
    penas: [{
      id: DEMO_PENA_ID, nombre: 'Los del jueves', emoji: '🔥', color: '#7a4cc2', ciudad: 'Madrid', descripcion: 'Pádel cada jueves a las 20:30 en Chamartín. Pica, bromas y revancha.',
      creador: DEMO_ID, creadaEn: hace(120), miembros: miembros.map((id, i) => ({ id, rol: i === 0 ? 'admin' as const : 'miembro' as const, desde: hace(120 - i) })),
    }],
    invitacionesPena: quien9 ? [{ id: 'invpena-demo-1', penaId: 'pena-getafe', de: quien9, nombre: 'Raquetas de Getafe', emoji: '🌵', color: '#d2561c', ciudad: 'Getafe', miembros: 8, creadaEn: hace(1) }] : [],
    retos: sembrarRetosDemo(amigos),
    codigos: {},
  }
  return d
}

/**
 * Partidos de ejemplo entre los miembros de «Los del jueves» (para el ranking y el historial) y un partido abierto solo para la peña.
 * Se añaden al estado principal una sola vez (por id) y se recuperan si se restablecen los datos de prueba.
 */
function asegurarPartidosPenaDemo(d: DatosDemo) {
  const pena = d.penas.find((p) => p.id === DEMO_PENA_ID)
  if (!pena || pena.miembros.length < 6) return
  const m = pena.miembros.map((x) => x.id)
  const s = getState()
  const faltan = (id: string) => !s.matches.some((x) => x.id === id)
  const guion: { dias: number; a: [number, number]; b: [number, number]; ganador: 'A' | 'B'; sets: [number, number][] }[] = [
    { dias: 4, a: [0, 1], b: [2, 3], ganador: 'A', sets: [[6, 4], [6, 3]] },
    { dias: 11, a: [0, 4], b: [1, 5], ganador: 'B', sets: [[4, 6], [6, 4], [3, 6]] },
    { dias: 18, a: [2, 5], b: [0, 3], ganador: 'B', sets: [[3, 6], [4, 6]] },
    { dias: 25, a: [1, 4], b: [3, 5], ganador: 'A', sets: [[7, 5], [6, 4]] },
    { dias: 38, a: [0, 2], b: [4, 5], ganador: 'A', sets: [[6, 2], [6, 4]] },
    { dias: 52, a: [1, 3], b: [0, 5], ganador: 'B', sets: [[5, 7], [6, 3], [4, 6]] },
    { dias: 66, a: [0, 1], b: [4, 5], ganador: 'A', sets: [[6, 3], [7, 5]] },
    { dias: 80, a: [2, 4], b: [1, 3], ganador: 'B', sets: [[4, 6], [2, 6]] },
    { dias: 130, a: [0, 5], b: [2, 3], ganador: 'A', sets: [[6, 1], [6, 2]] },
  ]
  const nuevos: Match[] = guion.map((g, i) => {
    const A: [string, string] = [m[g.a[0]], m[g.a[1]]]
    const B: [string, string] = [m[g.b[0]], m[g.b[1]]]
    const ganan = g.ganador === 'A' ? A : B
    const pierden = g.ganador === 'A' ? B : A
    const cambio: Record<string, number> = {}
    for (const j of ganan) cambio[j] = 0.08
    for (const j of pierden) cambio[j] = -0.06
    return {
      id: `mpena${i + 1}`, fecha: new Date(Date.now() - g.dias * 86400000 - 3600000).toISOString(), parejaA: A, parejaB: B, sets: g.sets, ganador: g.ganador,
      estado: 'finalizado' as const, tipo: 'competitivo' as const, club: 'Club Pádel Chamartín', pista: `Pista ${(i % 4) + 1}`, confirmacion: 'confirmado' as const, cambioNivel: cambio,
    }
  }).filter((x) => faltan(x.id))
  const fecha = new Date(Date.now() + 3 * 86400000)
  fecha.setUTCHours(19, 30, 0, 0)
  const abierto: OpenMatch = {
    id: 'opena1', creador: m[1], fecha: fecha.toISOString(), club: 'Club Pádel Chamartín', lat: 40.46, lng: -3.68, nivelMin: 3, nivelMax: 6,
    jugadores: [m[1], m[2]], tipo: 'amistoso', duracionMin: 90, penaId: DEMO_PENA_ID, solicitudes: [],
  }
  const faltaAbierto = !s.abiertos.some((o) => o.id === abierto.id)
  if (nuevos.length || faltaAbierto) setState((x) => ({ ...x, matches: [...x.matches, ...nuevos], abiertos: faltaAbierto ? [...x.abiertos, abierto] : x.abiertos }))
}

function cargarDemoUsuario(id: string) {
  const todos = leerDemo()
  if (!todos[id]) { todos[id] = id === DEMO_ID ? sembrarDemo() : vacioDemo(); guardarDemo() }
  // Demos guardadas antes de la v0.14 no tienen retos: se siembran una vez.
  if (!Array.isArray(todos[id].retos)) { todos[id].retos = id === DEMO_ID ? sembrarRetosDemo(todos[id].amigos) : []; guardarDemo() }
  asegurarPartidosPenaDemo(todos[id])
  if (id === DEMO_ID) asegurarPartidosRetosDemo(todos[id].retos)
  publicarDemo()
}

/** Restablece los datos sociales de la demo (se llama junto a «Restablecer datos de prueba»). */
export function restablecerSocialDemo() {
  if (modoRemoto) return
  demoTodos = {}
  guardarDemo()
  if (usuario) { const id = usuario; usuario = null; fijarUsuarioSocial(id) }
  restablecerChatDemo()
}

/* ====================================================================== */
/* Servidor                                                                */
/* ====================================================================== */

let canal: { unsubscribe: () => unknown } | null = null
let temporizador: ReturnType<typeof setTimeout> | undefined
let cargando: Promise<void> | null = null

const TABLAS_RETOS = ['retos', 'reto_plazas']
const TABLAS_SOCIAL = ['amistades', 'solicitudes_amistad', 'invitaciones_partido', 'conversaciones', 'penas', 'pena_miembros', 'pena_invitaciones']

function marcarDisponible(v: boolean) {
  recordarDisponible(v)
  if (getSocial().disponible !== v) ponerSocial((e) => ({ ...e, disponible: v }))
}

function detenerRemoto() {
  canal?.unsubscribe()
  canal = null
  clearTimeout(temporizador)
  if (typeof window !== 'undefined') {
    window.removeEventListener('online', alVolver)
    document.removeEventListener('visibilitychange', alVolver)
  }
}

function alVolver() { if (document.visibilityState === 'visible') void refrescarSocial() }

function iniciarRemoto(id: string) {
  void refrescarSocial().then(() => {
    if (usuario !== id || getSocial().disponible !== true || canal || !supabase) return
    let c = supabase.channel('palazo-social')
    for (const table of [...TABLAS_SOCIAL, ...(getSocial().retosDisponible === true ? TABLAS_RETOS : [])]) c = c.on('postgres_changes', { event: '*', schema: 'public', table }, () => programarRefrescoSocial())
    c.subscribe()
    canal = c
    window.addEventListener('online', alVolver)
    document.addEventListener('visibilitychange', alVolver)
  })
}

const programarRefrescoSocial = (ms = 400) => { clearTimeout(temporizador); temporizador = setTimeout(() => void refrescarSocial(), ms) }

interface FilaPena { id: string; nombre: string; emoji: string; color: string; ciudad: string; descripcion: string; creador: string | null; creado_en: string }
interface FilaMiembro { pena_id: string; usuario: string; rol: 'admin' | 'miembro'; creado_en: string }

const filas = <T,>(r: { data: unknown; error: unknown }): T[] => { if (r.error) throw r.error; return (r.data ?? []) as T[] }

interface FilaReto {
  id: string; retador: string; retado: string; fecha: string | null; fecha_propuesta: string | null; club: string | null; tipo: 'amistoso' | 'competitivo'; mensaje: string
  pena_id: string | null; revancha_de: string | null; estado: Reto['estado']; partido_id: string | null; match_id: string | null; creado_en: string; actualizado_en: string
}
interface FilaPlaza { reto_id: string; usuario: string; lado: 'A' | 'B'; estado: 'pendiente' | 'aceptado' | 'rechazado' }

/** Lee mis retos (null si la migración 0007 no está aplicada o falla: el resto de lo social sigue funcionando). */
async function cargarRetos(sb: NonNullable<typeof supabase>, yo: string): Promise<Reto[] | null> {
  try {
    const [r, p] = await Promise.all([
      sb.from('retos').select('id, retador, retado, fecha, fecha_propuesta, club, tipo, mensaje, pena_id, revancha_de, estado, partido_id, match_id, creado_en, actualizado_en').order('actualizado_en', { ascending: false }).limit(200),
      sb.from('reto_plazas').select('reto_id, usuario, lado, estado'),
    ])
    const fr = filas<FilaReto>(r)
    const fp = filas<FilaPlaza>(p)
    if (usuario !== yo) return null
    recordarRetosDisponible(true)
    return fr.map((x): Reto => ({
      id: x.id, retador: x.retador, retado: x.retado, fecha: x.fecha, fechaPropuesta: x.fecha_propuesta, club: x.club, tipo: x.tipo, mensaje: x.mensaje,
      penaId: x.pena_id, revanchaDe: x.revancha_de, estado: x.estado, creadoEn: x.creado_en, actualizadoEn: x.actualizado_en, partidoId: x.partido_id, matchId: x.match_id,
      plazas: fp.filter((q) => q.reto_id === x.id).map((q) => ({ id: q.usuario, lado: q.lado, estado: q.estado })),
    }))
  } catch (e) {
    if (esErrorNoDisponible(e)) { recordarRetosDisponible(false); ponerSocial((s) => ({ ...s, retosDisponible: false })) }
    return null
  }
}

/** Vuelve a leer todo lo social del servidor. */
export async function refrescarSocial(): Promise<void> {
  if (!modoRemoto || !supabase || !usuario) return
  if (cargando) return cargando
  const yo = usuario
  const sb = supabase
  cargando = (async () => {
    try {
      const [am, sol, blq, invp, conv, penas, miem, invpena] = await Promise.all([
        sb.from('amistades').select('usuario_a, usuario_b'),
        sb.from('solicitudes_amistad').select('id, de, para, creado_en'),
        sb.from('bloqueos').select('bloqueado'),
        sb.from('invitaciones_partido').select('id, partido_id, de, para, creado_en').eq('estado', 'pendiente').eq('para', yo),
        sb.from('conversaciones').select('id, usuario_a, usuario_b, creado_en'),
        sb.from('penas').select('id, nombre, emoji, color, ciudad, descripcion, creador, creado_en'),
        sb.from('pena_miembros').select('pena_id, usuario, rol, creado_en'),
        sb.rpc('pena_invitaciones_mias'),
      ])
      const amistades = filas<{ usuario_a: string; usuario_b: string }>(am)
      const solicitudes = filas<{ id: string; de: string; para: string; creado_en: string }>(sol).map((s): SolicitudAmistad => ({ id: s.id, de: s.de, para: s.para, creadaEn: s.creado_en }))
      const miembros = filas<FilaMiembro>(miem)
      if (usuario !== yo) return
      marcarDisponible(true)
      const retos = await cargarRetos(sb, yo)
      if (usuario !== yo) return
      ponerSocial((e) => ({
        ...(retos ? { retos, retosDisponible: true } : {}),
        ...e, cargado: true,
        amigos: amistades.map((a) => (a.usuario_a === yo ? a.usuario_b : a.usuario_a)),
        recibidas: solicitudes.filter((s) => s.para === yo),
        enviadas: solicitudes.filter((s) => s.de === yo),
        bloqueados: filas<{ bloqueado: string }>(blq).map((b) => b.bloqueado),
        invitacionesPartido: filas<{ id: string; partido_id: string; de: string; para: string; creado_en: string }>(invp).map((i): InvitacionPartido => ({ id: i.id, partidoId: i.partido_id, de: i.de, para: i.para, creadaEn: i.creado_en })),
        conversaciones: filas<{ id: string; usuario_a: string; usuario_b: string; creado_en: string }>(conv).map((c): Conversacion => ({ id: c.id, a: c.usuario_a, b: c.usuario_b, creadaEn: c.creado_en })),
        penas: filas<FilaPena>(penas).map((p): Pena => ({
          id: p.id, nombre: p.nombre, emoji: p.emoji, color: p.color, ciudad: p.ciudad, descripcion: p.descripcion, creador: p.creador, creadaEn: p.creado_en,
          miembros: miembros.filter((m) => m.pena_id === p.id).map((m) => ({ id: m.usuario, rol: m.rol, desde: m.creado_en })),
        })),
        invitacionesPena: filas<{ id: string; pena_id: string; de: string; nombre: string; emoji: string; color: string; ciudad: string; miembros: number; creado_en: string }>(invpena)
          .map((i): InvitacionPena => ({ id: i.id, penaId: i.pena_id, de: i.de, nombre: i.nombre, emoji: i.emoji, color: i.color, ciudad: i.ciudad, miembros: i.miembros, creadaEn: i.creado_en })),
      }))
    } catch (e) {
      if (esErrorNoDisponible(e)) marcarDisponible(false)
    } finally {
      cargando = null
    }
  })()
  return cargando
}

/** Llama a una función del servidor y refresca lo social. Los errores salen traducidos. */
export async function rpc<T = unknown>(nombre: string, args: Record<string, unknown>): Promise<Res<T>> {
  if (!supabase) return fallo('No disponible sin servidor.')
  try {
    const { data, error } = await supabase.rpc(nombre, args)
    if (error) throw error
    dispararEnvio()
    void refrescarSocial()
    return ok(data as T)
  } catch (e) {
    if (esErrorNoDisponible(e)) marcarDisponible(false)
    const lim = limiteDeError(e)
    if (lim) mostrarLimite(lim)
    return fallo(traducirErrorSocial(e))
  }
}

/* ====================================================================== */
/* Amigos                                                                  */
/* ====================================================================== */

/** Envía la solicitud. Si el otro ya te la había enviado, ya sois amigos. */
export async function solicitarAmistad(id: string): Promise<Res<'solicitada' | 'amigos'>> {
  if (modoRemoto) return rpc<'solicitada' | 'amigos'>('amistad_solicitar', { p_para: id })
  const d = demoActual()
  if (d.bloqueados.includes(id)) return fallo('Has bloqueado a este jugador.')
  if (d.amigos.includes(id)) return ok('amigos')
  const yo = usuario!
  const cruzada = d.recibidas.find((s) => s.de === id)
  if (cruzada) {
    mutarDemo((x) => ({ ...x, amigos: [...x.amigos, id], recibidas: x.recibidas.filter((s) => s.id !== cruzada.id) }))
    return ok('amigos')
  }
  if (d.enviadas.some((s) => s.para === id)) return ok('solicitada')
  mutarDemo((x) => ({ ...x, enviadas: [...x.enviadas, { id: uidSocial('sol'), de: yo, para: id, creadaEn: ahoraIso() }] }))
  // Simulación: la otra persona acepta a los 3 segundos.
  setTimeout(() => {
    if (usuario !== yo || !demoActual().enviadas.some((s) => s.para === id)) return
    mutarDemo((x) => ({ ...x, enviadas: x.enviadas.filter((s) => s.para !== id), amigos: x.amigos.includes(id) ? x.amigos : [...x.amigos, id] }))
    avisar(`${nombrePila(id)} ha aceptado tu solicitud de amistad`)
  }, 3000)
  return ok('solicitada')
}

export async function responderAmistad(solicitudId: string, aceptar: boolean): Promise<Res> {
  if (modoRemoto) {
    const r = await rpc('amistad_responder', { p_solicitud: solicitudId, p_aceptar: aceptar })
    return r.ok ? ok(undefined) : r
  }
  const s = demoActual().recibidas.find((x) => x.id === solicitudId)
  if (!s) return ok(undefined)
  mutarDemo((x) => ({ ...x, recibidas: x.recibidas.filter((r) => r.id !== solicitudId), amigos: aceptar && !x.amigos.includes(s.de) ? [...x.amigos, s.de] : x.amigos }))
  return ok(undefined)
}

export async function cancelarSolicitudAmistad(paraId: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('amistad_cancelar', { p_para: paraId }); return r.ok ? ok(undefined) : r }
  mutarDemo((x) => ({ ...x, enviadas: x.enviadas.filter((s) => s.para !== paraId) }))
  return ok(undefined)
}

export async function eliminarAmigo(id: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('amistad_eliminar', { p_amigo: id }); return r.ok ? ok(undefined) : r }
  mutarDemo((x) => ({ ...x, amigos: x.amigos.filter((a) => a !== id) }))
  return ok(undefined)
}

/** Bloquear: deshace la amistad y las solicitudes; el bloqueado no puede escribirte ni enviarte solicitudes. */
export async function bloquearJugador(id: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('bloquear', { p_usuario: id }); return r.ok ? ok(undefined) : r }
  mutarDemo((x) => ({
    ...x, amigos: x.amigos.filter((a) => a !== id), enviadas: x.enviadas.filter((s) => s.para !== id), recibidas: x.recibidas.filter((s) => s.de !== id),
    bloqueados: x.bloqueados.includes(id) ? x.bloqueados : [...x.bloqueados, id],
  }))
  return ok(undefined)
}

export async function desbloquearJugador(id: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('desbloquear', { p_usuario: id }); return r.ok ? ok(undefined) : r }
  mutarDemo((x) => ({ ...x, bloqueados: x.bloqueados.filter((b) => b !== id) }))
  return ok(undefined)
}

/** Abre (o crea) la conversación directa con un amigo y devuelve su id. */
export async function abrirConversacion(amigoId: string): Promise<Res<string>> {
  const yo = usuario
  if (!yo) return fallo('No hay sesión.')
  const existente = getSocial().conversaciones.find((c) => (c.a === yo && c.b === amigoId) || (c.b === yo && c.a === amigoId))
  if (existente) return ok(existente.id)
  if (modoRemoto) {
    const r = await rpc<string>('conversacion_abrir', { p_amigo: amigoId })
    if (r.ok) ponerSocial((e) => (e.conversaciones.some((c) => c.id === r.valor) ? e : { ...e, conversaciones: [...e.conversaciones, { id: r.valor, ...(() => { const [a, b] = parOrdenado(yo, amigoId); return { a, b } })(), creadaEn: ahoraIso() }] }))
    return r
  }
  if (!demoActual().amigos.includes(amigoId)) return fallo('Solo puedes escribir a tus amigos.')
  const c = par(yo, amigoId)
  mutarDemo((x) => ({ ...x, conversaciones: [...x.conversaciones, c] }))
  return ok(c.id)
}

/* ====================================================================== */
/* Invitaciones a partidos abiertos                                        */
/* ====================================================================== */

/** Invita a varios amigos a un partido abierto. Devuelve cuántas invitaciones se enviaron. */
export async function invitarAPartido(partidoId: string, paraIds: string[]): Promise<Res<number>> {
  if (paraIds.length === 0) return ok(0)
  if (!modoRemoto) return ok(paraIds.length)
  let enviadas = 0
  let primero = ''
  for (const para of paraIds) {
    const r = await rpc('invitacion_partido_enviar', { p_partido: partidoId, p_para: para })
    if (r.ok) enviadas++
    else primero ||= r.error
  }
  return enviadas === 0 ? fallo(primero) : ok(enviadas)
}

/** Acepta (entra como jugador si hay plaza; fuera de tu rango de nivel queda como solicitud) o rechaza. */
export async function responderInvitacionPartido(id: string, aceptar: boolean): Promise<Res<'jugador' | 'solicitud' | 'rechazada'>> {
  if (modoRemoto) {
    const r = await rpc<'jugador' | 'solicitud' | 'rechazada'>('invitacion_partido_responder', { p_invitacion: id, p_aceptar: aceptar })
    if (r.ok) programarRefresco(0)
    else void refrescarSocial()
    return r
  }
  const inv = demoActual().invitacionesPartido.find((i) => i.id === id)
  if (!inv) return fallo('Esa invitación ya no existe.')
  const quitar = () => mutarDemo((x) => ({ ...x, invitacionesPartido: x.invitacionesPartido.filter((i) => i.id !== id) }))
  if (!aceptar) { quitar(); return ok('rechazada') }
  const yo = usuario!
  const o = getState().abiertos.find((x) => x.id === inv.partidoId)
  const yoJ = getState().players.find((p) => p.id === yo)
  if (!o || !yoJ) { quitar(); return fallo('Ese partido ya no está disponible.') }
  if (o.jugadores.includes(yo)) { quitar(); return ok('jugador') }
  if (yoJ.nivel < o.nivelMin || yoJ.nivel > o.nivelMax) {
    setState((s) => ({ ...s, abiertos: s.abiertos.map((x) => (x.id === o.id ? { ...x, solicitudes: [...new Set([...(x.solicitudes ?? []), yo])] } : x)) }))
    quitar()
    return ok('solicitud')
  }
  if (o.jugadores.length >= 4) return fallo('El partido ya está completo.')
  setState((s) => ({ ...s, abiertos: s.abiertos.map((x) => (x.id === o.id ? { ...x, jugadores: [...x.jugadores, yo] } : x)) }))
  quitar()
  return ok('jugador')
}

/* ====================================================================== */
/* Peñas                                                                   */
/* ====================================================================== */

export async function crearPena(datos: DatosPena): Promise<Res<string>> {
  const v = validarPena(datos)
  if (!v.ok) return fallo(Object.values(v.errores)[0] ?? 'Datos no válidos.')
  const d = v.datos
  if (modoRemoto) return rpc<string>('pena_crear', { p_nombre: d.nombre, p_emoji: d.emoji, p_color: d.color, p_ciudad: d.ciudad, p_descripcion: d.descripcion })
  const yo = usuario!
  const pena: Pena = { id: uidSocial('pena'), ...d, creador: yo, creadaEn: ahoraIso(), miembros: [{ id: yo, rol: 'admin', desde: ahoraIso() }] }
  mutarDemo((x) => ({ ...x, penas: [...x.penas, pena] }))
  return ok(pena.id)
}

/** Invita a amigos a la peña (el servidor avisa a cada invitado). */
export async function invitarAPena(penaId: string, paraIds: string[]): Promise<Res<number>> {
  if (paraIds.length === 0) return ok(0)
  if (!modoRemoto) return ok(paraIds.length)
  let n = 0
  let primero = ''
  for (const para of paraIds) {
    const r = await rpc('pena_invitar', { p_pena: penaId, p_para: para })
    if (r.ok) n++
    else primero ||= r.error
  }
  return n === 0 ? fallo(primero) : ok(n)
}

/** Devuelve el id de la peña si acepta (null si rechaza). */
export async function responderInvitacionPena(id: string, aceptar: boolean): Promise<Res<string | null>> {
  if (modoRemoto) return rpc<string | null>('pena_invitacion_responder', { p_invitacion: id, p_aceptar: aceptar })
  const inv = demoActual().invitacionesPena.find((i) => i.id === id)
  if (!inv) return fallo('Esa invitación ya no existe.')
  const yo = usuario!
  if (!aceptar) { mutarDemo((x) => ({ ...x, invitacionesPena: x.invitacionesPena.filter((i) => i.id !== id) })); return ok(null) }
  const pena: Pena = {
    id: inv.penaId, nombre: inv.nombre, emoji: inv.emoji, color: inv.color, ciudad: inv.ciudad, descripcion: 'Peña de ejemplo', creador: inv.de, creadaEn: ahoraIso(),
    miembros: [{ id: inv.de, rol: 'admin', desde: ahoraIso() }, { id: yo, rol: 'miembro', desde: ahoraIso() }],
  }
  mutarDemo((x) => ({ ...x, invitacionesPena: x.invitacionesPena.filter((i) => i.id !== id), penas: x.penas.some((p) => p.id === pena.id) ? x.penas : [...x.penas, pena] }))
  return ok(pena.id)
}

/** Código de invitación a la peña (solo admin; el anterior queda revocado). */
export async function crearCodigoPena(penaId: string): Promise<Res<string>> {
  if (modoRemoto) return rpc<string>('pena_codigo_crear', { p_pena: penaId })
  const codigo = uidSocial('').replace(/[^a-z0-9]/gi, '').slice(0, 8).toUpperCase().padEnd(8, 'X')
  mutarDemo((x) => ({ ...x, codigos: { ...Object.fromEntries(Object.entries(x.codigos).filter(([, p]) => p !== penaId)), [codigo]: penaId } }))
  return ok(codigo)
}

export interface InfoCodigoPena { penaId: string; nombre: string; emoji: string; color: string; ciudad: string; miembros: number; yaMiembro: boolean }

/** Vista previa de la peña a la que da acceso un código (null si no existe o caducó). */
export async function infoCodigoPena(codigo: string): Promise<Res<InfoCodigoPena | null>> {
  const c = normalizarCodigo(codigo)
  if (modoRemoto) {
    const r = await rpc<{ pena_id: string; nombre: string; emoji: string; color: string; ciudad: string; miembros: number; ya_miembro: boolean }[]>('pena_info_codigo', { p_codigo: c })
    if (!r.ok) return r
    const f = r.valor?.[0]
    return ok(f ? { penaId: f.pena_id, nombre: f.nombre, emoji: f.emoji, color: f.color, ciudad: f.ciudad, miembros: f.miembros, yaMiembro: f.ya_miembro } : null)
  }
  const d = demoActual()
  if (c === DEMO_CODIGO_PENA) return ok({ penaId: 'pena-getafe', nombre: 'Raquetas de Getafe', emoji: '🌵', color: '#d2561c', ciudad: 'Getafe', miembros: 8, yaMiembro: d.penas.some((p) => p.id === 'pena-getafe') })
  const penaId = d.codigos[c]
  const p = penaId ? d.penas.find((x) => x.id === penaId) : undefined
  return ok(p ? { penaId: p.id, nombre: p.nombre, emoji: p.emoji, color: p.color, ciudad: p.ciudad, miembros: p.miembros.length, yaMiembro: true } : null)
}

export async function unirsePorCodigo(codigo: string): Promise<Res<string>> {
  const c = normalizarCodigo(codigo)
  if (modoRemoto) return rpc<string>('pena_unirse_codigo', { p_codigo: c })
  const info = await infoCodigoPena(c)
  if (!info.ok || !info.valor) return fallo('El código no es válido o ha caducado.')
  if (info.valor.yaMiembro) return ok(info.valor.penaId)
  const yo = usuario!
  const v = info.valor
  const pena: Pena = {
    id: v.penaId, nombre: v.nombre, emoji: v.emoji, color: v.color, ciudad: v.ciudad, descripcion: 'Peña de ejemplo', creador: null, creadaEn: ahoraIso(),
    miembros: [{ id: 'p9', rol: 'admin', desde: ahoraIso() }, { id: yo, rol: 'miembro', desde: ahoraIso() }],
  }
  mutarDemo((x) => ({ ...x, penas: [...x.penas, pena], invitacionesPena: x.invitacionesPena.filter((i) => i.penaId !== v.penaId) }))
  return ok(v.penaId)
}

export async function salirPena(penaId: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('pena_salir', { p_pena: penaId }); return r.ok ? ok(undefined) : r }
  const yo = usuario!
  mutarDemo((x) => ({
    ...x,
    penas: x.penas.flatMap((p) => {
      if (p.id !== penaId) return [p]
      const sig = siguienteAdmin(p, yo)
      const miembros = p.miembros.filter((m) => m.id !== yo).map((m) => (m.id === sig ? { ...m, rol: 'admin' as const } : m))
      return miembros.length ? [{ ...p, miembros }] : []
    }),
  }))
  return ok(undefined)
}

export async function expulsarDePena(penaId: string, id: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('pena_expulsar', { p_pena: penaId, p_usuario: id }); return r.ok ? ok(undefined) : r }
  mutarDemo((x) => ({ ...x, penas: x.penas.map((p) => (p.id === penaId ? { ...p, miembros: p.miembros.filter((m) => m.id !== id) } : p)) }))
  return ok(undefined)
}

/** El admin cede el cargo a otro miembro y pasa a ser miembro. */
export async function cederAdminPena(penaId: string, id: string): Promise<Res> {
  if (modoRemoto) { const r = await rpc('pena_ceder_admin', { p_pena: penaId, p_usuario: id }); return r.ok ? ok(undefined) : r }
  const yo = usuario!
  mutarDemo((x) => ({
    ...x, penas: x.penas.map((p) => (p.id === penaId ? { ...p, miembros: p.miembros.map((m) => (m.id === id ? { ...m, rol: 'admin' as const } : m.id === yo ? { ...m, rol: 'miembro' as const } : m)) } : p)),
  }))
  return ok(undefined)
}

export { MAX_MIEMBROS_PENA }
