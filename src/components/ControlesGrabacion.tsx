import { Tarjeta } from './Tarjeta'
import { AvisoLimite } from './AvisoLimite'
import { CLIP_MS, formatoTiempo, tamanoLegible } from '../lib/grabacion'
import type { Grabacion } from '../lib/useGrabacion'

/** Controles de grabación del vídeo (emisor y espectadores). Sin soporte: solo un aviso. */
export function ControlesGrabacion({ g, titulo = 'Grabar el partido', disponible = true }: { g: Grabacion; titulo?: string; disponible?: boolean }) {
  if (!g.soportado) {
    return <Tarjeta titulo={titulo}><p role="status" className="aviso">{g.mensajeSinSoporte}</p></Tarjeta>
  }
  const activo = g.estado !== 'inactivo'
  const segundosClip = Math.min(CLIP_MS, g.clipDisponibleMs)
  return (
    <Tarjeta titulo={titulo}>
      {activo && (
        <div className="rec-barra" role="timer" aria-label="Tiempo de grabación">
          <span className={`rec-punto${g.estado === 'pausado' ? ' pausa' : ''}`} aria-hidden="true" />
          <strong>{g.estado === 'pausado' ? 'PAUSA' : 'REC'}</strong>
          <span className="rec-tiempo">{formatoTiempo(g.duracionMs)}</span>
        </div>
      )}
      <div className="fila-botones">
        {!activo ? (
          <button className="btn" disabled={!disponible || g.ocupado} onClick={g.empezar}>Grabar</button>
        ) : (
          <>
            {g.estado === 'grabando'
              ? <button className="btn sec" onClick={g.pausar}>Pausar</button>
              : <button className="btn" onClick={g.reanudar}>Reanudar</button>}
            <button className="btn peligro" disabled={g.ocupado} onClick={() => void g.parar()}>Parar</button>
            <button className="btn sec" disabled={g.ocupado} onClick={() => void g.guardarAhora()}>Guardar ahora</button>
          </>
        )}
      </div>
      <label className="fila-sep" style={{ cursor: activo ? 'default' : 'pointer' }}>
        <span><strong>Sin marcador</strong><br /><small>Graba solo el vídeo, sin el marcador incrustado</small></span>
        <input type="checkbox" role="switch" aria-label="Sin marcador" checked={!g.conMarcador} disabled={activo} onChange={(e) => g.fijarMarcador(!e.target.checked)} style={{ width: 22, minHeight: 22 }} />
      </label>
      <label className="fila-sep" style={{ cursor: 'pointer' }}>
        <span><strong>Jugadas de 15 s</strong><br /><small>Mantiene en memoria los últimos segundos para guardar una jugada</small></span>
        <input type="checkbox" role="switch" aria-label="Jugadas de 15 s" checked={g.clipsActivos} disabled={!disponible} onChange={(e) => g.activarClips(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
      </label>
      {g.clipsActivos && g.limiteAlcanzado && <AvisoLimite tipo="jugadas" />}
      {g.clipsActivos && !g.limiteAlcanzado && (
        <>
          <button className="btn acento" disabled={g.ocupado || g.clipDisponibleMs < 1500} onClick={() => void g.guardarJugada()}>Guardar jugada</button>
          {g.limiteJugadas !== null && <small>Jugadas guardadas en este partido: {g.jugadasGuardadas} de {g.limiteJugadas} (plan Gratis).</small>}
          <small>{g.clipDisponibleMs >= CLIP_MS ? 'Guarda los últimos 15 s (el archivo puede durar hasta 30 s).' : `Preparando el buffer: ${Math.floor(segundosClip / 1000)} de 15 s.`}</small>
        </>
      )}
      {g.terminada && !activo && (
        <div className="rec-lista" role="status">
          <strong>Grabación lista · {formatoTiempo(g.terminada.duracionMs)} · {tamanoLegible(g.terminada.blob.size)}</strong>
          <div className="fila-botones">
            <button className="btn" onClick={() => void g.guardarTerminada()}>Guardar vídeo</button>
            <button className="btn sec" onClick={g.descartarTerminada}>Descartar</button>
          </div>
        </div>
      )}
      {g.aviso && <p role="status" className="aviso">{g.aviso}</p>}
      {g.error && <p role="alert" className="aviso error">{g.error}</p>}
      <small>El archivo se guarda en tu dispositivo ({'mp4 o webm según el navegador'}), a unos 2,5 Mbps. Mantén la pantalla encendida mientras grabas.</small>
    </Tarjeta>
  )
}
