import { useMemo } from 'react'
import { useClubesDisponible } from '../data/clubes'
import { useSocialDisponible } from '../data/socialEstado'
import { esIphone, type ContextoTutorial } from './tutorial'

/** Qué hay disponible para este usuario ahora mismo (servidor con amigos/clubes, iPhone). */
export function useContextoTutorial(): ContextoTutorial {
  const social = useSocialDisponible()
  const clubes = useClubesDisponible()
  return useMemo(() => ({ social, clubes, iphone: esIphone() }), [social, clubes])
}
