import '../tutorial.css'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Icono } from './Icono'
import {
  calcularPosicion, localizar, pasosDe, type CatalogoPasos, type Colocacion, type ContextoTutorial, type Margenes, type PasoTutorial,
  type Rect, type ResultadoTutorial, type Tutorial as TutorialDef,
} from '../lib/tutorial'

const ESPERA_MAX_MS = 2600
const PASO_POLL_MS = 80
const RELLENO = 6

interface Props {
  tutoriales: TutorialDef[]
  catalogo: CatalogoPasos
  ctx: ContextoTutorial
  onFin(r: ResultadoTutorial): void
  /** Otra superposición (p. ej. un logro desbloqueado) pide pantalla: el tutorial se oculta y sigue después. */
  pausado?: boolean
}

type Modo = 'buscando' | 'resaltado' | 'centrado' | 'no-encontrado'

/** Zonas libres de la pantalla: áreas seguras (notch, barra de gestos), teclado y la barra de navegación. */
function medirSeguro(): Margenes {
  const vv = window.visualViewport
  const sonda = document.createElement('div')
  sonda.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'
  document.body.appendChild(sonda)
  const cs = getComputedStyle(sonda)
  const m: Margenes = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 }
  sonda.remove()
  if (vv) {
    m.t += vv.offsetTop
    m.l += vv.offsetLeft
    m.b += Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
    m.r += Math.max(0, window.innerWidth - vv.width - vv.offsetLeft)
  }
  const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect()
  if (nav && nav.width > 0) {
    if (nav.top > window.innerHeight * 0.5 && nav.width > window.innerWidth * 0.5) m.b = Math.max(m.b, window.innerHeight - nav.top)
    else if (nav.left < 2 && nav.width < window.innerWidth * 0.5) m.l = Math.max(m.l, nav.right)
    else if (nav.right > window.innerWidth - 2 && nav.width < window.innerWidth * 0.5) m.r = Math.max(m.r, window.innerWidth - nav.left)
  }
  return m
}

export function Tutorial({ tutoriales, catalogo, ctx, onFin, pausado = false }: Props) {
  const nav = useNavigate()
  const { pathname } = useLocation()
  const rutaRef = useRef(pathname)
  rutaRef.current = pathname
  const origen = useRef(pathname)

  const cadena = useMemo(() => tutoriales.map((t) => ({ t, pasos: pasosDe(t, catalogo, ctx) })).filter((x) => x.pasos.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [])
  const [ti, setTi] = useState(0)
  const [pi, setPi] = useState(0)
  const [estadoModo, setEstadoModo] = useState<{ clave: string; modo: Modo }>({ clave: '', modo: 'buscando' })
  const claveActual = `${ti}.${pi}`
  // El modo solo vale para el paso al que corresponde: al cambiar de paso se vuelve a «buscando» al instante.
  const modo: Modo = estadoModo.clave === claveActual ? estadoModo.modo : 'buscando'
  const [foco, setFoco] = useState<Rect | null>(null)
  const [col, setCol] = useState<Colocacion | null>(null)
  const tarjeta = useRef<HTMLDivElement>(null)
  const objetivo = useRef<HTMLElement | null>(null)
  const accionActiva = useRef<{ clave: string; cerrar(): void } | null>(null)
  const resultado = useRef<ResultadoTutorial>({ vistos: [], saltados: [] })
  const terminado = useRef(false)
  const boton = useRef<HTMLButtonElement>(null)

  const actual = cadena[ti]
  const paso: PasoTutorial | undefined = actual?.pasos[pi]
  const total = actual?.pasos.length ?? 0

  const cerrarAccion = useCallback(() => {
    const a = accionActiva.current
    accionActiva.current = null
    try { a?.cerrar() } catch { /* ignorar */ }
  }, [])

  const terminar = useCallback((saltado: boolean) => {
    if (terminado.current) return
    terminado.current = true
    cerrarAccion()
    const r = resultado.current
    if (saltado) {
      // Saltar corta todo el encadenado: el que estaba en curso y los que faltaban quedan como saltados.
      for (let i = ti; i < cadena.length; i++) r.saltados.push(cadena[i].t.id)
    }
    if (rutaRef.current !== origen.current) nav(origen.current, { replace: true })
    onFin({ vistos: [...r.vistos], saltados: [...r.saltados] })
  }, [cadena, cerrarAccion, nav, onFin, ti])

  const siguiente = useCallback(() => {
    if (!actual) return
    if (pi < total - 1) { setPi(pi + 1); return }
    resultado.current.vistos.push(actual.t.id)
    if (ti < cadena.length - 1) { setTi(ti + 1); setPi(0); return }
    terminar(false)
  }, [actual, cadena.length, pi, terminar, ti, total])

  const atras = useCallback(() => {
    if (pi > 0) { setPi(pi - 1); return }
    if (ti > 0) {
      resultado.current.vistos = resultado.current.vistos.filter((id) => id !== cadena[ti - 1].t.id)
      setTi(ti - 1); setPi(cadena[ti - 1].pasos.length - 1)
    }
  }, [cadena, pi, ti])

  // Sin pasos aplicables: no hay nada que enseñar.
  useEffect(() => { if (!cadena.length) terminar(false) }, [cadena.length, terminar])

  // ---- Medir objetivo y colocar la tarjeta ----
  const recalcular = useCallback(() => {
    const t = tarjeta.current
    const el = objetivo.current
    if (!t) return
    let rect: Rect | null = null
    if (el && el.isConnected) {
      const r = el.getBoundingClientRect()
      if (r.width > 0 && r.height > 0) rect = { x: r.left - RELLENO, y: r.top - RELLENO, w: r.width + RELLENO * 2, h: r.height + RELLENO * 2 }
    }
    const entrada = {
      vp: { w: window.innerWidth, h: window.innerHeight }, seguro: medirSeguro(),
      tarjeta: { w: Math.min(360, window.innerWidth - 24), h: t.offsetHeight }, objetivo: rect, pref: paso?.posicion,
    }
    const nueva = calcularPosicion(entrada)
    const fr = nueva.foco
    setFoco((p) => (p && fr && Math.abs(p.x - fr.x) < 0.5 && Math.abs(p.y - fr.y) < 0.5 && Math.abs(p.w - fr.w) < 0.5 && Math.abs(p.h - fr.h) < 0.5 ? p : fr))
    setCol((p) => (p && Math.abs(p.x - nueva.x) < 0.5 && Math.abs(p.y - nueva.y) < 0.5 && p.w === nueva.w && p.maxAlto === nueva.maxAlto && p.lado === nueva.lado ? p : nueva))
  }, [paso?.posicion])

  // ---- Preparar el paso: navegar, abrir la acción, esperar al objetivo ----
  useEffect(() => {
    if (!paso) return
    let vivo = true
    let temporizador = 0
    objetivo.current = null
    const clave = `${ti}.${pi}`
    const fin = performance.now() + ESPERA_MAX_MS
    const ruta = paso.ruta
    // La acción abierta se mantiene si el paso siguiente usa la misma; si no, se cierra (antes de cambiar de pantalla).
    if (accionActiva.current && accionActiva.current.clave !== paso.accion?.clave) cerrarAccion()
    if (ruta && rutaRef.current !== ruta) nav(ruta, { replace: true, state: paso.estado })
    let accionHecha = false

    const resolver = (el: HTMLElement | null, m: Modo) => {
      objetivo.current = el
      if (el) {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior })
        // Pantalla corta o objetivo grande: si en el centro no queda sitio para la tarjeta, se sube el objetivo a lo alto de la zona libre.
        const r = el.getBoundingClientRect()
        const s = medirSeguro()
        const prueba = calcularPosicion({
          vp: { w: window.innerWidth, h: window.innerHeight }, seguro: s, objetivo: { x: r.left - RELLENO, y: r.top - RELLENO, w: r.width + RELLENO * 2, h: r.height + RELLENO * 2 },
          tarjeta: { w: Math.min(360, window.innerWidth - 24), h: tarjeta.current?.offsetHeight ?? 200 }, pref: paso.posicion,
        })
        if (prueba.tapa || (prueba.foco && prueba.foco.h < r.height + RELLENO * 2 - 1)) {
          el.style.scrollMarginTop = `${s.t + 12 + RELLENO}px`
          el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' as ScrollBehavior })
          el.style.scrollMarginTop = ''
        }
      }
      setEstadoModo({ clave, modo: m })
    }
    const tic = () => {
      if (!vivo) return
      const rutaOk = !ruta || rutaRef.current === ruta
      if (rutaOk) {
        if (paso.accion && !accionHecha) {
          if (accionActiva.current?.clave === paso.accion.clave) accionHecha = true
          else if (paso.accion.abrir() !== false) { accionHecha = true; accionActiva.current = { clave: paso.accion.clave, cerrar: paso.accion.cerrar } }
        }
        if (!paso.accion || accionHecha) {
          if (!paso.objetivo || paso.posicion === 'centro') { resolver(null, 'centrado'); return }
          const el = localizar(paso.objetivo)
          if (el) { resolver(el, 'resaltado'); return }
        }
      }
      if (performance.now() > fin) { resolver(null, 'no-encontrado'); return }
      temporizador = window.setTimeout(tic, PASO_POLL_MS)
    }
    tic()
    return () => { vivo = false; window.clearTimeout(temporizador) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ti, pi])

  // Recalcular cuando cambia el modo, el paso o el texto; y mientras dure (scroll, giro, teclado, cambios de diseño).
  useLayoutEffect(() => { recalcular() }, [recalcular, modo, ti, pi])
  // Justo tras resolver el paso se sigue al objetivo fotograma a fotograma un momento (por si el diseño aún se asienta).
  useEffect(() => {
    if (modo !== 'resaltado') return
    let id = 0
    const fin = performance.now() + 900
    const f = () => { recalcular(); if (performance.now() < fin) id = requestAnimationFrame(f) }
    id = requestAnimationFrame(f)
    return () => cancelAnimationFrame(id)
  }, [modo, recalcular, ti, pi])
  useEffect(() => {
    const f = () => recalcular()
    window.addEventListener('resize', f)
    window.addEventListener('scroll', f, true)
    window.addEventListener('orientationchange', f)
    const vv = window.visualViewport
    vv?.addEventListener('resize', f)
    vv?.addEventListener('scroll', f)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(f) : null
    if (tarjeta.current) ro?.observe(tarjeta.current)
    const intervalo = window.setInterval(f, 250)
    return () => {
      window.removeEventListener('resize', f); window.removeEventListener('scroll', f, true); window.removeEventListener('orientationchange', f)
      vv?.removeEventListener('resize', f); vv?.removeEventListener('scroll', f); ro?.disconnect(); window.clearInterval(intervalo)
    }
  }, [recalcular])

  // ---- Accesibilidad: foco atrapado, teclado, página inerte ----
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null
    return () => {
      cerrarAccion()
      if (previo && document.contains(previo)) previo.focus({ preventScroll: true })
    }
  }, [cerrarAccion])
  useEffect(() => {
    if (pausado) return
    const raiz = document.getElementById('root')
    raiz?.setAttribute('inert', '')
    return () => raiz?.removeAttribute('inert')
  }, [pausado])

  const manejadores = useRef({ siguiente, atras, terminar })
  manejadores.current = { siguiente, atras, terminar }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); manejadores.current.terminar(true) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); manejadores.current.siguiente() }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); manejadores.current.atras() }
      else if (e.key === 'Tab') {
        const bs = [...(tarjeta.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
        if (!bs.length) return
        e.preventDefault()
        const i = bs.indexOf(document.activeElement as HTMLElement)
        bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length].focus({ preventScroll: true })
      }
    }
    document.addEventListener('keydown', tecla, true)
    return () => document.removeEventListener('keydown', tecla, true)
  }, [])

  // El foco va al botón principal en cada paso.
  useEffect(() => { boton.current?.focus({ preventScroll: true }) }, [ti, pi, modo, pausado])

  // Bloquea el desplazamiento por rueda o gesto mientras dura (la página solo se mueve al ir al objetivo).
  const bloqueo = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const b = bloqueo.current
    if (!b) return
    const parar = (e: Event) => e.preventDefault()
    b.addEventListener('wheel', parar, { passive: false })
    b.addEventListener('touchmove', parar, { passive: false })
    return () => { b.removeEventListener('wheel', parar); b.removeEventListener('touchmove', parar) }
  }, [])

  if (!paso || !actual || pausado) return null
  const ultimoDeTodos = ti === cadena.length - 1 && pi === total - 1
  const ultimoDelTutorial = pi === total - 1
  const primero = ti === 0 && pi === 0
  const encadenado = cadena.length > 1
  const live = `${actual.t.version ? `Novedades de la ${actual.t.version}. ` : ''}Paso ${pi + 1} de ${total}. ${paso.titulo}. ${paso.texto}`
  const etiquetaSiguiente = ultimoDeTodos ? 'Terminar' : ultimoDelTutorial ? 'Siguiente tutorial' : 'Siguiente'
  const resaltado = modo === 'resaltado' && !!foco

  return createPortal(
    <div className="tut" data-testid="tutorial" data-paso={paso.id} data-tutorial={actual.t.id} data-modo={modo} data-opcional={paso.opcional ? '1' : '0'} data-objetivo={paso.objetivo ?? ''} data-lado={col?.lado ?? ''}>
      <div ref={bloqueo} className="tut-bloqueo" />
      {resaltado ? (
        <div className="tut-foco" style={{ left: foco.x, top: foco.y, width: foco.w, height: foco.h }} data-testid="tutorial-foco" />
      ) : (
        <div className="tut-velo" />
      )}
      <div
        ref={tarjeta} className={`tut-tarjeta${col ? ' lista' : ''}`} role="dialog" aria-modal="true" aria-label={`Tutorial: ${actual.t.titulo}`}
        style={col ? { left: 0, top: 0, width: col.w, maxHeight: col.maxAlto, transform: `translate(${Math.round(col.x)}px, ${Math.round(col.y)}px)` } : undefined}
        data-testid="tutorial-tarjeta"
      >
        <div className="tut-cab">
          <span className="tut-progreso" data-testid="tutorial-progreso">{pi + 1} de {total}</span>
          {encadenado && <span className="tut-cadena">{actual.t.version ? `Novedades ${actual.t.version.replace(/\.0$/, '')}` : actual.t.titulo} · {ti + 1}/{cadena.length}</span>}
        </div>
        <div className="tut-barra" aria-hidden="true"><i style={{ width: `${((pi + 1) / total) * 100}%` }} /></div>
        <div className="tut-cuerpo">
          {paso.icono && <span className="tut-icono" aria-hidden="true"><Icono n={paso.icono} size={22} /></span>}
          <div>
            <h2 className="tut-titulo">{paso.titulo}</h2>
            <p className="tut-texto">{paso.texto}</p>
          </div>
        </div>
        <div className="tut-botones">
          <button type="button" className="tut-saltar" onClick={() => terminar(true)}>Saltar</button>
          <span className="tut-espacio" />
          {!primero && <button type="button" className="btn sec peq" onClick={atras}>Atrás</button>}
          <button ref={boton} type="button" className="btn peq" onClick={siguiente}>{etiquetaSiguiente}</button>
        </div>
      </div>
      <div className="tut-sr" aria-live="polite" aria-atomic="true">{live}</div>
    </div>,
    document.body,
  )
}
