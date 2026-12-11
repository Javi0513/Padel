import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from 'react'
import type { Novedad } from '../data/novedades'
import { sonarDing } from '../lib/sonidoNovedades'
import { Icono } from './Icono'
import '../novedades.css'

const SALIDA_MS = 200
const N_CHISPAS = 24 // ≤ 30
const COLORES = ['#A6F800', '#D6FF78', '#FFFFFF', '#6CC000']
/** Chispas deterministas alrededor de la insignia: salen en abanico y caen un poco. */
const CHISPAS = Array.from({ length: N_CHISPAS }, (_, i) => {
  const ang = (i / N_CHISPAS) * Math.PI * 2 + (i % 3) * 0.17
  const d = 46 + ((i * 37) % 38)
  return { dx: Math.round(Math.cos(ang) * d * 1.5), dy: Math.round(Math.sin(ang) * d) + 8, col: COLORES[i % COLORES.length], t: 3 + (i % 3) * 2 }
})

interface Props {
  entradas: Novedad[]
  /** Hay más versiones que las mostradas: enseña «Ver todas». */
  hayMas: boolean
  /** `entrada`: tras actualizar (animación completa). `historial`: todas las versiones, sin animación larga. */
  modo: 'entrada' | 'historial'
  /** Reproducir el «ding» (ajuste de sonido activo). */
  sonido: boolean
  reducido: boolean
  /** Todas las versiones, para «Ver todas». */
  todas: Novedad[]
  /** Hay tutoriales de las versiones nuevas: se enseña «Ver cómo funciona». */
  conTutorial?: boolean
  /** `verTutorial`: se cerró con «Ver cómo funciona». */
  onCerrar(verTutorial?: boolean): void
}

export function Novedades({ entradas, hayMas, modo: modoInicial, sonido, reducido, todas, conTutorial = false, onCerrar }: Props) {
  const [modo, setModo] = useState(modoInicial)
  const [saliendo, setSaliendo] = useState(false)
  const tarjeta = useRef<HTMLDivElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const arrastre = useRef<{ y: number; dy: number; t: number } | null>(null)
  const cerrarRef = useRef<() => void>(() => {})

  const mostradas = modo === 'historial' ? todas : entradas
  const rapida = modo === 'historial' || reducido
  const ultima = entradas[0]

  const verTutorial = useRef(false)
  const cerrar = () => {
    if (saliendo) return
    setSaliendo(true)
    window.setTimeout(() => onCerrar(verTutorial.current), SALIDA_MS)
  }
  cerrarRef.current = cerrar

  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    const raiz = document.getElementById('root')
    raiz?.setAttribute('inert', '')
    boton.current?.focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cerrarRef.current() }
      else if (e.key === 'Tab') { e.preventDefault(); const b = tarjeta.current?.querySelectorAll<HTMLElement>('button'); if (b?.length) { const l = [...b], i = l.indexOf(document.activeElement as HTMLElement); l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length].focus() } }
    }
    document.addEventListener('keydown', tecla)
    const parar = modoInicial === 'entrada' && sonido ? sonarDing() : undefined
    return () => {
      document.removeEventListener('keydown', tecla)
      parar?.()
      raiz?.removeAttribute('inert')
      if (previo && document.contains(previo)) previo.focus({ preventScroll: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- Deslizar hacia abajo para cerrar (solo si la lista está arriba del todo) ----
  const alTocar = (e: TouchEvent) => { arrastre.current = { y: e.touches[0].clientY, dy: 0, t: Date.now() } }
  const alMover = (e: TouchEvent) => {
    const a = arrastre.current; if (!a || !tarjeta.current) return
    const dy = e.touches[0].clientY - a.y
    if (dy <= 0 || (lista.current && lista.current.scrollTop > 0)) { a.dy = 0; tarjeta.current.style.translate = ''; return }
    a.dy = dy
    tarjeta.current.style.translate = `0 ${dy * 0.9}px`
  }
  const alSoltar = () => {
    const a = arrastre.current; arrastre.current = null
    if (!a || !tarjeta.current) return
    const rapido = a.dy / Math.max(1, Date.now() - a.t) > 0.5
    if (a.dy > 90 || (a.dy > 30 && rapido)) cerrar()
    else { tarjeta.current.style.transition = 'translate 160ms ease'; tarjeta.current.style.translate = ''; window.setTimeout(() => { if (tarjeta.current) tarjeta.current.style.transition = '' }, 180) }
  }

  let n = 0
  const retraso = (): CSSProperties => ({ ['--i' as string]: Math.min(n++, 5) })

  return (
    <div className={`nov-fondo${saliendo ? ' saliendo' : ''}${rapida ? ' rapida' : ''}${reducido ? ' reducido' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) cerrar() }} data-testid="novedades">
      <div
        ref={tarjeta} className="nov" role="dialog" aria-modal="true" aria-labelledby="nov-titulo"
        onTouchStart={alTocar} onTouchMove={alMover} onTouchEnd={alSoltar} onTouchCancel={alSoltar}
      >
        <div className="nov-grip" aria-hidden="true" />
        <div className="nov-cab">
          {modo === 'entrada' && ultima ? (
            <div className="nov-insignia-caja">
              {!rapida && (
                <span className="nov-chispas" aria-hidden="true">
                  {CHISPAS.map((c, i) => <i key={i} style={{ ['--dx' as string]: `${c.dx}px`, ['--dy' as string]: `${c.dy}px`, ['--c' as string]: c.col, ['--s' as string]: `${c.t}px` }} />)}
                </span>
              )}
              <span className="nov-insignia">NUEVO · v{ultima.version}</span>
            </div>
          ) : <span className="nov-insignia sec">HISTORIAL</span>}
          <h2 id="nov-titulo" className="nov-titulo" style={retraso()}>
            {modo === 'entrada' && ultima ? ultima.titulo : 'Novedades de Palazo'}
          </h2>
        </div>
        <div ref={lista} className="nov-lista" tabIndex={-1}>
          {mostradas.map((e, idx) => (
            <section key={e.version} className="nov-version" aria-label={`Versión ${e.version}`}>
              {(modo === 'historial' || idx > 0) && <h3 style={retraso()}><b>v{e.version}</b> · {e.titulo}{modo === 'historial' && <small>{fechaCorta(e.fecha)}</small>}</h3>}
              <ul>
                {e.puntos.map((p) => (
                  <li key={p} style={retraso()}><span className="nov-ico"><Icono n="fin" size={16} /></span><span>{p}</span></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="nov-pie">
          {modo === 'entrada' && hayMas && <button type="button" className="nov-todas" onClick={() => setModo('historial')}>Ver todas</button>}
          {modo === 'entrada' && conTutorial && <button type="button" className="btn acento nov-tutorial" onClick={() => { verTutorial.current = true; cerrar() }}>Ver cómo funciona</button>}
          <button ref={boton} type="button" className={`btn nov-ok${modo === 'entrada' && conTutorial ? ' sec' : ''}`} onClick={cerrar}>{modo === 'entrada' ? '¡Vamos!' : 'Cerrar'}</button>
        </div>
      </div>
    </div>
  )
}

function fechaCorta(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })
}
