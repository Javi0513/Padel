/**
 * Planes de Palazo: definición de precios y límites en UN solo sitio (fuente de verdad para la interfaz y las
 * comprobaciones del cliente). El servidor repite los límites que puede aplicar en supabase/migrations/0009_planes.sql
 * (`plan_limite()`): si cambias un número aquí, cámbialo también allí.
 * Todo es lógica pura (sin React ni red) para poder probarla.
 */

import { CONTACTO } from '../brand'

export type IdPlan = 'gratis' | 'pro'
export type OrigenPlan = 'prueba' | 'pago' | 'regalo'
export type Periodo = 'mensual' | 'anual'

/** Qué sabemos del plan de un usuario (columnas de `profiles`; sin servidor o sin 0009, todo vacío = Gratis). */
export interface InfoPlan {
  proHasta: string | null
  origen: OrigenPlan | null
  /** Ya gastó la prueba de 7 días. */
  pruebaUsada: boolean
  /** Inicio del periodo de Pro actual o del último (0013_admin.sql); null/ausente si no se sabe. */
  proDesde?: string | null
  /** Mensual o anual, si se sabe (solo Pro de pago). */
  periodo?: Periodo | null
}

export const SIN_PLAN: InfoPlan = { proHasta: null, origen: null, pruebaUsada: false }

export interface LimitesPlan {
  /** Dispositivos en los que se puede usar la cuenta a la vez (el servidor lo aplica en `registrar_dispositivo`). */
  dispositivos: number
  /** Jugadas de 15 s guardadas por partido (null = sin límite). */
  jugadasPorPartido: number | null
  /** Torneos activos organizados a la vez (null = sin límite). */
  torneosActivos: number | null
  /** Jugadores por torneo (una pareja cuenta 2). Con categorías cuenta el TOTAL de jugadores distintos del torneo, no cada categoría. */
  jugadoresPorTorneo: number
  /** Peñas creadas (null = sin límite). */
  penasCreadas: number | null
  /** Retos activos enviados a la vez (null = sin límite). */
  retosActivos: number | null
  estadisticasAvanzadas: boolean
  /** Logos de patrocinadores en el directo (v0.21). También lo tienen los clubes verificados con plan Club/Club Pro. */
  patrocinadores: boolean
}

export const LIMITES: Record<IdPlan, LimitesPlan> = {
  gratis: { dispositivos: 2, jugadasPorPartido: 5, torneosActivos: 2, jugadoresPorTorneo: 32, penasCreadas: 1, retosActivos: 3, estadisticasAvanzadas: false, patrocinadores: false },
  pro: { dispositivos: 5, jugadasPorPartido: null, torneosActivos: null, jugadoresPorTorneo: 128, penasCreadas: null, retosActivos: null, estadisticasAvanzadas: true, patrocinadores: true },
}

/**
 * Espectadores a la vez de un directo P2P (WebRTC/PeerJS): límite técnico, el mismo para todos los planes.
 * Los clubes Club Pro emiten por Cloudflare Realtime SFU con otro cupo (`CUPOS_DIRECTO_CF`).
 */
export const MAX_ESPECTADORES = 8

/** Cupos del directo Club Pro (Cloudflare). El servidor los repite en supabase/migrations/0011_directo_cf.sql. */
export const CUPOS_DIRECTO_CF = { espectadoresPorDirecto: 300, horasMes: 600 } as const

export const limitesDe = (plan: IdPlan): LimitesPlan => LIMITES[plan]
export const parejasPorTorneo = (plan: IdPlan) => LIMITES[plan].jugadoresPorTorneo / 2

/** Precios (€, sin IVA en ningún texto). Club y Club Pro se contratan por contacto. */
export const PRECIOS = { proMes: 4.99, proAnio: 39.99, clubMes: 29, clubAnio: 290, clubProMes: 49, clubProAnio: 490, coachMes: 9.99, coachAnio: 99 } as const
export type PlanDePago = 'pro' | 'club' | 'clubPro' | 'coach'
const PRECIO_PLAN: Record<PlanDePago, { mes: number; anio: number }> = {
  pro: { mes: PRECIOS.proMes, anio: PRECIOS.proAnio },
  club: { mes: PRECIOS.clubMes, anio: PRECIOS.clubAnio },
  clubPro: { mes: PRECIOS.clubProMes, anio: PRECIOS.clubProAnio },
  coach: { mes: PRECIOS.coachMes, anio: PRECIOS.coachAnio },
}
/** Precio de un plan de pago en el periodo elegido. */
export const precioDe = (plan: PlanDePago, periodo: Periodo): number => PRECIO_PLAN[plan][periodo === 'anual' ? 'anio' : 'mes']
export const PRUEBA_DIAS = 7
/** Prueba gratis de un plan de club (v0.23): una por club y una por usuario. El servidor repite los 14 días en 0014_prueba_club.sql. */
export const PRUEBA_CLUB_DIAS = 14
/**
 * Plan Coach (v0.24): 9,99 €/mes o 99 €/año, prueba de 14 días (una por usuario) y Gratis hasta 5 alumnos activos.
 * El servidor repite el límite y los 14 días en supabase/migrations/0015_coach.sql.
 */
export const PRUEBA_COACH_DIAS = 14
export const MAX_ALUMNOS_GRATIS = 5
export const COMPARATIVA = { playtomicPremium: 9.99, mediaSector: 9, consulta: 'diciembre de 2026' } as const

/** «4,99 €» / «39,99 €» / «29 €» */
export const euros = (n: number) => `${Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')} €`

/** Ahorro del plan anual frente a pagar 12 meses sueltos, en % entero (33). */
export const ahorroAnualPct = (plan: PlanDePago = 'pro') => {
  const { mes, anio } = PRECIO_PLAN[plan]
  return Math.round((1 - anio / (mes * 12)) * 100)
}

/** Ahorro del plan anual en euros frente a 12 meses sueltos («20,88 €»). */
export const ahorroAnualEuros = (plan: PlanDePago = 'pro') => {
  const { mes, anio } = PRECIO_PLAN[plan]
  return euros(Math.round((mes * 12 - anio) * 100) / 100)
}

/** Equivalente mensual del plan anual («3,33 €»). */
export const equivalenteMensualAnual = (plan: PlanDePago = 'pro') => euros(Math.round((PRECIO_PLAN[plan].anio / 12) * 100) / 100)

/** «Directo para muchos espectadores: hasta 300 por directo y 600 horas de espectador al mes». */
export const TEXTO_DIRECTO_CLUB_PRO = `Directo para muchos espectadores: hasta ${CUPOS_DIRECTO_CF.espectadoresPorDirecto} por directo y ${CUPOS_DIRECTO_CF.horasMes} horas de espectador al mes`

/* ---------- Estado del plan ---------- */

export function esProAhora(info: InfoPlan | null | undefined, ahora: number = Date.now()): boolean {
  if (!info?.proHasta) return false
  const t = Date.parse(info.proHasta)
  return Number.isFinite(t) && t > ahora
}

export const planDe = (info: InfoPlan | null | undefined, ahora: number = Date.now()): IdPlan => (esProAhora(info, ahora) ? 'pro' : 'gratis')

/* ---------- Plan de club con caducidad (0014) ---------- */

export type PlanClub = 'club' | 'club_pro'
export const NOMBRE_PLAN_CLUB: Record<PlanClub, string> = { club: 'Club', club_pro: 'Club Pro' }

/** Lo que hace falta de un club para saber su plan (la `Club` de lib/clubes.ts lo cumple). */
export interface InfoPlanClub {
  verificado: boolean
  clubPlan?: PlanClub
  /** Fin del plan; ausente/null = sin fecha de fin (planes puestos a mano por SQL antes de 0014). */
  planHasta?: string | null
  planDesde?: string | null
  planOrigen?: OrigenPlan | null
}

/**
 * Plan de club que vale AHORA (igual que `club_plan_vigente` del servidor): el plan, si no ha caducado y el club está verificado
 * o el plan es una prueba (la prueba funciona aunque el club no esté verificado; pago y regalo exigen verificado).
 */
export function clubPlanVigente(c: InfoPlanClub | null | undefined, ahora: number = Date.now()): PlanClub | null {
  if (!c?.clubPlan) return null
  if (c.planHasta) {
    const t = Date.parse(c.planHasta)
    if (Number.isFinite(t) && t <= ahora) return null
  }
  return c.verificado || c.planOrigen === 'prueba' ? c.clubPlan : null
}

/** Fecha de fin de una prueba que empieza ahora. */
export const calcularProHasta = (ahora: number, dias: number = PRUEBA_DIAS): string => new Date(ahora + dias * 86400000).toISOString()

/** La prueba solo se puede empezar una vez, y no si ya eres Pro. */
export const puedeEmpezarPrueba = (info: InfoPlan | null | undefined, ahora: number = Date.now()): boolean =>
  !info?.pruebaUsada && !esProAhora(info, ahora)

/** Aplica el inicio de una prueba (modo local/demo y respuesta optimista). */
export function conPrueba(ahora: number): InfoPlan {
  return { proHasta: calcularProHasta(ahora), origen: 'prueba', pruebaUsada: true, proDesde: new Date(ahora).toISOString(), periodo: null }
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
/** «12 ene» */
export function diaCorto(iso: string): string {
  const d = new Date(iso)
  return `${d.getDate()} ${MESES[d.getMonth()]}`
}

/** «Tu plan: Gratis» / «Tu plan: Pro hasta el 12 ene» */
export function textoPlanActual(info: InfoPlan | null | undefined, ahora: number = Date.now()): string {
  return esProAhora(info, ahora) ? `Pro hasta el ${diaCorto(info!.proHasta!)}` : 'Gratis'
}

/** Días enteros que quedan de Pro (0 si no lo es). */
export const diasRestantes = (info: InfoPlan | null | undefined, ahora: number = Date.now()): number =>
  esProAhora(info, ahora) ? Math.ceil((Date.parse(info!.proHasta!) - ahora) / 86400000) : 0

/* ---------- Comprobaciones de límites ---------- */

export type TipoLimite = 'torneos' | 'parejas' | 'penas' | 'retos' | 'jugadas' | 'patrocinadores' | 'alumnos'

/** Hay hueco para otra posición bajo un tope (null = sin tope). */
const bajoTope = (usados: number, tope: number | null) => tope === null || usados < tope

/** Crear otro torneo. `exento`: torneo de un club verificado con plan Club (sin límite). */
export const puedeCrearTorneo = (plan: IdPlan, activos: number, exento = false) => exento || bajoTope(activos, LIMITES[plan].torneosActivos)

/** Inscribir `nuevos` jugadores (1 suelto, 2 pareja) en un torneo que ya tiene `jugadores`. */
export const puedeInscribir = (plan: IdPlan, jugadores: number, nuevos: number, exento = false) =>
  exento || jugadores + nuevos <= LIMITES[plan].jugadoresPorTorneo

export const puedeCrearPena = (plan: IdPlan, creadas: number) => bajoTope(creadas, LIMITES[plan].penasCreadas)
export const puedeCrearReto = (plan: IdPlan, activos: number) => bajoTope(activos, LIMITES[plan].retosActivos)
export const puedeGuardarJugada = (plan: IdPlan, guardadas: number) => bajoTope(guardadas, LIMITES[plan].jugadasPorPartido)

/** Jugadas que quedan por guardar (null = sin límite). */
export const jugadasRestantes = (plan: IdPlan, guardadas: number): number | null => {
  const t = LIMITES[plan].jugadasPorPartido
  return t === null ? null : Math.max(0, t - guardadas)
}

/** Torneos activos del organizador: en inscripción o en curso. */
export const esTorneoActivo = (estado: string) => estado === 'inscripcion' || estado === 'en_curso'
/** Retos activos: los que siguen vivos (el servidor cuenta los mismos estados). */
export const esRetoActivo = (estado: string) => estado === 'propuesto' || estado === 'contrapropuesta' || estado === 'abierto' || estado === 'confirmado'

/* ---------- Mensajes ---------- */

export interface MensajeLimite {
  titulo: string
  texto: string
  /** Texto del botón (por defecto «Ver planes») */
  boton?: string
}

/** Texto del aviso de límite (el componente único `AvisoLimite` lo muestra con «Ver planes»). */
export function mensajeLimite(tipo: TipoLimite): MensajeLimite {
  const g = LIMITES.gratis
  switch (tipo) {
    case 'torneos':
      return { titulo: 'Límite de torneos', texto: `Con el plan Gratis puedes tener ${g.torneosActivos} torneos activos a la vez. Termina uno o hazte Pro para organizar los que quieras.` }
    case 'parejas':
      return { titulo: 'Torneo completo para tu plan', texto: `Con el plan Gratis cada torneo admite hasta ${g.jugadoresPorTorneo / 2} parejas (${g.jugadoresPorTorneo} jugadores). Con Pro, hasta ${parejasPorTorneo('pro')} parejas.` }
    case 'penas':
      return { titulo: 'Límite de peñas', texto: `Con el plan Gratis puedes crear ${g.penasCreadas} peña (y unirte a todas las que quieras). Con Pro, peñas ilimitadas.` }
    case 'retos':
      return { titulo: 'Límite de retos', texto: `Con el plan Gratis puedes tener ${g.retosActivos} retos activos enviados a la vez. Espera a que se resuelvan o hazte Pro.` }
    case 'jugadas':
      return { titulo: 'Jugadas guardadas', texto: `Con el plan Gratis puedes guardar ${g.jugadasPorPartido} jugadas por partido. Con Pro, sin límite.` }
    case 'alumnos':
      return { titulo: 'Límite de alumnos', texto: `Con el plan Gratis puedes tener hasta ${MAX_ALUMNOS_GRATIS} alumnos. Con el plan Coach (${euros(PRECIOS.coachMes)}/mes), sin límite. Pruébalo ${PRUEBA_COACH_DIAS} días gratis.`, boton: 'Hazte Coach' }
    case 'patrocinadores':
      return { titulo: 'Patrocinadores en el directo', texto: 'Los logos de patrocinadores en la retransmisión son de Pro y de los clubes con plan Club o Club Pro. Hazte Pro para mostrar hasta 8 logos en tus directos.', boton: 'Hazte Pro' }
  }
}

/** Mensajes de la pantalla de límite de dispositivos. */
export const textoDispositivos = (plan: IdPlan) => {
  const n = LIMITES[plan].dispositivos
  return {
    titulo: plan === 'gratis' ? `Tu cuenta Gratis ya está abierta en ${n} dispositivos` : `Tu cuenta Pro ya está abierta en ${n} dispositivos`,
    texto: plan === 'gratis'
      ? `Con el plan Gratis puedes usar tu cuenta en ${n} dispositivos a la vez; con Pro, en ${LIMITES.pro.dispositivos}. Cierra la sesión en uno de ellos para entrar aquí.`
      : `Puedes usar tu cuenta en ${n} dispositivos a la vez. Cierra la sesión en uno de ellos para entrar aquí.`,
  }
}

/** Código de error del servidor (0009) → tipo de límite. */
const CODIGOS_LIMITE: Record<string, TipoLimite> = {
  plan_limite_torneos: 'torneos',
  plan_limite_parejas: 'parejas',
  plan_limite_penas: 'penas',
  plan_limite_retos: 'retos',
  plan_limite_alumnos: 'alumnos',
}

/** ¿Es el error de un límite de plan del servidor? Devuelve su tipo. */
export function limiteDeError(e: unknown): TipoLimite | null {
  const msg = typeof e === 'string' ? e : typeof e === 'object' && e !== null ? String((e as { message?: unknown }).message ?? '') : ''
  for (const k of Object.keys(CODIGOS_LIMITE)) if (msg.includes(k)) return CODIGOS_LIMITE[k]
  return null
}

/* ---------- Comparativa de la pantalla Planes ---------- */

export interface FilaComparativa {
  etiqueta: string
  gratis: string
  pro: string
}

const SI = '✓'
const SIN = 'Sin límite'
/** Tabla comparativa Gratis / Pro. Club y Club Pro solo cambian los torneos de un club verificado (ver `NOTA_CLUB`). */
export const FILAS_COMPARATIVA: FilaComparativa[] = [
  { etiqueta: 'Partidos, nivel con confirmación, chat, amigos, avisos, historias, clubes y logros', gratis: SI, pro: SI },
  { etiqueta: 'Dispositivos con tu cuenta abierta a la vez', gratis: String(LIMITES.gratis.dispositivos), pro: String(LIMITES.pro.dispositivos) },
  { etiqueta: 'Jugadas de 15 s guardadas por partido', gratis: String(LIMITES.gratis.jugadasPorPartido), pro: SIN },
  { etiqueta: 'Torneos activos a la vez', gratis: String(LIMITES.gratis.torneosActivos), pro: SIN },
  { etiqueta: 'Parejas por torneo', gratis: String(parejasPorTorneo('gratis')), pro: String(parejasPorTorneo('pro')) },
  { etiqueta: 'Peñas que puedes crear', gratis: String(LIMITES.gratis.penasCreadas), pro: SIN },
  { etiqueta: 'Retos activos enviados', gratis: String(LIMITES.gratis.retosActivos), pro: SIN },
  { etiqueta: 'Estadísticas básicas', gratis: SI, pro: SI },
  { etiqueta: 'Estadísticas avanzadas (evolución, compañeros, clubes, rachas)', gratis: '—', pro: SI },
  { etiqueta: 'Logos de patrocinadores en el directo', gratis: '—', pro: SI },
  { etiqueta: 'Insignia PRO junto a tu nombre', gratis: '—', pro: SI },
]

/* ---------- Precio por pista en las reservas (0019_pistas_extra.sql repite las 4 incluidas y los importes) ---------- */

/** Pistas reservables incluidas en Club y Club Pro. */
export const PISTAS_INCLUIDAS = 4
export const PRECIO_PISTA_EXTRA_MES = 5
export const PRECIO_PISTA_EXTRA_ANO = 50

const precioPistaExtra = (periodo: Periodo) => (periodo === 'anual' ? PRECIO_PISTA_EXTRA_ANO : PRECIO_PISTA_EXTRA_MES)

/** «Reservas hasta 4 pistas · +5 €/mes por pista extra» */
export const textoPistasClub = (periodo: Periodo = 'mensual') =>
  `Reservas hasta ${PISTAS_INCLUIDAS} pistas · +${euros(precioPistaExtra(periodo))}${periodo === 'anual' ? '/año' : '/mes'} por pista extra`

export const AVISO_PRUEBA_PISTAS = `Tras la prueba: ${PISTAS_INCLUIDAS} pistas incluidas y +${euros(PRECIO_PISTA_EXTRA_MES)}/mes por cada pista extra`

/** Cuota de un plan de club con sus pistas extra, en el periodo elegido. */
export const cuotaClub = (plan: PlanClub, periodo: Periodo, pistasExtra = 0): number =>
  precioDe(plan === 'club_pro' ? 'clubPro' : 'club', periodo) + pistasExtra * precioPistaExtra(periodo)

/**
 * Pistas reservables que permite el plan (igual que `club_pistas_reservables_max`): null = sin límite (prueba en curso),
 * 4 + extra con plan vigente, 0 sin plan.
 */
export function pistasReservablesMax(c: InfoPlanClub | null | undefined, pistasExtra = 0, ahora: number = Date.now()): number | null {
  if (!clubPlanVigente(c, ahora)) return 0
  return c!.planOrigen === 'prueba' ? null : PISTAS_INCLUIDAS + pistasExtra
}

export const NOTA_CLUB = `Los planes Club y Club Pro (para clubes) incluyen las reservas de pista (hasta ${PISTAS_INCLUIDAS} pistas, y +${PRECIO_PISTA_EXTRA_MES} €/mes o +${PRECIO_PISTA_EXTRA_ANO} €/año por cada pista extra; durante la prueba, todas; con el club verificado; el jugador paga directamente al club) y quitan el límite de torneos y de parejas a los torneos de un club con plan en vigor, sea cual sea el plan de quien los organiza. Club Pro añade además el directo para muchos espectadores: hasta ${CUPOS_DIRECTO_CF.espectadoresPorDirecto} por directo y ${CUPOS_DIRECTO_CF.horasMes} horas de espectador al mes, para los directos que emite el gestor del club. Los clubes con plan Club o Club Pro también pueden poner los logos de sus patrocinadores en el directo de sus torneos. Puedes probarlos ${PRUEBA_CLUB_DIAS} días gratis con un club tuyo (una vez por club y por usuario); después se contratan por contacto.`

export interface FilaComparativaCoach { etiqueta: string; gratis: string; coach: string }

/** Tabla comparativa del plan Coach (los coaches vinculados a un club con plan Club o Club Pro vigente lo tienen incluido). */
export const FILAS_COMPARATIVA_COACH: FilaComparativaCoach[] = [
  { etiqueta: 'Ficha pública, enlace y QR de invitación', gratis: SI, coach: SI },
  { etiqueta: 'Alumnos activos', gratis: String(MAX_ALUMNOS_GRATIS), coach: SIN },
  { etiqueta: 'Grupos de clase con chat y avisos', gratis: SI, coach: SI },
  { etiqueta: 'Agenda de clases con repetición semanal y pase de lista', gratis: SI, coach: SI },
  { etiqueta: 'Notas, ejercicios y comentarios de jugadas', gratis: SI, coach: SI },
  { etiqueta: 'Americanos, torneos y ligas con tu grupo', gratis: SI, coach: SI },
]

export const NOTA_COACH = `El plan Coach cuesta ${euros(PRECIOS.coachMes)}/mes o ${euros(PRECIOS.coachAnio)}/año (ahorras ${ahorroAnualEuros('coach')}). Pruébalo ${PRUEBA_COACH_DIAS} días gratis, una vez por usuario. Los coaches que da el gestor de un club con plan Club o Club Pro en vigor lo tienen incluido.`

/* ---------- Garantía de torneo (texto único: pantalla de planes, «Quién hay detrás» y prueba de club) ---------- */

export interface PuntoGarantia { destacado: string; texto: string }

/** Sin ninguna compensación económica: son compromisos de servicio, no descuentos ni meses gratis. */
export const GARANTIA_TORNEO: { titulo: string; puntos: PuntoGarantia[]; resumen: string } = {
  titulo: 'Garantía de torneo',
  resumen: 'Plan B en papel, contacto directo el día del torneo y sin permanencia.',
  puntos: [
    { destacado: 'Plan B en papel', texto: 'imprime el cuadro y los horarios desde la app la víspera. Si algo falla, el torneo sigue en papel y luego se pasan los resultados.' },
    { destacado: 'Contacto directo el día del torneo', texto: 'avísame con 48 h y ese día me tienes por WhatsApp durante el horario del torneo.' },
    { destacado: 'Sin permanencia', texto: 'si no te convence, lo dejas cuando quieras y no pagas el mes siguiente.' },
    { destacado: 'Tu primer torneo, dentro de la prueba', texto: `hazlo en los ${PRUEBA_CLUB_DIAS} días gratis, antes de pagar nada.` },
  ],
}

/** Aviso del torneo con 48 h: mismo canal de contacto que «Contratar» (correo de la app, sin números de teléfono). */
export const ENLACE_AVISO_GARANTIA = `mailto:${CONTACTO}?subject=${encodeURIComponent('Garantía de torneo: aviso de mi torneo')}&body=${encodeURIComponent('Hola, quiero avisarte de mi torneo.\n\nNombre del torneo:\nClub:\nFecha y horario:\n')}`
