/**
 * Mapa con Leaflet y teselas de OpenStreetMap. Este archivo (y Leaflet con su CSS) solo se descarga al abrir una pantalla con mapa:
 * se carga con import() desde Mapa.tsx, en un chunk aparte. Sin imágenes propias: los marcadores son divIcon con CSS.
 */
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import type { PropsMapa } from './Mapa'

const ATRIBUCION = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'

const pin = (color: string, activo: boolean, forma: 'club' | 'punto' | 'yo') =>
  L.divIcon({
    className: `mapa-pin ${forma}${activo ? ' activo' : ''}`,
    html: `<span style="--c:${color}"></span>`,
    iconSize: forma === 'yo' ? [18, 18] : [28, 36],
    iconAnchor: forma === 'yo' ? [9, 9] : [14, 34],
  })

export default function MapaLeaflet({ centro, zoom = 13, marcadores = [], yo = null, punto = null, onPunto, onMarcador, ajustar = false, interactivo = true, alto = 280, etiqueta }: PropsMapa) {
  const ref = useRef<HTMLDivElement>(null)
  const mapa = useRef<L.Map | null>(null)
  const capaMarcadores = useRef<L.LayerGroup | null>(null)
  const capaPunto = useRef<L.Marker | null>(null)
  const alPunto = useRef(onPunto)
  const alMarcador = useRef(onMarcador)
  const [sinTeselas, setSinTeselas] = useState(false)
  alPunto.current = onPunto
  alMarcador.current = onMarcador

  useEffect(() => {
    if (!ref.current || mapa.current) return
    const m = L.map(ref.current, {
      center: [centro.lat, centro.lng], zoom, attributionControl: true, zoomControl: interactivo,
      dragging: interactivo, scrollWheelZoom: false, doubleClickZoom: interactivo, touchZoom: interactivo, boxZoom: false, keyboard: interactivo,
    })
    m.attributionControl.setPrefix(false)
    let errores = 0
    let cargadas = 0
    const t = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: ATRIBUCION, crossOrigin: false })
    t.on('tileload', () => { cargadas++; setSinTeselas(false) })
    t.on('tileerror', () => { errores++; if (errores >= 3 && cargadas === 0) setSinTeselas(true) })
    t.addTo(m)
    capaMarcadores.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => alPunto.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }))
    mapa.current = m
    // El contenedor puede cambiar de tamaño al montarse dentro de una hoja
    const r = setTimeout(() => m.invalidateSize(), 150)
    return () => { clearTimeout(r); m.remove(); mapa.current = null; capaMarcadores.current = null; capaPunto.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Marcadores de clubes (y mi ubicación)
  const clave = marcadores.map((x) => `${x.id}:${x.lat}:${x.lng}:${x.activo ? 1 : 0}`).join('|') + (yo ? `|yo:${yo.lat}:${yo.lng}` : '')
  useEffect(() => {
    const m = mapa.current
    const capa = capaMarcadores.current
    if (!m || !capa) return
    capa.clearLayers()
    const pts: L.LatLngExpression[] = []
    for (const x of marcadores) {
      const mk = L.marker([x.lat, x.lng], { icon: pin(x.color ?? '#2a9d8f', !!x.activo, 'club'), title: x.titulo, alt: x.titulo, keyboard: !!alMarcador.current })
      if (interactivo) mk.bindTooltip(x.titulo, { direction: 'top', offset: [0, -30] })
      mk.on('click', () => alMarcador.current?.(x.id))
      mk.addTo(capa)
      pts.push([x.lat, x.lng])
    }
    if (yo) { L.marker([yo.lat, yo.lng], { icon: pin('#3b82f6', false, 'yo'), title: 'Tu ubicación', interactive: false, keyboard: false }).addTo(capa); pts.push([yo.lat, yo.lng]) }
    if (ajustar && pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [28, 28], maxZoom: 14 })
    else if (ajustar && pts.length === 1) m.setView(pts[0], 14)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave, ajustar])

  // Centro y punto elegido
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    if (!ajustar) m.setView([centro.lat, centro.lng], m.getZoom() < zoom && !punto ? zoom : m.getZoom())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centro.lat, centro.lng])
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    capaPunto.current?.remove()
    capaPunto.current = null
    if (punto) {
      capaPunto.current = L.marker([punto.lat, punto.lng], { icon: pin('#c6f23a', true, 'punto'), title: 'Ubicación elegida', interactive: false, keyboard: false }).addTo(m)
      m.setView([punto.lat, punto.lng], Math.max(m.getZoom(), 15))
    }
  }, [punto?.lat, punto?.lng])

  return (
    <div className="mapa-caja" style={{ height: alto }}>
      <div ref={ref} className="mapa" role="region" aria-label={etiqueta} />
      {sinTeselas && <p className="mapa-aviso" role="status">No se pudo cargar el mapa (sin conexión). La lista sigue funcionando.</p>}
    </div>
  )
}
