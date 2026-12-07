import { createRoot } from 'react-dom/client'
import { Novedades } from './components/Novedades'
import { NOVEDADES, type Novedad } from './data/novedades'
import { leerAjustes, movimientoReducido } from './lib/inicio'
import { guardarVersionVista, historialCompleto, versionDeLaApp } from './lib/novedades'
import { decisionNovedades } from './novedadesArranque'

let activo = false

function montar(entradas: Novedad[], hayMas: boolean, modo: 'entrada' | 'historial', alCerrar?: () => void) {
  if (activo) return
  activo = true
  const cont = document.createElement('div')
  document.body.appendChild(cont)
  const raiz = createRoot(cont)
  const cerrar = () => { raiz.unmount(); cont.remove(); activo = false; alCerrar?.() }
  raiz.render(
    <Novedades
      entradas={entradas} hayMas={hayMas} modo={modo} todas={historialCompleto(NOVEDADES)}
      sonido={leerAjustes().sonido} reducido={movimientoReducido()} onCerrar={cerrar}
    />,
  )
}

/** Tras la intro (o al cargar, si no hay intro): enseña las novedades pendientes, si las hay. Al cerrar guarda la versión. */
export function iniciarNovedades() {
  const d = decisionNovedades
  if (d.accion !== 'mostrar') return
  montar(d.entradas, d.hayMas, 'entrada', () => guardarVersionVista(versionDeLaApp()))
}

/** Botón «Ver novedades» de Perfil: historial completo, sin animación larga ni sonido. */
export function verNovedadesAhora() {
  montar([], false, 'historial')
}
