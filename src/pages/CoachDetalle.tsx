import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { BotonChat } from '../components/BotonChat'
import { Cabecera, Estadistica, HojaConfirmar } from '../components/Comunes'
import { CabeceraAlumno, FilaClase, HojaCancelar, HojaCompeticionGrupo, HojaLista, HojaNuevaClase, JugadaCoach, textoClaseFecha, useJugadores } from '../components/CoachComunes'
import { Fiabilidad } from '../components/Fiabilidad'
import { GraficoLinea } from '../components/GraficoLinea'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import {
  avisarGrupo, borrarEjercicio, borrarGrupo, borrarNota, crearEjercicio, crearNota, esCoach, ponerMiembroGrupo, quitarAlumno, useCoach,
} from '../data/coach'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { esAlumnoDe, resumenAlumno, type ClaseCoach } from '../lib/coach'
import { fechaCorta, nombreAbreviado } from '../lib/formato'


/** Ficha de un alumno (solo su coach): estadísticas, notas privadas, ejercicios, jugadas y clases. */
export function CoachAlumno() {
  const { id = '' } = useParams()
  const e = useCoach()
  const yo = useYo()
  const toast = useToast()
  const nav = useNavigate()
  const { matches } = useStore()
  const jug = useJugadores()
  const [nota, setNota] = useState('')
  const [tipoNota, setTipoNota] = useState<'nota' | 'mejora'>('nota')
  const [visible, setVisible] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [desc, setDesc] = useState('')
  const [quitar, setQuitar] = useState(false)
  const [lista, setLista] = useState<ClaseCoach | null>(null)
  const p = jug(id)
  if (e.disponible === false || !esCoach(e)) return <Navigate to="/perfil" replace />
  if (!p || !esAlumnoDe(e.relaciones, yo.id, id)) return <><Cabecera titulo="Alumno" atras="/coach" /><p className="vacio">Este alumno no está en tu lista.</p></>
  const rs = resumenAlumno(p, yo.id, matches, e.clases, Date.now())
  const notas = e.notas.filter((n) => n.coach === yo.id && n.alumno === id).sort((a, b) => b.creado.localeCompare(a.creado))
  const ejercicios = e.ejercicios.filter((x) => x.coach === yo.id && x.alumno === id).sort((a, b) => b.creado.localeCompare(a.creado))
  const jugadas = e.jugadas.filter((j) => j.coach === yo.id && j.alumno === id)
  const clases = e.clases.filter((c) => c.coach === yo.id && c.asistentes.some((a) => a.alumno === id)).sort((a, b) => b.inicio.localeCompare(a.inicio)).slice(0, 12)
  return (
    <>
      <Cabecera titulo={nombreAbreviado(p)} atras="/coach" />
      <div className="pagina">
        <Tarjeta className="hero"><CabeceraAlumno id={id} /><Fiabilidad valor={rs.fiabilidad} info={false} /></Tarjeta>
        <div className="estadisticas">
          <Estadistica valor={rs.partidos30} etiqueta="Partidos 30 días" />
          <Estadistica valor={rs.asistenciaPct === null ? '—' : `${rs.asistenciaPct} %`} etiqueta="Asistencia" />
          <Estadistica valor={rs.ultimaClase ? fechaCorta(rs.ultimaClase) : '—'} etiqueta="Última clase" />
        </div>
        <Tarjeta titulo="Evolución del nivel"><GraficoLinea datos={rs.evolucion} />{rs.evolucion.length > 1 && <small className="suave">{rs.difNivel >= 0 ? '+' : ''}{rs.difNivel.toFixed(2).replace('.', ',')} en este periodo</small>}</Tarjeta>

        <Tarjeta titulo="Notas y puntos a mejorar" tour="coach-notas">
          <small className="suave">Las notas son privadas; solo las que marques «visible para el alumno» las verá él.</small>
          <div className="chips-fila" role="group" aria-label="Tipo de nota">
            <button className={`chip${tipoNota === 'nota' ? ' activa' : ''}`} onClick={() => setTipoNota('nota')}>Nota</button>
            <button className={`chip${tipoNota === 'mejora' ? ' activa' : ''}`} onClick={() => setTipoNota('mejora')}>Punto a mejorar</button>
          </div>
          <textarea rows={2} maxLength={500} aria-label="Texto de la nota" value={nota} placeholder="Escribe la nota…" onChange={(ev) => setNota(ev.target.value)} />
          <label className="coach-check"><input type="checkbox" checked={visible} onChange={(ev) => setVisible(ev.target.checked)} /> <span>Visible para el alumno</span></label>
          <button className="btn peq" disabled={!nota.trim()} onClick={async () => { const r = await crearNota(id, nota.trim(), tipoNota, visible ? 'alumno' : 'privada'); if (r.ok) setNota(''); else toast(r.error) }}>Guardar nota</button>
          <ul className="coach-notas">
            {notas.map((n) => (
              <li key={n.id}><span><strong>{n.tipo === 'mejora' ? 'A mejorar' : 'Nota'}</strong> · {n.visibilidad === 'alumno' ? 'visible para el alumno' : 'privada'} · {fechaCorta(n.creado)}<br />{n.texto}</span><button className="btn peq sec" aria-label="Borrar nota" onClick={() => void borrarNota(n.id)}>Borrar</button></li>
            ))}
          </ul>
        </Tarjeta>

        <Tarjeta titulo="Ejercicios asignados" tour="coach-ejercicios">
          <label className="campo"><span>Título</span><input value={titulo} maxLength={80} onChange={(ev) => setTitulo(ev.target.value)} /></label>
          <label className="campo"><span>Descripción</span><textarea rows={2} maxLength={500} value={desc} onChange={(ev) => setDesc(ev.target.value)} /></label>
          <button className="btn peq" disabled={!titulo.trim()} onClick={async () => { const r = await crearEjercicio(id, titulo.trim(), desc.trim()); if (r.ok) { setTitulo(''); setDesc(''); toast('Ejercicio asignado') } else toast(r.error) }}>Asignar ejercicio</button>
          <ul className="coach-notas">
            {ejercicios.map((x) => (
              <li key={x.id}><span><strong>{x.titulo}</strong> · {x.estado === 'hecho' ? 'Hecho' : 'Pendiente'}<br />{x.descripcion}</span><button className="btn peq sec" aria-label={`Borrar ${x.titulo}`} onClick={() => void borrarEjercicio(x.id)}>Borrar</button></li>
            ))}
          </ul>
        </Tarjeta>

        <Tarjeta titulo="Jugadas compartidas">
          {jugadas.length === 0 ? <p className="suave">El alumno aún no ha compartido jugadas contigo.</p> : jugadas.map((j) => <JugadaCoach key={j.id} jugada={j} puedeBorrar={false} />)}
        </Tarjeta>

        <Tarjeta titulo="Historial de clases">
          {clases.length === 0 ? <p className="suave">Aún no hay clases con este alumno.</p> : (
            <ul className="coach-notas">
              {clases.map((c) => {
                const a = c.asistentes.find((x) => x.alumno === id)
                return <li key={c.id}><span>{c.titulo || (c.tipo === 'grupo' ? 'Clase de grupo' : 'Clase individual')} · {textoClaseFecha(c)}<br /><small>{c.estado === 'cancelada' ? 'Cancelada' : a?.asistencia === 'asistio' ? 'Asistió' : a?.asistencia === 'falto' ? 'Faltó' : a?.confirmacion === 'voy' ? 'Va a ir' : a?.confirmacion === 'no_voy' ? 'Avisó que no va' : 'Sin responder'}</small></span>
                  {c.estado === 'programada' && <button className="btn peq sec" onClick={() => setLista(c)}>Lista</button>}</li>
              })}
            </ul>
          )}
        </Tarjeta>
        <button className="btn sec" onClick={() => setQuitar(true)}>Quitar de mis alumnos</button>
      </div>
      {quitar && <HojaConfirmar titulo="Quitar alumno" texto={`${p.nombre} dejará de ser tu alumno y de estar en tus grupos. Podrá pedir volver a unirse.`} confirmar="Quitar" onConfirmar={async () => { const r = await quitarAlumno(yo.id, id); setQuitar(false); if (r.ok) nav('/coach'); else toast(r.error) }} onCerrar={() => setQuitar(false)} />}
      {lista && <HojaLista clase={lista} onCerrar={() => setLista(null)} />}
    </>
  )
}

/** Grupo de clase (coach): miembros, chat, avisos, clases y competición con el grupo. */
export function CoachGrupo() {
  const { id = '' } = useParams()
  const e = useCoach()
  const yo = useYo()
  const toast = useToast()
  const nav = useNavigate()
  const jug = useJugadores()
  const [texto, setTexto] = useState('')
  const [hoja, setHoja] = useState<'clase' | 'competicion' | 'borrar' | null>(null)
  const [lista, setLista] = useState<ClaseCoach | null>(null)
  const [cancelar, setCancelar] = useState<ClaseCoach | null>(null)
  const g = e.grupos.find((x) => x.id === id && x.coach === yo.id)
  if (e.disponible === false || !esCoach(e)) return <Navigate to="/perfil" replace />
  if (!g) return <><Cabecera titulo="Grupo" atras="/coach" /><p className="vacio">Este grupo no existe.</p></>
  const activos = e.relaciones.filter((r) => r.coach === yo.id && r.estado === 'activo').map((r) => r.alumno)
  const fuera = activos.filter((a) => !g.miembros.includes(a))
  const clases = e.clases.filter((c) => c.grupoId === g.id && c.estado !== 'cancelada').sort((a, b) => a.inicio.localeCompare(b.inicio))
  const ahora = Date.now()
  const proximas = clases.filter((c) => Date.parse(c.inicio) + c.duracionMin * 60000 > ahora).slice(0, 6)
  return (
    <>
      <Cabecera titulo={g.nombre} atras="/coach" />
      <div className="pagina">
        <Tarjeta className="hero"><strong style={{ fontSize: 18 }}>{g.nombre}</strong><small>{g.miembros.length} {g.miembros.length === 1 ? 'alumno' : 'alumnos'}{g.descripcion ? ` · ${g.descripcion}` : ''}</small>
          <div className="fila-botones"><BotonChat sala={{ tipo: 'c', id: g.id }} /></div>
        </Tarjeta>
        <Tarjeta titulo="Avisar al grupo" tour="coach-aviso">
          <textarea rows={2} maxLength={300} aria-label="Aviso para el grupo" value={texto} placeholder="Ej.: mañana llevad palas de repuesto" onChange={(ev) => setTexto(ev.target.value)} />
          <button className="btn peq" disabled={!texto.trim()} onClick={async () => { const r = await avisarGrupo(g.id, texto.trim()); if (r.ok) { setTexto(''); toast('Aviso enviado al chat y al móvil del grupo') } else toast(r.error) }}>Enviar aviso</button>
        </Tarjeta>
        <Tarjeta titulo="Miembros">
          {g.miembros.length === 0 && <p className="suave">Aún no hay miembros. Añade alumnos de tu lista.</p>}
          <div className="lista">
            {g.miembros.map((m) => <div className="fila" key={m}><CabeceraAlumno id={m} /><button className="btn peq sec" aria-label={`Quitar a ${nombreAbreviado(jug(m))} del grupo`} onClick={() => void ponerMiembroGrupo(g.id, m, false)}>Quitar</button></div>)}
          </div>
          {fuera.length > 0 && (
            <>
              <small className="suave">Añadir al grupo</small>
              <div className="lista">
                {fuera.map((m) => <div className="fila" key={m}><CabeceraAlumno id={m} /><button className="btn peq" aria-label={`Añadir a ${nombreAbreviado(jug(m))}`} onClick={() => void ponerMiembroGrupo(g.id, m, true)}>Añadir</button></div>)}
              </div>
            </>
          )}
        </Tarjeta>
        <Tarjeta titulo="Clases del grupo">
          <button className="btn peq" onClick={() => setHoja('clase')}>Nueva clase</button>
          {proximas.length === 0 ? <p className="suave">No hay clases próximas.</p> : proximas.map((c) => <FilaClase key={c.id} clase={c} yo={yo.id} nombreGrupo={g.nombre} onLista={() => setLista(c)} onCancelar={() => setCancelar(c)} />)}
        </Tarjeta>
        <button className="btn" onClick={() => setHoja('competicion')} data-tour="coach-competicion" disabled={g.miembros.length === 0}>Crear americano, torneo o liga con este grupo</button>
        <button className="btn sec" onClick={() => setHoja('borrar')}>Borrar grupo</button>
        <Link className="suave" to="/coach">Volver al panel</Link>
      </div>
      {hoja === 'clase' && <HojaNuevaClase grupos={[g]} alumnos={[]} grupoInicial={g.id} onCerrar={() => setHoja(null)} />}
      {hoja === 'competicion' && <HojaCompeticionGrupo grupo={g} onCerrar={() => setHoja(null)} />}
      {hoja === 'borrar' && <HojaConfirmar titulo="Borrar grupo" texto="Se borrarán el grupo, su chat y sus clases futuras. Los alumnos siguen siendo tuyos." confirmar="Borrar grupo" onConfirmar={async () => { const r = await borrarGrupo(g.id); setHoja(null); if (r.ok) nav('/coach'); else toast(r.error) }} onCerrar={() => setHoja(null)} />}
      {lista && <HojaLista clase={e.clases.find((c) => c.id === lista.id) ?? lista} onCerrar={() => setLista(null)} />}
      {cancelar && <HojaCancelar clase={cancelar} onCerrar={() => setCancelar(null)} />}
    </>
  )
}
