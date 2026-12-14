import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Tarjeta } from './Tarjeta'
import { avisar } from '../data/avisos'
import { cerrarSesion, cerrarSesionRevocada } from '../data/authStore'
import { registrarDispositivo, revocarDispositivo, useDispositivos } from '../data/dispositivos'
import { usePlan } from '../hooks'
import { textoUltimaVez } from '../lib/dispositivos'
import { textoDispositivos } from '../lib/planes'

/** Comprobación periódica del dispositivo (al abrir, al volver a primer plano y cada pocos minutos). Solo con sesión. */
const CADA_MS = 3 * 60 * 1000

export function GestorDispositivos() {
  const p = usePlan()
  const d = useDispositivos()
  const { pathname } = useLocation()
  const limite = p.limites.dispositivos
  useEffect(() => {
    void registrarDispositivo(limite)
    const t = setInterval(() => void registrarDispositivo(limite), CADA_MS)
    const alVolver = () => { if (document.visibilityState === 'visible') void registrarDispositivo(limite) }
    document.addEventListener('visibilitychange', alVolver)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', alVolver) }
  }, [limite])
  useEffect(() => {
    if (d.estado !== 'revocado') return
    avisar('Se ha cerrado la sesión en este dispositivo desde otro.')
    cerrarSesionRevocada()
  }, [d.estado])
  // Al volver de «Planes» (p. ej. tras empezar la prueba) se comprueba de nuevo
  useEffect(() => { if (pathname !== '/planes' && d.estado === 'limite') void registrarDispositivo(limite) }, [pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  if (d.estado !== 'limite' || pathname === '/planes') return null
  return <BloqueoDispositivos />
}

function FilaDispositivo({ nombre, ultimaVez, actual, accion }: { nombre: string; ultimaVez: string; actual?: boolean; accion?: React.ReactNode }) {
  return (
    <div className="fila-dispositivo">
      <span><strong>{nombre}{actual && <span className="etiqueta" style={{ marginLeft: 6 }}>Este dispositivo</span>}</strong><small className="suave">Última vez: {textoUltimaVez(ultimaVez)}</small></span>
      {accion}
    </div>
  )
}

/** Pantalla amable que bloquea la app cuando la cuenta ya está abierta en el máximo de dispositivos de su plan. */
function BloqueoDispositivos() {
  const p = usePlan()
  const d = useDispositivos()
  const [ocupado, setOcupado] = useState<string | null>(null)
  const t = textoDispositivos(p.plan)
  const cerrarEn = async (id: string) => { setOcupado(id); await revocarDispositivo(id, p.limites.dispositivos); setOcupado(null) }
  return (
    <div className="bloqueo-dispositivos" role="dialog" aria-modal="true" aria-label={t.titulo} data-tour="bloqueo-dispositivos">
      <div>
        <h1>{t.titulo}</h1>
        <p className="suave">{t.texto}</p>
        <div className="lista-dispositivos">
          {d.lista.map((x) => (
            <FilaDispositivo key={x.id} nombre={x.nombre} ultimaVez={x.ultimaVez} accion={
              <button className="btn sec peq" disabled={ocupado !== null} onClick={() => void cerrarEn(x.id)} aria-label={`Cerrar sesión en ${x.nombre}`}>{ocupado === x.id ? 'Cerrando…' : 'Cerrar sesión en ese dispositivo'}</button>
            } />
          ))}
        </div>
        {!p.pro && <Link className="btn" to="/planes">Hazte Pro (hasta 5 dispositivos)</Link>}
        <button className="btn sec" onClick={() => cerrarSesion()}>Cerrar sesión aquí</button>
      </div>
    </div>
  )
}

/** Perfil → «Mis dispositivos»: dónde está abierta la cuenta y cerrar sesión en los demás. */
export function MisDispositivos({ embebido = false }: { embebido?: boolean }) {
  const p = usePlan()
  const d = useDispositivos()
  const [ocupado, setOcupado] = useState<string | null>(null)
  useEffect(() => { void registrarDispositivo(p.limites.dispositivos) }, [p.limites.dispositivos])
  if (d.estado === 'desconocido' && d.lista.length === 0) return null
  const cerrarEn = async (id: string) => { setOcupado(id); await revocarDispositivo(id, p.limites.dispositivos); setOcupado(null); avisar('Sesión cerrada en ese dispositivo') }
  const cuerpo = (
    <>
      <small>Tu cuenta {p.pro ? 'Pro' : 'Gratis'} puede estar abierta en {p.limites.dispositivos} dispositivos a la vez ({d.lista.length} en uso).</small>
      <div className="lista-dispositivos">
        {d.lista.map((x) => (
          <FilaDispositivo key={x.id} nombre={x.nombre} ultimaVez={x.ultimaVez} actual={x.id === d.miId} accion={x.id === d.miId ? undefined : (
            <button className="btn sec peq" disabled={ocupado !== null} onClick={() => void cerrarEn(x.id)} aria-label={`Cerrar sesión en ${x.nombre}`}>{ocupado === x.id ? 'Cerrando…' : 'Cerrar sesión'}</button>
          )} />
        ))}
      </div>
    </>
  )
  if (embebido) return <section className="cuenta-seccion" aria-label="Mis dispositivos" data-tour="perfil-dispositivos"><h3>Mis dispositivos</h3>{cuerpo}</section>
  return <Tarjeta titulo="Mis dispositivos" tour="perfil-dispositivos">{cuerpo}</Tarjeta>
}
