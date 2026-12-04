import { useState } from 'react'
import { Cabecera, Hoja } from '../components/Comunes'
import { TituloSeccion } from '../components/TituloSeccion'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { crearTorneo } from '../data/acciones'
import { CLUBES } from '../data/seed'
import { useStore } from '../data/store'
import { useNavigate } from 'react-router-dom'
import { aInputFecha, desdeInputs, fechaCorta } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import type { EstadoTorneo, FormatoTorneo, Tournament } from '../data/types'

const SECCIONES: { estado: EstadoTorneo; titulo: string }[] = [
  { estado: 'en_curso', titulo: 'En curso' },
  { estado: 'inscripcion', titulo: 'Inscripción abierta' },
  { estado: 'finalizado', titulo: 'Finalizados' },
]

export function TarjetaTorneo({ t }: { t: Tournament }) {
  return (
    <Tarjeta to={`/torneos/${t.id}`}>
      <div className="fila-sep">
        <strong>{t.nombre}</strong>
        <span className="etiqueta">{t.formato === 'eliminatoria' ? 'Eliminatoria' : 'Liguilla'}</span>
      </div>
      <small>{fechaCorta(t.fecha)} · {t.club}</small>
      <small>Nivel {formatoNivel(t.nivelMin)}–{formatoNivel(t.nivelMax)} · {t.parejas.length} parejas{t.sueltos.length ? ` · ${t.sueltos.length} sueltos` : ''}</small>
    </Tarjeta>
  )
}

export function Torneos() {
  const { torneos } = useStore()
  const [crear, setCrear] = useState(false)
  return (
    <>
      <Cabecera titulo="Torneos" accion={<button className="btn peq" onClick={() => setCrear(true)}>+ Crear</button>} />
      <div className="pagina">
        {SECCIONES.map((s) => {
          const ts = torneos.filter((t) => t.estado === s.estado)
          if (!ts.length) return null
          return (
            <section key={s.estado} className="pagina" style={{ padding: 0 }} aria-label={s.titulo}>
              <TituloSeccion className="sec">{s.titulo}</TituloSeccion>
              {ts.map((t) => <TarjetaTorneo key={t.id} t={t} />)}
            </section>
          )
        })}
      </div>
      {crear && <FormularioTorneo onCerrar={() => setCrear(false)} />}
    </>
  )
}

function FormularioTorneo({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast()
  const nav = useNavigate()
  const [nombre, setNombre] = useState('')
  const [formato, setFormato] = useState<FormatoTorneo>('eliminatoria')
  const [fecha, setFecha] = useState(aInputFecha(new Date(Date.now() + 14 * 86400000)))
  const [club, setClub] = useState(CLUBES[0].nombre)
  const [min, setMin] = useState(2)
  const [max, setMax] = useState(6)
  const valido = nombre.trim().length > 2 && min <= max && !!fecha
  return (
    <Hoja titulo="Crear torneo" onCerrar={onCerrar}>
      <label className="campo"><span>Nombre</span><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Torneo de primavera" /></label>
      <label className="campo"><span>Formato</span>
        <select value={formato} onChange={(e) => setFormato(e.target.value as FormatoTorneo)}>
          <option value="eliminatoria">Eliminatoria</option><option value="liguilla">Liguilla (todos contra todos)</option>
        </select></label>
      <div className="dos">
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className="campo"><span>Club</span><select value={club} onChange={(e) => setClub(e.target.value)}>{CLUBES.map((c) => <option key={c.nombre}>{c.nombre}</option>)}</select></label>
      </div>
      <div className="dos">
        <label className="campo"><span>Nivel mínimo</span><input type="number" min={1} max={7} step={0.5} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
        <label className="campo"><span>Nivel máximo</span><input type="number" min={1} max={7} step={0.5} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
      </div>
      <button className="btn" disabled={!valido} onClick={() => {
        const t = crearTorneo({ nombre: nombre.trim(), formato, fecha: desdeInputs(fecha, '10:00'), club, nivelMin: min, nivelMax: max })
        toast('Torneo creado')
        onCerrar()
        nav(`/torneos/${t.id}`)
      }}>Crear torneo</button>
    </Hoja>
  )
}
