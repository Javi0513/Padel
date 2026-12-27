/** Reservas de ejemplo del modo demo (datos ficticios): configuración, pistas y algunas reservas alrededor de hoy. */
import { configInicial, fechaMadrid, madridAMs, sumarDias, type ConfigReservas, type FormaPago, type EstadoReserva, type MotivoBloqueo, type Pista } from '../lib/reservas'

export const CLUB_RESERVAS_DEMO = 'club-1'

export interface ReservaLocal {
  id: string
  club_id: string
  pista_id: string
  jugador: string | null
  inicio: string
  fin: string
  precio: number
  estado: EstadoReserva
  forma_pago: FormaPago | null
  codigo: string
  tipo: 'reserva' | 'bloqueo'
  motivo: MotivoBloqueo | null
  nota: string | null
  creada: string
  cancelada_por: string | null
  cancelada_en?: string | null
  pagada_en: string | null
}

const semana = { abre: '09:00', cierra: '23:00' }
const finde = { abre: '09:00', cierra: '22:00' }

export const CONFIG_DEMO: ConfigReservas = {
  ...configInicial(),
  activo: true,
  horario: { '1': semana, '2': semana, '3': semana, '4': semana, '5': semana, '6': finde, '7': finde },
  duraciones: [60, 90, 120],
  max_futuras: 4,
  tarifas: [
    { dias: [1, 2, 3, 4, 5], desde: '17:00', hasta: '23:00', precios: { '60': 20, '90': 28, '120': 36 } },
    { dias: [1, 2, 3, 4, 5, 6, 7], desde: '00:00', hasta: '24:00', precios: { '60': 14, '90': 20, '120': 26 } },
  ],
  pago_club: true,
  pago_bizum: '600000000',
  // Claramente falso (no pasa la validación): la demo no publica un IBAN que pudiera ser de alguien.
  pago_iban: 'ES0000000000000000000000',
  pago_titular: 'Club de ejemplo (demo)',
  pago_enlace: 'https://pago.example.com/club-de-ejemplo',
  instrucciones: 'Pon el código de la reserva en el concepto.',
}

export const PISTAS_DEMO: Pista[] = [1, 2, 3, 4].map((n) => ({ id: `pista-demo-${n}`, nombre: `Pista ${n}`, cubierta: n <= 2, activa: true }))

/** [días desde hoy, pista, hora, minutos, jugador o motivo, pagada, forma] */
type Semilla = [number, number, string, number, string, boolean, FormaPago]
const SEMILLAS: Semilla[] = [
  [0, 1, '10:00', 90, 'p1', true, 'club'],
  [0, 4, '09:00', 120, 'mantenimiento', false, 'club'],
  [0, 3, '17:00', 120, 'clase', false, 'club'],
  [0, 1, '17:00', 90, 'p2', false, 'bizum'],
  [0, 2, '18:30', 90, 'p3', true, 'transferencia'],
  [0, 4, '19:00', 60, 'p4', false, 'club'],
  [0, 2, '20:00', 60, 'p6', false, 'enlace'],
  [1, 1, '18:00', 90, 'p3', true, 'bizum'],
  [1, 2, '18:00', 180, 'torneo', false, 'club'],
  [1, 3, '10:00', 60, 'p5', false, 'club'],
  [2, 1, '18:00', 90, 'me', false, 'bizum'],
  [-3, 2, '19:00', 90, 'me', true, 'club'],
]

export function sembrarReservasDemo(ahora: number = Date.now()): ReservaLocal[] {
  const hoy = fechaMadrid(ahora)
  return SEMILLAS.map(([dia, pista, hora, min, quien, pagada, forma], i) => {
    const t = madridAMs(sumarDias(hoy, dia), hora)
    const bloqueo = quien === 'clase' || quien === 'torneo' || quien === 'mantenimiento'
    const creada = new Date(Math.min(ahora, t) - 86400000).toISOString()
    return {
      id: `seed-${i}`, club_id: CLUB_RESERVAS_DEMO, pista_id: `pista-demo-${pista}`, jugador: bloqueo ? null : quien,
      inicio: new Date(t).toISOString(), fin: new Date(t + min * 60000).toISOString(),
      precio: bloqueo ? 0 : min === 60 ? 20 : 28, estado: pagada ? 'pagada' : 'pendiente_pago', forma_pago: bloqueo ? null : forma,
      codigo: `DEMO${String(i + 10)}`, tipo: bloqueo ? 'bloqueo' : 'reserva', motivo: bloqueo ? (quien as MotivoBloqueo) : null, nota: null,
      creada, cancelada_por: null, pagada_en: pagada ? creada : null,
    }
  })
}
