import '../patrocinadores.css'
import { useRef, useState, type ReactNode } from 'react'
import { AvisoLimite } from './AvisoLimite'
import { Icono } from './Icono'
import { subirLogo } from '../data/patrocinadores'
import {
  anadirPatrocinador, MAX_NOMBRE_PATRO, MAX_PATROCINADORES, moverPatrocinador, quitarPatrocinador, renombrarPatrocinador, TIPOS_LOGO, type Patrocinador,
} from '../lib/patrocinadores'

/** Lista editable de logos: añadir (hasta 8), reordenar, nombre opcional y quitar. */
export function EditorPatrocinadores({ lista, onChange, disabled }: { lista: Patrocinador[]; onChange(l: Patrocinador[]): void; disabled?: boolean }) {
  const [error, setError] = useState('')
  const [subiendo, setSubiendo] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const lleno = lista.length >= MAX_PATROCINADORES

  const alElegir = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivos = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!archivos.length) return
    setError('')
    setSubiendo(true)
    let actual = lista
    for (const a of archivos) {
      if (actual.length >= MAX_PATROCINADORES) { setError(`Máximo ${MAX_PATROCINADORES} logos.`); break }
      const r = await subirLogo(a)
      if (!r.ok) { setError(r.error); break }
      actual = anadirPatrocinador(actual, r.valor)
    }
    setSubiendo(false)
    if (actual !== lista) onChange(actual)
  }

  // No se borra el archivo del servidor al quitar un logo: puede estar copiado en un torneo o en otro directo.
  const quitar = (p: Patrocinador) => onChange(quitarPatrocinador(lista, p.id))

  return (
    <div className="patro-editor" data-tour="patro-editor">
      {lista.length === 0 && <small>Aún no hay logos. Sube PNG, JPG o WebP: se ajustan solos a 400 px y 150 KB.</small>}
      <ul className="patro-lista">
        {lista.map((p, i) => (
          <li key={p.id} className="patro-item">
            <span className="patro-miniatura"><img src={p.url} alt={p.nombre ?? `Logo ${i + 1}`} /></span>
            <input
              type="text" aria-label={`Nombre del logo ${i + 1} (opcional)`} placeholder="Nombre" maxLength={MAX_NOMBRE_PATRO}
              defaultValue={p.nombre ?? ''} disabled={disabled}
              onBlur={(e) => { if ((e.target.value.trim() || '') !== (p.nombre ?? '')) onChange(renombrarPatrocinador(lista, p.id, e.target.value)) }}
            />
            <span className="patro-acciones">
              <button type="button" className="icono-btn" aria-label={`Subir el logo ${i + 1}`} disabled={disabled || i === 0} onClick={() => onChange(moverPatrocinador(lista, p.id, -1))}><span aria-hidden="true">↑</span></button>
              <button type="button" className="icono-btn" aria-label={`Bajar el logo ${i + 1}`} disabled={disabled || i === lista.length - 1} onClick={() => onChange(moverPatrocinador(lista, p.id, 1))}><span aria-hidden="true">↓</span></button>
              <button type="button" className="icono-btn" aria-label={`Quitar el logo ${i + 1}`} disabled={disabled} onClick={() => quitar(p)}><Icono n="papelera" size={18} /></button>
            </span>
          </li>
        ))}
      </ul>
      <input ref={entrada} type="file" accept={TIPOS_LOGO.join(',')} multiple hidden onChange={(e) => void alElegir(e)} aria-label="Elegir logos" data-testid="patro-archivo" />
      <button type="button" className="btn sec" disabled={disabled || lleno || subiendo} onClick={() => entrada.current?.click()} data-tour="patro-anadir">
        <Icono n="mas" size={18} /> {subiendo ? 'Procesando…' : lleno ? `Máximo ${MAX_PATROCINADORES} logos` : `Añadir logo (${lista.length} de ${MAX_PATROCINADORES})`}
      </button>
      {error && <p role="alert" className="aviso error">{error}</p>}
    </div>
  )
}

/** Apartado con candado: si el plan no lo permite, explica y lleva a Pro; si sí, muestra el contenido. */
export function ApartadoPatrocinadores({ permitido, children, ayuda }: { permitido: boolean; children: ReactNode; ayuda?: ReactNode }) {
  if (!permitido) {
    return (
      <div className="patro-bloqueado" data-tour="patro-candado">
        <span className="titulo-candado"><Icono n="candado" size={18} /> Función de Pro</span>
        <AvisoLimite tipo="patrocinadores" />
      </div>
    )
  }
  return <div className="patro-bloqueado">{ayuda && <small>{ayuda}</small>}{children}</div>
}
