import { useState, type ReactNode } from 'react'
import type { AccionRec, EstadoRec } from '../lib/directoMensajes'
import type { Lado } from '../data/types'
import { formatoTiempo } from '../lib/grabacion'
import { Icono } from './Icono'

/**
 * Pantalla de emisión/anotación con controles flotantes. Ocupa toda la pantalla (tapa la barra de navegación):
 * vídeo al fondo, marcador arriba a la izquierda, +PUNTO grandes en las esquinas inferiores (zona del pulgar) y una
 * barra compacta de iconos. En vertical, vídeo arriba y los botones debajo. «Ocultar controles» deja solo el
 * marcador y un botón para volver a mostrarlos. El diseño por orientación vive en styles.css (.emision*).
 */
interface PropsPantalla {
  /** <video> ya montado; null si no hay cámara (se muestra `vacio`) */
  video: ReactNode | null
  vacio: ReactNode
  marcador: ReactNode
  insignia?: ReactNode
  /** Franja de patrocinadores (pequeña, abajo en el vídeo) */
  patrocinadores?: ReactNode
  /** Nombres cortos de cada pareja para los botones */
  cortoA: string
  cortoB: string
  puntosDeshabilitados: boolean
  onPunto(l: Lado): void
  barra: ReactNode
  children?: ReactNode
}

export function PantallaEmision({ video, vacio, marcador, insignia, patrocinadores, cortoA, cortoB, puntosDeshabilitados, onPunto, barra, children }: PropsPantalla) {
  const [visibles, setVisibles] = useState(true)
  return (
    <div className={`emision${visibles ? '' : ' ocultos'}`}>
      <div className="emision-video">
        {video}
        {!video && <div className="emision-vacio">{vacio}</div>}
        <div className="emision-marcador">{marcador}</div>
        {insignia && <div className="emision-insignia">{insignia}</div>}
        {patrocinadores}
      </div>
      <div className="emision-resto">
        {visibles ? (
          <>
            <div className="emision-puntos">
              <button type="button" className="btn-flot a" disabled={puntosDeshabilitados} onClick={() => onPunto('A')} aria-label={`Punto para ${cortoA}`}>
                <strong>+ Punto</strong><small>{cortoA}</small>
              </button>
              <button type="button" className="btn-flot b" disabled={puntosDeshabilitados} onClick={() => onPunto('B')} aria-label={`Punto para ${cortoB}`}>
                <strong>+ Punto</strong><small>{cortoB}</small>
              </button>
            </div>
            <div className="emision-barra" role="toolbar" aria-label="Controles del partido">
              {barra}
              <BotonBarra icono="ocultar" texto="Ocultar" etiqueta="Ocultar controles" onClick={() => setVisibles(false)} />
            </div>
          </>
        ) : (
          <button type="button" className="eb emision-mostrar" aria-label="Mostrar controles" title="Mostrar controles" onClick={() => setVisibles(true)}>
            <Icono n="ver" size={22} /><span className="eb-txt">Controles</span>
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

interface PropsBoton {
  icono: string
  texto: string
  etiqueta?: string
  onClick(): void
  disabled?: boolean
  peligro?: boolean
  rec?: boolean
}

export function BotonBarra({ icono, texto, etiqueta, onClick, disabled, peligro, rec }: PropsBoton) {
  return (
    <button type="button" className={`eb${peligro ? ' peligro' : ''}${rec ? ' rec' : ''}`} aria-label={etiqueta ?? texto} title={etiqueta ?? texto} disabled={disabled} onClick={onClick}>
      <Icono n={icono} size={22} />
      <span className="eb-txt">{texto}</span>
    </button>
  )
}

export interface EstadoRecBarra {
  estado: EstadoRec
  ms: number
  clipsActivos: boolean
  /** Hay una grabación terminada sin guardar */
  hayTerminada?: boolean
}

interface PropsBarra {
  /** null: sin controles de grabación (sin cámara) */
  rec: EstadoRecBarra | null
  recOcupado?: boolean
  onRec(a: AccionRec): void
  onDeshacer?(): void
  deshacerDeshabilitado?: boolean
  onCompartir?(): void
  onAjustes(): void
  onTerminar(): void
  terminarTexto?: string
}

/** Barra de iconos: Deshacer, Grabar/Pausa/Parar (con REC y tiempo), Jugada, Compartir, Ajustes, Terminar. */
export function BarraEmision({ rec, recOcupado, onRec, onDeshacer, deshacerDeshabilitado, onCompartir, onAjustes, onTerminar, terminarTexto = 'Terminar' }: PropsBarra) {
  const activo = rec && rec.estado !== 'inactivo'
  return (
    <>
      {onDeshacer && <BotonBarra icono="undo" texto="Deshacer" onClick={onDeshacer} disabled={deshacerDeshabilitado} />}
      {rec && !activo && <BotonBarra icono="rec" texto="Grabar" etiqueta="Grabar" rec onClick={() => onRec('grabar')} disabled={recOcupado} />}
      {rec && activo && (
        <>
          <span className="eb-rec" role="timer" aria-label="Tiempo de grabación">
            <span className={`rec-punto${rec.estado === 'pausado' ? ' pausa' : ''}`} aria-hidden="true" />
            <strong>{rec.estado === 'pausado' ? 'PAUSA' : 'REC'}</strong>
            <span>{formatoTiempo(rec.ms)}</span>
          </span>
          {rec.estado === 'grabando'
            ? <BotonBarra icono="pausa" texto="Pausa" onClick={() => onRec('pausar')} />
            : <BotonBarra icono="play" texto="Seguir" etiqueta="Reanudar grabación" onClick={() => onRec('reanudar')} />}
          <BotonBarra icono="stop" texto="Parar" etiqueta="Parar grabación" onClick={() => onRec('parar')} disabled={recOcupado} />
        </>
      )}
      {rec && <BotonBarra icono="jugada" texto="Jugada" etiqueta={rec.clipsActivos ? 'Guardar jugada (últimos 15 s)' : 'Activar jugadas de 15 s'} onClick={() => onRec('jugada')} disabled={recOcupado} />}
      {onCompartir && <BotonBarra icono="compartir" texto="Enlaces" etiqueta="Compartir enlaces y QR" onClick={onCompartir} />}
      <BotonBarra icono="ajustes" texto="Ajustes" onClick={onAjustes} />
      <BotonBarra icono="fin" texto={terminarTexto} etiqueta="Terminar partido" peligro onClick={onTerminar} />
    </>
  )
}

/** Interruptor para las hojas de ajustes. */
export function Interruptor({ titulo, ayuda, valor, onChange, disabled }: { titulo: string; ayuda?: string; valor: boolean; onChange(v: boolean): void; disabled?: boolean }) {
  return (
    <label className="fila-sep" style={{ cursor: disabled ? 'default' : 'pointer', minHeight: 48 }}>
      <span><strong>{titulo}</strong>{ayuda && <><br /><small>{ayuda}</small></>}</span>
      <input type="checkbox" role="switch" aria-label={titulo} checked={valor} disabled={disabled} onChange={(e) => onChange(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
    </label>
  )
}
