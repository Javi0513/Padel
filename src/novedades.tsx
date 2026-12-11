import { createRoot } from 'react-dom/client'
import { Novedades } from './components/Novedades'
import { NOVEDADES, type Novedad } from './data/novedades'
import { leerAjustes, movimientoReducido } from './lib/inicio'
import { guardarVersionVista, historialCompleto, versionDeLaApp, versionDesdeArranque } from './lib/novedades'
import { bloquearSuperposicion, pedirTutorialNovedades } from './lib/tutorialEstado'
import { tutorialesDeVersiones } from './lib/tutorial'
import { TUTORIALES } from './data/tutoriales'
import { decisionNovedades } from './novedadesArranque'

let activo = false

function montar(entradas: Novedad[], hayMas: boolean, modo: 'entrada' | 'historial', alCerrar?: (verTutorial: boolean) => void, conTutorial = false) {
  if (activo) return
  activo = true
  const liberar = bloquearSuperposicion()
  const cont = document.createElement('div')
  document.body.appendChild(cont)
  const raiz = createRoot(cont)
  const cerrar = (ver = false) => { raiz.unmount(); cont.remove(); activo = false; alCerrar?.(ver); liberar() }
  raiz.render(
    <Novedades
      entradas={entradas} hayMas={hayMas} modo={modo} todas={historialCompleto(NOVEDADES)}
      conTutorial={conTutorial} sonido={leerAjustes().sonido} reducido={movimientoReducido()} onCerrar={cerrar}
    />,
  )
}

/** Tras la intro (o al cargar, si no hay intro): enseña las novedades pendientes, si las hay. Al cerrar guarda la versión. */
export function iniciarNovedades() {
  const d = decisionNovedades
  if (d.accion !== 'mostrar') return
  const desde = versionDesdeArranque()
  const hay = !!desde && tutorialesDeVersiones(desde, versionDeLaApp(), TUTORIALES).length > 0
  montar(d.entradas, d.hayMas, 'entrada', (ver) => {
    guardarVersionVista(versionDeLaApp())
    if (ver && desde) pedirTutorialNovedades(desde)
  }, hay)
}

/** Botón «Ver novedades» de Perfil: historial completo, sin animación larga ni sonido. */
export function verNovedadesAhora() {
  montar([], false, 'historial')
}
