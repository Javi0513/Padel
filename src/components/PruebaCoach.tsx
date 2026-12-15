import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Hoja } from './Comunes'
import { useToast } from './Toast'
import { CONTACTO } from '../brand'
import { cuentaActual, useAuth } from '../data/authStore'
import { empezarPruebaCoach, esCoach, useCoach } from '../data/coach'
import { useYo } from '../hooks'
import { puedeEmpezarPruebaCoach } from '../lib/coach'
import { fechaConAnio } from '../lib/miPlan'
import { PRUEBA_COACH_DIAS, ahorroAnualEuros, euros, precioDe, type Periodo } from '../lib/planes'

/** Hoja «Probar 14 días gratis» (una vez por usuario) y «Contratar» (solicitud por correo) del plan Coach. */
export function PruebaCoach({ modo, periodo: inicial = 'mensual', onCerrar }: { modo: 'probar' | 'contratar'; periodo?: Periodo; onCerrar: () => void }) {
  const toast = useToast()
  const cuenta = cuentaActual(useAuth())
  const yo = useYo()
  const e = useCoach()
  const [periodo, setPeriodo] = useState<Periodo>(inicial)
  const [ocupado, setOcupado] = useState(false)
  const titulo = modo === 'probar' ? `Probar el plan Coach ${PRUEBA_COACH_DIAS} días gratis` : 'Contratar el plan Coach'
  if (!cuenta) return <Hoja titulo={titulo} onCerrar={onCerrar}><p>Inicia sesión para continuar.</p><Link className="btn block" to="/entrar" onClick={onCerrar}>Iniciar sesión</Link></Hoja>
  if (e.disponible === false) return <Hoja titulo={titulo} onCerrar={onCerrar}><p>Coach aún no está activo en el servidor, así que de momento no se puede {modo === 'probar' ? 'empezar la prueba' : 'contratar'}.</p><button className="btn block" onClick={onCerrar}>Entendido</button></Hoja>
  if (modo === 'probar') {
    if (!esCoach(e)) return <Hoja titulo={titulo} onCerrar={onCerrar}><p data-testid="prueba-coach-sin-ficha">Primero activa «Soy coach» en tu Perfil y crea tu ficha. Después podrás probar el plan {PRUEBA_COACH_DIAS} días gratis.</p><Link className="btn block" to="/coach" onClick={onCerrar}>Activar «Soy coach»</Link></Hoja>
    const puede = puedeEmpezarPruebaCoach(e.plan)
    const activar = async () => {
      setOcupado(true)
      const r = await empezarPruebaCoach()
      setOcupado(false)
      if (r.ok) { toast(`¡Prueba activada! Alumnos sin límite hasta el ${fechaConAnio(r.valor)}.`); onCerrar() } else toast(r.error)
    }
    return (
      <Hoja titulo={titulo} onCerrar={onCerrar}>
        <p>Durante {PRUEBA_COACH_DIAS} días tendrás alumnos sin límite. Una sola prueba por usuario, sin tarjeta y sin cobro automático: al terminar vuelves al plan Gratis (hasta 5 alumnos) y no pierdes nada.</p>
        {!puede && <p className="error-campo" role="status">{e.plan.pruebaUsada ? 'Ya has usado tu prueba de coach.' : 'Ya tienes el plan Coach.'}</p>}
        <button className="btn block" disabled={!puede || ocupado} onClick={() => void activar()}>Empezar prueba gratis</button>
      </Hoja>
    )
  }
  const precio = `${euros(precioDe('coach', periodo))}${periodo === 'anual' ? '/año' : '/mes'}`
  const asunto = 'Palazo plan Coach: contratar'
  const cuerpo = ['Hola, quiero contratar el plan Coach en Palazo.', '', `Periodo: ${periodo === 'anual' ? 'anual' : 'mensual'}`, `Precio: ${precio}`, `Usuario: ${yo?.nombre ?? ''} <${cuenta.email}>`].join('\n')
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      <div className="chips-periodo" role="group" aria-label="Periodo de pago">
        <button className={`chip${periodo === 'mensual' ? ' activa' : ''}`} aria-pressed={periodo === 'mensual'} onClick={() => setPeriodo('mensual')}>Mensual</button>
        <button className={`chip${periodo === 'anual' ? ' activa' : ''}`} aria-pressed={periodo === 'anual'} onClick={() => setPeriodo('anual')}>Anual · ahorras {ahorroAnualEuros('coach')}</button>
      </div>
      <div className="prueba-club-resumen" data-testid="contratar-coach-resumen">
        <div className="fila-sep"><small>Plan</small><strong>Coach</strong></div>
        <div className="fila-sep"><small>Periodo</small><strong>{periodo === 'anual' ? 'Anual' : 'Mensual'}</strong></div>
        <div className="fila-sep"><small>Precio</small><strong>{precio}</strong></div>
      </div>
      <small className="suave">El pago con tarjeta llega muy pronto. De momento se contrata por correo: te respondemos con los pasos.</small>
      <a className="btn block" href={`mailto:${CONTACTO}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(cuerpo)}`} onClick={() => toast('Se abre tu correo con la solicitud lista')}>Enviar solicitud</a>
    </Hoja>
  )
}
