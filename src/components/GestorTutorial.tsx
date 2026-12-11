import '../tutorial.css'
import { useCallback, useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Tutorial } from './Tutorial'
import { PASOS, TUTORIALES } from '../data/tutoriales'
import { useYo } from '../hooks'
import { movimientoReducido } from '../lib/inicio'
import { versionDeLaApp } from '../lib/novedades'
import {
  cadenaNovedades, estaEscribiendo, inicializarProgreso, leerArranque, guardarArranque, tutorialPermitido, type ResultadoTutorial, type Tutorial as TutorialDef,
} from '../lib/tutorial'
import {
  actualizarProgreso, estadoTutorial, lanzarTutoriales, limpiarPedido, registrarResultado, terminarEjecucion, useEstadoTutorial, useProgreso,
} from '../lib/tutorialEstado'
import { useContextoTutorial } from '../lib/useContextoTutorial'

const RETRASO_OFERTA_MS = 500
const porId = (ids: string[]): TutorialDef[] => ids.map((id) => TUTORIALES.find((t) => t.id === id)).filter((t): t is TutorialDef => !!t)

/** Escribiendo en un campo = teclado abierto: no se interrumpe. */
function useEscribiendo(ruta: string): boolean {
  const [e, setE] = useState(false)
  // Al cambiar de pantalla el campo enfocado desaparece sin avisar con `focusout`: se vuelve a mirar.
  useEffect(() => { const t = window.setTimeout(() => setE(estaEscribiendo()), 50); return () => window.clearTimeout(t) }, [ruta])
  useEffect(() => {
    const f = () => window.setTimeout(() => setE(estaEscribiendo()), 0)
    document.addEventListener('focusin', f)
    document.addEventListener('focusout', f)
    return () => { document.removeEventListener('focusin', f); document.removeEventListener('focusout', f) }
  }, [])
  return e
}

/**
 * Orquesta los tutoriales de un usuario con sesión: primera vista (fija desde qué versión cuenta y qué se le ofrece),
 * tarjeta de oferta, «Ver cómo funciona» de las novedades y ejecución del recorrido. Nunca compite con la animación de
 * inicio ni con las novedades, ni aparece en pantallas públicas, emisiones o con el teclado abierto.
 */
export function GestorTutorial() {
  const yo = useYo()
  const { hash } = { hash: typeof location !== 'undefined' ? location.hash : '' }
  useLocation() // se vuelve a evaluar al navegar
  const est = useEstadoTutorial()
  const progreso = useProgreso(yo.id)
  const ctx = useContextoTutorial()
  const escribiendo = useEscribiendo(hash)
  const actual = versionDeLaApp()
  const libre = est.bloqueos === 0 && tutorialPermitido({ hash, escribiendo })
  const [oferta, setOferta] = useState(false)

  // Primera vez que se ve a este usuario.
  useEffect(() => {
    if (progreso.desde) return
    const arranque = leerArranque()
    const { progreso: nuevo, consumeArranque } = inicializarProgreso(progreso, arranque, actual, TUTORIALES)
    actualizarProgreso(yo.id, () => nuevo)
    if (consumeArranque) guardarArranque(null)
  }, [progreso, yo.id, actual])

  // Oferta pendiente: aparece tras un momento, cuando no hay nada más encima.
  const hayOferta = !!progreso.oferta && !est.ejecutando && !est.pedidoDesde
  useEffect(() => {
    if (!hayOferta || !libre) { setOferta(false); return }
    const t = window.setTimeout(() => setOferta(true), movimientoReducido() ? 0 : RETRASO_OFERTA_MS)
    return () => window.clearTimeout(t)
  }, [hayOferta, libre])

  // «Ver cómo funciona» de las novedades.
  useEffect(() => {
    if (!est.pedidoDesde || !progreso.desde || !libre || est.ejecutando) return
    const cadena = cadenaNovedades(progreso, actual, TUTORIALES, ctx, est.pedidoDesde)
    limpiarPedido()
    if (progreso.oferta) actualizarProgreso(yo.id, (p) => ({ ...p, oferta: undefined }))
    if (cadena.length) lanzarTutoriales(cadena.map((t) => t.id))
  }, [est.pedidoDesde, est.ejecutando, progreso, libre, actual, ctx, yo.id])

  const alTerminar = useCallback((r: ResultadoTutorial) => {
    registrarResultado(yo.id, r)
    terminarEjecucion()
  }, [yo.id])

  const responder = (que: 'bienvenida' | 'novedades' | 'ahora-no') => {
    actualizarProgreso(yo.id, (p) => ({ ...p, oferta: undefined }))
    setOferta(false)
    if (que === 'bienvenida') lanzarTutoriales(['bienvenida'])
    else if (que === 'novedades') {
      const c = cadenaNovedades(progreso, actual, TUTORIALES, ctx)
      if (c.length) lanzarTutoriales(c.map((t) => t.id))
    }
  }

  const ofertaVisible = oferta && !!progreso.oferta
  useEffect(() => {
    if (!ofertaVisible) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); responder('ahora-no') } }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ofertaVisible])

  const ejecutando = est.ejecutando ?? estadoTutorial().ejecutando
  if (ejecutando) {
    return <Tutorial key={ejecutando.join('|')} tutoriales={porId(ejecutando)} catalogo={PASOS} ctx={ctx} onFin={alTerminar} pausado={est.bloqueos > 0} />
  }
  if (!oferta || !progreso.oferta) return null

  const nuevo = progreso.oferta === 'bienvenida'
  const hayNovedades = !nuevo && cadenaNovedades(progreso, actual, TUTORIALES, ctx).length > 0
  const ultima = actual.replace(/\.0$/, '')
  return (
    <div className="tut-oferta-fondo" data-testid="tutorial-oferta">
      <div className="tut-oferta" role="dialog" aria-modal="true" aria-labelledby="tut-oferta-titulo">
        <h2 id="tut-oferta-titulo">{nuevo ? '¿Te enseñamos cómo funciona? (1 min)' : `¿Quieres ver las novedades de la ${ultima}?`}</h2>
        <p>{nuevo
          ? 'Un recorrido corto por Inicio, Jugar, Torneos, Directo y Perfil. Podrás repetirlo cuando quieras desde Perfil → Guía de uso.'
          : 'Te enseñamos lo nuevo paso a paso, o repasamos la app entera si prefieres. Lo tendrás siempre en Perfil → Guía de uso.'}</p>
        <div className="tut-oferta-botones">
          {nuevo ? (
            <button type="button" className="btn" autoFocus onClick={() => responder('bienvenida')}>Empezar</button>
          ) : (
            <>
              {hayNovedades && <button type="button" className="btn" autoFocus onClick={() => responder('novedades')}>Novedades de la {ultima}</button>}
              <button type="button" className={`btn${hayNovedades ? ' sec' : ''}`} autoFocus={!hayNovedades} onClick={() => responder('bienvenida')}>Guía completa</button>
            </>
          )}
          <button type="button" className="btn sec" onClick={() => responder('ahora-no')}>Ahora no</button>
        </div>
      </div>
    </div>
  )
}
