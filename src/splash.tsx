import { createRoot } from 'react-dom/client'
import { SplashInicio } from './components/SplashInicio'
import { decidirInicio, leerAjustes, movimientoReducido } from './lib/inicio'

let activo = false

function montar(sonido: boolean) {
  if (activo) return
  activo = true
  const cont = document.createElement('div')
  document.body.appendChild(cont)
  const raiz = createRoot(cont)
  const cerrar = () => { raiz.unmount(); cont.remove(); activo = false }
  raiz.render(<SplashInicio reducido={movimientoReducido()} sonido={sonido} onFin={() => queueMicrotask(cerrar)} />)
}

/** Arranque en frío: muestra la animación si toca (ver lib/inicio.ts). Se llama una vez, antes de pintar la app. */
export function iniciarSplash() {
  const d = decidirInicio()
  if (d.mostrar) montar(d.ajustes.sonido)
}

/** Botón «Ver ahora» de Perfil: reproduce la animación con los ajustes actuales (la pulsación sirve de gesto para el audio). */
export function verSplashAhora() {
  montar(leerAjustes().sonido)
}
