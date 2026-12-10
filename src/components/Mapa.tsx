import { Component, lazy, Suspense, type ReactNode } from 'react'
import type { Coord } from '../lib/distancia'

export interface MarcadorMapa { id: string; lat: number; lng: number; titulo: string; color?: string; activo?: boolean }

export interface PropsMapa {
  centro: Coord
  zoom?: number
  marcadores?: MarcadorMapa[]
  /** Mi ubicación (punto azul) */
  yo?: Coord | null
  /** Punto elegido al tocar el mapa (selector de ubicación) */
  punto?: Coord | null
  onPunto?: (c: Coord) => void
  onMarcador?: (id: string) => void
  /** Ajusta el encuadre a los marcadores */
  ajustar?: boolean
  /** false = mini mapa fijo */
  interactivo?: boolean
  alto?: number
  etiqueta: string
}

// Leaflet y su CSS van en un chunk aparte: solo se descargan al abrir una pantalla con mapa.
const MapaLeaflet = lazy(() => import('./MapaLeaflet'))

class LimiteMapa extends Component<{ alto: number; children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() { return { fallo: true } }
  render() {
    return this.state.fallo
      ? <div className="mapa-caja mapa-error" style={{ height: this.props.alto }}><p role="status">No se pudo cargar el mapa. La lista sigue funcionando.</p></div>
      : this.props.children
  }
}

/** Mapa de OpenStreetMap con carga diferida. Si falla la descarga del mapa o de las teselas, la interfaz sigue funcionando. */
export function Mapa(props: PropsMapa) {
  const alto = props.alto ?? 280
  return (
    <LimiteMapa alto={alto}>
      <Suspense fallback={<div className="mapa-caja mapa-error" style={{ height: alto }}><p role="status">Cargando mapa…</p></div>}>
        <MapaLeaflet {...props} />
      </Suspense>
    </LimiteMapa>
  )
}
