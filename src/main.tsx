import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import { AvisoVersion } from './components/AvisoVersion'
import { ToastProvider } from './components/Toast'
import { iniciarSync } from './data/sync'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/barlow-condensed/latin-700-italic.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import './styles.css'

iniciarSync() // no hace nada si la app se compiló sin variables de Supabase

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <ToastProvider>
        <App />
        <AvisoVersion />
      </ToastProvider>
    </HashRouter>
  </StrictMode>,
)
