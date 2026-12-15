import { useMemo } from 'react'
import { useClubesDisponible } from '../data/clubes'
import { useCoachDisponible } from '../data/coach'
import { useSocialDisponible } from '../data/socialEstado'
import { esIphone, type ContextoTutorial } from './tutorial'

/** Qué hay disponible para este usuario ahora mismo (servidor con amigos/clubes, iPhone). */
export function useContextoTutorial(): ContextoTutorial {
  const social = useSocialDisponible()
  const clubes = useClubesDisponible()
  const coach = useCoachDisponible()
  return useMemo(() => ({ social, clubes, coach, iphone: esIphone() }), [social, clubes, coach])
}
