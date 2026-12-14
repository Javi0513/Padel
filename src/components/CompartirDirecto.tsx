import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Icono } from './Icono'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'

/** Tarjeta con el enlace del directo: copiar, compartir y código QR. */
export function CompartirDirecto({ enlace, espectadores, clubPro }: { enlace: string; espectadores: number; clubPro?: string }) {
  const toast = useToast()
  const campo = useRef<HTMLInputElement>(null)
  const [qr, setQr] = useState('')
  useEffect(() => {
    let vivo = true
    QRCode.toDataURL(enlace, { margin: 1, width: 360, errorCorrectionLevel: 'M', color: { dark: '#050605', light: '#ffffff' } })
      .then((u) => { if (vivo) setQr(u) })
      .catch(() => { if (vivo) setQr('') })
    return () => { vivo = false }
  }, [enlace])

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace)
      toast('Enlace copiado')
    } catch {
      const c = campo.current
      if (!c) return
      c.focus()
      c.select()
      c.setSelectionRange(0, enlace.length)
      let ok = false
      try { ok = document.execCommand('copy') } catch { ok = false }
      toast(ok ? 'Enlace copiado' : 'Enlace seleccionado: cópialo manualmente')
    }
  }
  const compartir = async () => {
    try {
      await navigator.share({ title: 'Directo de pádel', text: 'Mira mi partido en directo en Palazo', url: enlace })
    } catch { /* cancelado por el usuario */ }
  }
  return (
    <Tarjeta titulo="Comparte el directo">
      <input ref={campo} className="enlace-directo" readOnly value={enlace} aria-label="Enlace del directo" onFocus={(e) => e.currentTarget.select()} />
      <div className="fila-botones">
        <button className="btn sec peq" onClick={copiar}><Icono n="copiar" size={18} /> Copiar enlace</button>
        {typeof navigator.share === 'function' && <button className="btn sec peq" onClick={compartir}><Icono n="compartir" size={18} /> Compartir</button>}
      </div>
      {qr && <img className="qr-directo" src={qr} alt="Código QR del enlace del directo" width={180} height={180} />}
      <p className="espectadores" role="status"><strong>{espectadores}</strong> {espectadores === 1 ? 'espectador' : 'espectadores'}</p>
      {clubPro !== undefined && <small>Directo Club Pro{clubPro ? ` · uso del club este mes: ${clubPro}` : ''}</small>}
    </Tarjeta>
  )
}
