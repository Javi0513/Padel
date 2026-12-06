import { useState, type FormEvent } from 'react'
import { AuthSplit } from '../components/AuthSplit'
import { Campo } from '../components/Campo'
import { Logo, Marca } from '../components/Marca'
import { cambiarPassword, cerrarSesion } from '../data/authStore'
import { validarPassword } from '../lib/auth'

/** Pantalla tras abrir el enlace de «recuperar contraseña» (solo con servidor). */
export function NuevaPassword() {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const err = validarPassword(p1) ?? (p1 === p2 ? null : 'Las contraseñas no coinciden.')
    setError(err)
    if (err) return
    setCargando(true)
    const r = await cambiarPassword(p1)
    setCargando(false)
    if (!r.ok) setError(r.error)
  }

  return (
    <AuthSplit><div className="auth-pagina">
      <div className="auth-marca"><Logo size={56} /><Marca /></div>
      <h1 className="auth-titulo">Nueva contraseña</h1>
      <form className="auth-form" onSubmit={enviar} noValidate>
        <Campo id="p1" etiqueta="Nueva contraseña" type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} ayuda="Mínimo 8 caracteres, con al menos una letra y un número." />
        <Campo id="p2" etiqueta="Repetir contraseña" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} />
        {error && <p className="aviso error" role="alert">{error}</p>}
        <button className="btn block grande" type="submit" disabled={cargando}>{cargando ? 'Guardando…' : 'Guardar contraseña'}</button>
      </form>
      <p className="auth-pie"><button type="button" className="btn sec peq" onClick={cerrarSesion}>Cancelar</button></p>
    </div></AuthSplit>
  )
}
