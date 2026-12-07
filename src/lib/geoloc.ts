const esIOS = () =>
  typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

/** Mensaje claro en español para un error de geolocalización. */
export function mensajeErrorGeo(err: Pick<GeolocationPositionError, 'code'> | null, ios = esIOS()): string {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return 'La ubicación solo funciona en una conexión segura (https).'
  switch (err?.code) {
    case 1:
      return ios
        ? 'Permiso de ubicación denegado. Actívala en Ajustes › Privacidad › Localización › Safari (o la app).'
        : 'Permiso de ubicación denegado. Actívalo en los ajustes del navegador para este sitio.'
    case 2: return 'No se pudo determinar tu posición. Comprueba que la ubicación del dispositivo está activada.'
    case 3: return 'Se agotó el tiempo buscando tu ubicación. Inténtalo de nuevo.'
    default: return 'No se pudo obtener tu ubicación.'
  }
}

export const MSG_GEO_NO_DISPONIBLE = 'Tu navegador no admite geolocalización.'
