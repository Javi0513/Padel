import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Icono } from '../components/Icono'
import { useToast } from '../components/Toast'
import { borrarMensaje, descartarMensaje, enviarMensaje, marcarLeido, reintentarMensaje, useChatDisponible, useNoLeidos, useSala } from '../data/chat'
import { useStore } from '../data/store'
import { useSocial, useSocialDisponible } from '../data/socialEstado'
import { useCoach } from '../data/coach'
import { otroDe } from '../lib/conversaciones'
import { useYo } from '../hooks'
import {
  MAX_TEXTO, RESPUESTAS_RAPIDAS, agruparPorDia, esModeradorSala, esParticipante, participantesSala, salaDeRuta, type MensajeChat, type Sala,
} from '../lib/chat'
import { fechaCorta, hora, nombreAbreviado } from '../lib/formato'
import { modoRemoto } from '../lib/supabase'

/** Sigue el viewport visual: en el móvil el teclado lo encoge y la pantalla del chat se ajusta a él. */
function useViewportVisual() {
  const [vv, setVv] = useState<{ top: number; height: number; teclado: boolean } | null>(null)
  useEffect(() => {
    const v = window.visualViewport
    if (!v) return
    const medir = () => setVv({ top: v.offsetTop, height: v.height, teclado: window.innerHeight - v.height > 120 })
    medir()
    v.addEventListener('resize', medir)
    v.addEventListener('scroll', medir)
    return () => { v.removeEventListener('resize', medir); v.removeEventListener('scroll', medir) }
  }, [])
  return vv
}

export function ChatSala() {
  const { tipo, id } = useParams()
  const sala = salaDeRuta(tipo, id)
  return sala ? <SalaChat key={`${sala.tipo}:${sala.id}`} sala={sala} /> : <ChatNoDisponible />
}

function ChatNoDisponible({ texto = 'Este chat no existe o no está disponible.' }: { texto?: string }) {
  const nav = useNavigate()
  return (
    <div className="chat-pantalla">
      <header className="chat-cab">
        <button className="icono-btn" aria-label="Volver" onClick={() => nav('/', { replace: true })}><Icono n="atras" /></button>
        <div className="chat-titulo"><strong>Chat</strong></div>
      </header>
      <p className="vacio">{texto}</p>
    </div>
  )
}

function SalaChat({ sala }: { sala: Sala }) {
  const yo = useYo()
  const toast = useToast()
  const nav = useNavigate()
  const loc = useLocation()
  const { abiertos, torneos, players } = useStore()
  const social = useSocial()
  const socialOk = useSocialDisponible()
  const chatOk = useChatDisponible()
  const coachEst = useCoach()
  const disponible = sala.tipo === 'c' ? coachEst.disponible === true : sala.tipo === 'd' || sala.tipo === 'g' ? socialOk : chatOk
  const { mensajes, cargada, error } = useSala(sala)
  const noLeidos = useNoLeidos(sala)
  const vv = useViewportVisual()
  const [texto, setTexto] = useState('')
  const [nuevos, setNuevos] = useState(0)
  const [seleccion, setSeleccion] = useState<string | null>(null)
  const lista = useRef<HTMLDivElement>(null)
  const caja = useRef<HTMLTextAreaElement>(null)
  const enBase = useRef(true)
  const previos = useRef(0)
  const inicial = useRef(true)

  const datos = { abiertos, torneos, conversaciones: social.conversaciones, penas: social.penas, gruposClase: coachEst.grupos }
  const mapa = new Map(players.map((p) => [p.id, p]))
  const participa = esParticipante(sala, yo.id, datos, !modoRemoto)
  const moderador = esModeradorSala(sala, yo.id, datos)
  const o = sala.tipo === 'p' ? abiertos.find((x) => x.id === sala.id) : undefined
  const t = sala.tipo === 't' ? torneos.find((x) => x.id === sala.id) : undefined
  const conv = sala.tipo === 'd' ? social.conversaciones.find((c) => c.id === sala.id) : undefined
  const otro = conv ? mapa.get(otroDe(conv, yo.id) ?? '') : undefined
  const pena = sala.tipo === 'g' ? social.penas.find((x) => x.id === sala.id) : undefined
  const grupoClase = sala.tipo === 'c' ? coachEst.grupos.find((x) => x.id === sala.id) : undefined
  const titulo = grupoClase ? grupoClase.nombre : o ? `Partido del ${fechaCorta(o.fecha)} · ${hora(o.fecha)}` : t ? t.nombre : otro ? otro.nombre : pena ? `${pena.emoji} ${pena.nombre}` : 'Chat'
  const subtitulo = grupoClase ? 'Chat del grupo de clase' : o ? o.club : t ? `${t.club ? `${t.club} · ` : ''}Chat del torneo` : otro ? otro.ciudad : pena ? 'Chat de la peña' : ''
  const nParticipantes = sala.tipo === 'd' ? 0 : participantesSala(sala, datos).length

  const irAbajo = useCallback((suave: boolean) => {
    const el = lista.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: suave ? 'smooth' : 'auto' })
  }, [])

  // Nuevo mensaje: si estabas abajo (o es tuyo) baja; si no, cuenta los nuevos.
  useLayoutEffect(() => {
    if (!cargada) return
    const n = mensajes.length
    if (inicial.current) { inicial.current = false; previos.current = n; irAbajo(false); return }
    const anadidos = n - previos.current
    previos.current = n
    if (anadidos <= 0) return
    const ultimo = mensajes[n - 1]
    if (enBase.current || ultimo?.autor === yo.id) irAbajo(true)
    else setNuevos((x) => x + anadidos)
  }, [mensajes, cargada, irAbajo, yo.id])

  // Marca leído al abrir y cuando llegan mensajes estando abajo.
  useEffect(() => {
    if (cargada && participa && noLeidos > 0 && enBase.current && document.visibilityState === 'visible') marcarLeido(sala)
  }, [cargada, participa, noLeidos, sala])

  // Al encoger/estirar el viewport (teclado) se mantiene el final a la vista.
  useEffect(() => { if (enBase.current) irAbajo(false) }, [vv?.height, irAbajo])

  const alDesplazar = () => {
    const el = lista.current
    if (!el) return
    enBase.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (enBase.current) {
      setNuevos(0)
      if (noLeidos > 0) marcarLeido(sala)
    }
  }

  const enviar = (raw: string) => {
    if (!enviarMensaje(sala, raw, yo.id)) return false
    enBase.current = true
    return true
  }
  const alEnviar = (e: FormEvent) => {
    e.preventDefault()
    if (enviar(texto)) { setTexto(''); if (caja.current) caja.current.style.height = '' }
    caja.current?.focus()
  }
  const alTeclear = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Escritorio: Enter envía y Shift+Enter hace salto de línea. En pantallas táctiles Enter es salto de línea.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault()
      alEnviar(e)
    }
  }
  const autoajustar = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 120)}px` }

  const volver = () => (loc.key !== 'default' ? nav(-1) : nav(sala.tipo === 'p' ? '/jugar' : sala.tipo === 'd' ? '/mensajes' : sala.tipo === 'g' ? `/pena/${sala.id}` : sala.tipo === 'c' ? (grupoClase?.coach === yo.id ? `/coach/grupo/${sala.id}` : '/mi-coach') : `/torneos/${sala.id}`, { replace: true }))

  const existe = o !== undefined || t !== undefined || conv !== undefined || pena !== undefined || grupoClase !== undefined
  if (!existe || !participa) return <ChatNoDisponible texto={existe ? 'Solo los participantes pueden ver este chat.' : 'Este chat no existe o ya no está disponible.'} />
  if (!disponible) return <ChatNoDisponible texto="El chat aún no está disponible." />

  const grupos = agruparPorDia(mensajes)
  const estilo = vv ? { top: vv.top, height: vv.height } : undefined
  const borrar = async (m: MensajeChat) => {
    setSeleccion(null)
    toast((await borrarMensaje(sala, m.id)) ? 'Mensaje borrado' : 'No se pudo borrar el mensaje')
  }

  return (
    <div className={`chat-pantalla${vv?.teclado ? ' con-teclado' : ''}`} style={estilo}>
      <header className="chat-cab">
        <button className="icono-btn" aria-label="Volver" onClick={volver}><Icono n="atras" /></button>
        <div className="chat-titulo">
          <strong>{titulo}</strong>
          <small>{subtitulo}{nParticipantes > 0 ? ` · ${nParticipantes} participantes` : ''}</small>
        </div>
      </header>

      <div className="chat-zona">
        <div className="chat-lista" ref={lista} onScroll={alDesplazar} role="log" aria-live="polite" aria-relevant="additions" aria-label="Mensajes del chat">
          {!cargada && !error && <p className="chat-vacio" role="status">Cargando mensajes…</p>}
          {error && <p className="chat-vacio" role="alert">No se pudieron cargar los mensajes. Comprueba tu conexión.</p>}
          {cargada && mensajes.length === 0 && <p className="chat-vacio">Aún no hay mensajes. Escribe el primero para coordinaros.</p>}
          {grupos.map((g) => (
            <section key={g.clave} aria-label={g.etiqueta}>
              <div className="chat-dia"><span>{g.etiqueta}</span></div>
              {g.items.map(({ mensaje: m, primero }) => {
                const mio = m.autor === yo.id
                const p = mapa.get(m.autor)
                const puedeBorrar = !m.borrado && !m.estado && (mio || moderador)
                return (
                  <div key={m.id} className={`chat-fila ${mio ? 'mio' : 'otro'}${primero ? ' primero' : ''}`}>
                    {!mio && (primero && p ? <Avatar avatar={p.avatar} size={30} /> : <span className="chat-hueco" aria-hidden="true" />)}
                    <div className="chat-col">
                      {!mio && primero && <small className="chat-autor">{nombreAbreviado(p)}</small>}
                      <div
                        className={`chat-burbuja${m.borrado ? ' borrado' : ''}${m.estado === 'error' ? ' fallo' : ''}${m.estado === 'enviando' ? ' enviando' : ''}`}
                        onClick={() => puedeBorrar && setSeleccion(seleccion === m.id ? null : m.id)}
                        tabIndex={puedeBorrar ? 0 : undefined}
                        onKeyDown={(e) => { if (puedeBorrar && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSeleccion(seleccion === m.id ? null : m.id) } }}
                      >
                        {m.borrado ? <em>Mensaje borrado</em> : <span className="chat-texto">{m.texto}</span>}
                        <small className="chat-hora">{hora(m.creadoEn)}</small>
                      </div>
                      {m.estado === 'enviando' && <small className="chat-estado" role="status">Enviando…</small>}
                      {m.estado === 'error' && (
                        <small className="chat-estado error" role="alert">
                          {m.error ?? 'No se pudo enviar.'}{' '}
                          <button type="button" className="chat-link" onClick={() => reintentarMensaje(sala, m.id)}>Error, reintentar</button>{' · '}
                          <button type="button" className="chat-link" onClick={() => descartarMensaje(sala, m.id)}>Descartar</button>
                        </small>
                      )}
                      {seleccion === m.id && puedeBorrar && (
                        <button type="button" className="chat-link borrar" onClick={() => void borrar(m)}>Borrar mensaje</button>
                      )}
                    </div>
                  </div>
                )
              })}
            </section>
          ))}
        </div>
        {nuevos > 0 && (
          <button className="chat-nuevos" onClick={() => { irAbajo(true); setNuevos(0) }}>
            {nuevos} {nuevos === 1 ? 'mensaje nuevo' : 'mensajes nuevos'} ↓
          </button>
        )}
      </div>

      <div className="chat-pie">
        <div className="chat-rapidas" role="group" aria-label="Respuestas rápidas">
          {RESPUESTAS_RAPIDAS.map((r) => (
            <button key={r} type="button" className="chip" onClick={() => enviar(r)}>{r}</button>
          ))}
        </div>
        <form className="chat-form" onSubmit={alEnviar}>
          <label className="visualmente-oculto" htmlFor="chat-texto">Escribe un mensaje</label>
          <textarea
            id="chat-texto" ref={caja} rows={1} value={texto} maxLength={MAX_TEXTO} placeholder="Escribe un mensaje…" enterKeyHint="send"
            onChange={(e) => { setTexto(e.target.value); autoajustar(e.target) }} onKeyDown={alTeclear} autoComplete="off"
          />
          <button type="submit" className="chat-enviar" aria-label="Enviar mensaje" disabled={texto.trim().length === 0}><Icono n="enviar" /></button>
        </form>
        {texto.length > MAX_TEXTO - 100 && <small className="chat-contador" aria-live="polite">{texto.length}/{MAX_TEXTO}</small>}
      </div>
    </div>
  )
}
