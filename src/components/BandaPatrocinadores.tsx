import '../patrocinadores.css'
import { useEffect, useRef, useState } from 'react'
import { altoLogos, logosSimultaneos, msHastaCambio, paginasLogos, indicePagina, PERIODO_ROTACION_MS, type Patrocinador } from '../lib/patrocinadores'

/** Reloj que se actualiza justo en cada cambio de página (todas las pantallas y la grabación van sincronizadas por el reloj). */
function useAhora(activo: boolean): number {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (!activo) return
    let t: ReturnType<typeof setTimeout>
    const programar = () => {
      const ya = Date.now()
      setAhora(ya)
      t = setTimeout(programar, msHastaCambio(ya) + 20)
    }
    programar()
    return () => clearTimeout(t)
  }, [activo])
  return ahora
}

/**
 * Franja «Patrocinado por» con los logos en rotación (cambio cada ~6 s con fundido). Va dentro de una caja de vídeo con
 * `position: relative`: `ver` (espectador y modo TV, esquina inferior sin tapar marcador ni controles) o `emisor`
 * (más pequeña, para la pantalla del anotador). Sobre fondo oscuro semitransparente; cada logo, en una pastilla clara para que
 * se lea cualquier logo. Sin logos, no pinta nada.
 */
export function BandaPatrocinadores({ lista, variante = 'ver' }: { lista: Patrocinador[]; variante?: 'ver' | 'emisor' }) {
  const caja = useRef<HTMLDivElement>(null)
  const [ancho, setAncho] = useState(0)
  const hay = lista.length > 0
  useEffect(() => {
    const el = caja.current
    if (!el) return
    const medir = () => setAncho(el.clientWidth)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
  }, [hay])
  const n = logosSimultaneos(ancho)
  const paginas = paginasLogos(lista, n)
  const rota = paginas.length > 1
  const ahora = useAhora(rota)
  if (!hay) return null
  const i = indicePagina(paginas.length, ahora)
  const pagina = paginas[i] ?? paginas[0]
  const h = altoLogos(ancho || 300) * (variante === 'emisor' ? 0.8 : 1)
  // Ancho de cada logo: la franja se ajusta al contenido (con 3 logos y sitio para 4 no deja un hueco)
  const anchoLogo = Math.max(56, Math.floor(((ancho || 300) - 34 - (n - 1) * 6) / n))
  return (
    <div ref={caja} className={`patro-banda ${variante}`} role="group" aria-label="Patrocinadores" data-testid="banda-patrocinadores" data-tour={variante === 'emisor' ? 'patro-banda-emisor' : 'patro-banda'}>
      <div className="patro-caja" style={{ ['--patro-h' as string]: `${h}px`, ['--patro-w' as string]: `${anchoLogo}px` }}>
        <span className="patro-etq">Patrocinado por</span>
        <div
          key={rota ? i : 'fijo'}
          className={`patro-fila${rota ? ' rota' : ''}`}
          style={rota ? { animationDuration: `${PERIODO_ROTACION_MS}ms`, animationDelay: `-${ahora % PERIODO_ROTACION_MS}ms` } : undefined}
        >
          {pagina.map((p) => (
            <span className="patro-logo" key={p.id}>
              <img src={p.url} alt={p.nombre ?? 'Logo de patrocinador'} draggable={false} decoding="async" />
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
