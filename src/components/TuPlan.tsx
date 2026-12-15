import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PruebaClub } from './PruebaClub'
import { cuentaActual, useAuth } from '../data/authStore'
import { useClubes } from '../data/clubes'
import { usePlan } from '../hooks'
import { tuPlan } from '../lib/miPlan'
import { clubesGestionados, tuPlanClub } from '../lib/pruebaClub'

/** Bloque «Tu plan»: desde cuándo y hasta cuándo tienes tu plan (Perfil → Cuenta y /planes). `creada`: fecha ISO de alta de la cuenta. */
export function TuPlan({ creada }: { creada: string }) {
  const p = usePlan()
  const t = tuPlan(p.info, creada)
  const [contratar, setContratar] = useState<{ id: string; plan: 'club' | 'club_pro' } | null>(null)
  const yo = cuentaActual(useAuth())?.playerId
  const { clubes } = useClubes()
  // Clubes míos con plan (o que lo tuvieron): estado, fechas y días que quedan
  const planes = clubesGestionados(clubes, yo).filter((c) => c.clubPlan).map((c) => ({ club: c, t: tuPlanClub(c) }))
  return (
    <section className="cuenta-seccion tu-plan" aria-label="Tu plan" data-tour="perfil-tu-plan" data-estado={t.estado}>
      <h3>Tu plan</h3>
      {t.cuenta && <div className="fila-sep"><small>{t.cuenta}</small></div>}
      <div className="fila-sep"><strong data-testid="tu-plan-texto">{t.plan}</strong>{p.pro && <span className="insignia-pro">PRO</span>}</div>
      {t.aviso && <p className="aviso" role="status">{t.aviso}</p>}
      {planes.map(({ club, t: pc }) => (
        <div key={club.id} className="tu-plan-club" data-testid="tu-plan-club" data-estado={pc.estado}>
          <div className="fila-sep"><small>Club · <Link to={`/clubes/${club.id}`}>{club.nombre}</Link></small></div>
          <strong>{pc.texto}</strong>
          {pc.aviso && <p className="aviso" role="status">{pc.aviso}</p>}
          {pc.contratar && pc.plan && <button className="btn peq" onClick={() => setContratar({ id: club.id, plan: pc.plan! })}>Contratar</button>}
        </div>
      ))}
      {contratar && <PruebaClub plan={contratar.plan} periodo="mensual" modo="contratar" clubInicial={contratar.id} onCerrar={() => setContratar(null)} />}
    </section>
  )
}
