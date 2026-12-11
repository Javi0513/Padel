import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { HojaHistoria } from './CompartirHistoria'
import { Medalla } from './Medalla'
import { useYo } from '../hooks'
import { NOMBRE_NIVEL_LOGRO, type LogroDef, type MedallaConseguida, type NivelLogro } from '../data/logros'
import { useNuevosLogros, useSincronizarLogros } from '../data/logrosEstado'
import { movimientoReducido } from '../lib/inicio'
import { bloquearSuperposicion } from '../lib/tutorialEstado'
import type { DatosHistoriaLogro } from '../lib/historia'
import '../logros.css'

const metaDe = (def: LogroDef, nivel: NivelLogro) => def.niveles.find((n) => n.nivel === nivel)?.meta ?? 1

/** Datos de la historia de Instagram de una medalla */
export function datosHistoriaLogro(def: LogroDef, nivel: NivelLogro, jugador: string): DatosHistoriaLogro {
  return { tipo: 'logro', nombre: def.nombre, descripcion: def.descripcion(metaDe(def, nivel)), glifo: def.glifo, nivel, nivelTexto: NOMBRE_NIVEL_LOGRO[nivel], jugador }
}

/** Fila con las mejores medallas (perfil propio y ficha de otro jugador). `null` = cargando; vacío = sin medallas. */
export function FilaMedallas({ medallas, propio = false }: { medallas: MedallaConseguida[] | null; propio?: boolean }) {
  if (medallas === null) return null
  return (
    <div className="fila-medallas" aria-label="Mejores medallas">
      {medallas.length === 0 ? (
        <small className="suave">{propio ? 'Aún no tienes medallas. Juega un partido para conseguir la primera.' : 'Aún sin medallas.'}</small>
      ) : (
        medallas.map((m) => (
          <span key={m.def.id} className="medalla-mini" title={`${m.def.nombre} · ${NOMBRE_NIVEL_LOGRO[m.nivel]}`}>
            <Medalla glifo={m.def.glifo} nivel={m.nivel} size={46} />
            <small>{m.def.nombre}</small>
          </span>
        ))
      )}
      {propio && <Link className="btn sec peq" to="/logros">Ver todos</Link>}
    </div>
  )
}

const CHISPAS = Array.from({ length: 18 }, (_, i) => {
  const ang = (i / 18) * Math.PI * 2 + (i % 3) * 0.2
  const d = 90 + ((i * 31) % 50)
  return { dx: Math.round(Math.cos(ang) * d), dy: Math.round(Math.sin(ang) * d), t: 4 + (i % 3) * 2, c: ['#A6F800', '#D6FF78', '#FFFFFF', '#FFE27A'][i % 4] }
})

/**
 * Celebración al desbloquear una medalla nueva (animación corta; con «reducir movimiento» solo un fundido) con botón
 * «Compartir» que abre la historia 1080×1920. También mantiene sincronizado el guardado en el servidor.
 */
export function GestorLogros() {
  const yo = useYo()
  const { nuevos, marcarVisto } = useNuevosLogros()
  useSincronizarLogros(nuevos.length)
  const [compartiendo, setCompartiendo] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const actual = nuevos[0]
  const reducido = movimientoReducido()
  useEffect(() => { if (actual && !compartiendo) boton.current?.focus({ preventScroll: true }) }, [actual, compartiendo])
  const hayCelebracion = !!actual
  useEffect(() => (hayCelebracion ? bloquearSuperposicion() : undefined), [hayCelebracion]) // los tutoriales esperan a que se cierre
  if (!actual) return null
  const { def, nivel } = actual
  const cerrar = () => marcarVisto(def.id, nivel)
  return (
    <>
      <div className={`logro-fondo${reducido ? ' reducido' : ''}`} role="dialog" aria-modal="true" aria-labelledby="logro-titulo" data-testid="celebracion-logro"
        onKeyDown={(e) => { if (e.key === 'Escape') cerrar() }}>
        <div className="logro-tarjeta">
          <div className="logro-medalla-caja">
            {!reducido && (
              <span className="logro-chispas" aria-hidden="true">
                {CHISPAS.map((c, i) => <i key={i} style={{ ['--dx' as string]: `${c.dx}px`, ['--dy' as string]: `${c.dy}px`, ['--c' as string]: c.c, ['--s' as string]: `${c.t}px` } as CSSProperties} />)}
              </span>
            )}
            <Medalla glifo={def.glifo} nivel={nivel} size={168} className="logro-medalla-grande" />
          </div>
          <small className="logro-insignia">¡LOGRO DESBLOQUEADO!</small>
          <h2 id="logro-titulo" className="logro-titulo">{def.nombre}</h2>
          <p className="logro-desc">{def.descripcion(metaDe(def, nivel))}</p>
          {nivel !== 'unico' && <span className={`logro-nivel ${nivel}`}>{NOMBRE_NIVEL_LOGRO[nivel]}</span>}
          {nuevos.length > 1 && <small className="suave">y {nuevos.length - 1} más</small>}
          <div className="fila-botones logro-botones">
            <button className="btn" onClick={() => setCompartiendo(true)}>Compartir</button>
            <button ref={boton} className="btn sec" onClick={cerrar}>{nuevos.length > 1 ? 'Siguiente' : 'Seguir'}</button>
          </div>
        </div>
      </div>
      {compartiendo && <HojaHistoria datos={datosHistoriaLogro(def, nivel, yo.nombre)} onCerrar={() => setCompartiendo(false)} />}
    </>
  )
}
