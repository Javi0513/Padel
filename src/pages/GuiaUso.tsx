import '../tutorial.css'
import { Cabecera } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { TituloSeccion } from '../components/TituloSeccion'
import { BIENVENIDA, GUIAS, PASOS, VERSIONES } from '../data/tutoriales'
import { useYo } from '../hooks'
import { aplica, pasosDe, type Tutorial } from '../lib/tutorial'
import { lanzarTutoriales, useProgreso } from '../lib/tutorialEstado'
import { useContextoTutorial } from '../lib/useContextoTutorial'

/** Perfil → Guía de uso: todas las guías por apartado y los tutoriales de novedades, con marca de visto y botón para repetir. */
export function GuiaUso() {
  const yo = useYo()
  const progreso = useProgreso(yo.id)
  const ctx = useContextoTutorial()

  const fila = (t: Tutorial) => {
    const n = pasosDe(t, PASOS, ctx).length
    const estado = progreso.t[t.id]
    return (
      <li key={t.id} className="guia-fila" data-tutorial={t.id}>
        <span className="guia-texto">
          <strong>{t.version ? <><b className="guia-version">v{t.version}</b> {t.titulo}</> : t.titulo}</strong>
          <small>{t.resumen} · {n} {n === 1 ? 'paso' : 'pasos'}</small>
        </span>
        {estado && <span className={`etiqueta${estado === 'saltado' ? ' amarilla' : ''}`}>{estado === 'visto' ? 'Visto' : 'Saltado'}</span>}
        <button type="button" className={`btn peq${estado ? ' sec' : ''}`} onClick={() => lanzarTutoriales([t.id])} aria-label={`${estado ? 'Repetir' : 'Ver'}: ${t.titulo}${t.version ? ` (versión ${t.version})` : ''}`}>
          {estado === 'visto' ? 'Repetir' : 'Ver'}
        </button>
      </li>
    )
  }

  return (
    <>
      <Cabecera titulo="Guía de uso" atras="/perfil" />
      <div className="pagina">
        <section className="tarjeta guia-bienvenida" data-tour="guia-inicio">
          <Icono n="jugar" size={28} />
          <strong>{BIENVENIDA.titulo}</strong>
          <small>{BIENVENIDA.resumen} Te lleva por Inicio, Jugar, Torneos, Directo y Perfil.</small>
          <button type="button" className="btn" onClick={() => lanzarTutoriales([BIENVENIDA.id])}>{progreso.t[BIENVENIDA.id] === 'visto' ? 'Repetir el recorrido' : 'Empezar el recorrido'}</button>
        </section>
        <section className="tarjeta" aria-label="Guías por apartado">
          <TituloSeccion className="peq">Por apartado</TituloSeccion>
          <ul className="guia-lista">{GUIAS.filter((t) => aplica(t, ctx)).map(fila)}</ul>
        </section>
        <section className="tarjeta" aria-label="Novedades por versión">
          <TituloSeccion className="peq">Novedades por versión</TituloSeccion>
          <ul className="guia-lista">{VERSIONES.filter((t) => aplica(t, ctx)).map(fila)}</ul>
        </section>
      </div>
    </>
  )
}
