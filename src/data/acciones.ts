import { nivelPareja } from '../lib/nivel'
import { MAX_MOTIVO, puedeAnular, puedeConfirmar, puedeCorregir, puedeDisputar } from '../lib/confirmacion'
import { anular, aplicarNiveles, confirmar, confirmarVencidos, corregir, disputar, sellarRegistro, simularRivalesDemo } from '../lib/transiciones'
import { generarParejas } from '../lib/emparejamiento'
import { reproducir, setsFinales, sumarPunto } from '../lib/puntuacion'
import {
  cuadroTerminado, ganadorDeSets, generarEliminatoria, generarPartidosLiguilla, registrarResultadoCuadro,
} from '../lib/torneo'
import {
  aplicarResultadoAbierto, configAbiertoValida, esFormatoGrupos, formarParejasEquilibradas, generarCuadroTorneo, iniciarAbierto, intercambiarJugadores, deshacerParejas,
} from '../lib/torneoAbierto'
import { aplicarResultadoConsolacion } from '../lib/torneoConsolacion'
import { validarSets } from '../lib/reglasPartido'
import {
  aplicarResultado, esFormatoSocial, generarSiguienteRonda, rondaCompleta, validarParticipantes, validarResultado, type EntradaRonda,
} from '../lib/formatosSociales'
import { moverAPapelera, restaurar } from '../lib/papelera'
import { retirarEquipo } from '../lib/liga'
import { getState, setState } from './store'
import { idActual } from './authStore'
import { modoRemoto } from '../lib/supabase'
import { encolar, encolarPerfil, programarRefresco } from './sync'
import { avisar } from './avisos'
import { getClubes } from './clubes'
import { mostrarLimite } from './limites'
import { infoPlanDe, planActual } from './planEstado'
import { planDe, puedeInscribir } from '../lib/planes'
import { clubExentoDePlan } from '../lib/clubes'
import { normalizarPatrocinadores, type Patrocinador } from '../lib/patrocinadores'
import {
  aplicarVista, cabeEnCategoria, categoriasDe, errorIniciarCategoria, estadoAgregado, jugadoresDeTorneo, moverInscrito, separarId, vistaCategoria, eliminarCategoriaVacia,
} from '../lib/categorias'
import {
  type AppState, type DetallePunto, type FormatoTorneo, type Hitos, type Lado, type Match, type OpenMatch, type ConfigSocial, type ConfigAbierto, type OpcionesTorneo, type CategoriaTorneo, type HorarioTorneo, type Pareja, type Player, type SetScore, type TipoPapelera, type TipoPartido, type Tournament,
} from './types'

/** Id nuevo. Con servidor son UUID (columnas uuid de la base de datos). */
export const uid = (prefijo: string) =>
  modoRemoto ? crypto.randomUUID() : `${prefijo}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`

export function actualizarPerfil(patch: Partial<Player>) {
  setState((s) => ({ ...s, players: s.players.map((p) => (p.id === idActual() ? { ...p, ...patch } : p)) }))
  encolarPerfil(idActual(), patch)
}

/* ---------- Partidos abiertos ---------- */

export function apuntarse(id: string) {
  const ME_ID = idActual()
  setState((s) => ({
    ...s,
    abiertos: s.abiertos.map((o) =>
      o.id === id && o.jugadores.length < 4 && !o.jugadores.includes(ME_ID) ? { ...o, jugadores: [...o.jugadores, ME_ID] } : o,
    ),
  }))
  encolar({ t: 'abierto.apuntarse', id })
}

export function desapuntarse(id: string) {
  const ME_ID = idActual()
  setState((s) => ({
    ...s,
    abiertos: s.abiertos
      .map((o) => (o.id === id ? { ...o, jugadores: o.jugadores.filter((j) => j !== ME_ID) } : o))
      .filter((o) => o.jugadores.length > 0),
  }))
  encolar({ t: 'abierto.salir', id })
}

export function crearAbierto(datos: Omit<OpenMatch, 'id' | 'creador' | 'jugadores' | 'solicitudes'>) {
  const ME_ID = idActual()
  const nuevo: OpenMatch = { ...datos, id: uid('o'), creador: ME_ID, jugadores: [ME_ID], solicitudes: [] }
  setState((s) => ({ ...s, abiertos: [nuevo, ...s.abiertos] }))
  encolar({ t: 'abierto.crear', abierto: nuevo })
}

/** Solicita plaza en un partido fuera de tu rango de nivel; queda pendiente hasta que el creador responda. */
export function solicitarPlaza(id: string) {
  const ME_ID = idActual()
  setState((s) => ({
    ...s,
    abiertos: s.abiertos.map((o) =>
      o.id === id && !o.jugadores.includes(ME_ID) && !(o.solicitudes ?? []).includes(ME_ID)
        ? { ...o, solicitudes: [...(o.solicitudes ?? []), ME_ID] }
        : o,
    ),
  }))
  encolar({ t: 'abierto.solicitar', id, jugador: ME_ID })
}

export function cancelarSolicitud(id: string) {
  const ME_ID = idActual()
  setState((s) => ({
    ...s,
    abiertos: s.abiertos.map((o) => (o.id === id ? { ...o, solicitudes: (o.solicitudes ?? []).filter((x) => x !== ME_ID) } : o)),
  }))
  encolar({ t: 'abierto.cancelarSolicitud', id, jugador: ME_ID })
}

/** El creador acepta (si queda plaza) o rechaza una solicitud pendiente. Devuelve false si no había plaza. */
export function resolverSolicitud(id: string, jugadorId: string, aceptar: boolean): boolean {
  let ok = true
  setState((s) => ({
    ...s,
    abiertos: s.abiertos.map((o) => {
      if (o.id !== id || !(o.solicitudes ?? []).includes(jugadorId)) return o
      const solicitudes = (o.solicitudes ?? []).filter((x) => x !== jugadorId)
      if (!aceptar) return { ...o, solicitudes }
      if (o.jugadores.length >= 4) { ok = false; return o }
      return { ...o, solicitudes, jugadores: [...o.jugadores, jugadorId] }
    }),
  }))
  if (ok) encolar({ t: 'abierto.resolver', id, jugador: jugadorId, aceptar })
  return ok
}

/* ---------- Partidos y niveles ---------- */

/**
 * Guarda un partido finalizado. Un competitivo queda «pendiente de confirmar» y NO cambia el nivel hasta que la pareja
 * rival lo confirme (o pasen 72 h); un amistoso nace confirmado. Si quien registra no juega el partido no hay rival que
 * confirme (solo posible sin servidor) y se confirma al momento.
 */
export function registrarPartido(datos: Omit<Match, 'id' | 'estado'>): Match {
  let match: Match = sellarRegistro({ ...datos, id: uid('m'), estado: 'finalizado' }, idActual())
  setState((s) => {
    if (match.confirmacion === 'pendiente') return { ...s, matches: [...s.matches, match] }
    const { players, cambio } = aplicarNiveles(s, match)
    match = { ...match, cambioNivel: cambio }
    return { ...s, matches: [...s.matches, match], players }
  })
  // El servidor decide el estado y aplica los niveles al confirmar (registrar_partido / confirmar_partido); el refresco sustituye lo optimista.
  encolar({ t: 'partido.registrar', partido: match })
  return match
}

/** La pareja rival confirma el resultado: se aplican los niveles de los 4 (una sola vez). */
export function confirmarPartido(id: string): boolean {
  const yo = idActual()
  const m = getState().matches.find((x) => x.id === id)
  if (!m || !puedeConfirmar(m, yo)) return false
  setState((s) => confirmar(s, id, yo))
  encolar({ t: 'partido.confirmar', id })
  return true
}

/** «No es correcto»: el partido pasa a «En disputa» (motivo opcional, máx. 140) y no cambia el nivel. */
export function disputarPartido(id: string, motivo?: string): boolean {
  const yo = idActual()
  const m = getState().matches.find((x) => x.id === id)
  if (!m || !puedeDisputar(m, yo)) return false
  const texto = (motivo ?? '').trim().slice(0, MAX_MOTIVO)
  setState((s) => disputar(s, id, yo, texto))
  encolar({ t: 'partido.disputar', id, motivo: texto })
  return true
}

/** Quien registró corrige el resultado: vuelve a pendiente y la otra pareja debe confirmarlo de nuevo. */
export function corregirPartido(id: string, sets: SetScore[]): boolean {
  const yo = idActual()
  const m = getState().matches.find((x) => x.id === id)
  const ganador = ganadorDeSets(sets)
  if (!m || !ganador || !puedeCorregir(m, yo)) return false
  setState((s) => corregir(s, id, yo, sets, ganador))
  encolar({ t: 'partido.corregir', id, sets, ganador })
  return true
}

export function anularPartido(id: string): boolean {
  const yo = idActual()
  const m = getState().matches.find((x) => x.id === id)
  if (!m || !puedeAnular(m, yo)) return false
  setState((s) => anular(s, id, yo))
  encolar({ t: 'partido.anular', id })
  return true
}

/**
 * Confirma los pendientes con más de 72 h. Con servidor lo hace confirmar_vencidos() (se llama al iniciar sesión y al refrescar,
 * ver sync.ts); sin servidor (demo) se aplica aquí sobre el estado local.
 */
export function confirmarVencidosLocal() {
  if (modoRemoto) return
  const { estado, n } = confirmarVencidos(getState(), idActual())
  if (n) setState(() => estado)
}

/**
 * SIMULACIÓN SOLO PARA EL MODO LOCAL/DEMO: no hay otros usuarios reales, así que la pareja rival demo confirma sola a los ~5 s
 * los partidos que registra el usuario. Si el usuario es de la pareja rival, le toca a él (no se simula).
 */
export function simularRivalesConfirman() {
  if (modoRemoto) return
  const s = getState()
  const estado = simularRivalesDemo(s, idActual())
  if (estado !== s) setState(() => estado)
}

/** Rehace el nivel con el cuestionario (solo con pocos partidos competitivos). */
export function rehacerNivel(nivel: number) {
  setState((s) => ({
    ...s,
    players: s.players.map((p) =>
      p.id === idActual() ? { ...p, nivel, historialNivel: [...p.historialNivel, { fecha: new Date().toISOString(), nivel }] } : p,
    ),
  }))
  encolar({ t: 'nivel', nivel })
}

/** Anota un hito del jugador actual (hechos sin rastro en los datos). */
export function marcarHito(hito: keyof Hitos, id = idActual()) {
  if (!id) return
  setState((s) => (s.hitos[id]?.[hito] ? s : { ...s, hitos: { ...s.hitos, [id]: { ...s.hitos[id], [hito]: true } } }))
}

export function actualizarOnboarding(patch: { oculto?: boolean; celebrado?: boolean }, id = idActual()) {
  setState((s) => ({ ...s, onboarding: { ...s.onboarding, [id]: { ...s.onboarding[id], ...patch } } }))
}

/** Vota al MVP (un voto por usuario; volver a votar cambia el voto). */
export function votarMvp(matchId: string, jugadorId: string) {
  const yo = idActual()
  setState((s) => ({
    ...s,
    matches: s.matches.map((m) => (m.id === matchId ? { ...m, votosMvp: { ...m.votosMvp, [yo]: jugadorId } } : m)),
  }))
  encolar({ t: 'partido.mvp', id: matchId, jugador: jugadorId })
}

/* ---------- Directo ---------- */

export function crearDirecto(parejaA: [string, string], parejaB: [string, string], puntoOro: boolean, club?: string, tipo?: TipoPartido): Match {
  const m: Match = {
    id: uid('d'), fecha: new Date().toISOString(), parejaA, parejaB, sets: [], ganador: null, estado: 'en_directo',
    club, ...(tipo ? { tipo } : {}), directo: { puntoOro, puntos: [] },
  }
  setState((s) => ({ ...s, matches: [m, ...s.matches] }))
  marcarHito('marcador')
  return m
}

function conPunto(m: Match, lado: Lado, detalle?: DetallePunto | null): Match {
  if (!m.directo || m.estado !== 'en_directo') return m
  const e = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
  if (e.ganador) return m
  const nuevo = sumarPunto(e, lado)
  const previos = m.directo.puntos.length
  const detalles = detalle || m.directo.detalles
    ? [...Array.from({ length: previos }, (_, i) => m.directo!.detalles?.[i] ?? null), detalle ?? null]
    : undefined
  const base = { ...m, directo: { ...m.directo, puntos: nuevo.historial, ...(detalles ? { detalles } : {}) } }
  if (!nuevo.ganador) return base
  return { ...base, sets: setsFinales(nuevo), ganador: nuevo.ganador }
}

export function sumarPuntoDirecto(id: string, lado: Lado, detalle?: DetallePunto | null) {
  setState((s) => ({ ...s, matches: s.matches.map((m) => (m.id === id ? conPunto(m, lado, detalle) : m)) }))
}

export function deshacerPuntoDirecto(id: string) {
  setState((s) => ({
    ...s,
    matches: s.matches.map((m) =>
      m.id === id && m.directo && m.estado === 'en_directo'
        ? {
            ...m, ganador: null, sets: [],
            directo: {
              ...m.directo,
              puntos: m.directo.puntos.slice(0, -1),
              ...(m.directo.detalles ? { detalles: m.directo.detalles.slice(0, m.directo.puntos.length - 1) } : {}),
            },
          }
        : m,
    ),
  }))
}

/** Cierra un partido en directo (terminado o abandonado), lo guarda y actualiza niveles si hay ganador. */
export function finalizarDirecto(id: string, subir = true, duracion?: 'auto' | 'ninguna') {
  setState((s) => {
    const m = s.matches.find((x) => x.id === id)
    if (!m || !m.directo || m.estado !== 'en_directo') return s
    const e = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
    const duracionMin = m.directo.simulado || duracion === 'ninguna' ? undefined : Math.max(1, Math.round((Date.now() - Date.parse(m.fecha)) / 60000))
    let fin: Match = { ...m, estado: 'finalizado', sets: setsFinales(e), ganador: e.ganador, ...(duracionMin ? { duracionMin } : {}) }
    if (!fin.ganador || m.directo.simulado) return { ...s, matches: s.matches.map((x) => (x.id === id ? fin : x)) }
    // Competitivo -> pendiente de confirmar (sin cambiar niveles); amistoso -> confirmado
    fin = sellarRegistro(fin, idActual())
    const matches = s.matches.map((x) => (x.id === id ? fin : x))
    if (fin.confirmacion === 'pendiente') return { ...s, matches }
    const { players, cambio } = aplicarNiveles({ ...s, matches }, fin)
    fin = { ...fin, cambioNivel: cambio }
    return { ...s, players, matches: matches.map((x) => (x.id === id ? fin : x)) }
  })
  const cerrado = getState().matches.find((x) => x.id === id)
  if (subir && modoRemoto && cerrado && cerrado.estado === 'finalizado' && !cerrado.directo?.simulado) encolar({ t: 'partido.registrar', partido: cerrado })
}

export interface DatosProgramadoTerminado {
  /** Jugadores de la app en A1, A2, B1, B2 (todos obligatorios para registrar) */
  ids: [string, string, string, string]
  puntoOro: boolean
  club?: string
  pista?: string
  fecha: string
  puntos: Lado[]
  detalles?: (DetallePunto | null)[]
}

/**
 * Registra en la app un partido programado ya terminado (anotado en directo, posiblemente en otro móvil).
 * En modo Supabase solo se sube con el rpc existente si el usuario actual es uno de los cuatro jugadores
 * (registrar_partido lo exige); si no, queda solo en este dispositivo.
 */
export function registrarDirectoProgramado(d: DatosProgramadoTerminado): { match: Match; subido: boolean } {
  const m: Match = {
    id: uid('d'), fecha: d.fecha, parejaA: [d.ids[0], d.ids[1]], parejaB: [d.ids[2], d.ids[3]], sets: [], ganador: null, estado: 'en_directo',
    club: d.club, ...(d.pista ? { pista: d.pista } : {}),
    directo: { puntoOro: d.puntoOro, puntos: d.puntos, ...(d.detalles?.some((x) => x) ? { detalles: d.detalles } : {}) },
  }
  setState((s) => ({ ...s, matches: [m, ...s.matches] }))
  marcarHito('marcador')
  const subido = d.ids.includes(idActual())
  // La duración real no se conoce (el partido pudo anotarse en otro móvil)
  finalizarDirecto(m.id, subido, 'ninguna')
  return { match: getState().matches.find((x) => x.id === m.id) ?? m, subido }
}

/** Cambia el tipo (amistoso/competitivo) de un partido en directo antes de terminarlo. */
export function fijarTipoDirecto(id: string, tipo: TipoPartido) {
  setState((s) => ({ ...s, matches: s.matches.map((m) => (m.id === id && m.estado === 'en_directo' ? { ...m, tipo } : m)) }))
}

export function eliminarDirecto(id: string) {
  setState((s) => ({ ...s, matches: s.matches.filter((m) => m.id !== id) }))
}

/** Avanza un punto en cada partido simulado en directo; cierra los que terminan. */
export function avanzarSimulados() {
  setState((s) => {
    if (!s.matches.some((m) => m.estado === 'en_directo' && m.directo?.simulado)) return s
    const matches = s.matches.map((m) => {
      if (m.estado !== 'en_directo' || !m.directo?.simulado) return m
      const mov = conPunto(m, Math.random() < 0.5 ? 'A' : 'B')
      return mov.ganador ? { ...mov, estado: 'finalizado' as const } : mov
    })
    return { ...s, matches }
  })
}

/* ---------- Torneos ---------- */

export function crearTorneo(datos: { nombre: string; formato: FormatoTorneo; fecha: string; club: string; nivelMin: number; nivelMax: number; configSocial?: ConfigSocial; configAbierto?: ConfigAbierto; opciones?: OpcionesTorneo; clubId?: string; categorias?: CategoriaTorneo[]; horario?: HorarioTorneo }) {
  const t: Tournament = { ...datos, ...(esFormatoGrupos(datos.formato) && !datos.categorias?.length ? { configAbierto: configAbiertoValida(datos.configAbierto) } : {}), id: uid('t'), creador: idActual(), estado: 'inscripcion', parejas: [], sueltos: [], partidos: [] }
  if (t.categorias?.length) t.categorias = t.categorias.map((c) => (esFormatoGrupos(c.formato) ? { ...c, configAbierto: configAbiertoValida(c.configAbierto) } : c))
  setState((s) => ({ ...s, torneos: [t, ...s.torneos] }))
  encolar({ t: 'torneo.crear', torneo: t })
  return t
}

/**
 * Modifica un torneo. `id` puede ser el id del torneo o el compuesto `<torneo>#<categoría>` (ver lib/categorias): con él `fn` recibe
 * la categoría proyectada como un torneo y lo que devuelve se escribe de vuelta en esa categoría.
 */
const actualizarTorneo = (id: string, fn: (t: Tournament, s: AppState) => Tournament) => {
  const { torneoId, catId } = separarId(id)
  setState((s) => ({
    ...s,
    torneos: s.torneos.map((t) => {
      if (t.id !== torneoId) return t
      if (!t.categorias?.length) return fn(t, s)
      if (!t.categorias.some((c) => c.id === catId)) return t
      return aplicarVista(t, catId, fn(vistaCategoria(t, catId), s))
    }),
  }))
}

/** El torneo (o la categoría, con id compuesto) como un `Tournament`. */
const torneoVista = (id: string): Tournament | undefined => {
  const { torneoId, catId } = separarId(id)
  const t = getState().torneos.find((x) => x.id === torneoId)
  return t ? vistaCategoria(t, catId) : undefined
}

/** Sube el estado del torneo al servidor. Solo el organizador puede modificarlo; si no, se avisa y se deshace. */
function subirTorneo(idCompuesto: string) {
  if (!modoRemoto) return
  const id = separarId(idCompuesto).torneoId
  const t = getState().torneos.find((x) => x.id === id)
  if (t && t.creador !== idActual()) {
    avisar('Solo el organizador puede modificar el torneo.')
    programarRefresco(0)
    return
  }
  encolar({ t: 'torneo.empujar', id })
}

/**
 * ¿Cabe `nuevos` jugadores más en el torneo según el plan de su organizador? (Gratis 32 jugadores / 16 parejas; Pro 128.)
 * Sin organizador conocido (o, en la demo, de otra persona) no se limita. Si no cabe, avisa y devuelve false.
 */
function cabeEnTorneo(idCompuesto: string, nuevosIds: string[]): boolean {
  const { torneoId, catId } = separarId(idCompuesto)
  const t = getState().torneos.find((x) => x.id === torneoId)
  if (!t) return true
  // Plazas de la categoría (si las tiene): se comprueban siempre, sea quien sea el organizador
  const cat = categoriasDe(t).find((c) => c.id === catId)
  if (t.estado === 'inscripcion' && cat && !cabeEnCategoria(cat, nuevosIds.length)) {
    avisar(`«${cat.nombre}» está completa: no quedan plazas.`)
    return false
  }
  if (!t.creador || t.estado !== 'inscripcion') return true
  const yo = idActual()
  if (t.creador !== yo && !modoRemoto) return true
  const club = t.clubId ? getClubes().clubes.find((c) => c.id === t.clubId) : undefined
  const plan = t.creador === yo ? planActual() : planDe(infoPlanDe(t.creador))
  // El límite del plan cuenta los jugadores distintos de TODO el torneo (todas sus categorías), no por categoría
  const actuales = new Set(jugadoresDeTorneo(t))
  const jugadores = actuales.size
  const nuevos = nuevosIds.filter((j) => !actuales.has(j)).length
  if (puedeInscribir(plan, jugadores, nuevos, clubExentoDePlan(club))) return true
  if (t.creador === yo) mostrarLimite('parejas')
  else avisar('Este torneo está completo: ha alcanzado el máximo de parejas del plan del organizador.')
  return false
}

export function inscribirPareja(torneoId: string, companeroId: string) {
  const ME_ID = idActual()
  if (!cabeEnTorneo(torneoId, [ME_ID, companeroId])) return
  actualizarTorneo(torneoId, (t, s) => {
    const lv = (id: string) => s.players.find((p) => p.id === id)!.nivel
    const p: Pareja = { id: `t-${ME_ID}-${companeroId}`, jugadores: [ME_ID, companeroId], nivel: nivelPareja(lv(ME_ID), lv(companeroId)) }
    return { ...t, parejas: [...t.parejas, p], sueltos: t.sueltos.filter((x) => x !== companeroId && x !== ME_ID) }
  })
  encolar({ t: 'torneo.inscribir', id: separarId(torneoId).torneoId, categoria: separarId(torneoId).catId, jugador: ME_ID, companero: companeroId })
}

export function inscribirSuelto(torneoId: string) {
  const ME_ID = idActual()
  if (!cabeEnTorneo(torneoId, [ME_ID])) return
  actualizarTorneo(torneoId, (t) => (t.sueltos.includes(ME_ID) ? t : { ...t, sueltos: [...t.sueltos, ME_ID] }))
  encolar({ t: 'torneo.inscribir', id: separarId(torneoId).torneoId, categoria: separarId(torneoId).catId, jugador: ME_ID, companero: null })
}

/** Inscribe a un jugador cualquiera como suelto (el organizador apunta a los demás). */
export function inscribirJugador(torneoId: string, jugadorId: string) {
  if (!cabeEnTorneo(torneoId, [jugadorId])) return
  actualizarTorneo(torneoId, (t) =>
    t.estado !== 'inscripcion' || t.sueltos.includes(jugadorId) || t.parejas.some((p) => p.jugadores.includes(jugadorId))
      ? t
      : { ...t, sueltos: [...t.sueltos, jugadorId] })
  encolar({ t: 'torneo.inscribir', id: separarId(torneoId).torneoId, categoria: separarId(torneoId).catId, jugador: jugadorId, companero: null })
}

export function quitarInscrito(torneoId: string, jugadorId: string) {
  actualizarTorneo(torneoId, (t) => t.estado !== 'inscripcion' ? t : ({
    ...t,
    sueltos: t.sueltos.filter((x) => x !== jugadorId),
    parejas: t.parejas.filter((p) => !p.jugadores.includes(jugadorId)),
  }))
  encolar({ t: 'torneo.quitar', id: separarId(torneoId).torneoId, categoria: separarId(torneoId).catId, jugador: jugadorId })
}

export function cancelarInscripcion(torneoId: string) {
  const ME_ID = idActual()
  actualizarTorneo(torneoId, (t) => ({
    ...t,
    sueltos: t.sueltos.filter((x) => x !== ME_ID),
    parejas: t.parejas.filter((p) => !p.jugadores.includes(ME_ID)),
  }))
  encolar({ t: 'torneo.quitar', id: separarId(torneoId).torneoId, categoria: separarId(torneoId).catId, jugador: ME_ID })
}

/** Empareja a los sueltos y genera el cuadro/calendario de un torneo (o de una categoría). `grupos`: número de grupos elegido (formatos con grupos). */
function iniciarVista(t: Tournament, s: AppState, grupos?: number): Tournament {
  if (t.estado !== 'inscripcion') return t
  if (t.formato === 'americano' || t.formato === 'mexicano') return iniciarSocial(t, s, [...t.sueltos, ...t.parejas.flatMap((p) => p.jugadores)])
  if (esFormatoGrupos(t.formato)) return iniciarAbierto(t, (id) => s.players.find((p) => p.id === id)?.nivel ?? 3, grupos) ?? t
  const jugadores = t.sueltos.map((id) => s.players.find((p) => p.id === id)!).filter(Boolean)
  const { parejas: nuevas, sobrante } = generarParejas(jugadores)
  const parejas: Pareja[] = [
    ...t.parejas.map(({ auto: _a, ...p }) => p),
    ...nuevas.map(([a, b]) => ({ id: `t-${a.id}-${b.id}`, jugadores: [a.id, b.id] as [string, string], nivel: nivelPareja(a.nivel, b.nivel) })),
  ]
  if (parejas.length < 2) return t
  if (t.formato === 'rey') return iniciarSocial({ ...t, parejas, sueltos: sobrante ? [sobrante.id] : [] }, s, parejas.map((p) => p.id))
  const tercer = !!t.opciones?.tercerPuesto
  const partidos = t.formato === 'liguilla' ? generarPartidosLiguilla(parejas, t.id) : generarEliminatoria(parejas, t.id, tercer)
  return { ...t, parejas, sueltos: sobrante ? [sobrante.id] : [], partidos, estado: 'en_curso' }
}

/**
 * Cierra la inscripción y genera el torneo. Con un id compuesto (`<torneo>#<categoría>`) solo esa categoría; con el id del torneo
 * y varias categorías, TODAS a la vez (si alguna no puede empezar no se inicia ninguna). `grupos`: número de grupos, o uno por categoría.
 */
export function iniciarTorneo(torneoId: string, grupos?: number | Record<string, number>) {
  const { torneoId: realId, catId } = separarId(torneoId)
  const grupoDe = (c: string) => (typeof grupos === 'object' ? grupos[c] : grupos)
  const base = getState().torneos.find((x) => x.id === realId)
  if (base?.categorias?.length && !torneoId.includes('#')) {
    setState((s) => ({
      ...s,
      torneos: s.torneos.map((t) => {
        if (t.id !== realId || t.estado !== 'inscripcion' || !t.categorias) return t
        if (t.categorias.some((c) => errorIniciarCategoria(c))) return t
        const nuevas = t.categorias.map((c) => {
          const v = iniciarVista(vistaCategoria(t, c.id), s, grupoDe(c.id))
          return aplicarVista(t, c.id, v).categorias!.find((x) => x.id === c.id)!
        })
        if (nuevas.some((c) => c.estado === 'inscripcion')) return t
        return { ...t, categorias: nuevas, estado: estadoAgregado(nuevas) }
      }),
    }))
  } else {
    actualizarTorneo(torneoId, (t, s) => iniciarVista(t, s, grupoDe(catId)))
  }
  subirTorneo(realId)
}

/** Mueve una pareja (o un suelto) de categoría antes de empezar. Devuelve un mensaje de error si no se puede. */
export function moverInscritoTorneo(torneoId: string, quien: string, desde: string, hasta: string): string | null {
  const t = getState().torneos.find((x) => x.id === torneoId)
  if (!t) return 'Torneo no encontrado.'
  const r = moverInscrito(t, quien, desde, hasta)
  if ('error' in r) return r.error
  const origen = categoriasDe(t).find((c) => c.id === desde)
  const jugadores = origen?.parejas.find((p) => p.id === quien)?.jugadores ?? [quien]
  setState((s) => ({ ...s, torneos: s.torneos.map((x) => (x.id === torneoId ? r.t : x)) }))
  encolar({ t: 'torneo.mover', id: torneoId, jugadores, desde, hasta })
  subirTorneo(torneoId)
  return null
}

/** Quita una categoría sin inscritos (solo en inscripción y si queda más de una). */
export function quitarCategoriaVacia(torneoId: string, catId: string) {
  setState((s) => ({ ...s, torneos: s.torneos.map((t) => (t.id === torneoId ? eliminarCategoriaVacia(t, catId) : t)) }))
  subirTorneo(torneoId)
}

/** Patrocinadores del torneo (solo su organizador). `undefined` = vuelve a heredar los del club. */
export function fijarPatrocinadoresTorneo(torneoId: string, lista: Patrocinador[] | undefined) {
  setState((s) => ({ ...s, torneos: s.torneos.map((t) => {
    if (t.id !== torneoId) return t
    const { patrocinadores: _p, ...resto } = t
    void _p
    return lista ? { ...resto, patrocinadores: normalizarPatrocinadores(lista, !modoRemoto) } : resto
  }) }))
  subirTorneo(torneoId)
}

/** Formatos con grupos: el organizador forma parejas equilibradas con los sueltos (queda editable hasta empezar). */
export function formarParejasEquilibradasTorneo(torneoId: string) {
  actualizarTorneo(torneoId, (t, s) => {
    if (t.estado !== 'inscripcion') return t
    const jugadores = t.sueltos.map((id) => ({ id, nivel: s.players.find((p) => p.id === id)?.nivel ?? 3 }))
    const { parejas, sobrante } = formarParejasEquilibradas(jugadores)
    if (!parejas.length) return t
    return { ...t, parejas: [...t.parejas, ...parejas], sueltos: sobrante ? [sobrante.id] : [] }
  })
  subirTorneo(torneoId)
}

export function deshacerParejasTorneo(torneoId: string, parejaId?: string) {
  actualizarTorneo(torneoId, (t) => (t.estado !== 'inscripcion' ? t : { ...t, ...deshacerParejas(t.parejas, t.sueltos, parejaId) }))
  subirTorneo(torneoId)
}

export function intercambiarJugadoresTorneo(torneoId: string, x: string, y: string) {
  actualizarTorneo(torneoId, (t, s) => {
    if (t.estado !== 'inscripcion') return t
    const r = intercambiarJugadores(t.parejas, t.sueltos, x, y, (id) => s.players.find((p) => p.id === id)?.nivel ?? 3)
    return r ? { ...t, ...r } : t
  })
  subirTorneo(torneoId)
}

/** Formatos con grupos: genera el cuadro final cuando ha terminado la liguilla. */
export function generarCuadroFinal(torneoId: string) {
  actualizarTorneo(torneoId, (t) => generarCuadroTorneo(t) ?? t)
  subirTorneo(torneoId)
}

/** Arranca un torneo social con los participantes dados (jugadores, o ids de pareja en rey) y genera la ronda 1. */
function iniciarSocial(t: Tournament, s: AppState, participantes: string[]): Tournament {
  const formato = t.formato
  if (!esFormatoSocial(formato) || !t.configSocial) return t
  const unicos = [...new Set(participantes)]
  if (validarParticipantes(formato, t.configSocial, unicos.length)) return t
  const niveles: Record<string, number> = formato === 'rey'
    ? Object.fromEntries(t.parejas.map((p) => [p.id, p.nivel]))
    : Object.fromEntries(unicos.map((id) => [id, s.players.find((p) => p.id === id)?.nivel ?? 0]))
  const semilla = Math.floor(Math.random() * 2 ** 31)
  const ronda = generarSiguienteRonda({ formato, config: t.configSocial, participantes: unicos, rondas: [], semilla, niveles })
  const sueltos = formato === 'rey' ? t.sueltos : []
  return { ...t, sueltos, parejas: formato === 'rey' ? t.parejas : [], participantesSociales: unicos, semillaSocial: semilla, rondasSociales: [ronda], estado: 'en_curso' }
}

function entradaSocial(t: Tournament, s: AppState): EntradaRonda | null {
  if (!esFormatoSocial(t.formato) || !t.configSocial || !t.participantesSociales) return null
  const niveles: Record<string, number> = t.formato === 'rey'
    ? Object.fromEntries(t.parejas.map((p) => [p.id, p.nivel]))
    : Object.fromEntries(t.participantesSociales.map((id) => [id, s.players.find((p) => p.id === id)?.nivel ?? 0]))
  return { formato: t.formato, config: t.configSocial, participantes: t.participantesSociales, rondas: t.rondasSociales ?? [], semilla: t.semillaSocial ?? 1, niveles }
}

/** Guarda el resultado de un partido social. Devuelve un mensaje de error si no es válido. */
export function registrarResultadoSocial(torneoId: string, ronda: number, pista: number, pa: number, pb: number): string | null {
  const t = torneoVista(torneoId)
  if (!t || !esFormatoSocial(t.formato) || !t.configSocial || t.estado !== 'en_curso') return 'El torneo no está en curso.'
  const error = validarResultado(t.formato, t.configSocial, pa, pb)
  if (error) return error
  actualizarTorneo(torneoId, (x) => ({ ...x, rondasSociales: aplicarResultado(x.rondasSociales ?? [], ronda, pista, pa, pb) }))
  subirTorneo(torneoId)
  return null
}

/** Genera la ronda siguiente (si la actual está completa y quedan rondas). */
export function siguienteRondaSocial(torneoId: string) {
  actualizarTorneo(torneoId, (t, s) => {
    const e = entradaSocial(t, s)
    const rondas = t.rondasSociales ?? []
    if (!e || t.estado !== 'en_curso' || !rondas.length || !rondaCompleta(rondas[rondas.length - 1]) || rondas.length >= e.config.rondas) return t
    return { ...t, rondasSociales: [...rondas, generarSiguienteRonda(e)] }
  })
  subirTorneo(torneoId)
}

/** Cierra el torneo social (la ronda sin resultados completos no puntúa). */
export function terminarSocial(torneoId: string) {
  actualizarTorneo(torneoId, (t) => (t.estado === 'en_curso' && esFormatoSocial(t.formato) ? { ...t, estado: 'finalizado' } : t))
  subirTorneo(torneoId)
}

/** Guarda un resultado de sets. Devuelve un mensaje de error si no cumple las reglas del torneo. */
export function registrarResultadoTorneo(torneoId: string, partidoId: string, sets: SetScore[]): string | null {
  const actual = torneoVista(torneoId)
  if (!actual || esFormatoSocial(actual.formato)) return null
  const error = validarSets(sets, actual.opciones?.reglas)
  if (error) return error
  actualizarTorneo(torneoId, (t) => {
    if (esFormatoGrupos(t.formato)) return aplicarResultadoAbierto(t, partidoId, sets)
    if (t.formato === 'consolacion') return aplicarResultadoConsolacion(t, partidoId, sets)
    if (t.formato === 'eliminatoria') {
      const partidos = registrarResultadoCuadro(t.partidos, partidoId, sets)
      return { ...t, partidos, estado: cuadroTerminado(partidos) ? 'finalizado' : 'en_curso' }
    }
    const partidos = t.partidos.map((p) => {
      if (p.id !== partidoId) return p
      let a = 0
      let b = 0
      sets.forEach(([x, y]) => (x > y ? a++ : y > x && b++))
      return { ...p, sets, ganador: a === b ? null : a > b ? ('A' as const) : ('B' as const) }
    })
    return { ...t, partidos, estado: partidos.every((p) => p.ganador) ? 'finalizado' : 'en_curso' }
  })
  subirTorneo(torneoId)
  return null
}

/* ---------- Papelera ---------- */

/** Mueve un partido, partido abierto o torneo a la papelera (24 h). No recalcula niveles. */
export function eliminar(tipo: TipoPapelera, id: string) {
  setState((s) => moverAPapelera(s, tipo, id, idActual()))
  encolar({ t: 'eliminado', tipo, id, eliminado: true })
}

export function restaurarDePapelera(idPapelera: string) {
  setState((s) => restaurar(s, idPapelera))
  const [tipo, ...resto] = idPapelera.split(':')
  if (tipo === 'abierto' || tipo === 'partido' || tipo === 'torneo') encolar({ t: 'eliminado', tipo, id: resto.join(':'), eliminado: false })
}

/* ---------- Ligas (solo local/demo: no hay tablas de ligas en el servidor) ---------- */

/** Acepta la invitación a una liga: pasas a participar. */
export function aceptarInvitacionLiga(id: string) {
  setState((s) => ({ ...s, ligas: s.ligas.map((l) => (l.id === id && l.invitacion ? { ...l, invitacion: undefined } : l)) }))
}

/** Rechaza la invitación: la liga desaparece de tu lista. */
export function rechazarInvitacionLiga(id: string) {
  setState((s) => ({ ...s, ligas: s.ligas.filter((l) => !(l.id === id && l.invitacion)) }))
}

/** Salir de una liga en la que participas: tu equipo se retira (y sus partidos); la clasificación sigue visible como espectador. */
export function salirDeLiga(id: string) {
  setState((s) => ({ ...s, ligas: s.ligas.map((l) => (l.id === id ? retirarEquipo(l) : l)) }))
}
