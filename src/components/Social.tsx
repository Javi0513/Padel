import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import QRCode from 'qrcode'
import { Avatar } from './Avatar'
import { Hoja, HojaConfirmar } from './Comunes'
import { EnlaceCompartible } from './EnlacesPartido'
import { Icono } from './Icono'
import { NivelBadge } from './NivelBadge'
import { useToast } from './Toast'
import { abrirConversacion, bloquearJugador, cancelarSolicitudAmistad, desbloquearJugador, eliminarAmigo, invitarAPartido, responderAmistad, solicitarAmistad, type Res } from '../data/social'
import { datosAmistad, useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { estadoRelacion, ordenarAmigos, textoUltimaActividad, ultimaActividad } from '../lib/amistad'
import { fechaCorta, hora } from '../lib/formato'
import { enlaceJugador, parsearEnlace, rutaDeEnlace } from '../lib/enlacesSociales'
import { urlBase } from '../lib/supabase'
import type { Player } from '../data/types'
import type { Pena } from '../lib/penas'

/** Escudo de una peña: emoji sobre un cuadrado redondeado de su color. */
export function Escudo({ pena, size = 44 }: { pena: Pick<Pena, 'emoji' | 'color'>; size?: number }) {
  return (
    <span className="escudo-pena" style={{ background: pena.color, width: size, height: size, fontSize: size * 0.5 }} aria-hidden="true">{pena.emoji}</span>
  )
}

/** Hoja para elegir varios amigos (invitar a un partido o a una peña). */
export function SelectorAmigos({ titulo, candidatos, vacio, confirmar, onConfirmar, onCerrar }: {
  titulo: string
  /** Ids de jugadores entre los que elegir (ya filtrados: solo amigos invitables) */
  candidatos: string[]
  vacio: ReactNode
  confirmar: string
  onConfirmar: (ids: string[]) => Promise<void> | void
  onCerrar: () => void
}) {
  const { players, matches } = useStore()
  const [sel, setSel] = useState<string[]>([])
  const [ocupado, setOcupado] = useState(false)
  const lista = useMemo(() => ordenarAmigos(players.filter((p) => candidatos.includes(p.id)), matches), [players, matches, candidatos])
  const alternar = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar}>
      {lista.length === 0 ? <p className="vacio">{vacio}</p> : (
        <div className="lista" role="group" aria-label="Amigos">
          {lista.map((p) => (
            <label key={p.id} className="fila fila-elegir">
              <input type="checkbox" checked={sel.includes(p.id)} onChange={() => alternar(p.id)} aria-label={`Elegir a ${p.nombre}`} />
              <Avatar avatar={p.avatar} size={36} />
              <span className="fila-texto"><strong>{p.nombre}</strong><small>{p.ciudad}</small></span>
              <NivelBadge nivel={p.nivel} />
            </label>
          ))}
        </div>
      )}
      <div className="fila-botones">
        <button className="btn" disabled={sel.length === 0 || ocupado} onClick={async () => { setOcupado(true); await onConfirmar(sel); setOcupado(false) }}>
          {confirmar}{sel.length > 0 ? ` (${sel.length})` : ''}
        </button>
        <button className="btn sec" onClick={onCerrar}>Cancelar</button>
      </div>
    </Hoja>
  )
}

/** Fila de un amigo: nivel, ciudad y última actividad. */
export function FilaAmigo({ p, derecha }: { p: Player; derecha?: ReactNode }) {
  const { matches } = useStore()
  return (
    <div className="fila">
      <Link to={`/jugador/${p.id}`} className="fila-main" style={{ color: 'inherit' }} aria-label={`Ver perfil de ${p.nombre}`}>
        <Avatar avatar={p.avatar} />
        <span className="fila-texto">
          <strong>{p.nombre}</strong>
          <small>{p.ciudad} · {textoUltimaActividad(ultimaActividad(p.id, matches))}</small>
        </span>
        <NivelBadge nivel={p.nivel} />
      </Link>
      {derecha}
    </div>
  )
}

/**
 * «Invitar» a un jugador desde su ficha o desde la lista de jugadores cercanos: si es amigo se elige uno de tus partidos
 * abiertos; si no, se propone enviarle antes una solicitud de amistad.
 */
export function HojaInvitarJugador({ jugador, onCerrar }: { jugador: Player; onCerrar: () => void }) {
  const toast = useToast()
  const nav = useNavigate()
  const yo = useYo()
  const social = useSocial()
  const { abiertos } = useStore()
  const rel = estadoRelacion(yo.id, jugador.id, datosAmistad(social))
  const nombre = jugador.nombre.split(' ')[0]
  const pila = (id: string) => social.penas.find((p) => p.id === id)
  // Mis partidos abiertos con plaza: solo los de la peña a la que pertenece el invitado.
  const mios = abiertos
    .filter((o) => (o.creador === yo.id || o.jugadores.includes(yo.id)) && o.jugadores.length < 4 && Date.parse(o.fecha) > Date.now() && !o.jugadores.includes(jugador.id))
    .filter((o) => !o.penaId || pila(o.penaId)?.miembros.some((m) => m.id === jugador.id))
  const [enviando, setEnviando] = useState<string | null>(null)
  const invitar = async (id: string) => {
    setEnviando(id)
    const r = await invitarAPartido(id, [jugador.id])
    setEnviando(null)
    if (r.ok) { toast(`Invitación enviada a ${nombre}`); onCerrar() } else toast(r.error)
  }
  const anadir = async () => {
    const r = await solicitarAmistad(jugador.id)
    toast(r.ok ? (r.valor === 'amigos' ? `Ya sois amigos con ${nombre}` : `Solicitud enviada a ${nombre}`) : r.error)
    if (r.ok) onCerrar()
  }
  return (
    <Hoja titulo={`Invitar a ${nombre}`} onCerrar={onCerrar}>
      {rel === 'amigos' ? (
        <>
          {mios.length === 0 ? (
            <p className="vacio">No tienes partidos abiertos con plazas libres. Crea uno y vuelve a invitar.</p>
          ) : (
            <>
              <small>Elige a qué partido quieres invitarle:</small>
              <div className="lista">
                {mios.map((o) => (
                  <div className="fila" key={o.id}>
                    <span className="fila-texto"><strong>{fechaCorta(o.fecha)} · {hora(o.fecha)}</strong><small>{o.club} · {4 - o.jugadores.length} {4 - o.jugadores.length === 1 ? 'plaza' : 'plazas'}</small></span>
                    <button className="btn peq" disabled={enviando !== null} onClick={() => void invitar(o.id)} aria-label={`Invitar a ${nombre} al partido del ${fechaCorta(o.fecha)}`}>Invitar</button>
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="fila-botones">
            <button className="btn sec" onClick={() => { onCerrar(); nav('/jugar', { state: { tab: 'abiertos' } }) }}>Crear partido abierto</button>
            <button className="btn sec" onClick={async () => { const r = await abrirConversacion(jugador.id); if (r.ok) { onCerrar(); nav(`/chat/d/${r.valor}`) } else toast(r.error) }}>Escribirle</button>
          </div>
        </>
      ) : rel === 'ninguna' ? (
        <>
          <p>Para invitar a {nombre} a un partido primero tenéis que ser amigos.</p>
          <button className="btn" onClick={() => void anadir()}>Enviar solicitud de amistad</button>
        </>
      ) : rel === 'enviada' ? (
        <p>Ya enviaste una solicitud a {nombre}. Podrás invitarle en cuanto la acepte.</p>
      ) : rel === 'recibida' ? (
        <>
          <p>{nombre} te ha enviado una solicitud de amistad.</p>
          <button className="btn" onClick={() => void anadir()}>Aceptar y ser amigos</button>
        </>
      ) : (
        <p>Has bloqueado a este jugador. Desbloquéalo desde su ficha para invitarle.</p>
      )}
    </Hoja>
  )
}

/** Botones de amistad para la ficha de un jugador (solicitar, aceptar, cancelar, quitar, bloquear). */
export function AccionesAmistad({ jugador, proponer = false }: { jugador: Player; proponer?: boolean }) {
  const toast = useToast()
  const nav = useNavigate()
  const yo = useYo()
  const social = useSocial()
  const [hoja, setHoja] = useState<null | 'quitar' | 'bloquear' | 'invitar'>(null)
  const rel = estadoRelacion(yo.id, jugador.id, datosAmistad(social))
  const nombre = jugador.nombre.split(' ')[0]
  const recibida = social.recibidas.find((s) => s.de === jugador.id)
  const ejecutar = async (f: () => Promise<Res<unknown>>, ok: string) => {
    const r = await f()
    toast(r.ok ? ok : r.error)
    setHoja(null)
  }
  const escribir = async () => {
    const r = await abrirConversacion(jugador.id)
    if (r.ok) nav(`/chat/d/${r.valor}`)
    else toast(r.error)
  }
  if (!social.disponible) return null
  return (
    <div className="acciones-amistad">
      {proponer && rel === 'ninguna' && <p className="aviso" role="status">Has abierto el código de {nombre}. ¿Quieres añadirle como amigo?</p>}
      {rel === 'ninguna' && <button className="btn" onClick={() => void ejecutar(() => solicitarAmistad(jugador.id), `Solicitud enviada a ${nombre}`)}>Añadir como amigo</button>}
      {rel === 'enviada' && <button className="btn sec" onClick={() => void ejecutar(() => cancelarSolicitudAmistad(jugador.id), 'Solicitud cancelada')}>Solicitud enviada · Cancelar</button>}
      {rel === 'recibida' && recibida && (
        <div className="fila-botones">
          <button className="btn" onClick={() => void ejecutar(() => responderAmistad(recibida.id, true), `Ahora sois amigos con ${nombre}`)}>Aceptar solicitud</button>
          <button className="btn sec" onClick={() => void ejecutar(() => responderAmistad(recibida.id, false), 'Solicitud rechazada')}>Rechazar</button>
        </div>
      )}
      {rel === 'amigos' && (
        <>
          <div className="fila-botones">
            <button className="btn" onClick={() => setHoja('invitar')}>Invitar a un partido</button>
            <button className="btn sec" onClick={() => void escribir()}><Icono n="chat" size={18} /> Mensaje</button>
          </div>
          <small className="etiqueta-amigos">Sois amigos</small>
        </>
      )}
      {rel === 'bloqueado' && <button className="btn sec" onClick={() => void ejecutar(() => desbloquearJugador(jugador.id), `${nombre} desbloqueado`)}>Desbloquear</button>}
      {rel !== 'bloqueado' && rel !== 'yo' && (
        <div className="fila-botones">
          {rel === 'amigos' && <button className="btn sec peq" onClick={() => setHoja('quitar')}>Quitar de amigos</button>}
          <button className="btn sec peq" onClick={() => setHoja('bloquear')}>Bloquear</button>
        </div>
      )}
      {hoja === 'quitar' && <HojaConfirmar titulo="Quitar de amigos" texto={`Dejarás de ser amigo de ${jugador.nombre}. Podréis volver a añaros cuando queráis.`} confirmar="Quitar" onConfirmar={() => void ejecutar(() => eliminarAmigo(jugador.id), `${nombre} ya no es tu amigo`)} onCerrar={() => setHoja(null)} />}
      {hoja === 'bloquear' && <HojaConfirmar titulo="Bloquear jugador" texto={`${jugador.nombre} no podrá enviarte solicitudes ni mensajes, y dejaréis de ser amigos.`} confirmar="Bloquear" onConfirmar={() => void ejecutar(() => bloquearJugador(jugador.id), `${nombre} bloqueado`)} onCerrar={() => setHoja(null)} />}
      {hoja === 'invitar' && <HojaInvitarJugador jugador={jugador} onCerrar={() => setHoja(null)} />}
    </div>
  )
}

/** Mi código QR: abre la ficha de quien lo escanea con la propuesta de añadirme. */
export function HojaMiQr({ onCerrar }: { onCerrar: () => void }) {
  const yo = useYo()
  const [qr, setQr] = useState('')
  const url = enlaceJugador(yo.id, urlBase())
  useEffect(() => {
    let vivo = true
    QRCode.toDataURL(url, { margin: 1, width: 420, errorCorrectionLevel: 'M', color: { dark: '#050605', light: '#ffffff' } })
      .then((u) => { if (vivo) setQr(u) }).catch(() => { if (vivo) setQr('') })
    return () => { vivo = false }
  }, [url])
  return (
    <Hoja titulo="Mi QR" onCerrar={onCerrar}>
      <div className="qr-visor">
        {qr ? <img className="qr-directo" src={qr} alt="Mi código QR para que me añadan como amigo" width={220} height={220} /> : <p className="vacio">Generando…</p>}
        <strong>{yo.nombre}</strong>
        <small>Que lo escanee otro jugador de Palazo para añadirte como amigo.</small>
      </div>
      <EnlaceCompartible titulo="Mi enlace de amistad" explicacion="Quien lo abra podrá enviarte una solicitud." url={url} textoCompartir={`Añádeme como amigo en Palazo: ${yo.nombre}`} />
    </Hoja>
  )
}

/** Lector de QR: BarcodeDetector si existe, si no jsqr sobre fotogramas de la cámara; además, pegar un enlace. */
export function HojaEscanear({ onCerrar }: { onCerrar: () => void }) {
  const nav = useNavigate()
  const toast = useToast()
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const [pegado, setPegado] = useState('')
  const [activa, setActiva] = useState(false)
  const abrir = (texto: string): boolean => {
    const e = parsearEnlace(texto)
    if (!e) return false
    onCerrar()
    nav(rutaDeEnlace(e))
    return true
  }
  const abrirRef = useRef(abrir)
  abrirRef.current = abrir

  useEffect(() => {
    let parar = false
    let stream: MediaStream | null = null
    let temporizador = 0
    const iniciar = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('Tu navegador no permite usar la cámara aquí. Pega el enlace abajo.'); return }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      } catch (e) {
        const n = (e as DOMException)?.name
        setError(n === 'NotAllowedError' || n === 'SecurityError'
          ? 'No has dado permiso a la cámara. Actívalo en los ajustes del navegador o pega el enlace abajo.'
          : n === 'NotFoundError' ? 'No se encontró ninguna cámara. Pega el enlace abajo.' : 'No se pudo abrir la cámara. Pega el enlace abajo.')
        return
      }
      if (parar) { stream.getTracks().forEach((t) => t.stop()); return }
      const v = video.current
      if (!v) return
      v.srcObject = stream
      await v.play().catch(() => undefined)
      setActiva(true)
      type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> }
      const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
      const detector = BD ? new BD({ formats: ['qr_code'] }) : null
      const lienzo = document.createElement('canvas')
      const ctx = lienzo.getContext('2d', { willReadFrequently: true })
      const jsqr = detector ? null : (await import('jsqr')).default
      const ciclo = async () => {
        if (parar) return
        if (v.readyState >= 2 && v.videoWidth > 0) {
          let texto = ''
          try {
            if (detector) texto = (await detector.detect(v))[0]?.rawValue ?? ''
            else if (jsqr && ctx) {
              const w = Math.min(640, v.videoWidth)
              lienzo.width = w
              lienzo.height = Math.round(v.videoHeight * (w / v.videoWidth))
              ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height)
              texto = jsqr(ctx.getImageData(0, 0, lienzo.width, lienzo.height).data, lienzo.width, lienzo.height)?.data ?? ''
            }
          } catch { /* fotograma no legible */ }
          if (texto) {
            if (abrirRef.current(texto)) return
            toast('Ese QR no es de Palazo')
          }
        }
        temporizador = window.setTimeout(() => { void ciclo() }, 250)
      }
      void ciclo()
    }
    void iniciar()
    return () => { parar = true; window.clearTimeout(temporizador); stream?.getTracks().forEach((t) => t.stop()) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Hoja titulo="Escanear QR" onCerrar={onCerrar}>
      {error ? <p className="aviso error" role="alert">{error}</p> : (
        <div className="visor-camara"><video ref={video} muted playsInline aria-label="Cámara para escanear el QR" />{!activa && <small>Abriendo la cámara…</small>}</div>
      )}
      <form className="campo" onSubmit={(e) => { e.preventDefault(); if (!abrir(pegado)) toast('No reconozco ese enlace o código de Palazo') }}>
        <label htmlFor="enlace-pegado"><span>Pegar enlace o código de peña</span></label>
        <input id="enlace-pegado" value={pegado} onChange={(e) => setPegado(e.target.value)} placeholder="https://…#/jugador/… o GETAFE26" autoComplete="off" />
        <button className="btn sec" type="submit" disabled={!pegado.trim()}>Abrir</button>
      </form>
    </Hoja>
  )
}
