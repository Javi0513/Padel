import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Icono } from './Icono'
import { useToast } from './Toast'
import type { EnlacesPartido as Enlaces } from '../lib/partidoProgramado'

/** Un enlace con explicación, copiar, compartir (navigator.share) y código QR a demanda. */
export function EnlaceCompartible({ titulo, explicacion, aviso, url, textoCompartir }: { titulo: string; explicacion: string; aviso?: string; url: string; textoCompartir: string }) {
  const toast = useToast()
  const campo = useRef<HTMLInputElement>(null)
  const [qr, setQr] = useState('')
  const [verQr, setVerQr] = useState(false)
  useEffect(() => {
    if (!verQr) return
    let vivo = true
    QRCode.toDataURL(url, { margin: 1, width: 420, errorCorrectionLevel: 'L', color: { dark: '#050605', light: '#ffffff' } })
      .then((u) => { if (vivo) setQr(u) })
      .catch(() => { if (vivo) setQr('') })
    return () => { vivo = false }
  }, [url, verQr])
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast('Enlace copiado')
    } catch {
      const c = campo.current
      if (!c) return
      c.focus(); c.select(); c.setSelectionRange(0, url.length)
      let ok = false
      try { ok = document.execCommand('copy') } catch { ok = false }
      toast(ok ? 'Enlace copiado' : 'Enlace seleccionado: cópialo manualmente')
    }
  }
  const compartir = async () => {
    try { await navigator.share({ title: 'Palazo · ' + titulo, text: textoCompartir, url }) } catch { /* cancelado */ }
  }
  return (
    <section className="enlace-bloque" aria-label={titulo}>
      <strong>{titulo}</strong>
      <small>{explicacion}</small>
      {aviso && <small className="enlace-aviso">{aviso}</small>}
      <input ref={campo} className="enlace-directo" readOnly value={url} aria-label={`Enlace: ${titulo}`} onFocus={(e) => e.currentTarget.select()} />
      <div className="fila-botones">
        <button className="btn sec peq" onClick={copiar}><Icono n="copiar" size={18} /> Copiar</button>
        {typeof navigator.share === 'function' && <button className="btn sec peq" onClick={compartir}><Icono n="compartir" size={18} /> Compartir</button>}
        <button className="btn sec peq" aria-expanded={verQr} onClick={() => setVerQr((v) => !v)}>{verQr ? 'Ocultar QR' : 'Mostrar QR'}</button>
      </div>
      {verQr && qr && <img className="qr-directo" src={qr} alt={`Código QR: ${titulo}`} width={200} height={200} />}
    </section>
  )
}

/** Los tres enlaces de un partido programado. */
export function EnlacesPartido({ enlaces, nombres }: { enlaces: Enlaces; nombres: string }) {
  return (
    <div className="enlaces-partido">
      <EnlaceCompartible
        titulo="Familia y espectadores"
        explicacion="Ven el directo (vídeo y marcador). No necesitan cuenta ni instalar nada. Pueden grabar lo que ven."
        url={enlaces.familia}
        textoCompartir={`Mira en directo: ${nombres}`}
      />
      <EnlaceCompartible
        titulo="Equipo"
        explicacion="Lo mismo, más el registro completo de puntos, las estadísticas en vivo (puntos por pareja, rachas y golpes si se usa el modo detallado) y guardar jugadas. Sin cuenta."
        aviso="Solo para el equipo: no lo publiques."
        url={enlaces.equipo}
        textoCompartir={`Enlace de equipo: ${nombres}`}
      />
      <EnlaceCompartible
        titulo="Anotador"
        explicacion="Control total sin cuenta ni app: anota puntos (también en modo detallado) y deshaz, inicia o para la emisión con su cámara, graba, pausa y guarda jugadas, y termina el partido."
        aviso="Quien tenga este enlace controla el partido: envíaselo solo a quien vaya a anotar."
        url={enlaces.anotador}
        textoCompartir={`Anota el partido: ${nombres}`}
      />
    </div>
  )
}
