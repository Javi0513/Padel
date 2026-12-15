import { useMemo } from 'react'
import { useClubes } from '../data/clubes'
import { useAjustesPatro, type AjustesPatroDirecto } from '../data/patrocinadores'
import { useStore } from '../data/store'
import type { Tournament } from '../data/types'
import { usePlan, useYo } from '../hooks'
import { clubIdDe, type Club } from './clubes'
import { puedePatrocinadores, resolverPatrocinadoresDirecto, SIN_PATRO, type DatosPatro, type Patrocinador } from './patrocinadores'
import type { IdPlan } from './planes'

export interface PatroCalculado {
  club?: Club
  /** Torneos que organizo y siguen vivos (entre los que se puede heredar) */
  torneos: Tournament[]
  permitido: boolean
  efectivos: Patrocinador[]
  /** Lo que se emite y se dibuja: vacío si el interruptor está apagado o el plan no lo permite */
  emitir: DatosPatro
}

/** Cálculo puro de los logos de un directo (club del partido, torneo elegido, plan del emisor). */
export function calcularPatroDirecto(op: { ajustes: AjustesPatroDirecto; clubes: Club[]; torneos: Tournament[]; uid: string; plan: IdPlan; clubTexto?: string; clubId?: string }): PatroCalculado {
  const clubId = op.clubId ?? clubIdDe({ club: op.clubTexto }, op.clubes)
  const club = op.clubes.find((c) => c.id === clubId)
  const mios = op.torneos.filter((t) => t.creador === op.uid && t.estado !== 'finalizado')
  const torneo = op.ajustes.torneoId ? mios.find((t) => t.id === op.ajustes.torneoId) : undefined
  const clubTorneo = torneo ? op.clubes.find((c) => c.id === clubIdDe(torneo, op.clubes)) : undefined
  const efectivos = resolverPatrocinadoresDirecto(op.ajustes, { club, torneo: torneo ? { patrocinadores: torneo.patrocinadores, club: clubTorneo } : null })
  // Un club con plan que no sea del usuario no le da el apartado: el plan se mira en el club del partido solo si es gestor suyo
  const permitido = puedePatrocinadores(op.plan, club && club.creadoPor === op.uid ? club : null)
  return { club, torneos: mios, permitido, efectivos, emitir: permitido && op.ajustes.mostrar && efectivos.length ? { mostrar: true, lista: efectivos } : SIN_PATRO }
}

/** Patrocinadores de un directo ya creado: ajustes guardados en el dispositivo + herencia + plan. */
export function usePatroDirecto(matchId: string, clubTexto?: string, clubId?: string) {
  const [ajustes, setAjustes] = useAjustesPatro(matchId)
  const { clubes } = useClubes()
  const { torneos } = useStore()
  const yo = useYo()
  const { plan } = usePlan()
  const clave = JSON.stringify(ajustes)
  const calc = useMemo(
    () => calcularPatroDirecto({ ajustes, clubes, torneos, uid: yo.id, plan, clubTexto, clubId }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clave, clubes, torneos, yo.id, plan, clubTexto, clubId],
  )
  return { ...calc, ajustes, setAjustes }
}
