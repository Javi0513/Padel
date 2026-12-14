import { franjasDesdeTexto } from '../lib/compatibilidad'
import { fiabilidadJugador } from '../lib/fiabilidad'
import { purgar } from '../lib/papelera'
import { FORMATOS, configSocialPorDefecto, esFormatoSocial } from '../lib/formatosSociales'
import { configAbiertoValida, esFormatoGrupos } from '../lib/torneoAbierto'
import { crearLigaInvitacion } from './seed'
import { vincularClubesPorNombre } from './clubesDemo'
import { modoRemoto } from '../lib/supabase'
import { estadoAgregado } from '../lib/categorias'
import { VERSION_ESQUEMA, type AppState, type CategoriaTorneo, type EstadoTorneo, type Match, type Tournament } from './types'

/** v6: los partidos finalizados anteriores a la confirmación quedan «confirmados» (conservan su cambio de nivel). */
function migrarPartido(m: Match): Match {
  return m.estado === 'finalizado' && !m.confirmacion ? { ...m, confirmacion: 'confirmado' } : m
}

const ESTADOS_TORNEO: EstadoTorneo[] = ['inscripcion', 'en_curso', 'finalizado']

/** v10: normaliza una categoría (formato conocido, listas presentes, ajustes del formato completos). */
function migrarCategoria(c: CategoriaTorneo): CategoriaTorneo {
  const formato = FORMATOS.includes(c.formato) ? c.formato : 'liguilla'
  const base: CategoriaTorneo = {
    ...c,
    nombre: typeof c.nombre === 'string' ? c.nombre : String(c.id),
    formato,
    estado: ESTADOS_TORNEO.includes(c.estado) ? c.estado : 'inscripcion',
    parejas: Array.isArray(c.parejas) ? c.parejas : [],
    sueltos: Array.isArray(c.sueltos) ? c.sueltos : [],
    partidos: Array.isArray(c.partidos) ? c.partidos : [],
  }
  if (esFormatoGrupos(formato)) return { ...base, configAbierto: configAbiertoValida(c.configAbierto) }
  if (!esFormatoSocial(formato)) return base
  return { ...base, configSocial: { ...configSocialPorDefecto(formato), ...c.configSocial }, rondasSociales: Array.isArray(c.rondasSociales) ? c.rondasSociales : [] }
}

function migrarTorneo(t: Tournament): Tournament {
  // v10: con categorías se normalizan una a una; sin ellas (todos los torneos anteriores) el torneo no cambia: es una única categoría implícita
  if (Array.isArray(t.categorias)) {
    const vistos = new Set<string>()
    const categorias = t.categorias
      .filter((c) => typeof c === 'object' && c !== null && typeof c.id === 'string' && c.id !== '' && !vistos.has(c.id) && !!vistos.add(c.id))
      .map(migrarCategoria)
    const { categorias: _c, horario: _h, ...resto } = t
    if (!categorias.length) return migrarTorneo({ ...resto } as Tournament)
    return {
      ...resto,
      ...(t.horario ? { horario: t.horario } : {}),
      formato: categorias[0].formato,
      parejas: [],
      sueltos: [],
      partidos: [],
      categorias,
      estado: estadoAgregado(categorias),
    }
  }
  const formato = FORMATOS.includes(t.formato) ? t.formato : 'liguilla'
  if (esFormatoGrupos(formato)) return { ...t, formato, configAbierto: configAbiertoValida(t.configAbierto) }
  if (!esFormatoSocial(formato)) return { ...t, formato }
  return {
    ...t,
    formato,
    configSocial: { ...configSocialPorDefecto(formato), ...t.configSocial },
    rondasSociales: Array.isArray(t.rondasSociales) ? t.rondasSociales : [],
  }
}

/**
 * Convierte lo guardado en localStorage (cualquier versión anterior) al esquema actual sin perder datos.
 * v1: players, matches, abiertos, torneos, ligas.
 * v2: + version, papelera, hitos, onboarding. Además purga lo que lleve más de 24 h en la papelera.
 * v3: jugadores con `franjas` (rejilla de disponibilidad, derivada del texto, que queda como nota) y `fiabilidad` (calculada con sus partidos competitivos).
 *     Los partidos sin `tipo` se tratan como competitivos y los abiertos nuevos campos son opcionales.
 * v4: torneos con formatos sociales (americano, mexicano, rey de la pista): `configSocial`, `rondasSociales`, `participantesSociales`.
 *     Los torneos antiguos no cambian; se normaliza un formato desconocido a liguilla y se completan los ajustes sociales que falten.
 * v5: torneos de parejas con opciones (`opciones`: categoría, reglas de partido, tercer puesto, pistas/horario) y los formatos nuevos
 *     Abierto y Grupos + cuadro final (`configAbierto`, `grupos`, `cuadroFinal`, `semillasFinal`) y Eliminatoria con consolación (`consolacion`).
 *     Todo es opcional: los torneos anteriores no cambian; a los de grupos se les completan los ajustes que falten.
 * v6: confirmación del resultado por la pareja rival: los partidos tienen `confirmacion` (pendiente/confirmado/disputado/anulado), `registradoPor`,
 *     `pendienteDesde`, etc. Los finalizados anteriores pasan a 'confirmado'; el nivel ya aplicado no se recalcula.
 * v7: amigos y peñas: los partidos abiertos pueden llevar `penaId` («solo peña») y las ligas una `invitacion` pendiente. Todo es opcional; a los datos
 *     demo existentes se les añade la liga de ejemplo con invitación (solo sin servidor, donde hay ligas). Lo social (amigos, peñas, chat directo)
 *     vive en su propio almacén (data/social.ts) y no forma parte de este estado.
 * v8: retos y logros: los hitos admiten `emitido` y `grabado` (logros «En directo» y «Para la posteridad»). Es opcional: no cambia ningún dato; los retos
 *     y los logros desbloqueados viven en su propio almacén (data/social.ts y data/logrosEstado.ts).
 * v9: catálogo de clubes: partidos, abiertos y torneos pueden llevar `clubId` (el texto `club` se conserva). Es opcional; solo en el modo demo
 *     (sin servidor) se vinculan por nombre los existentes a los clubes de ejemplo. Con servidor el vínculo lo hace el propio servidor.
 * v10: torneos con categorías (`categorias`, `horario` compartido): los torneos anteriores no cambian (son una única categoría implícita); si hay
 *     categorías se normalizan una a una y el estado del torneo pasa a ser el agregado de las suyas. Todo es opcional.
 * Devuelve null si el contenido no es un estado reconocible.
 */
export function migrarEstado(raw: unknown, ahora = Date.now()): AppState | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Partial<AppState>
  if (!Array.isArray(o.players) || !Array.isArray(o.matches)) return null
  const hitos = o.hitos && typeof o.hitos === 'object' ? { ...o.hitos } : {}
  // Los datos de la demo ya existían antes de los hitos: se da por hecha la ubicación.
  if (o.players.some((p) => p.id === 'me') && !hitos.me) hitos.me = { ubicacion: true }
  const versionPrevia = typeof o.version === 'number' ? o.version : 1
  const s: AppState = {
    version: VERSION_ESQUEMA,
    players: o.players.map((p) => ({
      ...p,
      disponibilidad: p.disponibilidad ?? '',
      franjas: Array.isArray(p.franjas) ? p.franjas : franjasDesdeTexto(p.disponibilidad ?? ''),
      fiabilidad: typeof p.fiabilidad === 'number' ? p.fiabilidad : fiabilidadJugador(p.id, o.matches as Match[]),
    })),
    matches: o.matches.map(migrarPartido),
    abiertos: Array.isArray(o.abiertos) ? o.abiertos : [],
    torneos: Array.isArray(o.torneos) ? o.torneos.map(migrarTorneo) : [],
    ligas: Array.isArray(o.ligas) ? o.ligas : [],
    papelera: Array.isArray(o.papelera) ? o.papelera : [],
    hitos,
    onboarding: o.onboarding && typeof o.onboarding === 'object' ? o.onboarding : {},
  }
  if (versionPrevia < 7 && s.ligas.length > 0 && !s.ligas.some((l) => l.invitacion)) {
    const inv = crearLigaInvitacion(s.players, ahora)
    if (inv && !s.ligas.some((l) => l.id === inv.id)) s.ligas = [...s.ligas, inv]
  }
  return purgar(!modoRemoto && versionPrevia < 9 ? vincularClubesPorNombre(s) : s, ahora)
}
