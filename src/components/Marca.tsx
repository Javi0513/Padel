import { APP_NAME, LOGO_ICON } from '../brand'

/** Nombre de marca: "JAVI" en cromo y "AI" en neón. */
export function Marca({ className = '' }: { className?: string }) {
  const m = APP_NAME.match(/^(.*?)(AI)(.*)$/i)
  if (!m) return <span className={`marca ${className}`}>{APP_NAME}</span>
  return (
    <span className={`marca ${className}`} aria-label={APP_NAME}>
      <span className="cromo" aria-hidden="true">{m[1].toUpperCase()}</span>
      <span className="marca-ai" aria-hidden="true">{m[2].toUpperCase()}</span>
      {m[3].trim() && <span className="marca-resto" aria-hidden="true">{m[3].trim().toUpperCase()}</span>}
    </span>
  )
}

export function Logo({ size = 36 }: { size?: number }) {
  return <img className="logo" src={LOGO_ICON} width={size} height={size} alt="" style={{ width: size, height: size, borderRadius: size > 60 ? 22 : 10 }} />
}
