import { useClubesDisponible } from '../data/clubes'
import { useCoachDisponible } from '../data/coach'
import { useCallback, useEffect, useState } from 'react'
import { Tarjeta } from './Tarjeta'
import { Interruptor } from './ControlesEmision'
import { useToast } from './Toast'
import { useChatDisponible } from '../data/chat'
import { useSocialDisponible } from '../data/socialEstado'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { porConfirmar } from '../lib/confirmacion'
import {
  activarAvisos, cargarEstadoAvisos, desactivarAvisos, guardarPreferencias, type EstadoAvisos, type PreferenciasAvisos,
} from '../lib/push'
import { clave as claveAlmacen } from '../lib/entorno'

function useAvisos() {
  const [estado, setEstado] = useState<EstadoAvisos>({ tipo: 'cargando' })
  const recargar = useCallback(() => { void cargarEstadoAvisos().then(setEstado).catch(() => setEstado({ tipo: 'no-disponible' })) }, [])
  useEffect(recargar, [recargar])
  return { estado, recargar }
}

const TIPOS: { clave: keyof PreferenciasAvisos; titulo: string; ayuda: string }[] = [
  { clave: 'confirmaciones', titulo: 'Confirmaciones', ayuda: 'Cuando te piden confirmar un resultado, o responden al tuyo.' },
  { clave: 'partidos', titulo: 'Partidos abiertos', ayuda: 'Alguien se une, falta un jugador o cambia tu partido.' },
  { clave: 'torneos', titulo: 'Torneos', ayuda: 'Empieza mañana o ya está en marcha.' },
  { clave: 'mensajes', titulo: 'Mensajes del chat', ayuda: 'Cuando alguien escribe en el chat de tus partidos y torneos.' },
  { clave: 'amigos', titulo: 'Amigos y peñas', ayuda: 'Solicitudes, invitaciones, mensajes directos y partidos de tus peñas.' },
  { clave: 'clubes', titulo: 'Mis clubes', ayuda: 'Partidos abiertos de tu nivel y torneos nuevos en los clubes que sigues (máx. 3 al día).' },
  { clave: 'coach', titulo: 'Avisos de mi coach', ayuda: 'Clases nuevas o canceladas, ejercicios, comentarios y avisos de tu coach (o de tus alumnos si eres coach).' },
  { clave: 'reservas', titulo: 'Reservas de pista', ayuda: 'El club cancela o marca pagada tu reserva, y las reservas nuevas si gestionas un club.' },
  { clave: 'retos_logros', titulo: 'Retos y logros', ayuda: 'Retos recibidos, aceptados o confirmados y logros nuevos.' },
]

/** Sección «Avisos en el móvil» del perfil: interruptor principal y los tres tipos de aviso. */
export function AvisosMovil() {
  const yo = useYo()
  const toast = useToast()
  const { estado, recargar } = useAvisos()
  const chat = useChatDisponible()
  const social = useSocialDisponible()
  const clubesOk = useClubesDisponible()
  const coachOk = useCoachDisponible()
  const [ocupado, setOcupado] = useState(false)

  if (estado.tipo === 'cargando') return null

  let cuerpo
  if (estado.tipo === 'no-disponible') {
    cuerpo = <small>Los avisos en el móvil aún no están disponibles. Los activaremos en cuanto el servidor esté listo.</small>
  } else if (estado.tipo === 'no-soportado') {
    cuerpo = <small>Este navegador no admite avisos en el móvil.</small>
  } else if (estado.tipo === 'ios-sin-instalar') {
    cuerpo = (
      <>
        <small>Añade Palazo a la pantalla de inicio para recibir avisos:</small>
        <ol className="pasos-avisos">
          <li>Toca <strong>Compartir</strong> (el cuadrado con la flecha) en Safari.</li>
          <li>Elige <strong>Añadir a pantalla de inicio</strong>.</li>
          <li>Abre Palazo desde el nuevo icono y activa los avisos aquí.</li>
        </ol>
      </>
    )
  } else if (estado.tipo === 'bloqueado') {
    cuerpo = <small>Has bloqueado los avisos de Palazo en este navegador. Actívalos desde los ajustes del sitio y vuelve aquí.</small>
  } else {
    const { activo, prefs } = estado
    const cambiarPrincipal = async (v: boolean) => {
      setOcupado(true)
      if (v) {
        const r = await activarAvisos()
        if (!r.ok) toast(r.motivo === 'permiso' ? 'No has dado permiso para los avisos.' : r.motivo === 'no-disponible' ? 'Los avisos aún no están disponibles.' : 'No se pudieron activar los avisos.')
      } else if (!(await desactivarAvisos())) toast('No se pudieron desactivar los avisos.')
      recargar()
      setOcupado(false)
    }
    const cambiarTipo = async (clave: keyof PreferenciasAvisos, v: boolean) => {
      if (!(await guardarPreferencias({ ...prefs, [clave]: v }, yo.id))) toast('No se pudo guardar la preferencia.')
      recargar()
    }
    cuerpo = (
      <>
        <Interruptor titulo="Avisos en el móvil" ayuda={estado.simulado ? 'Modo de prueba: se simulan en este dispositivo.' : 'Recibe un aviso aunque no tengas la app abierta.'} valor={activo} onChange={(v) => void cambiarPrincipal(v)} disabled={ocupado} />
        {activo && TIPOS.filter((t) => (t.clave !== 'mensajes' || chat) && (t.clave !== 'amigos' || social) && (t.clave !== 'retos_logros' || social) && ((t.clave !== 'clubes' && t.clave !== 'reservas') || clubesOk) && (t.clave !== 'coach' || coachOk)).map((t) => (
          <Interruptor key={t.clave} titulo={t.titulo} ayuda={t.ayuda} valor={prefs[t.clave]} onChange={(v) => void cambiarTipo(t.clave, v)} />
        ))}
      </>
    )
  }
  return <Tarjeta titulo="Avisos en el móvil" className="avisos-movil" tour="perfil-avisos">{cuerpo}</Tarjeta>
}

const clave = (id: string) => claveAlmacen(`palazo-avisos-invitacion-${id}`)

/** Tarjeta discreta de Inicio: invita a activar avisos cuando hay resultados por confirmar. Se puede cerrar. */
export function InvitarAvisos() {
  const yo = useYo()
  const { matches } = useStore()
  const toast = useToast()
  const { estado, recargar } = useAvisos()
  const [cerrada, setCerrada] = useState(() => { try { return localStorage.getItem(clave(yo.id)) === '1' } catch { return false } })
  const [ocupado, setOcupado] = useState(false)
  const pendientes = porConfirmar(matches, yo.id).length
  if (cerrada || !pendientes || estado.tipo !== 'listo' || estado.activo) return null

  const cerrar = () => { try { localStorage.setItem(clave(yo.id), '1') } catch { /* idem */ } setCerrada(true) }
  const activar = async () => {
    setOcupado(true)
    const r = await activarAvisos()
    setOcupado(false)
    if (r.ok) { toast('Avisos activados'); recargar() } else toast(r.motivo === 'permiso' ? 'No has dado permiso para los avisos.' : 'No se pudieron activar los avisos.')
  }
  return (
    <Tarjeta className="invitar-avisos">
      <small>Tienes resultados por confirmar. ¿Quieres que te avisemos en el móvil cuando te pidan algo?</small>
      <div className="fila-botones">
        <button className="btn peq" disabled={ocupado} onClick={() => void activar()}>Activar avisos</button>
        <button className="btn sec peq" onClick={cerrar}>Ahora no</button>
      </div>
    </Tarjeta>
  )
}
