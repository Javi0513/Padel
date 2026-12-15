import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Cabecera, EstadoVacio, Hoja, HojaConfirmar } from '../components/Comunes'
import { AvisoLimite } from '../components/AvisoLimite'
import {
  CabeceraAlumno, FilaClase, FormularioFicha, HojaCancelar, HojaLista, HojaNuevaClase, MiniGrafico, SelectorVista, useJugadores,
} from '../components/CoachComunes'
import { EnlaceCompartible } from '../components/EnlacesPartido'
import { PruebaCoach } from '../components/PruebaCoach'
import { Tabs } from '../components/Tabs'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import {
  cargarEjemploCoach, crearCodigoCoach, crearGrupo, desactivarCoach, esCoach, guardarPerfilCoach, miPerfilCoach, responderSolicitud, restablecerCoachDemo,
  simularAlumnoUnido, simularPlanCoach, simularSolicitud, useCoach,
} from '../data/coach'
import { modoRemoto, urlBase } from '../lib/supabase'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import {
  alumnosActivos, clasesDeSemana, datosDePerfil, enlaceCoachCodigo, enlaceCoachPerfil, inicioSemana, puedeEmpezarPruebaCoach, puntosMiniGrafico, resumenAlumno, solicitudesDe,
  sumarSemanas, textoPlanCoach, textoPrecios, type ClaseCoach,
} from '../lib/coach'
import { MAX_ALUMNOS_GRATIS, PRUEBA_COACH_DIAS } from '../lib/planes'
import { fechaCorta, nombreAbreviado } from '../lib/formato'

type Pestana = 'alumnos' | 'grupos' | 'agenda'

export function CoachPanel() {
  const e = useCoach()
  const yo = useYo()
  const toast = useToast()
  const nav = useNavigate()
  const { matches } = useStore()
  const jug = useJugadores()
  const [tab, setTab] = useState<Pestana>('alumnos')
  const [hoja, setHoja] = useState<'codigo' | 'ficha' | 'clase' | 'grupo' | 'plan' | 'contratar' | 'dejar' | null>(null)
  const [lista, setLista] = useState<ClaseCoach | null>(null)
  const [cancelar, setCancelar] = useState<ClaseCoach | null>(null)
  const [semana, setSemana] = useState(() => inicioSemana(Date.now()).getTime())
  const [nombreGrupo, setNombreGrupo] = useState('')
  const [aviso, setAviso] = useState(false)
  const ahora = Date.now()
  const perfil = miPerfilCoach(e)
  const activos = useMemo(() => alumnosActivos(e.relaciones, yo.id), [e.relaciones, yo.id])
  const solicitudes = solicitudesDe(e.relaciones, yo.id)
  const misGrupos = e.grupos.filter((g) => g.coach === yo.id)
  const misClases = e.clases.filter((c) => c.coach === yo.id)
  if (e.disponible === false) return <Navigate to="/perfil" replace />

  if (!esCoach(e)) {
    return (
      <>
        <Cabecera titulo="Soy coach" atras="/perfil" />
        <div className="pagina">
          <Tarjeta className="hero" tour="coach-activar">
            <strong style={{ fontSize: 18 }}>Da clases con Palazo</strong>
            <p className="suave">Crea tu ficha pública, invita a tus alumnos, organiza grupos y clases, y sigue su evolución. Gratis hasta {MAX_ALUMNOS_GRATIS} alumnos; después, plan Coach con {PRUEBA_COACH_DIAS} días de prueba.</p>
          </Tarjeta>
          <Tarjeta titulo="Tu ficha de coach">
            <FormularioFicha textoBoton="Activar «Soy coach»" onGuardar={async (d) => { const r = await guardarPerfilCoach(d); if (r.ok) toast('Ya eres coach en Palazo'); else toast(r.error) }} />
          </Tarjeta>
        </div>
      </>
    )
  }

  const lunes = new Date(semana)
  const dias = clasesDeSemana(misClases, semana)
  const finSemana = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 6)

  return (
    <>
      <Cabecera titulo="Mi panel de coach" atras="/perfil" accion={<button className="btn peq sec" onClick={() => setHoja('ficha')} data-tour="coach-ficha">Mi ficha</button>} />
      <div className="pagina">
        <SelectorVista vista="coach" />
        <Tarjeta tour="coach-plan">
          <div className="fila-sep">
            <span className="fila-texto coach-wrap"><strong>{textoPlanCoach(e.plan, e.vigente, activos.length, ahora)}</strong><small>{perfil ? `${textoPrecios(perfil)}` : ''}</small></span>
            {e.vigente === null && puedeEmpezarPruebaCoach(e.plan, ahora) && <button className="btn peq" onClick={() => setHoja('plan')}>Probar {PRUEBA_COACH_DIAS} días gratis</button>}
            {e.vigente === null && !puedeEmpezarPruebaCoach(e.plan, ahora) && <button className="btn peq" onClick={() => setHoja('contratar')}>Hazte Coach</button>}
          </div>
          {e.vigente === null && activos.length >= MAX_ALUMNOS_GRATIS && <AvisoLimite tipo="alumnos" />}
        </Tarjeta>

        {solicitudes.length > 0 && (
          <Tarjeta titulo={`Solicitudes (${solicitudes.length})`} tour="coach-solicitudes">
            <div className="lista">
              {solicitudes.map((s) => (
                <div className="fila coach-solicitud" key={s.id}>
                  <CabeceraAlumno id={s.alumno} sub="Quiere ser tu alumno" />
                  <div className="fila-botones"><button className="btn peq" aria-label={`Aceptar a ${nombreAbreviado(jug(s.alumno))}`} onClick={async () => { const r = await responderSolicitud(s.alumno, true); if (!r.ok) { toast(r.error); setAviso(true) } else toast('Alumno aceptado') }}>Aceptar</button>
                  <button className="btn peq sec" aria-label={`Rechazar a ${nombreAbreviado(jug(s.alumno))}`} onClick={() => void responderSolicitud(s.alumno, false)}>Rechazar</button></div>
                </div>
              ))}
            </div>
            {aviso && <AvisoLimite tipo="alumnos" />}
          </Tarjeta>
        )}

        <Tabs<Pestana> tabs={[{ id: 'alumnos', label: `Alumnos (${activos.length})`, tour: 'coach-tab-alumnos' }, { id: 'grupos', label: `Grupos (${misGrupos.length})`, tour: 'coach-tab-grupos' }, { id: 'agenda', label: 'Agenda', tour: 'coach-tab-agenda' }]} value={tab} onChange={setTab} />

        {tab === 'alumnos' && (
          <>
            <button className="btn" onClick={() => setHoja('codigo')} data-tour="coach-invitar">Invitar alumnos (enlace y QR)</button>
            {activos.length === 0 && <EstadoVacio titulo="Aún no tienes alumnos" texto="Comparte tu enlace o tu página de coach para que se unan." />}
            <div className="lista coach-alumnos" data-tour="coach-alumnos">
              {activos.map((r) => {
                const p = jug(r.alumno)
                if (!p) return null
                const rs = resumenAlumno(p, yo.id, matches, e.clases, ahora)
                const pend = e.ejercicios.filter((x) => x.coach === yo.id && x.alumno === p.id && x.estado === 'pendiente').length
                return (
                  <Link key={r.id} to={`/coach/alumno/${p.id}`} className="coach-alumno-fila" aria-label={`Alumno ${p.nombre}`}>
                    <CabeceraAlumno id={p.id} sub={`Fiabilidad ${Math.round(rs.fiabilidad)} % · ${rs.partidos30} ${rs.partidos30 === 1 ? 'partido' : 'partidos'} en 30 días`} />
                    <div className="coach-alumno-datos">
                      <MiniGrafico puntos={puntosMiniGrafico(rs.evolucion, 64, 26)} />
                      <small>{rs.ultimaClase ? `Última clase ${fechaCorta(rs.ultimaClase)}` : 'Sin clases aún'}{rs.asistenciaPct !== null ? ` · asistencia ${rs.asistenciaPct} %` : ''}{pend ? ` · ${pend} ejercicio${pend > 1 ? 's' : ''} pendiente${pend > 1 ? 's' : ''}` : ''}</small>
                    </div>
                  </Link>
                )
              })}
            </div>
          </>
        )}

        {tab === 'grupos' && (
          <>
            <button className="btn" onClick={() => setHoja('grupo')} data-tour="coach-nuevo-grupo">Nuevo grupo</button>
            {misGrupos.length === 0 && <EstadoVacio titulo="Sin grupos todavía" texto="Un grupo es, por ejemplo, «Iniciación martes 19:00». Tiene chat y avisos propios." />}
            <div className="lista">
              {misGrupos.map((g) => (
                <Link key={g.id} className="fila coach-grupo-fila" to={`/coach/grupo/${g.id}`}>
                  <span className="fila-texto"><strong>{g.nombre}</strong><small>{g.miembros.length} {g.miembros.length === 1 ? 'alumno' : 'alumnos'}{g.descripcion ? ` · ${g.descripcion}` : ''}</small></span>
                </Link>
              ))}
            </div>
          </>
        )}

        {tab === 'agenda' && (
          <>
            <button className="btn" onClick={() => setHoja('clase')} disabled={activos.length === 0} data-tour="coach-nueva-clase">Nueva clase</button>
            {activos.length === 0 && <small className="suave">Añade algún alumno para crear clases.</small>}
            <div className="fila-sep coach-semana-nav">
              <button className="btn peq sec" aria-label="Semana anterior" onClick={() => setSemana(Date.parse(sumarSemanas(new Date(semana).toISOString(), -1)))}>‹</button>
              <strong>{fechaCorta(lunes.toISOString())} – {fechaCorta(finSemana.toISOString())}</strong>
              <button className="btn peq sec" aria-label="Semana siguiente" onClick={() => setSemana(Date.parse(sumarSemanas(new Date(semana).toISOString(), 1)))}>›</button>
            </div>
            <div className="coach-agenda" data-tour="coach-agenda">
              {dias.every((d) => d.length === 0) && <p className="vacio">No hay clases esta semana.</p>}
              {dias.map((d, i) => d.length > 0 && (
                <section key={i} aria-label={`Clases del ${fechaCorta(d[0].inicio)}`}>
                  <h3 className="coach-dia">{fechaCorta(d[0].inicio)}</h3>
                  {d.map((c) => <FilaClase key={c.id} clase={c} yo={yo.id} nombreGrupo={e.grupos.find((g) => g.id === c.grupoId)?.nombre} onLista={() => setLista(c)} onCancelar={() => setCancelar(c)} />)}
                </section>
              ))}
            </div>
          </>
        )}

        <Tarjeta titulo="Mi página de coach">
          <p className="suave">Así te ven los jugadores: <Link to={`/coach/${yo.id}`}>ver mi página pública</Link>.</p>
          <button className="btn sec" onClick={() => setHoja('dejar')}>Dejar de ser coach</button>
        </Tarjeta>

        {!modoRemoto && (
          <Tarjeta titulo="Modo demostración" tour="coach-demo">
            <p className="suave">Solo en la demostración: prueba el flujo sin otras personas.</p>
            <div className="fila-botones">
              <button className="btn peq sec" onClick={() => cargarEjemploCoach()}>Cargar coach de ejemplo</button>
              <button className="btn peq sec" onClick={() => { const r = simularSolicitud(); toast(r.ok ? 'Solicitud simulada recibida' : r.error) }}>Simular solicitud</button>
              <button className="btn peq sec" onClick={() => { const r = simularAlumnoUnido(); toast(r.ok ? 'Un alumno se ha unido con tu enlace' : r.error) }}>Simular alumno que se une</button>
              <button className="btn peq sec" onClick={() => simularPlanCoach(e.vigente === null)}>{e.vigente === null ? 'Simular plan Coach' : 'Volver a plan Gratis'}</button>
              <button className="btn peq sec" onClick={() => { restablecerCoachDemo(); nav('/perfil') }}>Restablecer Coach</button>
            </div>
          </Tarjeta>
        )}
      </div>

      {hoja === 'codigo' && <HojaCodigoCoach id={yo.id} onCerrar={() => setHoja(null)} />}
      {hoja === 'ficha' && perfil && (
        <Hoja titulo="Mi ficha de coach" onCerrar={() => setHoja(null)}>
          <FormularioFicha inicial={datosDePerfil(perfil)} textoBoton="Guardar ficha" onGuardar={async (d) => { const r = await guardarPerfilCoach(d); if (r.ok) { toast('Ficha guardada'); setHoja(null) } else toast(r.error) }} />
        </Hoja>
      )}
      {hoja === 'clase' && <HojaNuevaClase grupos={misGrupos} alumnos={activos.map((a) => a.alumno)} onCerrar={() => setHoja(null)} />}
      {hoja === 'grupo' && (
        <Hoja titulo="Nuevo grupo" onCerrar={() => setHoja(null)}>
          <label className="campo"><span>Nombre del grupo</span><input value={nombreGrupo} maxLength={60} placeholder="Iniciación martes 19:00" onChange={(ev) => setNombreGrupo(ev.target.value)} /></label>
          <button className="btn" disabled={!nombreGrupo.trim()} onClick={async () => { const r = await crearGrupo(nombreGrupo.trim()); if (r.ok) { setNombreGrupo(''); setHoja(null); nav(`/coach/grupo/${r.valor}`) } else toast(r.error) }}>Crear grupo</button>
        </Hoja>
      )}
      {hoja === 'plan' && <PruebaCoach modo="probar" onCerrar={() => setHoja(null)} />}
      {hoja === 'contratar' && <PruebaCoach modo="contratar" onCerrar={() => setHoja(null)} />}
      {hoja === 'dejar' && <HojaConfirmar titulo="Dejar de ser coach" texto="Tu ficha dejará de ser pública. Tus alumnos, clases y notas se conservan por si vuelves." confirmar="Dejar de ser coach" onConfirmar={async () => { const r = await desactivarCoach(); setHoja(null); if (r.ok) nav('/perfil'); else toast(r.error) }} onCerrar={() => setHoja(null)} />}
      {lista && <HojaLista clase={e.clases.find((c) => c.id === lista.id) ?? lista} onCerrar={() => setLista(null)} />}
      {cancelar && <HojaCancelar clase={cancelar} onCerrar={() => setCancelar(null)} />}
    </>
  )
}

/** Enlace y QR de invitación del coach (30 días) y enlace a su página. */
function HojaCodigoCoach({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const toast = useToast()
  const [codigo, setCodigo] = useState('')
  const [cargando, setCargando] = useState(false)
  const crear = async () => {
    setCargando(true)
    const r = await crearCodigoCoach()
    setCargando(false)
    if (r.ok) setCodigo(r.valor); else toast(r.error)
  }
  useEffect(() => { void crear() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Hoja titulo="Invitar alumnos" onCerrar={onCerrar}>
      {codigo ? (
        <>
          <p className="codigo-pena" aria-label={`Código ${codigo}`}>{codigo}</p>
          <EnlaceCompartible titulo="Unirse como alumno" explicacion="Quien lo abra se une directamente como alumno tuyo. Caduca a los 30 días." aviso="Un código nuevo anula el anterior." url={enlaceCoachCodigo(codigo, urlBase())} textoCompartir="Sé mi alumno en Palazo" />
          <EnlaceCompartible titulo="Mi página de coach" explicacion="Quien la abra puede pedir unirse y tú decides si aceptas." url={enlaceCoachPerfil(id, urlBase())} textoCompartir="Mi página de coach en Palazo" />
          <button className="btn sec" disabled={cargando} onClick={() => void crear()}>Generar un código nuevo</button>
        </>
      ) : <p className="vacio">{cargando ? 'Generando código…' : 'No se pudo generar el código.'}</p>}
    </Hoja>
  )
}
