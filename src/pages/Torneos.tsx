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
import { FORMATOS, MAX_PISTAS, MAX_RONDAS, NOMBRE_FORMATO, PUNTOS_OPCIONES, configSocialPorDefecto, esFormatoSocial, validarConfig } from '../lib/formatosSociales'
import type { ConfigSocial, EstadoTorneo, FormatoTorneo, Tournament } from '../data/types'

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
        <span className="etiqueta">{NOMBRE_FORMATO[t.formato]}</span>
      </div>
      <small>{fechaCorta(t.fecha)} · {t.club}</small>
      <small>Nivel {formatoNivel(t.nivelMin)}–{formatoNivel(t.nivelMax)} · {esFormatoSocial(t.formato) && t.formato !== 'rey' ? `${t.estado === 'inscripcion' ? t.sueltos.length : (t.participantesSociales?.length ?? 0)} jugadores · ${t.configSocial?.pistas ?? 1} pistas` : `${t.parejas.length} parejas${t.sueltos.length ? ` · ${t.sueltos.length} sueltos` : ''}`}</small>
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
  const [social, setSocial] = useState<ConfigSocial>(configSocialPorDefecto('americano'))
  const esSocial = esFormatoSocial(formato)
  const errorSocial = esSocial ? validarConfig(formato, social) : null
  const valido = nombre.trim().length > 2 && min <= max && !!fecha && !errorSocial
  const num = (v: string) => (v === '' ? NaN : Number(v))
  return (
    <Hoja titulo="Crear torneo" onCerrar={onCerrar}>
      <label className="campo"><span>Nombre</span><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Torneo de primavera" /></label>
      <label className="campo"><span>Formato</span>
        <select value={formato} onChange={(e) => {
          const f = e.target.value as FormatoTorneo
          setFormato(f)
          if (esFormatoSocial(f)) setSocial((c) => ({ ...configSocialPorDefecto(f), pistas: c.pistas, puntos: c.puntos }))
        }}>
          {FORMATOS.map((f) => <option key={f} value={f}>{NOMBRE_FORMATO[f]}{f === 'liguilla' ? ' (todos contra todos)' : ''}</option>)}
        </select></label>
      {esSocial && (
        <>
          <small>
            {formato === 'americano' && 'Parejas rotativas: cada jugador juega con compañeros distintos y suma los puntos que anota.'}
            {formato === 'mexicano' && 'Primera ronda al azar (o por nivel); después se empareja por clasificación: 1º+4º contra 2º+3º en cada pista.'}
            {formato === 'rey' && 'Parejas fijas: las ganadoras suben de pista y las perdedoras bajan. La pista 1 es la más alta.'}
          </small>
          <div className="dos">
            <label className="campo"><span>Pistas (1–{MAX_PISTAS})</span><input type="number" min={1} max={MAX_PISTAS} value={Number.isNaN(social.pistas) ? '' : social.pistas} onChange={(e) => setSocial({ ...social, pistas: num(e.target.value) })} /></label>
            <label className="campo"><span>Rondas (1–{MAX_RONDAS})</span><input type="number" min={1} max={MAX_RONDAS} value={Number.isNaN(social.rondas) ? '' : social.rondas} onChange={(e) => setSocial({ ...social, rondas: num(e.target.value) })} /></label>
          </div>
          <label className="campo"><span>Puntos por partido</span>
            <select value={PUNTOS_OPCIONES.includes(social.puntos) ? social.puntos : 'otro'} onChange={(e) => setSocial({ ...social, puntos: e.target.value === 'otro' ? 20 : Number(e.target.value) })}>
              {PUNTOS_OPCIONES.map((p) => <option key={p} value={p}>A {p} puntos</option>)}
              <option value="otro">Otro</option>
            </select></label>
          {!PUNTOS_OPCIONES.includes(social.puntos) && (
            <label className="campo"><span>Puntos (personalizado)</span><input type="number" min={1} max={99} value={Number.isNaN(social.puntos) ? '' : social.puntos} onChange={(e) => setSocial({ ...social, puntos: num(e.target.value) })} /></label>
          )}
          {formato === 'mexicano' && (
            <label className="fila-sep" style={{ cursor: 'pointer' }}>
              <span><strong>Primera ronda por nivel</strong><br /><small>Si no, se sortea al azar</small></span>
              <input type="checkbox" checked={!!social.primeraPorNivel} onChange={(e) => setSocial({ ...social, primeraPorNivel: e.target.checked })} style={{ width: 22, minHeight: 22 }} />
            </label>
          )}
          {errorSocial && <small role="alert" style={{ color: 'var(--peligro)' }}>{errorSocial}</small>}
        </>
      )}
      <div className="dos">
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className="campo"><span>Club</span><select value={club} onChange={(e) => setClub(e.target.value)}>{CLUBES.map((c) => <option key={c.nombre}>{c.nombre}</option>)}</select></label>
      </div>
      <div className="dos">
        <label className="campo"><span>Nivel mínimo</span><input type="number" min={1} max={7} step={0.5} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
        <label className="campo"><span>Nivel máximo</span><input type="number" min={1} max={7} step={0.5} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
      </div>
      <button className="btn" disabled={!valido} onClick={() => {
        const t = crearTorneo({ nombre: nombre.trim(), formato, fecha: desdeInputs(fecha, '10:00'), club, nivelMin: min, nivelMax: max, ...(esSocial ? { configSocial: social } : {}) })
        toast('Torneo creado')
        onCerrar()
        nav(`/torneos/${t.id}`)
      }}>Crear torneo</button>
    </Hoja>
  )
}
