/** Trofeo de pádel (dibujo propio): copa lima con una pala y una pelota blancas. */
export function TrofeoPadel({ className = '' }: { className?: string }) {
  const agujeros: [number, number][] = []
  for (let y = -10; y <= 10; y += 6.5) for (let x = -8; x <= 8; x += 6.5) if ((x / 11) ** 2 + (y / 15) ** 2 < 1) agujeros.push([x, y])
  return (
    <svg className={`trofeo ${className}`} viewBox="0 0 120 150" role="img" aria-label="Trofeo del torneo">
      <defs>
        <linearGradient id="trofeo-lima" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#D4FF5A" />
          <stop offset="0.55" stopColor="#A6F800" />
          <stop offset="1" stopColor="#6FB400" />
        </linearGradient>
      </defs>
      {/* asas */}
      <path d="M31 28 C6 26 6 62 36 70" fill="none" stroke="url(#trofeo-lima)" strokeWidth="7" strokeLinecap="round" />
      <path d="M89 28 C114 26 114 62 84 70" fill="none" stroke="url(#trofeo-lima)" strokeWidth="7" strokeLinecap="round" />
      {/* copa */}
      <path d="M28 16 H92 V50 C92 80 78 94 60 98 C42 94 28 80 28 50 Z" fill="url(#trofeo-lima)" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M28 16 H92" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="4" strokeLinecap="round" />
      {/* pie */}
      <path d="M52 98 H68 L72 120 H48 Z" fill="url(#trofeo-lima)" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="2" strokeLinejoin="round" />
      <rect x="34" y="120" width="52" height="9" rx="3" fill="#fff" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="2" />
      <rect x="26" y="129" width="68" height="13" rx="4" fill="url(#trofeo-lima)" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="2" />
      {/* pala */}
      <g transform="translate(57 46) rotate(-22)">
        <rect x="-3.2" y="14" width="6.4" height="22" rx="3" fill="#fff" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="1.2" />
        <ellipse cx="0" cy="0" rx="13" ry="17" fill="#fff" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="1.6" />
        {agujeros.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.5" fill="#6FB400" />)}
      </g>
      {/* pelota */}
      <circle cx="80" cy="74" r="9" fill="#fff" stroke="var(--trofeo-borde, #3B7500)" strokeWidth="1.6" />
      <path d="M72.5 70 C77 74 77 78 73 81 M87 68 C83 72 84 77 88 80" fill="none" stroke="#6FB400" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
