import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Cabecera, EstadoVacio, Hoja } from '../components/Comunes'
import { Escudo, HojaEscanear } from '../components/Social'
import { useToast } from '../components/Toast'
import { crearPena } from '../data/social'
import { useSocial } from '../data/socialEstado'
import { usePlan, useYo } from '../hooks'
import { mostrarLimite } from '../data/limites'
import { puedeCrearPena } from '../lib/planes'
import { parsearEnlace, rutaDeEnlace } from '../lib/enlacesSociales'
import { COLORES_PENA, EMOJIS_PENA, MAX_PENAS_POR_JUGADOR, esAdminPena, penasDe, validarPena, type DatosPena } from '../lib/penas'

/** «Mis peñas»: lista, crear una nueva y unirse con un código. */
export function Penas() {
  const yo = useYo()
  const nav = useNavigate()
  const toast = useToast()
  const social = useSocial()
  const [crear, setCrear] = useState(false)
  const [escanear, setEscanear] = useState(false)
  const [codigo, setCodigo] = useState('')
  const mias = penasDe(social.penas, yo.id)
  const plan = usePlan()
  const creadas = social.penas.filter((p) => p.creador === yo.id).length
  if (social.disponible === false) return <Navigate to="/perfil" replace />

  const unirse = () => {
    const e = parsearEnlace(codigo)
    if (e?.tipo === 'pena') nav(rutaDeEnlace(e))
    else toast('Ese código de peña no es válido')
  }

  return (
    <>
      <Cabecera titulo="Mis peñas" atras="/perfil" />
      <div className="pagina">
        <div className="fila-botones">
          <button className="btn" disabled={mias.length >= MAX_PENAS_POR_JUGADOR} onClick={() => (puedeCrearPena(plan.plan, creadas) ? setCrear(true) : mostrarLimite('penas'))} data-tour="penas-crear">+ Crear peña</button>
          <button className="btn sec" onClick={() => setEscanear(true)}>Escanear QR</button>
        </div>
        {mias.length === 0 && <EstadoVacio titulo="Aún no estás en ninguna peña" texto="Crea una con tus amigos habituales o únete con un código." />}
        <div className="lista">
          {mias.map((p) => (
            <Link key={p.id} className="fila" to={`/pena/${p.id}`} style={{ color: 'inherit' }}>
              <span className="fila-main">
                <Escudo pena={p} />
                <span className="fila-texto"><strong>{p.nombre}</strong><small>{p.ciudad} · {p.miembros.length} {p.miembros.length === 1 ? 'miembro' : 'miembros'}{esAdminPena(p, yo.id) ? ' · admin' : ''}</small></span>
              </span>
            </Link>
          ))}
        </div>
        <form className="campo" onSubmit={(e) => { e.preventDefault(); unirse() }} data-tour="penas-codigo">
          <label htmlFor="codigo-pena"><span>¿Tienes un código de peña?</span></label>
          <input id="codigo-pena" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ej.: GETAFE26" autoComplete="off" autoCapitalize="characters" />
          <button className="btn sec" type="submit" disabled={!codigo.trim()}>Unirme con código</button>
        </form>
      </div>
      {crear && <FormularioPena onCerrar={() => setCrear(false)} />}
      {escanear && <HojaEscanear onCerrar={() => setEscanear(false)} />}
    </>
  )
}

function FormularioPena({ onCerrar }: { onCerrar: () => void }) {
  const yo = useYo()
  const nav = useNavigate()
  const toast = useToast()
  const [d, setD] = useState<DatosPena>({ nombre: '', emoji: EMOJIS_PENA[0], color: COLORES_PENA[0], ciudad: yo.ciudad, descripcion: '' })
  const [ocupado, setOcupado] = useState(false)
  const [errores, setErrores] = useState<Partial<Record<keyof DatosPena, string>>>({})
  const guardar = async () => {
    const v = validarPena(d)
    if (!v.ok) { setErrores(v.errores); return }
    setErrores({})
    setOcupado(true)
    const r = await crearPena(v.datos)
    setOcupado(false)
    if (!r.ok) { toast(r.error); return }
    toast('Peña creada')
    onCerrar()
    nav(`/pena/${r.valor}`)
  }
  return (
    <Hoja titulo="Nueva peña" onCerrar={onCerrar}>
      <div className="fila-main"><Escudo pena={d} size={56} /><small>{d.nombre.trim() || 'Nombre de tu peña'}</small></div>
      <label className="campo"><span>Nombre</span>
        <input value={d.nombre} maxLength={40} onChange={(e) => setD({ ...d, nombre: e.target.value })} placeholder="Ej.: Los del jueves" aria-invalid={!!errores.nombre} />
        {errores.nombre && <small role="alert" style={{ color: 'var(--peligro)' }}>{errores.nombre}</small>}
      </label>
      <div className="campo">
        <span>Emoji</span>
        <div className="filtros" role="radiogroup" aria-label="Emoji">
          {EMOJIS_PENA.map((e) => <button key={e} type="button" role="radio" aria-checked={d.emoji === e} className={`chip${d.emoji === e ? ' activa' : ''}`} onClick={() => setD({ ...d, emoji: e })}>{e}</button>)}
        </div>
      </div>
      <div className="campo">
        <span>Color</span>
        <div className="filtros" role="radiogroup" aria-label="Color">
          {COLORES_PENA.map((c, i) => <button key={c} type="button" role="radio" aria-checked={d.color === c} aria-label={`Color ${i + 1}`} className={`muestra-color${d.color === c ? ' activa' : ''}`} style={{ background: c }} onClick={() => setD({ ...d, color: c })} />)}
        </div>
      </div>
      <label className="campo"><span>Ciudad</span>
        <input value={d.ciudad} maxLength={60} onChange={(e) => setD({ ...d, ciudad: e.target.value })} aria-invalid={!!errores.ciudad} />
        {errores.ciudad && <small role="alert" style={{ color: 'var(--peligro)' }}>{errores.ciudad}</small>}
      </label>
      <label className="campo"><span>Descripción (opcional)</span>
        <textarea rows={2} value={d.descripcion} maxLength={200} onChange={(e) => setD({ ...d, descripcion: e.target.value })} placeholder="Jugamos los jueves a las 21:00" />
        {errores.descripcion && <small role="alert" style={{ color: 'var(--peligro)' }}>{errores.descripcion}</small>}
      </label>
      <button className="btn" disabled={ocupado} onClick={() => void guardar()}>Crear peña</button>
    </Hoja>
  )
}
