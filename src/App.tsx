import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { BottomNav } from './components/BottomNav'
import { cerrarSesion, cuentaActual, useAuth, useRemoto } from './data/authStore'
import { modoRemoto } from './lib/supabase'
import { NuevaPassword } from './pages/NuevaPassword'
import { programarRefresco } from './data/sync'
import { useStore } from './data/store'
import { useConfirmacionLocal } from './hooks'
import { Bienvenida } from './pages/Bienvenida'
import { Entrar } from './pages/Entrar'
import { Registro } from './pages/Registro'
import { Terminos } from './pages/Terminos'
import { Privacidad } from './pages/Privacidad'
import { Inicio } from './pages/Inicio'
import { Jugar } from './pages/Jugar'
import { Torneos } from './pages/Torneos'
import { TorneoDetalle } from './pages/TorneoDetalle'
import { ImprimirTorneo } from './pages/ImprimirTorneo'
import { Liga } from './pages/Liga'
import { Directo } from './pages/Directo'
import { EmitirConfig, EmitirPartido } from './pages/Emitir'
import { VerDirecto } from './pages/VerDirecto'
import { Programar } from './pages/Programar'
import { Anotar, EmpezarProgramado } from './pages/Anotar'
import { VerEquipo } from './pages/VerEquipo'
import { ResultadoImportar } from './pages/ResultadoImportar'
import { Perfil } from './pages/Perfil'
import { JugadorPagina } from './pages/Jugador'
import { Resumen } from './pages/Resumen'
import { ChatSala } from './pages/ChatSala'
import { Amigos } from './pages/Amigos'
import { Logros } from './pages/Logros'
import { RetoPagina, Retos } from './pages/Reto'
import { GestorLogros } from './components/Logros'
import { Mensajes } from './pages/Mensajes'
import { Penas } from './pages/Penas'
import { PenaPagina, PenaUnirse } from './pages/Pena'
import { fijarUsuarioSocial } from './data/social'
import { fijarUsuarioClubes } from './data/clubes'
import { fijarUsuarioCoach } from './data/coach'
import { CoachPanel } from './pages/Coach'
import { CoachAlumno, CoachGrupo } from './pages/CoachDetalle'
import { CoachPublico, CoachUnirse } from './pages/CoachPublico'
import { MiCoach } from './pages/MiCoach'
import { Clubes } from './pages/Clubes'
import { ClubForm } from './pages/ClubForm'
import { ClubPagina } from './pages/ClubPagina'
import { ReservarPista } from './pages/ReservarPista'
import { MisReservas } from './pages/MisReservas'
import { GestorReservas } from './pages/GestorReservas'
import { GuiaUso } from './pages/GuiaUso'
import { GestorTutorial } from './components/GestorTutorial'
import { Planes } from './pages/Planes'
import { Admin } from './pages/Admin'
import { QuienHayDetras } from './pages/QuienHayDetras'
import { GestorDispositivos } from './components/Dispositivos'
import { GestorLimite } from './components/AvisoLimite'

export function App() {
  const { pathname } = useLocation()
  const auth = useAuth()
  useStore() // re-evalúa la sesión si cambia el store de jugadores
  const sesion = cuentaActual(auth)
  const remoto = useRemoto()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useConfirmacionLocal()
  const playerId = sesion?.playerId ?? null
  useEffect(() => { fijarUsuarioSocial(playerId); fijarUsuarioClubes(playerId); fijarUsuarioCoach(playerId) }, [playerId])

  if (modoRemoto) {
    if (!remoto.listo) return <div className="app sin-nav"><main><p className="aviso" role="status">Cargando…</p></main></div>
    if (remoto.recuperando && auth.sesion) return <div className="app sin-nav"><main><NuevaPassword /></main></div>
    if (auth.sesion && !sesion) {
      // Hay sesión pero no se pudo cargar el perfil (sin conexión o error): reintentar o salir.
      return (
        <div className="app sin-nav"><main><div className="auth-pagina">
          <p className="aviso error" role="alert">No se pudieron cargar tus datos. Comprueba tu conexión.</p>
          <button className="btn block grande" onClick={() => programarRefresco(0)}>Reintentar</button>
          <button className="btn sec block" onClick={cerrarSesion}>Cerrar sesión</button>
        </div></main></div>
      )
    }
  }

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
            <Route path="/quien-hay-detras" element={<QuienHayDetras />} />
            <Route path="/directo/ver/:id" element={<VerDirecto />} />
          <Route path="/directo/equipo/:id/:token" element={<VerEquipo />} />
          <Route path="/directo/anotar/:cfg" element={<Anotar />} />
          <Route path="/directo/programar" element={<Programar />} />
          <Route path="/directo/programado/:id" element={<EmpezarProgramado />} />
          <Route path="/directo/resultado/:data" element={<ResultadoImportar />} />
            <Route path="/directo/equipo/:id/:token" element={<VerEquipo />} />
            <Route path="/directo/anotar/:cfg" element={<Anotar />} />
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
          <Route path="/quien-hay-detras" element={<QuienHayDetras />} />
          <Route path="/jugar" element={<Jugar />} />
          <Route path="/torneos" element={<Torneos />} />
          <Route path="/torneos/:id" element={<TorneoDetalle />} />
          <Route path="/torneos/:id/imprimir" element={<ImprimirTorneo />} />
          <Route path="/liga/:id" element={<Liga />} />
          <Route path="/directo" element={<Directo />} />
          <Route path="/directo/emitir" element={<EmitirConfig />} />
          <Route path="/directo/ver/:id" element={<VerDirecto />} />
          <Route path="/directo/equipo/:id/:token" element={<VerEquipo />} />
          <Route path="/directo/anotar/:cfg" element={<Anotar />} />
          <Route path="/directo/programar" element={<Programar />} />
          <Route path="/directo/programado/:id" element={<EmpezarProgramado />} />
          <Route path="/directo/resultado/:data" element={<ResultadoImportar />} />
          <Route path="/directo/:id" element={<VerDirecto />} />
          <Route path="/directo/:id/emitir" element={<EmitirPartido />} />
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/guia" element={<GuiaUso />} />
          <Route path="/planes" element={<Planes />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/jugador/:id" element={<JugadorPagina />} />
          <Route path="/partido/:id" element={<Resumen />} />
          <Route path="/chat/:tipo/:id" element={<ChatSala />} />
          <Route path="/amigos" element={<Amigos />} />
          <Route path="/retos" element={<Retos />} />
          <Route path="/reto/:id" element={<RetoPagina />} />
          <Route path="/logros" element={<Logros />} />
          <Route path="/mensajes" element={<Mensajes />} />
          <Route path="/clubes" element={<Clubes />} />
          <Route path="/clubes/nuevo" element={<ClubForm />} />
          <Route path="/clubes/:id" element={<ClubPagina />} />
          <Route path="/clubes/:id/editar" element={<ClubForm />} />
          <Route path="/clubes/:id/reservar" element={<ReservarPista />} />
          <Route path="/clubes/:id/reservas" element={<GestorReservas />} />
          <Route path="/reservas" element={<MisReservas />} />
          <Route path="/penas" element={<Penas />} />
          <Route path="/pena/unirse/:codigo" element={<PenaUnirse />} />
          <Route path="/pena/:id" element={<PenaPagina />} />
          <Route path="/coach" element={<CoachPanel />} />
          <Route path="/coach/unirse/:codigo" element={<CoachUnirse />} />
          <Route path="/coach/alumno/:id" element={<CoachAlumno />} />
          <Route path="/coach/grupo/:id" element={<CoachGrupo />} />
          <Route path="/coach/:id" element={<CoachPublico />} />
          <Route path="/mi-coach" element={<MiCoach />} />
          <Route path="*" element={<Inicio />} />
        </Routes>
      </main>
      <BottomNav />
      <GestorLogros />
      <GestorTutorial />
      <GestorLimite />
      <GestorDispositivos />
    </div>
  )
}
