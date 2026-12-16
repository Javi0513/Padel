import { useEffect } from 'react'
import { ENLACE_REGISTRO } from '../lib/entorno'

/** Franja fija de la demo pública: avisa de que son datos de ejemplo y lleva al registro de la app real. */
export function FranjaDemo() {
  useEffect(() => {
    document.body.classList.add('demo-publica')
    return () => document.body.classList.remove('demo-publica')
  }, [])
  return (
    <div className="franja-demo" role="region" aria-label="Demo pública">
      <span className="franja-demo-texto"><strong>Demo</strong> con datos de ejemplo · nada se guarda</span>
      <a className="btn peq franja-demo-cta" href={ENLACE_REGISTRO}>Crear mi cuenta gratis</a>
    </div>
  )
}
