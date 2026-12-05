import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Campo } from '../components/Campo'
import { FirmaAutor } from '../components/FirmaAutor'
import { Logo, Marca } from '../components/Marca'
import { DEMO_EMAIL, DEMO_PASSWORD, iniciarSesion } from '../data/authStore'
import { validarEmail } from '../lib/auth'

export function Entrar() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errores, setErrores] = useState<{ email?: string; password?: string }>({})
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const errs = { email: validarEmail(email) ?? undefined, password: password ? undefined : 'Introduce tu contraseña.' }
    setErrores(errs)
    setErrorGeneral(null)
    if (errs.email || errs.password) return
    setCargando(true)
    const ok = await iniciarSesion(email, password)
    setCargando(false)
    if (!ok) setErrorGeneral('Email o contraseña incorrectos.')
  }

  return (
    <div className="auth-pagina">
      <div className="auth-marca"><Logo size={56} /><Marca /></div>
      <h1 className="auth-titulo">Entrar</h1>
      <form className="auth-form" onSubmit={enviar} noValidate>
        <Campo id="email" etiqueta="Email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setErrores((x) => ({ ...x, email: undefined })) }} error={errores.email} />
        <Campo id="password" etiqueta="Contraseña" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErrores((x) => ({ ...x, password: undefined })) }} error={errores.password} />
        {errorGeneral && <p className="aviso error" role="alert">{errorGeneral}</p>}
        <button className="btn block grande" type="submit" disabled={cargando}>{cargando ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <div className="demo-caja">
        <small>¿Solo quieres probar? Entra con la cuenta demo</small>
        <button type="button" className="btn sec peq" onClick={() => { setEmail(DEMO_EMAIL); setPassword(DEMO_PASSWORD); setErrores({}); setErrorGeneral(null) }}>Rellenar cuenta demo</button>
      </div>
      <p className="auth-pie">¿No tienes cuenta? <Link to="/registro">Crear cuenta</Link></p>
      <FirmaAutor />
    </div>
  )
}
