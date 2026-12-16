import { useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { BotonChat } from '../components/BotonChat'
import { Cabecera, EstadoVacio } from '../components/Comunes'
import { CabeceraAlumno, FilaClase, JugadaCoach, SelectorVista, useJugadores } from '../components/CoachComunes'
import { GraficoLinea } from '../components/GraficoLinea'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { compartirJugada, marcarEjercicio, soyAlumno, useCoach } from '../data/coach'
import { useYo } from '../hooks'
import { guardarArchivo } from '../lib/grabacion'
import { MAX_ENLACE_JUGADA, misCoaches, notasVisiblesPara, proximasClases, validarEnlaceJugada } from '../lib/coach'
import { fechaCorta, nombreAbreviado } from '../lib/formato'

/** Vista del alumno: mis coaches, próximas clases, ejercicios, notas, evolución, chat del grupo y jugadas. */
export function MiCoach() {
  const e = useCoach()
  const yo = useYo()
  const toast = useToast()
  const jug = useJugadores()
  const inputArchivo = useRef<HTMLInputElement>(null)
  const [enlaceJugada, setEnlaceJugada] = useState('')
  const [coachElegido, setCoachElegido] = useState('')
  const [tituloJugada, setTituloJugada] = useState('')
  const [enviando, setEnviando] = useState(false)
  if (e.disponible === false) return <Navigate to="/" replace />
  const coaches = misCoaches(e.relaciones, yo.id)
  if (!soyAlumno(e)) {
    return (
      <>
        <Cabecera titulo="Mi coach" atras="/perfil" />
        <div className="pagina">
          <SelectorVista vista="alumno" />
          <EstadoVacio titulo="Aún no tienes coach" texto="Cuando un coach te invite (enlace o QR) o acepte tu solicitud, aparecerá aquí con tus clases y ejercicios." accion={<Link className="btn sec" to="/perfil">Volver al perfil</Link>} />
        </div>
      </>
    )
  }
  const ahora = Date.now()
  const proximas = proximasClases(e.clases.filter((c) => c.coach !== yo.id), yo.id, ahora, 8)
  const ejercicios = e.ejercicios.filter((x) => x.alumno === yo.id).sort((a, b) => (a.estado === b.estado ? b.creado.localeCompare(a.creado) : a.estado === 'pendiente' ? -1 : 1))
  const notas = notasVisiblesPara(e.notas, yo.id).filter((n) => n.alumno === yo.id)
  const grupos = e.grupos.filter((g) => g.miembros.includes(yo.id))
  const jugadas = e.jugadas.filter((j) => j.alumno === yo.id)
  const coachJugada = coachElegido || coaches[0]
  const puedeCompartirArchivo = typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
  const compartirArchivo = async (f: File | undefined) => {
    if (!f) return
    const r = await guardarArchivo(f, f.name, { preferirCompartir: true, descargar: () => toast('Tu navegador no permite compartir el archivo. Súbelo desde tu galería a YouTube, Drive o iCloud.') })
    if (inputArchivo.current) inputArchivo.current.value = ''
    if (r === 'compartido') toast('Cuando lo hayas subido, pega aquí el enlace.')
  }
  const enviar = async () => {
    const err = validarEnlaceJugada(enlaceJugada)
    if (err) { toast(err); return }
    setEnviando(true)
    const r = await compartirJugada(coachJugada, tituloJugada.trim() || 'Jugada', enlaceJugada.trim())
    setEnviando(false)
    if (r.ok) { setTituloJugada(''); setEnlaceJugada(''); toast('Jugada compartida con tu coach') } else toast(r.error)
  }
  return (
    <>
      <Cabecera titulo="Mi coach" atras="/perfil" />
      <div className="pagina">
        <SelectorVista vista="alumno" />
        <Tarjeta titulo={coaches.length > 1 ? 'Mis coaches' : 'Mi coach'} tour="mi-coach">
          <div className="lista">
            {coaches.map((c) => <Link className="fila" to={`/coach/${c}`} key={c}><CabeceraAlumno id={c} sub="Ver su página" /></Link>)}
          </div>
        </Tarjeta>
        <Tarjeta titulo="Mis próximas clases" tour="mi-coach-clases">
          {proximas.length === 0 ? <p className="suave">No tienes clases programadas.</p> : proximas.map((c) => <FilaClase key={c.id} clase={c} yo={yo.id} nombreGrupo={e.grupos.find((g) => g.id === c.grupoId)?.nombre} />)}
        </Tarjeta>
        <Tarjeta titulo="Ejercicios" tour="mi-coach-ejercicios">
          {ejercicios.length === 0 ? <p className="suave">Tu coach aún no te ha asignado ejercicios.</p> : (
            <ul className="coach-notas">
              {ejercicios.map((x) => (
                <li key={x.id}>
                  <span><strong>{x.titulo}</strong> · {nombreAbreviado(jug(x.coach))}<br />{x.descripcion}</span>
                  <button className={`btn peq${x.estado === 'hecho' ? '' : ' sec'}`} aria-pressed={x.estado === 'hecho'} onClick={() => void marcarEjercicio(x.id, x.estado !== 'hecho').then((r) => { if (!r.ok) toast(r.error) })}>{x.estado === 'hecho' ? 'Hecho' : 'Marcar hecho'}</button>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>
        {notas.length > 0 && (
          <Tarjeta titulo="Notas de tu coach">
            <ul className="coach-notas">{notas.map((n) => <li key={n.id}><span><strong>{n.tipo === 'mejora' ? 'A mejorar' : 'Nota'}</strong> · {fechaCorta(n.creado)}<br />{n.texto}</span></li>)}</ul>
          </Tarjeta>
        )}
        <Tarjeta titulo="Mi evolución"><GraficoLinea datos={yo.historialNivel.slice(-8)} /></Tarjeta>
        {grupos.length > 0 && (
          <Tarjeta titulo="Mis grupos">
            {grupos.map((g) => <div className="fila-sep" key={g.id}><span className="fila-texto"><strong>{g.nombre}</strong><small>{g.miembros.length} alumnos</small></span><BotonChat sala={{ tipo: 'c', id: g.id }} /></div>)}
          </Tarjeta>
        )}
        <Tarjeta titulo="Compartir una jugada" tour="mi-coach-jugada">
          <p className="suave">Sube el vídeo a YouTube (oculto), Google Drive o iCloud y pega aquí el enlace. Palazo no guarda tu vídeo.</p>
          {coaches.length > 1 && <label className="campo"><span>Para</span><select value={coachJugada} onChange={(ev) => setCoachElegido(ev.target.value)}>{coaches.map((c) => <option key={c} value={c}>{jug(c)?.nombre ?? c}</option>)}</select></label>}
          <label className="campo"><span>Enlace del vídeo</span><input type="url" inputMode="url" autoComplete="off" value={enlaceJugada} maxLength={MAX_ENLACE_JUGADA} placeholder="https://" onChange={(ev) => setEnlaceJugada(ev.target.value)} /></label>
          <label className="campo"><span>Título o nota (opcional)</span><input value={tituloJugada} maxLength={80} placeholder="Ej.: Bandeja en la red" onChange={(ev) => setTituloJugada(ev.target.value)} /></label>
          <button className="btn" disabled={enviando || !enlaceJugada.trim()} onClick={() => void enviar()}>Compartir con mi coach</button>
          {puedeCompartirArchivo && (
            <>
              <small className="suave">¿Tienes la jugada guardada en tu móvil? Elígela y súbela a la app que prefieras; luego pega el enlace.</small>
              <input ref={inputArchivo} type="file" accept="video/*" aria-label="Elegir una jugada guardada para subirla a otra app" onChange={(ev) => void compartirArchivo(ev.target.files?.[0])} />
            </>
          )}
          {jugadas.map((j) => <JugadaCoach key={j.id} jugada={j} puedeBorrar />)}
        </Tarjeta>
      </div>
    </>
  )
}
