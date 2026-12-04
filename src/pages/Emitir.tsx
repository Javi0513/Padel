import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { Marcador } from '../components/Marcador'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { crearDirecto, deshacerPuntoDirecto, eliminarDirecto, finalizarDirecto, sumarPuntoDirecto } from '../data/acciones'
import { CLUBES } from '../data/seed'
import { useStore } from '../data/store'
import { nombrePareja, textoSets } from '../lib/formato'
import { reproducir } from '../lib/puntuacion'
import { useYo } from '../hooks'

export function EmitirConfig() {
  const { players } = useStore()
  const yo = useYo()
  const nav = useNavigate()
  const [sel, setSel] = useState<string[]>([yo.id, players[1].id, players[2].id, players[3].id])
  const [oro, setOro] = useState(false)
  const [club, setClub] = useState(CLUBES[0].nombre)
  const unicos = new Set(sel).size === 4
  const etiquetas = ['Pareja A · jugador 1', 'Pareja A · jugador 2', 'Pareja B · jugador 1', 'Pareja B · jugador 2']
  return (
    <>
      <Cabecera titulo="Emitir partido" atras="/directo" />
      <div className="pagina">
        <Tarjeta>
          {etiquetas.map((e, i) => (
            <label className="campo" key={e}><span>{e}</span>
              <select value={sel[i]} onChange={(ev) => setSel((s) => s.map((x, k) => (k === i ? ev.target.value : x)))}>
                {players.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select></label>
          ))}
          <label className="campo"><span>Club</span><select value={club} onChange={(e) => setClub(e.target.value)}>{CLUBES.map((c) => <option key={c.nombre}>{c.nombre}</option>)}</select></label>
          <label className="fila-sep" style={{ cursor: 'pointer' }}>
            <span><strong>Punto de oro</strong><br /><small>A 40-40 el siguiente punto decide el juego</small></span>
            <input type="checkbox" checked={oro} onChange={(e) => setOro(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
          </label>
          {!unicos && <small role="alert" style={{ color: 'var(--peligro)' }}>Elige cuatro jugadores distintos.</small>}
          <button className="btn" disabled={!unicos} onClick={() => {
            const m = crearDirecto([sel[0], sel[1]], [sel[2], sel[3]], oro, club)
            nav(`/directo/${m.id}/emitir`, { replace: true })
          }}>Empezar partido</button>
        </Tarjeta>
      </div>
    </>
  )
}

export function EmitirPartido() {
  const { id } = useParams()
  const { matches, players } = useStore()
  const nav = useNavigate()
  const toast = useToast()
  const m = matches.find((x) => x.id === id)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [camara, setCamara] = useState(false)
  const [errorCam, setErrorCam] = useState('')

  const detener = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    setCamara(false)
  }
  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), [])
  useEffect(() => {
    if (camara && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current
  }, [camara])

  const activar = async () => {
    setErrorCam('')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin soporte')
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      setCamara(true)
    } catch {
      setErrorCam('No se pudo acceder a la cámara. Revisa los permisos del navegador (necesita HTTPS o localhost).')
    }
  }

  if (!m || !m.directo) return <><Cabecera titulo="Emitir" atras="/directo" /><Vacio>No se encuentra el partido.</Vacio></>
  const estado = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
  const nA = nombrePareja(m.parejaA, players)
  const nB = nombrePareja(m.parejaB, players)
  const activo = m.estado === 'en_directo'

  return (
    <>
      <Cabecera titulo="Marcador" atras="/directo" accion={activo ? <span className="en-vivo">EN VIVO</span> : undefined} />
      <div className="pagina">
        <div className="aviso" role="note">Prototipo: la retransmisión a otros usuarios llegará cuando conectemos el servidor</div>

        {camara ? (
          <div className="video-caja">
            <video ref={videoRef} autoPlay playsInline muted aria-label="Vista previa de la cámara" />
            <Marcador estado={estado} nombreA={nA} nombreB={nB} overlay />
          </div>
        ) : (
          <Marcador estado={estado} nombreA={nA} nombreB={nB} />
        )}

        {activo ? (
          <>
            <div className="botones-punto">
              <button className="btn btn-punto" disabled={!!estado.ganador} onClick={() => sumarPuntoDirecto(m.id, 'A')}>+ Punto<small className="dark-text">{nA}</small></button>
              <button className="btn btn-punto acento" disabled={!!estado.ganador} onClick={() => sumarPuntoDirecto(m.id, 'B')}>+ Punto<small style={{ color: 'inherit' }}>{nB}</small></button>
            </div>
            <div className="fila-botones">
              <button className="btn sec" disabled={m.directo.puntos.length === 0} onClick={() => deshacerPuntoDirecto(m.id)}><Icono n="undo" size={18} /> Deshacer</button>
              <button className="btn sec" onClick={camara ? detener : activar}>{camara ? 'Apagar cámara' : 'Activar cámara'}</button>
            </div>
            {errorCam && <p role="alert" style={{ color: 'var(--peligro)' }}>{errorCam}</p>}
            {estado.ganador && <p><strong>¡Partido terminado! Ganan {estado.ganador === 'A' ? nA : nB}.</strong></p>}
            <button className="btn" onClick={() => {
              detener()
              finalizarDirecto(m.id)
              toast(estado.ganador ? 'Partido guardado y niveles actualizados' : 'Partido cerrado')
              nav('/directo')
            }}>{estado.ganador ? 'Terminar y guardar' : 'Terminar partido'}</button>
            {m.directo.puntos.length === 0 && <button className="btn peligro" onClick={() => { detener(); eliminarDirecto(m.id); nav('/directo') }}>Cancelar partido</button>}
          </>
        ) : (
          <Tarjeta><strong>Partido guardado: {textoSets(m.sets)}</strong></Tarjeta>
        )}
      </div>
    </>
  )
}
