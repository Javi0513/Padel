import './novedadesArranque' // debe ir primero: lee el estado previo antes de que el store cree datos
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import { AvisoVersion } from './components/AvisoVersion'
import { FranjaDemo } from './components/FranjaDemo'
import { DEMO_PUBLICA } from './lib/entorno'
import { ToastProvider } from './components/Toast'
import { iniciarSync } from './data/sync'
import { iniciarNovedades } from './novedades'
import { iniciarSplash } from './splash'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/barlow-condensed/latin-700-italic.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import './styles.css'
import './planes.css'
import './admin.css'
import './categorias.css'
import './coach.css'

iniciarSplash(iniciarNovedades) // animación de inicio (arranque en frío, una vez por sesión) y, justo después, novedades si hay
iniciarSync() // no hace nada si la app se compiló sin variables de Supabase

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        {DEMO_PUBLICA && <FranjaDemo />}
        <App />
        {!DEMO_PUBLICA && <AvisoVersion />}
      </ToastProvider>
    </HashRouter>
  </StrictMode>,
)
