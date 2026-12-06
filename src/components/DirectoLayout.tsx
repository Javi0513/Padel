import { useState, type ReactNode } from 'react'

/**
 * Disposición de las pantallas de directo. En vertical: columna como siempre. En apaisado con vídeo:
 * vídeo a pantalla completa y `directo-panel` (marcador, controles, registro) flotante y semitransparente,
 * ocultable. En PC: vídeo a la izquierda y panel a la derecha. Todo es CSS: al girar no se remonta nada.
 */
export function DirectoLayout({ video, children }: { video?: ReactNode; children: ReactNode }) {
  const [abierto, setAbierto] = useState(true)
  return (
    <div className="pagina directo-layout">
      {video}
      {video && (
        <button type="button" className="btn peq directo-toggle" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}>
          {abierto ? 'Ocultar panel' : 'Mostrar panel'}
        </button>
      )}
      <div className={`directo-panel${abierto ? '' : ' cerrado'}`}>{children}</div>
    </div>
  )
}
