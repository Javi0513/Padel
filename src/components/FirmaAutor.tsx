import { ANIO_COPYRIGHT, APP_NAME, AUTOR, AUTOR_LOGO } from '../brand'

const src = `${import.meta.env.BASE_URL}${AUTOR_LOGO}`

/** Firma del autor: compacta (pie de pantallas) o completa (Acerca de). */
export function FirmaAutor({ variante = 'compacta' }: { variante?: 'compacta' | 'completa' }) {
  if (variante === 'compacta') {
    return (
      <div className="firma firma-compacta">
        <img src={src} alt={AUTOR} width={20} height={20} />
        <span>by <strong>{AUTOR}</strong></span>
      </div>
    )
  }
  return (
    <div className="firma firma-completa">
      <img src={src} alt={AUTOR} width={56} height={56} loading="lazy" />
      <div>
        <strong>{APP_NAME} es una app de {AUTOR}</strong>
        <small>© {ANIO_COPYRIGHT} {AUTOR}. Todos los derechos reservados.</small>
      </div>
    </div>
  )
}
