import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icono } from './Icono'
import { Avatar } from './Avatar'
import { NivelBadge } from './NivelBadge'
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

export function Racha({ items }: { items: ('V' | 'D')[] }) {
  return (
    <span className="racha" aria-label={`Últimos resultados: ${items.join(' ')}`}>
      {items.map((r, i) => (
        <span key={i} className={r === 'V' ? 'v' : 'd'}>{r}</span>
      ))}
    </span>
  )
}

export function FilaJugador({ player, sub, derecha, onClick }: { player: Player; sub?: ReactNode; derecha?: ReactNode; onClick?: () => void }) {
  const cuerpo = (
    <>
      <Avatar avatar={player.avatar} />
      <span className="fila-texto">
        <strong>{player.nombre}</strong>
        <small>{sub}</small>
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
          <h2>{titulo}</h2>
          <button className="icono-btn" aria-label="Cerrar" onClick={onCerrar}>✕</button>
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
