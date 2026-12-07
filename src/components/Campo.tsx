import type { InputHTMLAttributes, ReactNode, Ref } from 'react'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string
  etiqueta: string
  error?: string | null
  ayuda?: ReactNode
  extra?: ReactNode
  ref?: Ref<HTMLInputElement>
}

/** Campo de formulario accesible con mensaje de error bajo el input. */
export function Campo({ id, etiqueta, error, ayuda, extra, ...input }: Props) {
  const desc = [error ? `${id}-error` : '', ayuda ? `${id}-ayuda` : '', extra ? `${id}-extra` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className={`campo${error ? ' con-error' : ''}`}>
      <label htmlFor={id}><span>{etiqueta}</span></label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={desc} {...input} />
      {extra && <div id={`${id}-extra`}>{extra}</div>}
      {ayuda && <small id={`${id}-ayuda`}>{ayuda}</small>}
      {error && <small id={`${id}-error`} className="error-campo" role="alert">{error}</small>}
    </div>
  )
}
