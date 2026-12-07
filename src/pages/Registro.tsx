import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { FirmaAutor } from '../components/FirmaAutor'
import { AuthSplit } from '../components/AuthSplit'
import { Campo } from '../components/Campo'
import { Logo, Marca } from '../components/Marca'
import { emailExiste, registrar } from '../data/authStore'
import { MADRID } from '../data/seed'
import type { Mano, Posicion } from '../data/types'
import { CuestionarioNivel } from '../components/CuestionarioNivel'
import { fortaleza, validarEmail, validarPassword } from '../lib/auth'
import { modoRemoto } from '../lib/supabase'
import { ciudadCercana } from '../lib/ciudadCercana'
import { MSG_GEO_NO_DISPONIBLE, mensajeErrorGeo } from '../lib/geoloc'
import { MUNICIPIOS } from '../data/municipios'

type Errores = Record<string, string | undefined>

export function Registro() {
  const [paso, setPaso] = useState<1 | 2>(1)
  const [d, setD] = useState({ nombre: '', apellidos: '', email: '', password: '', password2: '', terminos: false })
  const [nivel, setNivel] = useState<number | null>(null)
  const [p, setP] = useState({ posicion: 'indiferente' as Posicion, mano: 'diestro' as Mano, ciudad: '' })
  const [coords, setCoords] = useState<{ lat: number; lng: number; gps: boolean }>({ ...MADRID, gps: false })
  const [errores, setErrores] = useState<Errores>({})
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [avisoGeo, setAvisoGeo] = useState<string | null>(null)
  const [ofrecida, setOfrecida] = useState<string | null>(null)
  const ciudadEscrita = useRef(false)
  const ciudadRef = useRef<HTMLInputElement>(null)
  const [cargando, setCargando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const f = fortaleza(d.password)
  const limpiar = (k: string) => setErrores((e) => (e[k] ? { ...e, [k]: undefined } : e))
  const campoD = (k: 'nombre' | 'apellidos' | 'email' | 'password' | 'password2') => ({
    value: d[k],
    onChange: (e: ChangeEvent<HTMLInputElement>) => { setD({ ...d, [k]: e.target.value }); limpiar(k) },
    error: errores[k],
  })

  const validar1 = (): Errores => ({
    nombre: d.nombre.trim() ? undefined : 'Introduce tu nombre.',
    apellidos: d.apellidos.trim() ? undefined : 'Introduce tus apellidos.',
    email: validarEmail(d.email) ?? (!modoRemoto && emailExiste(d.email) ? 'Ya existe una cuenta con este email.' : undefined),
    password: validarPassword(d.password) ?? undefined,
    password2: d.password2 ? (d.password2 === d.password ? undefined : 'Las contraseñas no coinciden.') : 'Repite la contraseña.',
    terminos: d.terminos ? undefined : 'Debes aceptar los términos para continuar.',
  })
  const hayErrores = (e: Errores) => Object.values(e).some(Boolean)

  const siguiente = (e: FormEvent) => {
    e.preventDefault()
    const errs = validar1()
    setErrores(errs)
    if (!hayErrores(errs)) setPaso(2)
  }

  const usarUbicacion = () => {
    setOfrecida(null)
    if (!('geolocation' in navigator)) {
      setAvisoGeo(`${MSG_GEO_NO_DISPONIBLE} Escribe tu ciudad; usaremos Madrid como zona.`)
      return
    }
    setAvisoGeo('Buscando tu ubicación…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        setCoords({ lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100, gps: true })
        const ciudad = ciudadCercana({ lat, lng })
        if (!ciudad) {
          setAvisoGeo('Ubicación detectada. Escribe tu ciudad.')
          ciudadRef.current?.focus()
          return
        }
        setAvisoGeo(`Ubicación detectada: cerca de ${ciudad}`)
        const actual = p.ciudad.trim()
        if (!actual || !ciudadEscrita.current || actual === ciudad) {
          setP((x) => ({ ...x, ciudad }))
          ciudadEscrita.current = false
          limpiar('ciudad')
        } else setOfrecida(ciudad)
      },
      (err) => setAvisoGeo(`${mensajeErrorGeo(err)} Escribe tu ciudad; usaremos Madrid como zona.`),
      { timeout: 10000, maximumAge: 60000 },
    )
  }

  const crear = async (e: FormEvent) => {
    e.preventDefault()
    if (nivel === null) return
    const errs: Errores = { ciudad: p.ciudad.trim() ? undefined : 'Indica tu ciudad.' }
    setErrores(errs)
    setErrorGeneral(null)
    if (hayErrores(errs)) return
    setCargando(true)
    const r = await registrar({ ...d, ...p, nivel, lat: coords.lat, lng: coords.lng, gps: coords.gps })
    setCargando(false)
    if (r.ok && r.confirmar) { setConfirmar(true); return }
    if (!r.ok) {
      setErrorGeneral(r.error)
      setErrores({ email: r.error })
      setNivel(null)
      setPaso(1)
    }
  }

  if (confirmar) {
    return (
      <AuthSplit><div className="auth-pagina">
        <div className="auth-marca"><Logo size={44} /><Marca /></div>
        <h1 className="auth-titulo">Confirma tu correo</h1>
        <p className="aviso" role="status">Te hemos enviado un enlace a <strong>{d.email.trim()}</strong>. Ábrelo para activar tu cuenta y vuelve a entrar. Si no lo ves, mira en spam.</p>
        <Link className="btn block grande" to="/entrar">Ir a entrar</Link>
        <FirmaAutor />
      </div></AuthSplit>
    )
  }

  return (
    <AuthSplit><div className="auth-pagina">
      <div className="auth-marca"><Logo size={44} /><Marca /></div>
      {!modoRemoto && <p className="aviso" role="note">Prototipo: tu cuenta se guarda solo en este dispositivo</p>}
      <h1 className="auth-titulo">Crear cuenta</h1>
      <div className="pasos" role="group" aria-label={`Paso ${paso} de 2`}>
        <span className={paso >= 1 ? 'on' : ''} /><span className={paso >= 2 ? 'on' : ''} />
        <small>Paso {paso} de 2 · {paso === 1 ? 'Cuenta' : 'Perfil de jugador'}</small>
      </div>

      {paso === 1 ? (
        <form className="auth-form" onSubmit={siguiente} noValidate>
          <div className="dos">
            <Campo id="nombre" etiqueta="Nombre" autoComplete="given-name" {...campoD('nombre')} />
            <Campo id="apellidos" etiqueta="Apellidos" autoComplete="family-name" {...campoD('apellidos')} />
          </div>
          <Campo id="email" etiqueta="Email" type="email" inputMode="email" autoComplete="email" {...campoD('email')} />
          <Campo
            id="password" etiqueta="Contraseña" type="password" autoComplete="new-password"
            {...campoD('password')}
            ayuda="Mínimo 8 caracteres, con al menos una letra y un número."
            extra={d.password ? (
              <div className="fortaleza" data-nivel={f.nivel}>
                <div className="fortaleza-barra" aria-hidden="true">{[1, 2, 3, 4].map((i) => <span key={i} className={i <= f.nivel ? 'on' : ''} />)}</div>
                <small>Fortaleza: {f.etiqueta}</small>
              </div>
            ) : undefined}
          />
          <Campo id="password2" etiqueta="Repetir contraseña" type="password" autoComplete="new-password" {...campoD('password2')} />
          <div className={`campo${errores.terminos ? ' con-error' : ''}`}>
            <label className="check" htmlFor="terminos">
              <input id="terminos" type="checkbox" checked={d.terminos} onChange={(e) => { setD({ ...d, terminos: e.target.checked }); limpiar('terminos') }} aria-invalid={errores.terminos ? true : undefined} aria-describedby={errores.terminos ? 'terminos-error' : undefined} />
              <span>Acepto los <Link to="/terminos">términos de uso</Link> y la <Link to="/privacidad">política de privacidad</Link></span>
            </label>
            {errores.terminos && <small id="terminos-error" className="error-campo" role="alert">{errores.terminos}</small>}
          </div>
          <button className="btn block grande" type="submit">Continuar</button>
        </form>
      ) : (
        <form className="auth-form" onSubmit={crear} noValidate>
          <CuestionarioNivel onNivel={setNivel} onAtras={() => { setNivel(null); setPaso(1) }}>
            <p className="nota-nivel">Tu nivel se ajustará con tus partidos competitivos. Podrás rehacer el cuestionario mientras tengas menos de 5.</p>
          <div className="dos">
            <div className="campo"><label htmlFor="posicion"><span>Posición preferida</span></label>
              <select id="posicion" value={p.posicion} onChange={(e) => setP({ ...p, posicion: e.target.value as Posicion })}>
                <option value="drive">Drive</option><option value="revés">Revés</option><option value="indiferente">Indiferente</option>
              </select></div>
            <div className="campo"><label htmlFor="mano"><span>Mano</span></label>
              <select id="mano" value={p.mano} onChange={(e) => setP({ ...p, mano: e.target.value as Mano })}>
                <option value="diestro">Diestro</option><option value="zurdo">Zurdo</option>
              </select></div>
          </div>
          <Campo id="ciudad" etiqueta="Ciudad" autoComplete="address-level2" list="municipios" ref={ciudadRef} value={p.ciudad} onChange={(e) => { ciudadEscrita.current = true; setOfrecida(null); setP({ ...p, ciudad: e.target.value }); limpiar('ciudad') }} error={errores.ciudad} />
          <datalist id="municipios">{MUNICIPIOS.map((m) => <option key={m[0]} value={m[0]} />)}</datalist>
          {ofrecida && (
            <div className="fila-sep aviso" role="status">
              <small>¿Usar “{ofrecida}”?</small>
              <button type="button" className="btn sec peq" onClick={() => { setP({ ...p, ciudad: ofrecida }); ciudadEscrita.current = false; setOfrecida(null) }}>Usar “{ofrecida}”</button>
            </div>
          )}
          <div className="fila-sep geo">
            <button type="button" className="btn sec peq" onClick={usarUbicacion}>Usar mi ubicación</button>
            <small role="status">{avisoGeo ?? (coords.gps ? 'Ubicación detectada.' : 'Si no, usaremos Madrid.')}</small>
          </div>
          {errorGeneral && <p className="aviso error" role="alert">{errorGeneral}</p>}
          <button className="btn block grande" type="submit" disabled={cargando}>{cargando ? 'Creando…' : 'Crear mi cuenta'}</button>
          </CuestionarioNivel>
        </form>
      )}
      <p className="auth-pie">¿Ya tienes cuenta? <Link to="/entrar">Entrar</Link></p>
      <FirmaAutor />
    </div></AuthSplit>
  )
}
