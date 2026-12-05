import { useRegisterSW } from 'virtual:pwa-register/react'
import { useState } from 'react'

const CADA_MS = 30 * 60 * 1000

/** Banner «Hay una versión nueva»: se comprueba al volver a la app y cada 30 min. */
export function AvisoVersion() {
  const [cerrado, setCerrado] = useState(false)
  const {
    needRefresh: [hayNueva],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registro) {
      if (!registro) return
      const comprobar = () => { void registro.update().catch(() => { /* sin red: se reintenta luego */ }) }
      setInterval(comprobar, CADA_MS)
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') comprobar() })
      // Para pruebas y depuración
      ;(window as unknown as { __palazoComprobarVersion?: () => void }).__palazoComprobarVersion = comprobar
    },
  })
  if (!hayNueva || cerrado) return null
  return (
    <div className="aviso-version" role="alert">
      <span>Hay una versión nueva de Palazo</span>
      <button className="btn peq" onClick={() => void updateServiceWorker(true)}>Actualizar</button>
      <button className="icono-btn" aria-label="Cerrar aviso" onClick={() => setCerrado(true)}>✕</button>
    </div>
  )
}
