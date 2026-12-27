import { useState } from 'react'
import { Cabecera, Hoja } from '../components/Comunes'
import { TuPlan } from '../components/TuPlan'
import { cuentaActual, useAuth } from '../data/authStore'
import { Interruptor } from '../components/ControlesEmision'
import { Tarjeta } from '../components/Tarjeta'
import { PruebaClub } from '../components/PruebaClub'
import { GarantiaTorneo } from '../components/GarantiaTorneo'
import { PruebaCoach } from '../components/PruebaCoach'
import { reiniciarPlanCoachDemo, simularPlanCoach, useCoach } from '../data/coach'
import { puedeEmpezarPruebaCoach } from '../lib/coach'
import { reiniciarPruebaClubDemo, useClubes } from '../data/clubes'
import { useToast } from '../components/Toast'
import { fijarAvisoPago, empezarPrueba, reiniciarPlanDemo, simularPro } from '../data/planEstado'
import { simularLimiteDemo, useDispositivos } from '../data/dispositivos'
import { usePlan } from '../hooks'
import { modoRemoto } from '../lib/supabase'
import { modoBotonClub } from '../lib/pruebaClub'
import {
  COMPARATIVA, FILAS_COMPARATIVA, FILAS_COMPARATIVA_COACH, LIMITES, NOTA_CLUB, NOTA_COACH, PRECIOS, PRUEBA_CLUB_DIAS, PRUEBA_COACH_DIAS, ahorroAnualEuros, PRUEBA_DIAS, TEXTO_DIRECTO_CLUB_PRO, textoPistasClub, ahorroAnualPct, MAX_ALUMNOS_GRATIS, diaCorto, equivalenteMensualAnual, euros, parejasPorTorneo, precioDe,
  type Periodo, type PlanClub,
} from '../lib/planes'

/** #/planes: tarjetas Gratis / Pro / Club / Club Pro, tabla comparativa y estado del plan del usuario. */
export function Planes() {
  const p = usePlan()
  const disp = useDispositivos()
  const toast = useToast()
  const [periodo, setPeriodo] = useState<Periodo>('mensual')
  const [ocupado, setOcupado] = useState(false)
  const [hojaPago, setHojaPago] = useState(false)
  const [hojaClub, setHojaClub] = useState<{ plan: PlanClub; modo: 'probar' | 'contratar' } | null>(null)
  const clubes = useClubes()
  const coach = useCoach()
  const [hojaCoach, setHojaCoach] = useState<'probar' | 'contratar' | null>(null)
  const tienePlanCoach = coach.vigente !== null
  const modoCoach: 'probar' | 'contratar' = puedeEmpezarPruebaCoach(coach.plan) ? 'probar' : 'contratar'
  const g = LIMITES.gratis
  const cuenta = cuentaActual(useAuth())
  const creada = cuenta?.creada ?? ''
  const modoClub = modoBotonClub(clubes.clubes, cuenta?.playerId, clubes.pruebaClubUsada)
  const botonClub = (plan: PlanClub) => (
    <button className="btn sec block" onClick={() => setHojaClub({ plan, modo: modoClub })} data-testid={`boton-club-${plan}`}>
      {modoClub === 'probar' ? `Probar ${PRUEBA_CLUB_DIAS} días gratis` : 'Contratar'}
    </button>
  )
  const notaClub = modoClub === 'probar'
    ? <small className="plan-nota">Con un club tuyo, sin tarjeta. Al terminar vuelve al plan gratuito, sin cobro.</small>
    : <small className="plan-nota">El pago con tarjeta llega muy pronto.</small>

  const prueba = async () => {
    setOcupado(true)
    const r = await empezarPrueba()
    setOcupado(false)
    toast(r.ok ? `¡Pro activado! Tienes ${PRUEBA_DIAS} días para probarlo.` : r.error)
  }

  const botonPro = p.pro ? (
    <button className="btn block" disabled>{p.info.origen === 'prueba' ? 'Estás probando Pro' : 'Ya tienes Pro'}</button>
  ) : p.puedePrueba ? (
    <button className="btn block" disabled={ocupado || !p.disponible} onClick={() => void prueba()} data-tour="planes-boton-pro">Empezar {PRUEBA_DIAS} días gratis</button>
  ) : (
    <button className="btn block" onClick={() => setHojaPago(true)} data-tour="planes-boton-pro">Hazte Pro</button>
  )

  return (
    <>
      <Cabecera titulo="Planes" atras="/perfil" />
      <div className="pagina planes">
        <Tarjeta tour="planes-estado" className="plan-estado">
          <div className="fila-sep"><strong>Tu plan: {p.texto}</strong>{p.pro && <span className="insignia-pro">PRO</span>}</div>
          <small>
            {p.pro && p.info.origen === 'prueba'
              ? `Es la prueba gratuita: el ${diaCorto(p.info.proHasta!)} vuelves a Gratis automáticamente, sin ningún cobro.`
              : p.pro ? 'Gracias por apoyar Palazo.' : 'Todo lo social y de juego es gratis; Pro quita los límites.'}
            {disp.estado !== 'desconocido' && ` · Dispositivos: ${disp.lista.length} de ${p.limites.dispositivos}.`}
          </small>
          <TuPlan creada={creada} />
          {!p.disponible && <small className="suave">Los planes de pago aún no están activos en el servidor: de momento todo el mundo está en Gratis.</small>}
        </Tarjeta>

        <div className="chips-periodo" role="group" aria-label="Periodo de pago" data-tour="planes-periodo">
          <button className={`chip${periodo === 'mensual' ? ' activa' : ''}`} aria-pressed={periodo === 'mensual'} onClick={() => setPeriodo('mensual')}>Mensual</button>
          <button className={`chip${periodo === 'anual' ? ' activa' : ''}`} aria-pressed={periodo === 'anual'} onClick={() => setPeriodo('anual')}>Anual · ahorra {ahorroAnualPct()} %</button>
        </div>

        <div className="planes-rejilla" data-tour="planes-tarjetas">
          <section className="plan-card" aria-label="Plan Gratis">
            <h2>Gratis</h2>
            <p className="plan-precio"><strong>0 €</strong></p>
            <ul>
              <li>Partidos, nivel con confirmación, chat, amigos, avisos, historias, clubes y logros</li>
              <li>Cuenta en {g.dispositivos} dispositivos a la vez</li>
              <li>{g.torneosActivos} torneos activos y hasta {parejasPorTorneo('gratis')} parejas por torneo</li>
              <li>{g.penasCreadas} peña creada (únete a todas las que quieras)</li>
              <li>{g.retosActivos} retos activos enviados</li>
              <li>Hasta {g.jugadasPorPartido} jugadas guardadas por partido</li>
              <li>Estadísticas básicas</li>
            </ul>
            <button className="btn sec block" disabled>{p.pro ? 'Plan básico' : 'Tu plan actual'}</button>
          </section>

          <section className="plan-card destacada" aria-label="Plan Pro">
            <span className="plan-cinta">Recomendado</span>
            <h2>Pro</h2>
            <p className="plan-precio">
              <strong>{euros(precioDe('pro', periodo))}</strong>
              <span>{periodo === 'mensual' ? '/mes' : '/año'}</span>
            </p>
            <small className="plan-nota">{periodo === 'mensual' ? 'Cancelas cuando quieras.' : `${equivalenteMensualAnual()} al mes · ahorras un ${ahorroAnualPct()} %`}</small>
            <ul>
              <li>Todo lo del plan Gratis</li>
              <li>Cuenta en {LIMITES.pro.dispositivos} dispositivos a la vez</li>
              <li>Torneos ilimitados y hasta {parejasPorTorneo('pro')} parejas</li>
              <li>Peñas y retos ilimitados</li>
              <li>Grabación de jugadas sin límite</li>
              <li>Estadísticas avanzadas en tu Perfil</li>
              <li>Logos de patrocinadores en el directo</li>
              <li>Insignia PRO junto a tu nombre</li>
            </ul>
            {botonPro}
            <small className="plan-nota">La prueba de {PRUEBA_DIAS} días no pide tarjeta. Al terminar vuelves a Gratis automáticamente, sin cobro.</small>
          </section>

          <section className="plan-card" aria-label="Plan Club">
            <h2>Club</h2>
            <p className="plan-precio"><strong>{euros(precioDe('club', periodo))}</strong><span>{periodo === 'mensual' ? '/mes' : '/año'}</span></p>
            <small className="plan-nota">{periodo === 'mensual' ? 'Cancelas cuando quieras.' : `${equivalenteMensualAnual('club')} al mes · ahorras un ${ahorroAnualPct('club')} %`}</small>
            <ul>
              <li>Los torneos de tu club verificado, sin límite de torneos ni de parejas</li>
              <li>{textoPistasClub(periodo)}</li>
              <li>Logos de patrocinadores en el directo de tu club y sus torneos</li>
              <li>Pruébalo {PRUEBA_CLUB_DIAS} días gratis</li>
            </ul>
            <div data-tour="planes-boton-club" className="plan-boton">{botonClub('club')}</div>
            {notaClub}
          </section>

          <section className="plan-card" aria-label="Plan Club Pro" data-tour="planes-club-pro">
            <h2>Club Pro</h2>
            <p className="plan-precio"><strong>{euros(precioDe('clubPro', periodo))}</strong><span>{periodo === 'mensual' ? '/mes' : '/año'}</span></p>
            <small className="plan-nota">{periodo === 'mensual' ? 'Cancelas cuando quieras.' : `${equivalenteMensualAnual('clubPro')} al mes · ahorras un ${ahorroAnualPct('clubPro')} %`}</small>
            <ul>
              <li>Todo lo del plan Club</li>
              <li>{textoPistasClub(periodo)}</li>
              <li>{TEXTO_DIRECTO_CLUB_PRO}</li>
              <li>Pruébalo {PRUEBA_CLUB_DIAS} días gratis</li>
            </ul>
            {botonClub('club_pro')}
            {notaClub}
          </section>

          {coach.disponible !== false && (
            <section className="plan-card" aria-label="Plan Coach" data-tour="planes-coach">
              <h2>Coach</h2>
              <p className="plan-precio"><strong>{euros(precioDe('coach', periodo))}</strong><span>{periodo === 'mensual' ? '/mes' : '/año'}</span></p>
              <small className="plan-nota">{periodo === 'mensual' ? 'Cancelas cuando quieras.' : `${equivalenteMensualAnual('coach')} al mes · ahorras ${ahorroAnualEuros('coach')} (${ahorroAnualPct('coach')} %)`}</small>
              <ul>
                <li>Alumnos sin límite (Gratis: hasta {MAX_ALUMNOS_GRATIS})</li>
                <li>Incluido si el gestor de un club con plan Club o Club Pro te añade a su club</li>
                <li>Pruébalo {PRUEBA_COACH_DIAS} días gratis</li>
              </ul>
              {tienePlanCoach
                ? <button className="btn sec block" disabled data-testid="boton-coach">Ya tienes el plan Coach</button>
                : <button className="btn sec block" onClick={() => setHojaCoach(modoCoach)} data-testid="boton-coach">{modoCoach === 'probar' ? `Probar ${PRUEBA_COACH_DIAS} días gratis` : 'Contratar'}</button>}
              <small className="plan-nota">{NOTA_COACH}</small>
            </section>
          )}
        </div>

        <GarantiaTorneo />

        <Tarjeta titulo="Qué incluye el plan Coach" tour="planes-tabla-coach">
          <div className="tabla-planes" role="table" aria-label="Comparativa del plan Coach">
            <div className="tp-fila tp-cab" role="row"><span role="columnheader">Función</span><span role="columnheader">Gratis</span><span role="columnheader">Coach</span></div>
            {FILAS_COMPARATIVA_COACH.map((f) => (
              <div className="tp-fila" role="row" key={f.etiqueta}><span role="cell">{f.etiqueta}</span><span role="cell">{f.gratis}</span><span role="cell">{f.coach}</span></div>
            ))}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Qué incluye cada plan" tour="planes-tabla">
          <div className="tabla-planes" role="table" aria-label="Comparativa de planes">
            <div className="tp-fila tp-cab" role="row"><span role="columnheader">Función</span><span role="columnheader">Gratis</span><span role="columnheader">Pro</span></div>
            {FILAS_COMPARATIVA.map((f) => (
              <div className="tp-fila" role="row" key={f.etiqueta}><span role="cell">{f.etiqueta}</span><span role="cell">{f.gratis}</span><span role="cell">{f.pro}</span></div>
            ))}
          </div>
          <small className="suave">{NOTA_CLUB}</small>
        </Tarjeta>

        <Tarjeta titulo="Comparado con otras apps">
          <p className="plan-comparativa" data-tour="planes-comparativa">
            Playtomic Premium {euros(COMPARATIVA.playtomicPremium)}/mes · media del sector ~{COMPARATIVA.mediaSector} €/mes · <strong>Palazo Pro {euros(PRECIOS.proMes)}</strong>
          </p>
          <small className="suave">Precios públicos consultados en {COMPARATIVA.consulta}.</small>
        </Tarjeta>

        {!modoRemoto && (
          <Tarjeta titulo="Modo demostración" tour="planes-demo">
            <small>Solo se ve en la versión de prueba (sin servidor): sirve para enseñar cómo se ve cada plan.</small>
            <Interruptor titulo="Simular Pro" ayuda="Activa o quita Pro en este dispositivo." valor={p.pro} onChange={(v) => simularPro(v)} />
            <Interruptor titulo="Simular plan Coach" ayuda="Activa o quita el plan Coach en este dispositivo." valor={tienePlanCoach} onChange={(v) => simularPlanCoach(v)} />
            <div className="fila-botones">
              <button className="btn sec peq" onClick={() => simularLimiteDemo(p.limites.dispositivos)}>Simular cuenta abierta en {p.limites.dispositivos} dispositivos</button>
              <button className="btn sec peq" onClick={() => { reiniciarPlanDemo(); reiniciarPruebaClubDemo(); reiniciarPlanCoachDemo() }}>Reiniciar plan y pruebas (también club y coach)</button>
            </div>
          </Tarjeta>
        )}
      </div>

      {hojaCoach && <PruebaCoach modo={hojaCoach} periodo={periodo} onCerrar={() => setHojaCoach(null)} />}
      {hojaClub && <PruebaClub plan={hojaClub.plan} periodo={periodo} modo={hojaClub.modo} onCerrar={() => setHojaClub(null)} />}

      {hojaPago && (
        <Hoja titulo="Hazte Pro" onCerrar={() => setHojaPago(false)}>
          <p><strong>El pago con tarjeta llega muy pronto.</strong> Te avisaremos.</p>
          <small>No guardamos ningún dato de pago. Si activas el aviso, solo recordamos en este dispositivo que quieres saberlo.</small>
          <Interruptor titulo="Avísame cuando esté listo" valor={p.avisoPago} onChange={(v) => { fijarAvisoPago(v); toast(v ? 'Te avisaremos' : 'Aviso desactivado') }} />
          <button className="btn block" onClick={() => setHojaPago(false)}>Entendido</button>
        </Hoja>
      )}
    </>
  )
}
