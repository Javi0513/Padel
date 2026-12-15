import { usePlan } from '../hooks'
import { tuPlan } from '../lib/miPlan'

/** Bloque «Tu plan»: desde cuándo y hasta cuándo tienes tu plan (Perfil → Cuenta y /planes). `creada`: fecha ISO de alta de la cuenta. */
export function TuPlan({ creada }: { creada: string }) {
  const p = usePlan()
  const t = tuPlan(p.info, creada)
  return (
    <section className="cuenta-seccion tu-plan" aria-label="Tu plan" data-tour="perfil-tu-plan" data-estado={t.estado}>
      <h3>Tu plan</h3>
      {t.cuenta && <div className="fila-sep"><small>{t.cuenta}</small></div>}
      <div className="fila-sep"><strong data-testid="tu-plan-texto">{t.plan}</strong>{p.pro && <span className="insignia-pro">PRO</span>}</div>
      {t.aviso && <p className="aviso" role="status">{t.aviso}</p>}
    </section>
  )
}
