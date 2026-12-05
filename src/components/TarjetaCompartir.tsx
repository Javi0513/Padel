import { useEffect, useState } from 'react'
import { generarTarjeta, type DatosTarjeta } from '../lib/tarjetaCompartir'
import { useToast } from './Toast'
import { Tarjeta } from './Tarjeta'

/** Imagen para compartir el resultado (1080x1350): vista previa, Compartir (Web Share con archivo) y Descargar. */
export function TarjetaCompartir({ datos }: { datos: DatosTarjeta }) {
  const toast = useToast()
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const clave = JSON.stringify(datos)

  useEffect(() => {
    let vivo = true
    let u = ''
    setError(false)
    generarTarjeta(JSON.parse(clave) as DatosTarjeta)
      .then((b) => {
        if (!vivo) return
        u = URL.createObjectURL(b)
        setBlob(b)
        setUrl(u)
      })
      .catch(() => vivo && setError(true))
    return () => {
      vivo = false
      if (u) URL.revokeObjectURL(u)
    }
  }, [clave])

  const compartir = async () => {
    if (!blob) return
    const archivo = new File([blob], 'palazo-resultado.png', { type: 'image/png' })
    try {
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: 'Mi partido en Palazo', text: 'Mi resultado en Palazo' })
      } else if (navigator.share) {
        await navigator.share({ title: 'Mi partido en Palazo', text: 'Mi resultado en Palazo' })
      } else {
        toast('Tu navegador no permite compartir: usa Descargar')
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast('No se pudo compartir: usa Descargar')
    }
  }

  return (
    <Tarjeta titulo="Compartir resultado">
      {error && <p role="alert" className="aviso error">No se pudo generar la imagen.</p>}
      {!url && !error && <small>Preparando imagen…</small>}
      {url && <img className="imagen-compartir" src={url} alt="Tarjeta del resultado del partido, lista para compartir" width={1080} height={1350} />}
      <div className="dos">
        <button className="btn" disabled={!blob} onClick={() => void compartir()}>Compartir</button>
        <a className={`btn sec${blob ? '' : ' deshabilitado'}`} href={url || undefined} download="palazo-resultado.png" aria-disabled={!blob}>Descargar</a>
      </div>
    </Tarjeta>
  )
}
