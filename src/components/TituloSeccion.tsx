import type { ElementType, ReactNode } from 'react'

/** Arco "swoosh" verde inspirado en el logo. */
export function Swoosh() {
  return (
    <svg className="swoosh" viewBox="0 0 64 8" width="56" height="7" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="swoosh-g" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--neon-2)', stopOpacity: 0.25 }} />
          <stop offset="0.45" style={{ stopColor: 'var(--accent)' }} />
          <stop offset="1" style={{ stopColor: 'var(--accent)', stopOpacity: 0.9 }} />
        </linearGradient>
      </defs>
      <path d="M1 6.5 C 14 1.5, 40 0.5, 63 3" fill="none" stroke="url(#swoosh-g)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}

export function TituloSeccion({ children, como: Tag = 'h2', className = '' }: { children: ReactNode; como?: ElementType; className?: string }) {
  return (
    <Tag className={`titulo-seccion ${className}`}>
      <span>{children}</span>
      <Swoosh />
    </Tag>
  )
}
