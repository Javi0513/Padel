import { useState } from 'react'
import type { DetallePunto, Golpe, Lado, TipoPunto } from '../data/types'
import { ETIQUETA_GOLPE, GOLPES } from '../lib/golpes'
import { Hoja } from './Comunes'

/** Jugador de la hoja: `nombre` ya viene abreviado («Hugo M.»); `id` es lo que se devuelve en el detalle. */
export interface JugadorDetalle { id: string; nombre: string }

interface Props {
  lado: Lado
  nombrePareja: string
  /** Jugadores de la pareja que gana el punto y de la rival */
  ganan: JugadorDetalle[]
  pierden: JugadorDetalle[]
  onElegir: (d: DetallePunto | null) => void
  onCerrar: () => void
}

/** Hoja rápida para registrar cómo fue el punto: 2 toques (quién + golpe), o «Saltar». */
export function HojaDetallePunto({ lado, nombrePareja, ganan, pierden, onElegir, onCerrar }: Props) {
  const [quien, setQuien] = useState<{ tipo: TipoPunto; id: string } | null>(null)
  const elegirGolpe = (golpe: Golpe) => {
    if (quien) onElegir({ tipo: quien.tipo, jugadorId: quien.id, golpe })
  }
  const boton = (tipo: TipoPunto, p: JugadorDetalle) => {
    const on = quien?.tipo === tipo && quien.id === p.id
    return (
      <button key={`${tipo}${p.id}`} className={`opcion-grande${on ? ' sel' : ''}`} aria-pressed={on} onClick={() => setQuien({ tipo, id: p.id })}>
        {p.nombre}
      </button>
    )
  }
  return (
    <Hoja titulo={`Punto para ${lado}`} onCerrar={onCerrar}>
      <small>{nombrePareja} · ¿Cómo fue el punto?</small>
      <div className="detalle-cols">
        <div className="detalle-grupo" role="group" aria-label="Golpe ganador">
          <strong>Golpe ganador</strong>
          {ganan.map((p) => boton('ganador', p))}
        </div>
        <div className="detalle-grupo" role="group" aria-label="Error del rival">
          <strong>Error del rival</strong>
          {pierden.map((p) => boton('error', p))}
        </div>
      </div>
      <strong className="detalle-etiqueta">{quien ? 'Golpe' : 'Elige quién y luego el golpe'}</strong>
      <div className="rejilla-golpes" role="group" aria-label="Golpe">
        {GOLPES.map((g) => (
          <button key={g} className="opcion-grande golpe" disabled={!quien} onClick={() => elegirGolpe(g)}>{ETIQUETA_GOLPE[g]}</button>
        ))}
      </div>
      <button className="btn sec" onClick={() => onElegir(null)}>Saltar (sin detalle)</button>
    </Hoja>
  )
}
