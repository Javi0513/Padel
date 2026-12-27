/**
 * Reservas de pista (v0.29.0): lógica pura (zona horaria de Madrid, huecos, precio, validaciones y estados), sin red ni
 * almacenamiento. Refleja las reglas de supabase/migrations/0018_reservas.sql; el precio que manda es el del servidor.
 * Fase 1: el dinero NO pasa por Palazo, el club cobra por su cuenta y marca las reservas como pagadas.
 */
import { CONTACTO } from '../brand'

export const AVISO_SIN_VERIFICAR = 'Para activar las reservas, el club tiene que estar verificado. Escríbenos y lo verificamos.'
/** Mismo canal que «Contratar»: correo de la app. */
export const ENLACE_VERIFICAR_CLUB = `mailto:${CONTACTO}?subject=${encodeURIComponent('Palazo: verificar mi club')}`

export const AVISO_PAGO = 'El pago de la reserva se hace directamente al club. Palazo no cobra ni guarda tu dinero.'

export type FormaPago = 'club' | 'bizum' | 'transferencia' | 'enlace'
export const NOMBRE_FORMA: Record<FormaPago, string> = { club: 'En el club', bizum: 'Bizum', transferencia: 'Transferencia', enlace: 'Enlace de pago' }
export type EstadoReserva = 'pendiente_pago' | 'pagada' | 'cancelada'
export const NOMBRE_ESTADO: Record<EstadoReserva, string> = { pendiente_pago: 'Pendiente de pago', pagada: 'Pagada', cancelada: 'Cancelada' }
export type MotivoBloqueo = 'clase' | 'torneo' | 'mantenimiento'
export const NOMBRE_MOTIVO: Record<MotivoBloqueo, string> = { clase: 'Clase', torneo: 'Torneo', mantenimiento: 'Mantenimiento' }

export const DURACIONES = [30, 45, 60, 75, 90, 105, 120, 150, 180] as const
export const PASOS_INICIO = [15, 30, 60] as const
export const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']

export interface HorarioDia { abre: string; cierra: string }
/** Clave «1» (lunes) a «7» (domingo); sin clave o null = cerrado. */
export type Horario = Record<string, HorarioDia | null>
export interface Tarifa { dias: number[]; desde: string; hasta: string; precios: Record<string, number> }
export interface ConfigReservas {
  activo: boolean
  horario: Horario
  duraciones: number[]
  paso_min: number
  antelacion_dias: number
  horas_cancelacion: number
  max_futuras: number
  tarifas: Tarifa[]
  pago_club: boolean
  pago_bizum: string | null
  pago_iban: string | null
  pago_titular: string | null
  pago_enlace: string | null
  instrucciones: string | null
}
export interface Pista { id: string; nombre: string; cubierta: boolean; activa: boolean }

/** Lo que ocupa una pista: reserva o bloqueo (instantes en ISO). */
export interface Ocupacion { pista_id: string; inicio: string; fin: string; estado: EstadoReserva }

export interface Hueco { inicio: string; hora: string; precios: Record<string, number> }
export interface PistaDisponible { id: string; nombre: string; cubierta: boolean; huecos: Hueco[] }
export interface Disponibilidad { fecha: string; abierto: boolean; motivo?: 'cerrado' | 'antelacion'; pistas: PistaDisponible[] }

export interface DatosPago { bizum?: string; iban?: string; titular?: string; enlace?: string; instrucciones?: string }

export function configInicial(): ConfigReservas {
  const dia = { abre: '09:00', cierra: '23:00' }
  return {
    activo: false, horario: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), { ...dia }])),
    duraciones: [60, 90], paso_min: 30, antelacion_dias: 14, horas_cancelacion: 24, max_futuras: 3,
    tarifas: [{ dias: [1, 2, 3, 4, 5, 6, 7], desde: '00:00', hasta: '24:00', precios: { '60': 16, '90': 24 } }],
    pago_club: true, pago_bizum: null, pago_iban: null, pago_titular: null, pago_enlace: null, instrucciones: null,
  }
}

/* ---------- Fechas en hora de Madrid ---------- */

const PARTES = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function partes(ms: number) {
  const p = Object.fromEntries(PARTES.formatToParts(ms).map((x) => [x.type, x.value]))
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` }
}
export const fechaMadrid = (ms: number): string => partes(ms).fecha
export const horaMadrid = (ms: number): string => partes(ms).hora

/**
 * Instante (ms) de una fecha y hora de pared de Madrid. Igual que PostgreSQL: en la hora repetida de octubre vale la de
 * invierno y la hora que no existe de marzo se corre hacia delante. Admite «24:00».
 */
export function madridAMs(fecha: string, hora: string): number {
  const [a, m, d] = fecha.split('-').map(Number)
  const [h, min] = hora.split(':').map(Number)
  const pared = Date.UTC(a, m - 1, d, h, min)
  const invierno = pared - 3600000
  const verano = pared - 7200000
  const esperado = new Date(pared).toISOString()
  const vale = (t: number) => { const p = partes(t); return p.fecha === esperado.slice(0, 10) && p.hora === esperado.slice(11, 16) }
  return vale(invierno) || !vale(verano) ? invierno : verano
}

export function sumarDias(fecha: string, n: number): string {
  return new Date(Date.parse(`${fecha}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
}
/** 1 = lunes … 7 = domingo */
export const diaSemana = (fecha: string): number => new Date(`${fecha}T12:00:00Z`).getUTCDay() || 7

/** «mié 30 dic» */
export const fechaCortaDia = (fecha: string): string =>
  new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(Date.parse(`${fecha}T12:00:00Z`)).replace(/[.,]/g, '')

export function apertura(horario: Horario, fecha: string): { abre: number; cierra: number } | null {
  const h = horario[String(diaSemana(fecha))]
  return h ? { abre: madridAMs(fecha, h.abre), cierra: madridAMs(fecha, h.cierra) } : null
}

/* ---------- Precio y huecos ---------- */

export const textoDuracion = (min: number): string => `${min} min`

/** Precio de la primera tarifa que encaje (día, hora local de inicio) y tenga esa duración; null = sin tarifa. */
export function precioReserva(tarifas: Tarifa[], dia: number, hora: string, duracion: number): number | null {
  const t = tarifas.find((x) => x.dias.includes(dia) && hora >= x.desde && hora < x.hasta && x.precios[String(duracion)] !== undefined)
  return t ? t.precios[String(duracion)] : null
}

const pisa = (o: Ocupacion, pista: string, ini: number, fin: number) =>
  o.pista_id === pista && o.estado !== 'cancelada' && Date.parse(o.inicio) < fin && Date.parse(o.fin) > ini

export const haySolape = (ocupado: Ocupacion[], pista: string, ini: number, fin: number): boolean => ocupado.some((o) => pisa(o, pista, ini, fin))

/** Igual que `disponibilidad()` del servidor. */
export function calcularDisponibilidad(c: ConfigReservas, pistas: Pista[], ocupado: Ocupacion[], fecha: string, ahora: number = Date.now()): Disponibilidad {
  const hoy = fechaMadrid(ahora)
  if (fecha < hoy || fecha > sumarDias(hoy, c.antelacion_dias)) return { fecha, abierto: false, motivo: 'antelacion', pistas: [] }
  const ap = apertura(c.horario, fecha)
  if (!ap) return { fecha, abierto: false, motivo: 'cerrado', pistas: [] }
  const dia = diaSemana(fecha)
  return {
    fecha, abierto: true,
    pistas: pistas.filter((p) => p.activa).map((p) => {
      const huecos: Hueco[] = []
      for (let t = ap.abre; t < ap.cierra; t += c.paso_min * 60000) {
        if (t <= ahora) continue
        const hora = horaMadrid(t)
        const precios: Record<string, number> = {}
        for (const d of c.duraciones) {
          const fin = t + d * 60000
          const precio = precioReserva(c.tarifas, dia, hora, d)
          if (fin <= ap.cierra && precio !== null && !haySolape(ocupado, p.id, t, fin)) precios[String(d)] = precio
        }
        huecos.push({ inicio: new Date(t).toISOString(), hora, precios })
      }
      return { id: p.id, nombre: p.nombre, cubierta: p.cubierta, huecos }
    }),
  }
}

/** Formas de pago que ofrece el club. */
export const formasDe = (c: ConfigReservas): FormaPago[] =>
  (['club', 'bizum', 'transferencia', 'enlace'] as FormaPago[]).filter((f) =>
    ({ club: c.pago_club, bizum: !!c.pago_bizum, transferencia: !!c.pago_iban, enlace: !!c.pago_enlace })[f])

/** Comprobaciones de `reservar()` (mismo orden que el servidor). Devuelve el precio o el código de error. */
export function comprobarReserva(o: {
  config: ConfigReservas; pista: Pista; ocupado: Ocupacion[]; inicio: number; duracion: number; forma: FormaPago; misFuturas: number; ahora?: number
}): { ok: true; precio: number } | { ok: false; error: CodigoReserva } {
  const { config: c, inicio, duracion, ahora = Date.now() } = o
  const mal = (error: CodigoReserva) => ({ ok: false as const, error })
  if (!o.pista.activa) return mal('reserva_no_existe')
  if (!c.duraciones.includes(duracion)) return mal('reserva_duracion')
  if (inicio <= ahora) return mal('reserva_pasada')
  const fecha = fechaMadrid(inicio)
  if (fecha > sumarDias(fechaMadrid(ahora), c.antelacion_dias)) return mal('reserva_antelacion')
  const ap = apertura(c.horario, fecha)
  const fin = inicio + duracion * 60000
  if (!ap || inicio < ap.abre || fin > ap.cierra || (inicio - ap.abre) % (c.paso_min * 60000) !== 0) return mal('reserva_fuera_horario')
  if (!formasDe(c).includes(o.forma)) return mal('reserva_forma_pago')
  const precio = precioReserva(c.tarifas, diaSemana(fecha), horaMadrid(inicio), duracion)
  if (precio === null) return mal('reserva_sin_tarifa')
  if (o.misFuturas >= c.max_futuras) return mal('reserva_maximo')
  if (haySolape(o.ocupado, o.pista.id, inicio, fin)) return mal('reserva_solapada')
  return { ok: true, precio }
}

/* ---------- Estados y cancelación ---------- */

/** Último instante en que el jugador puede cancelar. */
export const limiteCancelacion = (inicio: string, horas: number): number => Date.parse(inicio) - horas * 3600000

export const jugadorPuedeCancelar = (r: { estado: EstadoReserva; inicio: string; horas_cancelacion: number }, ahora: number = Date.now()): boolean =>
  r.estado !== 'cancelada' && ahora <= limiteCancelacion(r.inicio, r.horas_cancelacion)

export const textoPlazo = (horas: number): string =>
  horas === 0 ? 'Puedes cancelar hasta la hora de inicio.' : `Puedes cancelar hasta ${horas} ${horas === 1 ? 'hora' : 'horas'} antes del inicio.`

export type EstadoCelda = 'libre' | 'pendiente' | 'pagada' | 'bloqueo'
export const estadoCelda = (r: { tipo: 'reserva' | 'bloqueo'; estado: EstadoReserva } | undefined): EstadoCelda =>
  !r || r.estado === 'cancelada' ? 'libre' : r.tipo === 'bloqueo' ? 'bloqueo' : r.estado === 'pagada' ? 'pagada' : 'pendiente'

export interface Celda<R> { inicio: number; reserva?: R; filas: number }
/**
 * Cuadrante de un día: horas (filas) y por pista las celdas; una reserva ocupa `filas` celdas y las tapadas son null.
 * El rango cubre el horario del día y cualquier reserva que quede fuera (p. ej. si luego se cambió el horario).
 */
export function cuadrante<R extends { pista_id: string; inicio: string; fin: string }>(
  horario: Horario, pasoMin: number, pistas: { id: string }[], reservas: R[], fecha: string,
): { horas: number[]; columnas: (Celda<R> | null)[][] } {
  const paso = pasoMin * 60000
  const ap = apertura(horario, fecha)
  const inicios = reservas.map((r) => Date.parse(r.inicio))
  const fines = reservas.map((r) => Date.parse(r.fin))
  if (!ap && reservas.length === 0) return { horas: [], columnas: pistas.map(() => []) }
  const base = ap?.abre ?? Math.min(...inicios)
  const desde = base - Math.max(0, Math.ceil((base - Math.min(base, ...inicios)) / paso)) * paso
  const hasta = Math.max(ap?.cierra ?? 0, ...fines)
  const horas: number[] = []
  for (let t = desde; t < hasta; t += paso) horas.push(t)
  const columnas = pistas.map((p) => {
    const col: (Celda<R> | null)[] = []
    for (let i = 0; i < horas.length; i++) {
      const t = horas[i]
      const r = reservas.find((x) => x.pista_id === p.id && Date.parse(x.inicio) < t + paso && Date.parse(x.fin) > t)
      if (!r) { col.push({ inicio: t, filas: 1 }); continue }
      let filas = 1
      while (i + filas < horas.length && Date.parse(r.fin) > horas[i + filas]) filas++
      col.push({ inicio: t, reserva: r, filas })
      for (let k = 1; k < filas; k++) col.push(null)
      i += filas - 1
    }
    return col
  })
  return { horas, columnas }
}

/* ---------- Validación de la configuración ---------- */

const HORA = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/
export const limpiarBizum = (s: string): string => s.replace(/[\s.-]/g, '')
export const limpiarIban = (s: string): string => s.replace(/\s/g, '').toUpperCase()
export const formatearIban = (s: string): string => limpiarIban(s).replace(/(.{4})(?=.)/g, '$1 ')

export function ibanValido(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false
  let r = 0
  for (const c of iban.slice(4) + iban.slice(0, 4)) r = c >= '0' && c <= '9' ? (r * 10 + Number(c)) % 97 : (r * 100 + c.charCodeAt(0) - 55) % 97
  return r === 1
}

/** Normaliza textos (vacío = null) antes de guardar. */
export function limpiarConfig(c: ConfigReservas): ConfigReservas {
  const t = (s: string | null) => s?.trim() || null
  return {
    ...c, duraciones: [...new Set(c.duraciones)].sort((a, b) => a - b),
    pago_bizum: t(limpiarBizum(c.pago_bizum ?? '')), pago_iban: t(limpiarIban(c.pago_iban ?? '')),
    pago_titular: t(c.pago_titular), pago_enlace: t(c.pago_enlace), instrucciones: t(c.instrucciones),
  }
}

/** Errores por campo (vacío = válida). Mismas reglas que los check de 0018. */
export function validarConfig(config: ConfigReservas, pistas: { nombre: string; activa: boolean }[]): Record<string, string> {
  const c = limpiarConfig(config)
  const e: Record<string, string> = {}
  if (pistas.length > 60) e.pistas = 'Como máximo 60 pistas.'
  else if (pistas.some((p) => !p.nombre.trim() || p.nombre.trim().length > 40)) e.pistas = 'Cada pista necesita un nombre (máx. 40 caracteres).'
  else if (c.activo && !pistas.some((p) => p.activa)) e.pistas = 'Activa al menos una pista.'
  const dias = Object.entries(c.horario).filter((x): x is [string, HorarioDia] => !!x[1])
  if (dias.some(([, h]) => !HORA.test(h.abre) || !HORA.test(h.cierra) || h.abre >= h.cierra)) e.horario = 'En cada día abierto, el cierre tiene que ser posterior a la apertura.'
  else if (c.activo && dias.length === 0) e.horario = 'Abre al menos un día.'
  if (c.duraciones.length < 1 || c.duraciones.length > 6 || c.duraciones.some((d) => !(DURACIONES as readonly number[]).includes(d))) e.duraciones = 'Elige entre 1 y 6 duraciones.'
  if (!(PASOS_INICIO as readonly number[]).includes(c.paso_min)) e.paso_min = 'Paso de inicio no válido.'
  const entero = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max
  if (!entero(c.antelacion_dias, 1, 90)) e.antelacion_dias = 'Entre 1 y 90 días.'
  if (!entero(c.horas_cancelacion, 0, 168)) e.horas_cancelacion = 'Entre 0 y 168 horas.'
  if (!entero(c.max_futuras, 1, 20)) e.max_futuras = 'Entre 1 y 20 reservas.'
  const tarifaMala = (t: Tarifa) => !t.dias.length || !HORA.test(t.desde) || !HORA.test(t.hasta) || t.desde >= t.hasta
    || !Object.keys(t.precios).length || Object.values(t.precios).some((v) => !Number.isFinite(v) || v < 0 || v > 1000)
  if (c.tarifas.length > 40 || c.tarifas.some(tarifaMala)) e.tarifas = 'Cada tarifa necesita días, franja (de menor a mayor) y al menos un precio entre 0 y 1000 €.'
  else if (c.activo && c.tarifas.length === 0) e.tarifas = 'Añade al menos una tarifa.'
  if (c.pago_bizum && !/^(\+34)?[67]\d{8}$/.test(c.pago_bizum)) e.pago_bizum = 'Escribe un móvil español (9 cifras).'
  if (c.pago_iban && !ibanValido(c.pago_iban)) e.pago_iban = 'El IBAN no es correcto.'
  if (c.pago_iban && !c.pago_titular) e.pago_titular = 'Escribe el titular de la cuenta.'
  else if (c.pago_titular && (c.pago_titular.length < 2 || c.pago_titular.length > 80)) e.pago_titular = 'Entre 2 y 80 caracteres.'
  if (c.pago_enlace && (c.pago_enlace.length > 300 || !/^https:\/\/[^ /]+\.[^ ]+$/.test(c.pago_enlace))) e.pago_enlace = 'El enlace tiene que empezar por https://'
  if ((c.instrucciones?.length ?? 0) > 500) e.instrucciones = 'Máximo 500 caracteres.'
  if (c.activo && formasDe(c).length === 0) e.pago = 'Elige al menos una forma de pago.'
  return e
}

/* ---------- Límite de pistas reservables (0019) ---------- */

/** Las pistas que admiten reservas: las activas, en su orden, hasta el máximo (null = sin límite). */
export function pistasQueCuentan<P extends { activa: boolean }>(pistas: readonly P[], max: number | null): P[] {
  const activas = pistas.filter((p) => p.activa)
  return max === null ? activas : activas.slice(0, max)
}

/**
 * ¿Hay que rechazar el guardado? (igual que `club_guardar_reservas`): solo al activar las reservas o al añadir pistas activas
 * por encima del máximo; quien ya está por encima puede seguir guardando, reordenando y desactivando.
 */
export function superaMaximoPistas(o: { activo: boolean; activas: number; max: number | null; antesActivo: boolean; antesActivas: number }): boolean {
  return o.activo && o.max !== null && o.activas > o.max && (!o.antesActivo || o.activas > o.antesActivas)
}

/* ---------- Errores ---------- */

const MENSAJES = {
  reservas_no_activas: 'Este club no tiene las reservas activas ahora mismo.',
  reserva_fuera_horario: 'Esa hora está fuera del horario del club.',
  reserva_antelacion: 'Todavía no se puede reservar con tanta antelación.',
  reserva_pasada: 'Esa hora ya ha pasado.',
  reserva_duracion: 'El club no permite esa duración.',
  reserva_maximo: 'Ya tienes el máximo de reservas pendientes en este club.',
  reserva_solapada: 'Esa hora ya está ocupada. Elige otra.',
  reserva_forma_pago: 'El club no ofrece esa forma de pago.',
  reserva_fuera_plazo: 'El plazo para cancelar ya ha pasado: habla con el club.',
  reserva_sin_tarifa: 'El club no tiene precio para esa hora.',
  reserva_no_existe: 'Esa reserva o pista ya no existe.',
  reservas_config_invalida: 'Revisa la configuración: hay algún dato no válido.',
  pistas_limite: 'No puedes activar más pistas de las que incluye tu plan. Desactiva alguna o contrata pistas extra.',
  reserva_pista_no_admite: 'Esta pista no admite reservas nuevas ahora mismo.',
  reserva_estado: 'La reserva ya no está en un estado que permita esa acción.',
  club_sin_verificar: AVISO_SIN_VERIFICAR,
  club_no_editable: 'Solo el gestor del club puede hacer esto.',
}
export type CodigoReserva = keyof typeof MENSAJES

/** Mensaje en español de un error de las funciones de 0018 (o de su falta). */
export function traducirErrorReserva(mensaje: string, codigo?: string): string {
  const k = (Object.keys(MENSAJES) as CodigoReserva[]).find((x) => mensaje.includes(x))
  if (k) return MENSAJES[k]
  if (codigo === 'PGRST202' || codigo === '42883' || /could not find the function|does not exist/i.test(mensaje)) return 'Las reservas aún no están activas en el servidor.'
  if (/failed to fetch|network|load failed|timeout|offline/i.test(mensaje)) return 'Sin conexión. Inténtalo de nuevo.'
  return 'No se pudo completar. Inténtalo de nuevo.'
}
