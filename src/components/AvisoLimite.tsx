import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Hoja } from './Comunes'
import { cerrarLimite, useLimiteMostrado } from '../data/limites'
import { mensajeLimite, type TipoLimite } from '../lib/planes'

/** Aviso de límite del plan (componente único): explica el límite y lleva a «Ver planes». */
export function AvisoLimite({ tipo, onNavegar }: { tipo: TipoLimite; onNavegar?: () => void }) {
  const m = mensajeLimite(tipo)
  return (
    <div className="aviso-limite" role="alert" data-tour="aviso-limite">
      <strong>{m.titulo}</strong>
      <p>{m.texto}</p>
      <Link className="btn" to="/planes" onClick={onNavegar}>{m.boton ?? 'Ver planes'}</Link>
    </div>
  )
}

/** Hoja global para los límites que salen de acciones o del servidor. */
export function GestorLimite() {
  const tipo = useLimiteMostrado()
  const { pathname } = useLocation()
  useEffect(() => { cerrarLimite() }, [pathname])
  if (!tipo) return null
  return (
    <Hoja titulo="Plan Gratis" onCerrar={cerrarLimite}>
      <AvisoLimite tipo={tipo} onNavegar={cerrarLimite} />
    </Hoja>
  )
}
