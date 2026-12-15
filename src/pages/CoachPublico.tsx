import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Cabecera, EstadoVacio } from '../components/Comunes'
import { CabeceraAlumno, useJugadores } from '../components/CoachComunes'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { useClubes } from '../data/clubes'
import { cargarPerfilCoach, infoCodigoCoach, solicitarSerAlumno, unirseConCodigo, useCoach, type InfoCodigoCoach } from '../data/coach'
import { useYo } from '../hooks'
import { esAlumnoDe, textoNiveles, textoPrecios, type PerfilCoach } from '../lib/coach'

/** Página pública de un coach: ficha y «Unirme como alumno». */
export function CoachPublico() {
  const { id = '' } = useParams()
  const e = useCoach()
  const yo = useYo()
  const toast = useToast()
  const { clubes } = useClubes()
  const jug = useJugadores()
  const [perfil, setPerfil] = useState<PerfilCoach | null | undefined>(e.perfiles[id])
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    let vivo = true
    void cargarPerfilCoach(id).then((p) => { if (vivo) setPerfil(p) })
    return () => { vivo = false }
  }, [id, e.perfiles])
  if (e.disponible === false) return <Navigate to="/" replace />
  const rel = e.relaciones.find((r) => r.coach === id && r.alumno === yo.id)
  const soy = id === yo.id
  const nombresClubes = [...new Set([...(perfil?.clubes ?? []), ...(perfil?.clubesGestor ?? [])])].map((c) => clubes.find((x) => x.id === c)?.nombre).filter(Boolean) as string[]
  const pedir = async () => { setOcupado(true); const r = await solicitarSerAlumno(id); setOcupado(false); toast(r.ok ? 'Solicitud enviada: el coach decidirá' : r.error) }
  return (
    <>
      <Cabecera titulo="Coach" atras />
      <div className="pagina">
        {perfil === undefined && <p className="vacio" role="status">Cargando…</p>}
        {perfil === null && <EstadoVacio titulo="Este coach no existe" texto="Puede que haya dejado de dar clases." />}
        {perfil && (
          <>
            <Tarjeta className="hero" tour="coach-publico">
              <CabeceraAlumno id={id} sub={perfil.zona || 'Coach de pádel'} />
              {perfil.bio && <p>{perfil.bio}</p>}
            </Tarjeta>
            <Tarjeta titulo="Ficha">
              <div className="fila-sep"><small>Niveles</small><strong>{textoNiveles(perfil)}</strong></div>
              <div className="fila-sep"><small>Precios (orientativos)</small><strong className="coach-precio">{textoPrecios(perfil)}</strong></div>
              {nombresClubes.length > 0 && <div className="fila-sep"><small>Clubes</small><strong className="coach-precio">{nombresClubes.join(', ')}</strong></div>}
            </Tarjeta>
            {soy ? <Link className="btn" to="/coach">Ir a mi panel</Link>
              : esAlumnoDe(e.relaciones, id, yo.id) ? <Link className="btn" to="/mi-coach">Eres su alumno: ir a Mi coach</Link>
              : rel?.estado === 'solicitud' ? <button className="btn" disabled>Solicitud enviada</button>
              : <button className="btn" disabled={ocupado} onClick={() => void pedir()} data-tour="coach-unirme">Unirme como alumno</button>}
            {perfil.contacto && !soy && <Link className="btn sec" to={`/jugador/${id}`}>Escribirle desde su perfil</Link>}
            <small className="suave">{nombreCorto(jug(id)?.nombre)} decide si te acepta. Tus datos de nivel y partidos son visibles para tu coach.</small>
          </>
        )}
      </div>
    </>
  )
}
const nombreCorto = (n?: string) => (n ? n.split(' ')[0] : 'El coach')

/** Entrada por código/QR: te une directamente como alumno. */
export function CoachUnirse() {
  const { codigo = '' } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const e = useCoach()
  const [info, setInfo] = useState<InfoCodigoCoach | null | undefined>(undefined)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    let vivo = true
    void infoCodigoCoach(codigo).then((r) => { if (vivo) setInfo(r.ok ? r.valor : null) })
    return () => { vivo = false }
  }, [codigo])
  if (e.disponible === false) return <Navigate to="/" replace />
  const unirse = async () => { setOcupado(true); const r = await unirseConCodigo(codigo); setOcupado(false); if (r.ok) { toast('Ya eres alumno de este coach'); nav('/mi-coach', { replace: true }) } else toast(r.error) }
  return (
    <>
      <Cabecera titulo="Unirme como alumno" atras="/" />
      <div className="pagina">
        {info === undefined && <p className="vacio" role="status">Comprobando el código…</p>}
        {info === null && <EstadoVacio titulo="Código no válido" texto="El código no existe o ha caducado. Pide uno nuevo a tu coach." accion={<Link className="btn sec" to="/">Inicio</Link>} />}
        {info && (
          <Tarjeta className="hero">
            <strong style={{ fontSize: 18 }}>{info.nombre}</strong>
            <small>Te invita a ser su alumno en Palazo</small>
            {info.yaAlumno ? <Link className="btn" to="/mi-coach">Ya eres su alumno: abrir Mi coach</Link> : <button className="btn" disabled={ocupado} onClick={() => void unirse()}>Unirme como alumno</button>}
          </Tarjeta>
        )}
      </div>
    </>
  )
}
