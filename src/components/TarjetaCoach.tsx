import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Hoja } from './Comunes'
import { FilaClase, CabeceraAlumno, useJugadores } from './CoachComunes'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'
import { coachesDeClub, esCoach, incluirCoachEnClub, listarCoaches, soyAlumno, useCoach } from '../data/coach'
import { useYo } from '../hooks'
import { clubPlanVigente, MAX_ALUMNOS_GRATIS } from '../lib/planes'
import { proximasClases, textoNiveles, type PerfilCoach } from '../lib/coach'
import type { Club } from '../lib/clubes'

/** Tarjeta de Perfil: «Soy coach» / mi panel / Mi coach. No aparece si el servidor no tiene la migración 0015. */
export function TarjetaCoachPerfil() {
  const e = useCoach()
  if (e.disponible === false) return null
  const coach = esCoach(e)
  const alumno = soyAlumno(e)
  return (
    <Tarjeta titulo="Coach" tour="perfil-coach">
      {coach ? <small>Eres coach: gestiona alumnos, grupos y clases.</small> : <small>¿Das clases de pádel? Activa tu ficha de coach: gratis hasta {MAX_ALUMNOS_GRATIS} alumnos.</small>}
      <div className="fila-botones">
        <Link className="btn sec peq" to="/coach" data-tour="perfil-coach-panel">{coach ? 'Abrir mi panel de coach' : 'Soy coach'}</Link>
        {alumno && <Link className="btn sec peq" to="/mi-coach">Mi coach</Link>}
      </div>
    </Tarjeta>
  )
}

/** «Mis próximas clases» en Inicio: solo si tengo clases como alumno. */
export function TarjetaProximasClases() {
  const e = useCoach()
  const yo = useYo()
  if (e.disponible === false || !soyAlumno(e)) return null
  const clases = proximasClases(e.clases.filter((c) => c.coach !== yo.id), yo.id, Date.now(), 3)
  if (clases.length === 0) return null
  return (
    <Tarjeta titulo="Mis próximas clases" accion={<Link to="/mi-coach">Mi coach</Link>} tour="inicio-clases">
      {clases.map((c) => <FilaClase key={c.id} clase={c} yo={yo.id} nombreGrupo={e.grupos.find((g) => g.id === c.grupoId)?.nombre} />)}
    </Tarjeta>
  )
}

/** «Coaches del club» en la página del club; el gestor puede incluir coaches (plan Coach incluido con plan Club). */
export function CoachesDelClub({ club, gestor }: { club: Club; gestor: boolean }) {
  const e = useCoach()
  const jug = useJugadores()
  const toast = useToast()
  const [lista, setLista] = useState<PerfilCoach[]>([])
  const [hoja, setHoja] = useState(false)
  const [todos, setTodos] = useState<PerfilCoach[]>([])
  useEffect(() => {
    let vivo = true
    void coachesDeClub(club.id).then((l) => { if (vivo) setLista(l) })
    return () => { vivo = false }
  }, [club.id, e.perfiles])
  if (e.disponible === false) return null
  if (lista.length === 0 && !gestor) return null
  const conPlan = !!clubPlanVigente(club)
  const abrir = async () => { setHoja(true); setTodos(await listarCoaches()) }
  const cambiar = async (c: PerfilCoach, incluir: boolean) => {
    const r = await incluirCoachEnClub(club.id, c.usuario, incluir)
    if (r.ok) { toast(incluir ? 'Coach añadido al club' : 'Coach quitado del club'); setLista(await coachesDeClub(club.id)); setTodos(await listarCoaches()) } else toast(r.error)
  }
  return (
    <Tarjeta titulo="Coaches del club" tour="club-coaches">
      {lista.length === 0 ? <p className="suave">Aún no hay coaches en este club.</p> : (
        <div className="lista">
          {lista.map((c) => (
            <div className="fila" key={c.usuario}>
              <Link className="fila-main" to={`/coach/${c.usuario}`}><CabeceraAlumno id={c.usuario} sub={`${textoNiveles(c)}${c.clubesGestor.includes(club.id) ? ' · plan incluido' : ''}`} /></Link>
              {gestor && c.clubesGestor.includes(club.id) && <button className="btn peq sec" aria-label={`Quitar a ${jug(c.usuario)?.nombre ?? 'coach'}`} onClick={() => void cambiar(c, false)}>Quitar</button>}
            </div>
          ))}
        </div>
      )}
      {gestor && <button className="btn sec peq" onClick={() => void abrir()}>Añadir coach</button>}
      {hoja && (
        <Hoja titulo="Añadir coach al club" onCerrar={() => setHoja(false)}>
          <p className="suave">{conPlan ? 'Los coaches que añadas tendrán el plan Coach incluido mientras el club tenga plan Club o Club Pro en vigor.' : 'Tu club no tiene plan Club ni Club Pro en vigor: los coaches aparecerán en la lista, pero el plan Coach incluido solo vale con plan de club.'}</p>
          <div className="lista">
            {todos.filter((c) => !c.clubesGestor.includes(club.id)).map((c) => (
              <div className="fila" key={c.usuario}><CabeceraAlumno id={c.usuario} sub={c.zona} /><button className="btn peq" onClick={() => void cambiar(c, true)}>Añadir</button></div>
            ))}
            {todos.filter((c) => !c.clubesGestor.includes(club.id)).length === 0 && <p className="vacio">No hay más coaches en Palazo.</p>}
          </div>
        </Hoja>
      )}
    </Tarjeta>
  )
}
