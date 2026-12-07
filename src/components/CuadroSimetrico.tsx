import { useCallback, useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from 'react'
import type { PartidoTorneo } from '../data/types'
import { ESCALA_MAX, ESCALA_MIN, calcularEscala, dividirCuadro, etiquetaRonda } from '../lib/cuadroSimetrico'
import { formatoNivel } from '../lib/nivel'
import { TrofeoPadel } from './TrofeoPadel'

interface Props {
  titulo?: string
  partidos: PartidoTorneo[]
  /** Nombre corto de la pareja (p. ej. «Alex R. / Hugo M.») */
  nombre: (id: string) => string
  nivel?: (id: string) => number | undefined
  semilla?: (id: string) => number | undefined
  /** Texto orientativo del partido, p. ej. «Pista 2 · 11:00» */
  programa?: (partidoId: string) => string | undefined
  /** Si se pasa, tocar un partido con las dos parejas conocidas llama a esta función */
  onElegir?: (p: PartidoTorneo) => void
  campeon?: string | null
  etiquetaCampeon?: string
}

/** Cuadro de eliminatoria con dos mitades simétricas que convergen en la final (con trofeo) y conexiones en línea. */
export function CuadroSimetrico({ titulo, partidos, nombre, nivel, semilla, programa, onElegir, campeon, etiquetaCampeon = 'Campeones' }: Props) {
  const est = dividirCuadro(partidos)
  const cont = useRef<HTMLDivElement>(null)
  const lienzo = useRef<HTMLDivElement>(null)
  const [medidas, setMedidas] = useState({ disponible: 0, w: 0, h: 0 })
  const [zoom, setZoom] = useState(1)
  const pinza = useRef<{ dist: number; zoom: number } | null>(null)

  const medir = useCallback(() => {
    if (!cont.current || !lienzo.current) return
    const m = { disponible: cont.current.clientWidth, w: lienzo.current.offsetWidth, h: lienzo.current.offsetHeight }
    setMedidas((p) => (p.disponible === m.disponible && p.w === m.w && p.h === m.h ? p : m))
  }, [])
  useLayoutEffect(medir)
  useEffect(() => {
    if (!cont.current || !lienzo.current) return
    const ro = new ResizeObserver(medir)
    ro.observe(cont.current)
    ro.observe(lienzo.current)
    window.addEventListener('resize', medir)
    return () => { ro.disconnect(); window.removeEventListener('resize', medir) }
  }, [medir])

  const { escala, desborda, movilVertical } = calcularEscala(medidas.disponible, medidas.w, zoom)
  const cambiarZoom = (z: number) => setZoom(Math.min(ESCALA_MAX / 0.62, Math.max(ESCALA_MIN / 0.62, z)))
  const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
  const tocarInicio = (e: TouchEvent) => { if (e.touches.length === 2) pinza.current = { dist: dist(e), zoom } }
  const tocarMover = (e: TouchEvent) => {
    if (e.touches.length === 2 && pinza.current) cambiarZoom(pinza.current.zoom * (dist(e) / pinza.current.dist))
  }
  const tocarFin = () => { pinza.current = null }

  if (!est.final) return null
  const total = est.rondas
  const tercer = partidos.find((p) => p.tercer)

  const caja = (p: PartidoTorneo) => (
    <Caja p={p} nombre={nombre} nivel={nivel} semilla={semilla} programa={programa?.(p.id)} onElegir={onElegir} />
  )
  const lado = (rondas: PartidoTorneo[][], clase: 'izq' | 'der') => (
    <div className={`cs-lado ${clase}`}>
      {rondas.map((ps, r) => (
        <div className="cs-col" key={r}>
          <div className="cs-et">{etiquetaRonda(r, total)}</div>
          <div className="cs-slots">
            {ps.map((p, i) => (
              <div key={p.id} className={`cs-slot ${ps.length === 1 ? 'solo' : i % 2 === 0 ? 'par' : 'impar'}`}>
                {caja(p)}
                <span className="cs-con" aria-hidden="true"><i /></span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )

  return (
    <section className="cs" aria-label={titulo ? `Cuadro: ${titulo}` : 'Cuadro'}>
      {titulo && <h3 className="cs-titulo">{titulo}</h3>}
      {movilVertical && (
        <div className="cs-barra">
          {desborda && <small className="cs-aviso" role="note">Gira el móvil para ver el cuadro completo</small>}
          <span className="cs-zoom">
            <button type="button" className="btn peq sec" onClick={() => cambiarZoom(zoom / 1.25)} aria-label="Alejar cuadro">−</button>
            <button type="button" className="btn peq sec" onClick={() => setZoom(1)} aria-label="Ajustar cuadro">Ajustar</button>
            <button type="button" className="btn peq sec" onClick={() => cambiarZoom(zoom * 1.25)} aria-label="Acercar cuadro">+</button>
          </span>
        </div>
      )}
      <div ref={cont} className="cs-scroll" tabIndex={desborda ? 0 : undefined} aria-label="Cuadro de eliminatoria, desplázalo para verlo entero"
        onTouchStart={tocarInicio} onTouchMove={tocarMover} onTouchEnd={tocarFin} onTouchCancel={tocarFin}>
        <div className="cs-escala" style={{ width: medidas.w * escala || undefined, height: medidas.h * escala || undefined, visibility: medidas.w ? 'visible' : 'hidden' }}>
          <div ref={lienzo} className="cs-lienzo" style={{ transform: `scale(${escala})` }}>
            {lado(est.izquierda, 'izq')}
            <div className="cs-col cs-centro">
              <div className="cs-et">{etiquetaRonda(total - 1, total)}</div>
              <div className="cs-centro-cuerpo">
                <div className="cs-trofeo">
                  <TrofeoPadel />
                  {campeon && <strong className="cs-campeon">{etiquetaCampeon}: {nombre(campeon)}</strong>}
                </div>
                <div className="cs-final">{caja(est.final)}</div>
                <div className="cs-tercer">
                  {tercer && <><div className="cs-et pequena">Tercer puesto</div>{caja(tercer)}</>}
                </div>
              </div>
            </div>
            {lado(est.derecha, 'der')}
          </div>
        </div>
      </div>
    </section>
  )
}

interface CajaProps {
  p: PartidoTorneo
  nombre: (id: string) => string
  nivel?: (id: string) => number | undefined
  semilla?: (id: string) => number | undefined
  programa?: string
  onElegir?: (p: PartidoTorneo) => void
}

function Caja({ p, nombre, nivel, semilla, programa, onElegir }: CajaProps) {
  const listo = !!(p.a && p.b) && !p.bye
  const clase = ['cs-caja', p.bye ? 'bye' : '', listo && !p.ganador ? 'pend' : '', p.ganador ? 'jugado' : '', !p.a && !p.b ? 'vacio' : ''].filter(Boolean).join(' ')
  const fila = (id: string | null, lado: 'A' | 'B') => {
    const gana = p.ganador === lado
    const pierde = !!p.ganador && !gana
    const sets = p.sets.map((s) => (lado === 'A' ? s[0] : s[1])).join(' ')
    const lv = id ? nivel?.(id) : undefined
    const sem = id ? semilla?.(id) : undefined
    return (
      <span className={`cs-fila${gana ? ' gana' : ''}${pierde ? ' pierde' : ''}`}>
        <b className="cs-sem">{sem ?? ''}</b>
        <span className="cs-nom">
          <span className={`cs-par${id ? '' : ' por-decidir'}`}>{id ? nombre(id) : p.bye ? 'Descansa' : 'Por decidir'}</span>
          {lv !== undefined && <small>Nivel {formatoNivel(lv)}</small>}
        </span>
        <em>{sets}</em>
      </span>
    )
  }
  return (
    <button type="button" className={clase} disabled={!onElegir || !listo} onClick={() => onElegir?.(p)}
      aria-label={`${p.a ? nombre(p.a) : 'Por decidir'} contra ${p.b ? nombre(p.b) : 'Por decidir'}`}>
      {fila(p.a, 'A')}
      {fila(p.b, 'B')}
      {programa && <span className="cs-prog">{programa}</span>}
    </button>
  )
}
