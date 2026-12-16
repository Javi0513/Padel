import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthSplit } from '../components/AuthSplit'
import { Campo } from '../components/Campo'
import { FirmaAutor } from '../components/FirmaAutor'
import { Logo, Marca } from '../components/Marca'
import { DEMO_EMAIL, DEMO_PASSWORD, entrar, recuperarPassword } from '../data/authStore'
import { modoRemoto } from '../lib/supabase'
import { validarEmail } from '../lib/auth'
import { ENLACE_DEMO } from '../lib/entorno'

export function Entrar() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errores, setErrores] = useState<{ email?: string; password?: string }>({})
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const [info, setInfo] = useState<string | null>(null)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const errs = { email: validarEmail(email) ?? undefined, password: password ? undefined : 'Introduce tu contraseña.' }
    setErrores(errs)
    setErrorGeneral(null)
    if (errs.email || errs.password) return
    setCargando(true)
    const r = await entrar(email, password)
    setCargando(false)
    if (!r.ok) setErrorGeneral(r.error)
  }

  const olvidada = async () => {
    const e = validarEmail(email)
    setErrores({ email: e ?? undefined })
    setErrorGeneral(null)
    setInfo(null)
    if (e) return
    setCargando(true)
    const r = await recuperarPassword(email)
    setCargando(false)
    if (r.ok) setInfo('Si el email tiene cuenta, te hemos enviado un enlace para restablecer la contraseña.')
    else setErrorGeneral(r.error)
  }

  return (
    <AuthSplit><div className="auth-pagina">
      <div className="auth-marca"><Logo size={56} /><Marca /></div>
      <h1 className="auth-titulo">Entrar</h1>
      <form className="auth-form" onSubmit={enviar} noValidate>
        <Campo id="email" etiqueta="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setErrores((x) => ({ ...x, email: undefined })) }} error={errores.email} />
        <Campo id="password" etiqueta="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErrores((x) => ({ ...x, password: undefined })) }} error={errores.password} />
        {errorGeneral && <p className="aviso error" role="alert">{errorGeneral}</p>}
        {info && <p className="aviso" role="status">{info}</p>}
        <button className="btn block grande" type="submit" disabled={cargando}>{cargando ? 'Entrando…' : 'Entrar'}</button>
        {modoRemoto && <button type="button" className="btn sec peq" onClick={olvidada} disabled={cargando}>He olvidado mi contraseña</button>}
      </form>
      {!modoRemoto && <div className="demo-caja">
        <small>¿Solo quieres probar? Entra con la cuenta demo</small>
        <button type="button" className="btn sec peq" onClick={() => { setEmail(DEMO_EMAIL); setPassword(DEMO_PASSWORD); setErrores({}); setErrorGeneral(null) }}>Rellenar cuenta demo</button>
      </div>}
      <a className="btn sec block" href={ENLACE_DEMO}>Ver la demo sin registrarme</a>
      <p className="auth-pie">¿No tienes cuenta? <Link to="/registro">Crear cuenta</Link></p>
      <FirmaAutor />
    </div></AuthSplit>
  )
}
