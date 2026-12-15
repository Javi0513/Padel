const PATHS: Record<string, string> = {
  inicio: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  jugar: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-7 9c3 1.5 11 1.5 14 0M5 12c3-1.5 11-1.5 14 0',
  torneos: 'M7 4h10v4a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 13v4M8 21h8M10 17h4',
  directo: 'M4 6h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM17 10l5-3v10l-5-3',
  perfil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  pin: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  mas: 'M12 5v14M5 12h14',
  atras: 'M15 5l-7 7 7 7',
  expandir: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  volumen: 'M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  silencio: 'M11 5L6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6',
  sincamara: 'M4 6h9a2 2 0 0 1 2 2v7M15 15v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2M17 10l5-3v10l-3-2M3 3l18 18',
  compartir: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6',
  copiar: 'M9 9h11v11H9zM5 15V4h11',
  papelera: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  rec: 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z',
  pausa: 'M9 5v14M15 5v14',
  stop: 'M7 7h10v10H7z',
  jugada: 'M5 21V4M5 4h13l-3 4.5 3 4.5H5',
  ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  ocultar: 'M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-2.6 3.4M6.5 7.5A14 14 0 0 0 2.5 12c1 2 4.500 6 9.500 6a9 9 0 0 0 3.300-.6M9.900 9.900a3 3 0 0 0 4.200 4.200',
  ver: 'M2.500 12C3.500 10 7 6 12 6s8.500 4 9.500 6c-1 2-4.500 6-9.500 6S3.500 14 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  fin: 'M5 13l4 4L19 7',
  play: 'M8 5l11 7-11 7z',
  chat: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z',
  enviar: 'M4 12l16-8-6 16-3-7z',
  espadas: 'M5 4l10 10M19 4L9 14M13 12l6 6M11 12l-6 6M15 18l3 3M9 18l-3 3',
  estrella: 'M12 3l2.700 5.600 6.100.900-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.900z',
  lista: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  mapa: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  llamar: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  web: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  navegar: 'M3 11l18-8-8 18-2-8z',
  candado: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  patro: 'M4 5h16v14H4zM8 15l3-4 2 2.500 2-2.500 3 4',
  medalla: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.500 14L7 21l5-3 5 3-1.500-7',
}

export function Icono({ n, size = 22 }: { n: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[n] ?? ''} />
    </svg>
  )
}
