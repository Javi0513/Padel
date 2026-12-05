import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { BottomNav } from './components/BottomNav'
import { cuentaActual, useAuth } from './data/authStore'
import { useStore } from './data/store'
import { Bienvenida } from './pages/Bienvenida'
import { Entrar } from './pages/Entrar'
import { Registro } from './pages/Registro'
import { Terminos } from './pages/Terminos'
import { Privacidad } from './pages/Privacidad'
import { Inicio } from './pages/Inicio'
import { Jugar } from './pages/Jugar'
import { Torneos } from './pages/Torneos'
import { TorneoDetalle } from './pages/TorneoDetalle'
import { Liga } from './pages/Liga'
import { Directo } from './pages/Directo'
import { EmitirConfig, EmitirPartido } from './pages/Emitir'
import { VerDirecto } from './pages/VerDirecto'
import { Perfil } from './pages/Perfil'
import { JugadorPagina } from './pages/Jugador'
import { Resumen } from './pages/Resumen'

export function App() {
  const { pathname } = useLocation()
  const auth = useAuth()
  useStore() // re-evalúa la sesión si cambia el store de jugadores
  const sesion = cuentaActual(auth)
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  if (!sesion) {
    return (
      <div className="app sin-nav">
        <main>
          <Routes>
            <Route path="/bienvenida" element={<Bienvenida />} />
            <Route path="/registro" element={<Registro />} />
            <Route path="/entrar" element={<Entrar />} />
            <Route path="/terminos" element={<Terminos />} />
            <Route path="/privacidad" element={<Privacidad />} />
            <Route path="/directo/ver/:id" element={<VerDirecto />} />
            <Route path="*" element={<Navigate to="/bienvenida" replace />} />
          </Routes>
        </main>
      </div>
    )
  }
  return (
    <div className="app">
      <main>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/bienvenida" element={<Navigate to="/" replace />} />
          <Route path="/registro" element={<Navigate to="/" replace />} />
          <Route path="/entrar" element={<Navigate to="/" replace />} />
          <Route path="/terminos" element={<Terminos />} />
          <Route path="/privacidad" element={<Privacidad />} />
          <Route path="/jugar" element={<Jugar />} />
          <Route path="/torneos" element={<Torneos />} />
          <Route path="/torneos/:id" element={<TorneoDetalle />} />
          <Route path="/liga/:id" element={<Liga />} />
          <Route path="/directo" element={<Directo />} />
          <Route path="/directo/emitir" element={<EmitirConfig />} />
          <Route path="/directo/ver/:id" element={<VerDirecto />} />
          <Route path="/directo/:id" element={<VerDirecto />} />
          <Route path="/directo/:id/emitir" element={<EmitirPartido />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/jugador/:id" element={<JugadorPagina />} />
          <Route path="/partido/:id" element={<Resumen />} />
          <Route path="*" element={<Inicio />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  )
}
