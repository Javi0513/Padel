import { useState, type FormEvent } from 'react'
import { Tarjeta } from './Tarjeta'
import { Campo } from './Campo'
import { Hoja } from './Comunes'
import { MisDispositivos } from './Dispositivos'
import { TuPlan } from './TuPlan'
import {
  cambiarEmailCuenta, cambiarPasswordCuenta, cerrarSesion, pedirCodigoReautenticacion, reenviarCambioEmail, useRemoto,
} from '../data/authStore'
import { modoRemoto } from '../lib/supabase'
import { validarCambioEmail, validarCambioPassword, validarCodigo } from '../lib/cuenta'
import { DEMO_PUBLICA } from '../lib/entorno'

type Hojas = null | 'password' | 'email'

/** Perfil → «Cuenta»: correo, cambiar contraseña, cambiar correo, dispositivos y cerrar sesión. */
export function Cuenta({ email, alta, creada }: { email: string; alta: string; creada: string }) {
  const [hoja, setHoja] = useState<Hojas>(null)
  const [aviso, setAviso] = useState('')
  const { emailPendiente } = useRemoto()
  const [reenvio, setReenvio] = useState('')

  const reenviar = async () => {
    setReenvio('Enviando…')
    const r = await reenviarCambioEmail(emailPendiente)
    setReenvio(r.ok ? `Te hemos reenviado el enlace a ${emailPendiente}.` : r.error)
  }

  return (
    <Tarjeta titulo="Cuenta" tour="perfil-cuenta">
      <section className="cuenta-seccion" aria-label="Correo de tu cuenta" data-tour="perfil-correo">
        <h3>Correo de tu cuenta</h3>
        <div className="fila-sep"><small>Te registraste con</small><strong>{DEMO_PUBLICA ? 'cuenta de demostración' : email}</strong></div>
        {emailPendiente && (
          <div className="aviso" role="status">
            <strong>Pendiente de confirmar: {emailPendiente}</strong><br />
            Abre el enlace que te enviamos para terminar el cambio. Hasta entonces sigues entrando con {email}.
            <div className="fila-botones" style={{ marginTop: 8 }}>
              <button type="button" className="btn sec peq" onClick={() => void reenviar()}>Reenviar enlace</button>
            </div>
            {reenvio && <small role="status" style={{ display: 'block', marginTop: 6 }}>{reenvio}</small>}
          </div>
        )}
        <div className="fila-sep"><small>Alta</small><strong>{alta}</strong></div>
      </section>

      <TuPlan creada={creada} />

      <section className="cuenta-seccion" aria-label="Seguridad" data-tour="perfil-seguridad">
        <h3>Seguridad</h3>
        <div className="fila-botones">
          <button type="button" className="btn sec grande" onClick={() => { setAviso(''); setHoja('password') }}>Cambiar contraseña</button>
          <button type="button" className="btn sec grande" onClick={() => { setAviso(''); setHoja('email') }}>Cambiar correo</button>
        </div>
        {aviso && <p className="aviso ok" role="status">{aviso}</p>}
        {!modoRemoto && <small>Modo demostración: los cambios se simulan, no se envía ningún correo.</small>}
      </section>

      <MisDispositivos embebido />

      {!DEMO_PUBLICA && <button type="button" className="btn sec grande" onClick={() => { cerrarSesion() }}>Cerrar sesión</button>}

      {hoja === 'password' && <HojaPassword onCerrar={() => setHoja(null)} onListo={() => { setHoja(null); setAviso('Contraseña actualizada.') }} />}
      {hoja === 'email' && <HojaEmail actual={email} onCerrar={() => setHoja(null)} />}
    </Tarjeta>
  )
}

function HojaPassword({ onCerrar, onListo }: { onCerrar: () => void; onListo: () => void }) {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [codigo, setCodigo] = useState('')
  const [pideCodigo, setPideCodigo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState('')
  const [cargando, setCargando] = useState(false)

  const pedirCodigo = async () => {
    const r = await pedirCodigoReautenticacion()
    if (r.ok) { setPideCodigo(true); setInfo('Te hemos enviado un código a tu correo.') } else setError(r.error)
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const err = validarCambioPassword(p1, p2) ?? (pideCodigo ? validarCodigo(codigo) : null)
    setError(err)
    if (err) return
    setCargando(true)
    const r = await cambiarPasswordCuenta(p1, pideCodigo ? codigo.trim() : undefined)
    if (r.ok) { setCargando(false); onListo(); return }
    if (r.reautenticar && !pideCodigo) await pedirCodigo()
    else setError(r.error)
    setCargando(false)
  }

  return (
    <Hoja titulo="Cambiar contraseña" onCerrar={onCerrar}>
      <form className="auth-form" onSubmit={enviar} noValidate>
        <Campo id="cta-p1" etiqueta="Nueva contraseña" type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} ayuda="Mínimo 8 caracteres, con al menos una letra y un número." />
        <Campo id="cta-p2" etiqueta="Repetir contraseña" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} />
        {pideCodigo && (
          <Campo id="cta-codigo" etiqueta="Código del correo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))}
            ayuda="Por seguridad, te hemos enviado un código de 6 dígitos a tu correo." extra={<button type="button" className="btn sec peq" onClick={() => void pedirCodigo()}>Enviar otro código</button>} />
        )}
        {info && <p className="aviso ok" role="status">{info}</p>}
        {error && <p className="aviso error" role="alert">{error}</p>}
        <button className="btn block grande" type="submit" disabled={cargando}>{cargando ? 'Guardando…' : pideCodigo ? 'Confirmar y cambiar' : 'Guardar contraseña'}</button>
      </form>
    </Hoja>
  )
}

function HojaEmail({ actual, onCerrar }: { actual: string; onCerrar: () => void }) {
  const [nuevo, setNuevo] = useState('')
  const [repetir, setRepetir] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)
  const [enviado, setEnviado] = useState('')

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    const err = validarCambioEmail(actual, nuevo, repetir)
    setError(err)
    if (err) return
    setCargando(true)
    const r = await cambiarEmailCuenta(nuevo)
    setCargando(false)
    if (r.ok) setEnviado(nuevo.trim()); else setError(r.error)
  }

  if (enviado) {
    return (
      <Hoja titulo="Cambiar correo" onCerrar={onCerrar}>
        <p className="aviso ok" role="status">Te hemos enviado un enlace a <strong>{enviado}</strong>. Ábrelo para confirmar el cambio.</p>
        <small>Hasta que lo confirmes sigues entrando con {actual}. Conservas tu plan (también el Pro) y todo tu historial.</small>
        <button className="btn block grande" onClick={onCerrar}>Entendido</button>
      </Hoja>
    )
  }
  return (
    <Hoja titulo="Cambiar correo" onCerrar={onCerrar}>
      <form className="auth-form" onSubmit={enviar} noValidate>
        <p className="aviso ok" role="note">Conservas tu plan (también el Pro) y todo tu historial: partidos, nivel, amigos y logros van con tu cuenta, no con el correo.</p>
        <Campo id="cta-email" etiqueta="Correo nuevo" type="email" autoComplete="email" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
        <Campo id="cta-email2" etiqueta="Repetir correo nuevo" type="email" autoComplete="email" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
        {error && <p className="aviso error" role="alert">{error}</p>}
        <button className="btn block grande" type="submit" disabled={cargando}>{cargando ? 'Enviando…' : 'Enviar enlace de confirmación'}</button>
      </form>
    </Hoja>
  )
}
