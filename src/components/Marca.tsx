import { useId } from 'react'
import { APP_NAME, BRAND } from '../brand'

/** Isotipo: pala de pádel golpeando la pelota. Vectorial, colores de marca. */
export function Isotipo({ size = 36, className = '' }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, '')
  const cr = `cr${uid}`
  const ne = `ne${uid}`
  return (
    <svg className={`isotipo ${className}`} viewBox="0 0 512 512" width={size} height={size} role="img" aria-label={APP_NAME}>
      <defs>
        <linearGradient id={cr} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.55" stopColor="#DDE2E6" />
          <stop offset="1" stopColor="#8F969C" />
        </linearGradient>
        <linearGradient id={ne} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#C6FF4A" />
          <stop offset="1" stopColor={BRAND.neon} />
        </linearGradient>
      </defs>
      <g transform="translate(15 -14)">
        <g transform="translate(282 322) rotate(35) scale(0.88)">
          <path
            fillRule="evenodd"
            fill={`url(#${ne})`}
            d="M0 -205 C92 -205 128 -145 128 -75 C128 0 76 52 26 92 L-26 92 C-76 52 -128 0 -128 -75 C-128 -145 -92 -205 0 -205 Z M-32 -140 a14 14 0 1 0 0.01 0 Z M32 -140 a14 14 0 1 0 0.01 0 Z M-58 -88 a14 14 0 1 0 0.01 0 Z M0 -88 a14 14 0 1 0 0.01 0 Z M58 -88 a14 14 0 1 0 0.01 0 Z M-32 -36 a14 14 0 1 0 0.01 0 Z M32 -36 a14 14 0 1 0 0.01 0 Z"
          />
          <path fill={BRAND.neon2} d="M-17 88 L17 88 L19 118 L-19 118 Z" />
          <rect x="-20" y="114" width="40" height="112" rx="14" fill={BRAND.neon} />
          <path d="M-20 148 L20 134 M-20 176 L20 162 M-20 204 L20 190" stroke={BRAND.bg} strokeWidth="7" strokeLinecap="round" />
        </g>
        <g stroke={`url(#${cr})`} strokeLinecap="round" strokeWidth="15" fill="none">
          <path d="M134.0 181.1 L171.7 207.3" />
          <path d="M154.1 141.6 L209.9 180.4" />
          <path d="M184.1 109.0 L221.8 135.2" />
        </g>
        <g transform="translate(100 104)">
          <circle r="57" fill={`url(#${cr})`} stroke={BRAND.bg} strokeWidth="10" />
          <path d="M-52 -14 C-24 -30 -8 4 -22 34 M52 14 C24 30 8 -4 22 -34" fill="none" stroke="#59616A" strokeWidth="10" strokeLinecap="round" transform="rotate(-25)" />
        </g>
      </g>
    </svg>
  )
}

/** Nombre de marca: "PALA" en cromo y "ZO" en neón. */
export function Marca({ className = '' }: { className?: string }) {
  return (
    <span className={`marca ${className}`} aria-label={APP_NAME}>
      <span className="cromo" aria-hidden="true">PALA</span>
      <span className="marca-zo" aria-hidden="true">ZO</span>
    </span>
  )
}

/** Isotipo con esquinas redondeadas y resplandor, para cabeceras. */
export function Logo({ size = 36 }: { size?: number }) {
  return <Isotipo size={size} className="logo" />
}
