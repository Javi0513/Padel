import { useEffect, useState } from 'react'
import { Hoja } from './Comunes'
import { Icono } from './Icono'
import { useToast } from './Toast'
import { compartirHistoria, descargarPng, generarHistoria, HISTORIA_ALTO, HISTORIA_ANCHO, NOMBRE_ARCHIVO_LOGRO, type DatosHistoria } from '../lib/historia'

export function HojaHistoria({ datos, onCerrar }: { datos: DatosHistoria; onCerrar: () => void }) {
  const toast = useToast()
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const clave = JSON.stringify(datos)

  useEffect(() => {
    let vivo = true
    let u = ''
    generarHistoria(JSON.parse(clave) as DatosHistoria)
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
    const titulo = datos.tipo === 'torneo' ? `Campeones de ${datos.nombre}` : datos.tipo === 'logro' ? `Logro «${datos.nombre}» en Palazo` : 'Mi partido en Palazo'
    try {
      const r = await compartirHistoria(blob, titulo, `${titulo} · Juega en Palazo`)
      if (r === 'descargado') toast('Imagen descargada: súbela a tu historia')
    } catch {
      toast('No se pudo compartir: usa Descargar')
    }
  }

  return (
    <Hoja titulo="Compartir historia" onCerrar={onCerrar}>
      {error && <p role="alert" className="aviso error">No se pudo generar la imagen.</p>}
      {!url && !error && <small>Preparando imagen…</small>}
      {url && <img className="imagen-historia" src={url} alt="Vista previa de la historia para compartir" width={HISTORIA_ANCHO} height={HISTORIA_ALTO} />}
      <div className="dos">
        <button className="btn" disabled={!blob} onClick={() => void compartir()}>Compartir</button>
        <button className="btn sec" disabled={!blob} onClick={() => blob && descargarPng(blob, datos.tipo === 'logro' ? NOMBRE_ARCHIVO_LOGRO : undefined)}>Descargar</button>
      </div>
    </Hoja>
  )
}

/** Botón «Compartir historia» + hoja con la vista previa (imagen vertical 1080x1920 para stories). */
export function CompartirHistoria({ datos, className = 'btn sec' }: { datos: DatosHistoria; className?: string }) {
  const [abierta, setAbierta] = useState(false)
  return (
    <>
      <button className={`${className} btn-historia`} onClick={() => setAbierta(true)}>
        <Icono n="compartir" size={18} /> Compartir historia
      </button>
      {abierta && <HojaHistoria datos={datos} onCerrar={() => setAbierta(false)} />}
    </>
  )
}
