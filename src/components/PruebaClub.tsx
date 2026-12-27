import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Hoja } from './Comunes'
import { useToast } from './Toast'
import { cuentaActual, useAuth } from '../data/authStore'
import { empezarPruebaClub, useClubes } from '../data/clubes'
import { useYo } from '../hooks'
import { clubesGestionados, finPruebaClub, precioPlanClub, puedeProbarClub, solicitudContratar } from '../lib/pruebaClub'
import { NOMBRE_PLAN_CLUB, PRUEBA_CLUB_DIAS, euros, type Periodo, type PlanClub } from '../lib/planes'
import { fechaConAnio } from '../lib/miPlan'
import { GARANTIA_TORNEO } from '../lib/planes'

/**
 * Hoja de «Probar 14 días gratis» y de «Contratar» para un plan de club. Pide un club propio (clubes.creado_por = yo), confirma y
 * activa la prueba; o muestra el resumen y abre el correo de solicitud al contacto de la app.
 */
export function PruebaClub({ plan, periodo: periodoInicial, modo, clubInicial, pistasExtra = 0, onCerrar }: {
  plan: PlanClub
  periodo: Periodo
  modo: 'probar' | 'contratar'
  clubInicial?: string
  /** Pistas reservables extra que se incluyen en la solicitud de «Contratar» */
  pistasExtra?: number
  onCerrar: () => void
}) {
  const toast = useToast()
  const auth = useAuth()
  const cuenta = cuentaActual(auth)
  const yo = useYo()
  const { clubes, pruebaClubUsada, disponible } = useClubes()
  const mios = clubesGestionados(clubes, cuenta?.playerId)
  const [elegido, setElegido] = useState<string>(() => {
    if (clubInicial) return clubInicial
    const posibles = modo === 'probar' ? mios.filter((c) => puedeProbarClub(c, cuenta?.playerId, pruebaClubUsada).ok) : mios
    return posibles.length === 1 ? posibles[0].id : ''
  })
  const [ocupado, setOcupado] = useState(false)
  const [periodo, setPeriodo] = useState<Periodo>(periodoInicial)
  const nombrePlan = NOMBRE_PLAN_CLUB[plan]
  const club = mios.find((c) => c.id === elegido)
  const titulo = modo === 'probar' ? `Probar ${nombrePlan} ${PRUEBA_CLUB_DIAS} días gratis` : `Contratar ${nombrePlan}`

  if (!cuenta) {
    return (
      <Hoja titulo={titulo} onCerrar={onCerrar}>
        <p>Inicia sesión para {modo === 'probar' ? 'probar' : 'contratar'} un plan de club.</p>
        <Link className="btn block" to="/entrar" onClick={onCerrar}>Iniciar sesión</Link>
      </Hoja>
    )
  }

  if (disponible === false) {
    return (
      <Hoja titulo={titulo} onCerrar={onCerrar}>
        <p>Los clubes aún no están activos en el servidor, así que de momento no se puede {modo === 'probar' ? 'empezar la prueba' : 'contratar'}.</p>
        <button className="btn block" onClick={onCerrar}>Entendido</button>
      </Hoja>
    )
  }

  if (mios.length === 0) {
    return (
      <Hoja titulo={titulo} onCerrar={onCerrar}>
        <p data-testid="prueba-club-sin-clubes">Los planes de club son para el gestor de un club, y todavía no tienes ninguno. Propón tu club (es gratis) y vuelve aquí para {modo === 'probar' ? 'probarlo' : 'contratarlo'}.</p>
        <Link className="btn block" to="/clubes/nuevo" onClick={onCerrar}>Proponer club</Link>
      </Hoja>
    )
  }

  const motivo = (id: string) => {
    const c = mios.find((x) => x.id === id)!
    if (modo === 'contratar') return c.clubPlan ? 'Ya tiene plan' : ''
    const p = puedeProbarClub(c, cuenta.playerId, pruebaClubUsada)
    return p.ok ? '' : p.motivo ?? ''
  }

  const lista = (
    <div className="lista" role="radiogroup" aria-label="Elige tu club">
      {mios.map((c) => {
        const m = modo === 'probar' ? motivo(c.id) : ''
        return (
          <label key={c.id} className={`fila prueba-club-opcion${elegido === c.id ? ' activa' : ''}`}>
            <input type="radio" name="club-prueba" value={c.id} checked={elegido === c.id} disabled={!!m} onChange={() => setElegido(c.id)} />
            <span className="fila-texto"><strong>{c.nombre}</strong><small>{m || c.municipio}</small></span>
          </label>
        )
      })}
    </div>
  )

  if (modo === 'contratar') {
    const sol = club ? solicitudContratar({ club, plan, periodo, pistasExtra, usuario: `${yo?.nombre ?? ''} <${cuenta.email}>`.trim() }) : null
    return (
      <Hoja titulo={titulo} onCerrar={onCerrar}>
        {mios.length > 1 && lista}
        <div className="chips-periodo" role="group" aria-label="Periodo de pago">
          <button className={`chip${periodo === 'mensual' ? ' activa' : ''}`} aria-pressed={periodo === 'mensual'} onClick={() => setPeriodo('mensual')}>Mensual</button>
          <button className={`chip${periodo === 'anual' ? ' activa' : ''}`} aria-pressed={periodo === 'anual'} onClick={() => setPeriodo('anual')}>Anual</button>
        </div>
        {club && sol ? (
          <div className="prueba-club-resumen" data-testid="contratar-resumen">
            <div className="fila-sep"><small>Club</small><strong>{club.nombre}</strong></div>
            <div className="fila-sep"><small>Plan</small><strong>{nombrePlan}</strong></div>
            <div className="fila-sep"><small>Periodo</small><strong>{periodo === 'anual' ? 'Anual' : 'Mensual'}</strong></div>
            {pistasExtra > 0 && <div className="fila-sep"><small>Pistas extra</small><strong>{pistasExtra}</strong></div>}
            <div className="fila-sep"><small>Precio</small><strong>{sol.precio}</strong></div>
          </div>
        ) : <p>Elige el club para ver el resumen.</p>}
        <small className="suave">{GARANTIA_TORNEO.titulo}: {GARANTIA_TORNEO.resumen} <Link to="/planes" onClick={onCerrar}>Ver garantía</Link></small>
        <small className="suave">El pago con tarjeta llega muy pronto. De momento se contrata por correo: te respondemos con los pasos.</small>
        {sol
          ? <a className="btn block" href={sol.href} onClick={() => toast('Se abre tu correo con la solicitud lista')}>Enviar solicitud</a>
          : <button className="btn block" disabled>Enviar solicitud</button>}
      </Hoja>
    )
  }

  const hasta = fechaConAnio(finPruebaClub())
  const activar = async () => {
    if (!club) return
    setOcupado(true)
    const r = await empezarPruebaClub(club.id, plan)
    setOcupado(false)
    if (!r.ok) { toast(r.error); return }
    toast(`¡Prueba activada! ${club.nombre} tiene ${nombrePlan} hasta el ${fechaConAnio(r.valor)}.`)
    onCerrar()
  }
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      <p>Elige el club de tu propiedad que quieres probar.</p>
      {lista}
      {club && !motivo(club.id) && (
        <p className="aviso" role="status" data-testid="prueba-club-confirmar">
          Tu club <strong>{club.nombre}</strong> tendrá {nombrePlan} gratis hasta el {hasta}. Al terminar vuelve al plan gratuito; no se cobra nada.
        </p>
      )}
      <button className="btn block" disabled={!club || ocupado || !!motivo(club.id)} onClick={() => void activar()} data-testid="prueba-club-activar">Activar prueba</button>
      <small className="suave">{GARANTIA_TORNEO.titulo}: {GARANTIA_TORNEO.resumen} <Link to="/planes" onClick={onCerrar}>Ver garantía</Link></small>
      <small className="suave">Una sola prueba por club y por usuario. {nombrePlan} cuesta {euros(precioPlanClub(plan, periodo))}{periodo === 'anual' ? '/año' : '/mes'} cuando quieras contratarlo.</small>
    </Hoja>
  )
}
