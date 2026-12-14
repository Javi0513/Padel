import { useId } from 'react'
import type { CategoriaTorneo, ConfigAbierto, FormatoTorneo, ReglasPartido } from '../data/types'
import {
  MAX_CATEGORIAS, NIVELES_CATEGORIA, conNivel, conSexo, SEXOS_CATEGORIA, normalizarNombreCategoria, textoPlazas, sugerenciasCategoria,
  type BorradorCategoria,
} from '../lib/categorias'
import { GRUPOS_FORMATO, INFO_FORMATO, esParejasFijas, jueganPorSets, tieneCuadro } from '../lib/formatosTorneo'
import { MAX_PISTAS, MAX_RONDAS, PUNTOS_OPCIONES, configSocialPorDefecto, esFormatoSocial, validarConfig } from '../lib/formatosSociales'
import { JUEGOS_OPCIONES, NOMBRE_REGLAS } from '../lib/reglasPartido'
import { CLASIFICAN_OPCIONES, CONFIG_ABIERTO_DEFECTO, esFormatoGrupos } from '../lib/torneoAbierto'
import type { ConfigSocial } from '../data/types'

/* ---------- Selector de categoría (pestañas con desplazamiento: sirve para muchas categorías en móvil) ---------- */

export function SelectorCategoria<T extends { id: string; nombre: string }>({ categorias, value, onChange, detalle, etiqueta = 'Categorías del torneo', tour = 'torneo-categorias' }: {
  categorias: T[]
  value: string
  onChange: (id: string) => void
  /** Texto pequeño bajo el nombre (p. ej. plazas) */
  detalle?: (c: T) => string | undefined
  etiqueta?: string
  tour?: string
}) {
  return (
    <div className="cat-selector" role="tablist" aria-label={etiqueta} data-tour={tour}>
      {categorias.map((c) => (
        <button key={c.id} role="tab" aria-selected={c.id === value} onClick={() => onChange(c.id)}>
          {c.nombre}
          {detalle?.(c) && <small>{detalle(c)}</small>}
        </button>
      ))}
    </div>
  )
}

export const detalleOcupacion = (c: CategoriaTorneo) => textoPlazas(c)

/** Chip con la categoría de un partido o fila. */
export function ChipCategoria({ nombre }: { nombre?: string }) {
  if (!nombre) return null
  return <span className="etiqueta cat" title={`Categoría ${nombre}`}>{nombre}</span>
}

/* ---------- Editor de categorías (formulario de creación) ---------- */

export interface BorradorForm {
  clave: number
  nombre: string
  plazas: string
  formato: FormatoTorneo
  reglas: ReglasPartido
  tercer: boolean
  social: ConfigSocial
  abierto: ConfigAbierto
}

export const nuevoBorrador = (clave: number, nombre = '', formato: FormatoTorneo = 'eliminatoria'): BorradorForm => ({
  clave, nombre, plazas: '', formato, reglas: { formato: 'mejor3', puntoOro: false }, tercer: false,
  social: configSocialPorDefecto('americano'), abierto: CONFIG_ABIERTO_DEFECTO,
})

/** Error de un borrador, o null. */
export function errorBorrador(b: BorradorForm): string | null {
  if (b.plazas !== '' && (!Number.isInteger(Number(b.plazas)) || Number(b.plazas) < 2 || Number(b.plazas) > 128)) return 'Las plazas deben estar entre 2 y 128.'
  if (esFormatoSocial(b.formato)) return validarConfig(b.formato, b.social)
  return null
}

/** Borrador del formulario -> datos de la categoría. */
export function aBorradorCategoria(b: BorradorForm): BorradorCategoria {
  const nombre = normalizarNombreCategoria(b.nombre)
  const sexo = /^masculino/i.test(nombre) ? 'masculino' : /^femenino/i.test(nombre) ? 'femenino' : /^mixto/i.test(nombre) ? 'mixto' : undefined
  const fijas = esParejasFijas(b.formato)
  const reglas = { ...b.reglas, ...(b.reglas.formato === 'juegos' ? { juegos: b.reglas.juegos ?? 8 } : { juegos: undefined }) }
  if (reglas.juegos === undefined) delete reglas.juegos
  return {
    nombre,
    ...(b.plazas !== '' ? { plazas: Number(b.plazas) } : {}),
    formato: b.formato,
    ...(fijas ? { opciones: { ...(sexo ? { sexo } : {}), ...(jueganPorSets(b.formato) ? { reglas } : {}), ...(tieneCuadro(b.formato) && b.tercer ? { tercerPuesto: true } : {}) } } : {}),
    ...(esFormatoSocial(b.formato) ? { configSocial: b.social } : {}),
    ...(esFormatoGrupos(b.formato) ? { configAbierto: b.abierto } : {}),
  }
}

export function EditorCategorias({ value, onChange, siguienteClave }: { value: BorradorForm[]; onChange: (v: BorradorForm[]) => void; siguienteClave: () => number }) {
  const listaId = useId()
  const set = (clave: number, patch: Partial<BorradorForm>) => onChange(value.map((b) => (b.clave === clave ? { ...b, ...patch } : b)))
  const num = (v: string) => (v === '' ? NaN : Number(v))
  return (
    <div className="pagina" style={{ padding: 0 }} data-tour="torneo-categorias-editor">
      <datalist id={listaId}>{sugerenciasCategoria().map((n) => <option key={n} value={n} />)}</datalist>
      {value.map((b, i) => {
        const error = errorBorrador(b)
        const esSocial = esFormatoSocial(b.formato)
        return (
          <div className="cat-editor" key={b.clave} role="group" aria-label={`Categoría ${i + 1}`}>
            <div className="cat-editor-cab">
              <strong>Categoría {i + 1}</strong>
              {value.length > 2 && <button type="button" className="btn peq sec" onClick={() => onChange(value.filter((x) => x.clave !== b.clave))} aria-label={`Quitar la categoría ${i + 1}`}>Quitar</button>}
            </div>
            <label className="campo"><span>Nombre</span>
              <input value={b.nombre} list={listaId} maxLength={40} onChange={(e) => set(b.clave, { nombre: e.target.value })} placeholder="Ej. Masculino 3ª" /></label>
            <div className="cat-chips" role="group" aria-label="Sugerencias de sexo">
              {SEXOS_CATEGORIA.map((s) => (
                <button type="button" key={s} className={`chip${b.nombre.startsWith(s) ? ' activa' : ''}`} onClick={() => set(b.clave, { nombre: conSexo(b.nombre, s) })}>{s}</button>
              ))}
            </div>
            <div className="cat-chips" role="group" aria-label="Sugerencias de nivel">
              {NIVELES_CATEGORIA.map((n) => (
                <button type="button" key={n} className={`chip${b.nombre.endsWith(` ${n}`) || b.nombre === n ? ' activa' : ''}`}
                  onClick={() => set(b.clave, { nombre: conNivel(b.nombre, n) })}>{n}</button>
              ))}
            </div>
            <div className="dos">
              <label className="campo"><span>Plazas (opcional)</span><input type="number" inputMode="numeric" min={2} max={128} value={b.plazas} onChange={(e) => set(b.clave, { plazas: e.target.value })} placeholder="Sin límite" /></label>
              <label className="campo"><span>Formato</span>
                <select value={b.formato} onChange={(e) => {
                  const f = e.target.value as FormatoTorneo
                  set(b.clave, { formato: f, ...(esFormatoSocial(f) ? { social: { ...configSocialPorDefecto(f), pistas: b.social.pistas, puntos: b.social.puntos } } : {}), ...(f === 'grupos' ? { abierto: { ...b.abierto, inscripcion: 'parejas' } } : {}), ...(f === 'abierto' ? { abierto: { ...b.abierto, inscripcion: 'ambas' } } : {}) })
                }}>
                  {GRUPOS_FORMATO.map((g) => (
                    <optgroup key={g.titulo} label={g.titulo}>{g.formatos.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}</optgroup>
                  ))}
                </select></label>
            </div>
            <small>{INFO_FORMATO[b.formato].descripcion}</small>
            {esSocial && (
              <>
                <div className="dos">
                  <label className="campo"><span>Pistas (1–{MAX_PISTAS})</span><input type="number" min={1} max={MAX_PISTAS} value={Number.isNaN(b.social.pistas) ? '' : b.social.pistas} onChange={(e) => set(b.clave, { social: { ...b.social, pistas: num(e.target.value) } })} /></label>
                  <label className="campo"><span>Rondas (1–{MAX_RONDAS})</span><input type="number" min={1} max={MAX_RONDAS} value={Number.isNaN(b.social.rondas) ? '' : b.social.rondas} onChange={(e) => set(b.clave, { social: { ...b.social, rondas: num(e.target.value) } })} /></label>
                </div>
                <label className="campo"><span>Puntos por partido</span>
                  <select value={PUNTOS_OPCIONES.includes(b.social.puntos) ? b.social.puntos : 21} onChange={(e) => set(b.clave, { social: { ...b.social, puntos: Number(e.target.value) } })}>
                    {PUNTOS_OPCIONES.map((p) => <option key={p} value={p}>A {p} puntos</option>)}
                  </select></label>
              </>
            )}
            {esFormatoGrupos(b.formato) && (
              <label className="campo"><span>Pasan al cuadro final</span>
                <select value={b.abierto.clasifican} onChange={(e) => set(b.clave, { abierto: { ...b.abierto, clasifican: Number(e.target.value) as ConfigAbierto['clasifican'] } })}>
                  {CLASIFICAN_OPCIONES.map((n) => <option key={n} value={n}>{n === 0 ? 'Nadie: solo liguilla' : `Los mejores ${n}`}</option>)}
                </select></label>
            )}
            {jueganPorSets(b.formato) && (
              <label className="campo"><span>Formato de partido</span>
                <select value={b.reglas.formato} onChange={(e) => set(b.clave, { reglas: { ...b.reglas, formato: e.target.value as ReglasPartido['formato'], ...(e.target.value === 'juegos' ? { juegos: b.reglas.juegos ?? 8 } : {}) } })}>
                  {(Object.keys(NOMBRE_REGLAS) as ReglasPartido['formato'][]).map((k) => <option key={k} value={k}>{NOMBRE_REGLAS[k]}</option>)}
                </select></label>
            )}
            {b.reglas.formato === 'juegos' && jueganPorSets(b.formato) && (
              <label className="campo"><span>Juegos del partido</span>
                <select value={b.reglas.juegos ?? 8} onChange={(e) => set(b.clave, { reglas: { ...b.reglas, juegos: Number(e.target.value) } })}>
                  {JUEGOS_OPCIONES.map((j) => <option key={j} value={j}>A {j} juegos</option>)}
                </select></label>
            )}
            {tieneCuadro(b.formato) && (
              <label className="fila-sep" style={{ cursor: 'pointer' }}>
                <span><strong>Tercer y cuarto puesto</strong></span>
                <input type="checkbox" checked={b.tercer} onChange={(e) => set(b.clave, { tercer: e.target.checked })} style={{ width: 22, minHeight: 22 }} />
              </label>
            )}
            {error && <small role="alert" style={{ color: 'var(--peligro)' }}>{error}</small>}
          </div>
        )
      })}
      {value.length < MAX_CATEGORIAS && (
        <button type="button" className="btn sec" onClick={() => onChange([...value, nuevoBorrador(siguienteClave())])}>+ Añadir categoría</button>
      )}
    </div>
  )
}
