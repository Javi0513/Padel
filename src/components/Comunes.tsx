import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icono } from './Icono'
import { InsigniaPro } from './InsigniaPro'
import { Avatar } from './Avatar'
import { NivelBadge } from './NivelBadge'
import { TituloSeccion } from './TituloSeccion'
import type { Player } from '../data/types'

export function Cabecera({ titulo, atras, accion }: { titulo: string; atras?: boolean | string; accion?: ReactNode }) {
  const nav = useNavigate()
  return (
    <header className="cabecera">
      {atras && (
        <button className="icono-btn" aria-label="Volver" onClick={() => (typeof atras === 'string' ? nav(atras) : nav(-1))}>
          <Icono n="atras" />
        </button>
      )}
      <h1>{titulo}</h1>
      {accion}
    </header>
  )
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="vacio">{children}</p>
}

/** Estado vacío con llamada a la acción. */
export function EstadoVacio({ titulo, texto, accion }: { titulo: string; texto?: string; accion?: ReactNode }) {
  return (
    <div className="estado-vacio">
      <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="4" y="9" width="40" height="30" rx="4" opacity="0.5" />
        <path d="M24 9v30M4 24h40" opacity="0.5" />
        <circle cx="24" cy="24" r="5" stroke="var(--neon)" />
      </svg>
      <strong>{titulo}</strong>
      {texto && <small>{texto}</small>}
      {accion}
    </div>
  )
}

export function Racha({ items }: { items: ('V' | 'D')[] }) {
  return (
    <span className="racha" aria-label={`Últimos resultados: ${items.join(' ')}`}>
      {items.map((r, i) => (
        <span key={i} className={r === 'V' ? 'v' : 'd'}>{r}</span>
      ))}
    </span>
  )
}

export function FilaJugador({ player, sub, extra, derecha, onClick }: { player: Player; sub?: ReactNode; extra?: ReactNode; derecha?: ReactNode; onClick?: () => void }) {
  const cuerpo = (
    <>
      <Avatar avatar={player.avatar} />
      <span className="fila-texto">
        <strong>{player.nombre}<InsigniaPro id={player.id} /></strong>
        <small>{sub}</small>
        {extra && <small className="sub-multi">{extra}</small>}
      </span>
      <NivelBadge nivel={player.nivel} />
    </>
  )
  return (
    <div className="fila">
      {onClick ? (
        <button className="fila-main" onClick={onClick}>{cuerpo}</button>
      ) : (
        <div className="fila-main">{cuerpo}</div>
      )}
      {derecha}
    </div>
  )
}

export function Hoja({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  return (
    <div className="hoja-fondo" onClick={onCerrar}>
      <div className="hoja" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <div className="hoja-cab">
          <TituloSeccion>{titulo}</TituloSeccion>
          <button className="icono-btn" aria-label="Cerrar" onClick={onCerrar} data-tour="hoja-cerrar">✕</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Estadistica({ valor, etiqueta }: { valor: ReactNode; etiqueta: string }) {
  return (
    <div className="estadistica">
      <strong>{valor}</strong>
      <small>{etiqueta}</small>
    </div>
  )
}

/** Confirmación en hoja (en lugar de confirm()). */
export function HojaConfirmar({ titulo, texto, confirmar = 'Eliminar', onConfirmar, onCerrar }: {
  titulo: string
  texto: ReactNode
  confirmar?: string
  onConfirmar: () => void
  onCerrar: () => void
}) {
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      <p>{texto}</p>
      <div className="fila-botones">
        <button className="btn peligro" onClick={onConfirmar}>{confirmar}</button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}
