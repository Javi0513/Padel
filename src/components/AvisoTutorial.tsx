import '../tutorial.css'
import { TUTORIALES } from '../data/tutoriales'
import { useYo } from '../hooks'
import { versionDeLaApp } from '../lib/novedades'
import { pendientes, textoAviso } from '../lib/tutorial'
import { lanzarTutoriales, marcarTutoriales, useEstadoTutorial, useProgreso } from '../lib/tutorialEstado'
import { useContextoTutorial } from '../lib/useContextoTutorial'

/** Aviso discreto en Inicio: hay tutoriales de novedades sin ver («Novedades de la 0.16: ver tutorial»). Se puede descartar. */
export function AvisoTutorial() {
  const yo = useYo()
  const progreso = useProgreso(yo.id)
  const ctx = useContextoTutorial()
  const est = useEstadoTutorial()
  if (progreso.oferta || est.ejecutando || est.bloqueos > 0) return null
  const pend = pendientes(progreso, versionDeLaApp(), TUTORIALES, ctx)
  if (!pend.length) return null
  const ids = pend.map((t) => t.id)
  return (
    <section className="tarjeta aviso-tutorial" aria-label="Novedades con tutorial" data-testid="aviso-tutorial">
      <span className="aviso-tutorial-texto">{textoAviso(pend)}</span>
      <button type="button" className="btn peq" onClick={() => lanzarTutoriales(ids)}>Ver</button>
      <button type="button" className="icono-btn" aria-label="Descartar aviso de novedades" onClick={() => marcarTutoriales(yo.id, ids, 'saltado')}>✕</button>
    </section>
  )
}
