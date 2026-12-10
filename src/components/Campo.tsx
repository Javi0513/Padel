import { useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string
  etiqueta: string
  error?: string | null
  ayuda?: ReactNode
  extra?: ReactNode
  ref?: Ref<HTMLInputElement>
}

/** Campo de formulario accesible con mensaje de error bajo el input. */
export function Campo({ id, etiqueta, error, ayuda, extra, type, ...input }: Props) {
  const [visible, setVisible] = useState(false)
  const esPassword = type === 'password'
  const desc = [error ? `${id}-error` : '', ayuda ? `${id}-ayuda` : '', extra ? `${id}-extra` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className={`campo${error ? ' con-error' : ''}`}>
      <label htmlFor={id}><span>{etiqueta}</span></label>
      {esPassword ? (
        <div className="campo-password">
          <input id={id} aria-invalid={error ? true : undefined} aria-describedby={desc} {...input} type={visible ? 'text' : 'password'} />
          <button type="button" className="ver-password" onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-pressed={visible} aria-controls={id}>
            {visible ? <OjoTachado /> : <Ojo />}
          </button>
        </div>
      ) : (
        <input id={id} aria-invalid={error ? true : undefined} aria-describedby={desc} type={type} {...input} />
      )}
      {extra && <div id={`${id}-extra`}>{extra}</div>}
      {ayuda && <small id={`${id}-ayuda`}>{ayuda}</small>}
      {error && <small id={`${id}-error`} className="error-campo" role="alert">{error}</small>}
    </div>
  )
}

function Ojo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function OjoTachado() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.6 5.1A10.7 10.7 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /><path d="m2 2 20 20" />
    </svg>
  )
}
