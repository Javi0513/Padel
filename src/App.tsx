import { Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { BottomNav } from './components/BottomNav'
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

export function App() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return (
    <div className="app">
      <main>
        <Routes>
          <Route path="/" element={<Inicio />} />
          <Route path="/jugar" element={<Jugar />} />
          <Route path="/torneos" element={<Torneos />} />
          <Route path="/torneos/:id" element={<TorneoDetalle />} />
          <Route path="/liga/:id" element={<Liga />} />
          <Route path="/directo" element={<Directo />} />
          <Route path="/directo/emitir" element={<EmitirConfig />} />
          <Route path="/directo/:id" element={<VerDirecto />} />
          <Route path="/directo/:id/emitir" element={<EmitirPartido />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/jugador/:id" element={<JugadorPagina />} />
          <Route path="*" element={<Inicio />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  )
}
