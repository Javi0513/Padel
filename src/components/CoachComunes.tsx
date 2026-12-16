import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from './Avatar'
import { Hoja, HojaConfirmar } from './Comunes'
import { NivelBadge } from './NivelBadge'
import { SelectorClub, resolverValorClub, SIN_CLUB, type ValorClub } from './SelectorClub'
import { useToast } from './Toast'
import { crearTorneo, inscribirJugador } from '../data/acciones'
import { useClubes } from '../data/clubes'
import {
  borrarJugada, cancelarClase, comentarJugada, confirmarAsistencia, crearClase, fijarVistaCoach, pasarLista, urlJugada, useCoach, esCoach, soyAlumno,
} from '../data/coach'
import { useStore } from '../data/store'
import { useUbicacion, useYo } from '../hooks'
import {
  DURACIONES_CLASE, FORMATO_COMPETICION_GRUPO, MAX_SEMANAS, NOMBRE_COMPETICION_GRUPO, PERFIL_VACIO, asistente, claseCompleta, leerSegundo, plazasOcupadas, puedeConfirmar, puedePasarLista,
  miniaturaYoutube, nombreSitioVideo, textoSegundo, validarClase, validarPerfilCoach, type ClaseCoach, type DatosPerfilCoach, type GrupoClase, type JugadaCompartida, type TipoCompeticionGrupo,
} from '../lib/coach'
import { configSocialPorDefecto } from '../lib/formatosSociales'
import { aInputFecha, desdeInputs, fechaCorta, hora, nombreAbreviado } from '../lib/formato'
import { esFormatoSocial } from '../lib/formatosSociales'

/** Busca jugadores por id. */
export function useJugadores() {
  const { players } = useStore()
  return useMemo(() => { const m = new Map(players.map((p) => [p.id, p])); return (id: string | null | undefined) => (id ? m.get(id) : undefined) }, [players])
}

const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']
export const diaSemanaCorto = (iso: string) => DIAS[(new Date(iso).getDay() + 6) % 7]
export const textoClaseFecha = (c: Pick<ClaseCoach, 'inicio' | 'duracionMin'>) => `${fechaCorta(c.inicio)} · ${hora(c.inicio)} (${c.duracionMin} min)`

/** Alterna entre vista de coach y de alumno (solo si eres las dos cosas). */
export function SelectorVista({ vista }: { vista: 'coach' | 'alumno' }) {
  const e = useCoach()
  const nav = useNavigate()
  if (!(esCoach(e) && soyAlumno(e))) return null
  const ir = (v: 'coach' | 'alumno') => { fijarVistaCoach(v); nav(v === 'coach' ? '/coach' : '/mi-coach', { replace: true }) }
  return (
    <div className="selector-vista" role="group" aria-label="Vista" data-tour="coach-vista">
      <button className={vista === 'coach' ? 'activa' : ''} aria-pressed={vista === 'coach'} onClick={() => ir('coach')}>Como coach</button>
      <button className={vista === 'alumno' ? 'activa' : ''} aria-pressed={vista === 'alumno'} onClick={() => ir('alumno')}>Como alumno</button>
    </div>
  )
}

/** Formulario de la ficha del coach. */
export function FormularioFicha({ inicial, textoBoton, onGuardar }: { inicial?: DatosPerfilCoach; textoBoton: string; onGuardar: (d: DatosPerfilCoach) => Promise<void> }) {
  const { clubes } = useClubes()
  const { ubicacion: ubic } = useUbicacion()
  const [d, setD] = useState<DatosPerfilCoach>(inicial ?? PERFIL_VACIO)
  const [club, setClub] = useState<ValorClub>(SIN_CLUB)
  const [ocupado, setOcupado] = useState(false)
  const [intento, setIntento] = useState(false)
  const errores = validarPerfilCoach(d)
  const hayErrores = Object.keys(errores).length > 0
  const set = <K extends keyof DatosPerfilCoach>(k: K, v: DatosPerfilCoach[K]) => setD((x) => ({ ...x, [k]: v }))
  const anadirClub = (v: ValorClub) => {
    const id = resolverValorClub(v, clubes).clubId
    setClub(SIN_CLUB)
    if (id && !d.clubes.includes(id)) set('clubes', [...d.clubes, id])
  }
  const niveles = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7]
  return (
    <form className="coach-form" onSubmit={async (e) => { e.preventDefault(); setIntento(true); if (hayErrores) return; setOcupado(true); await onGuardar(d); setOcupado(false) }} noValidate>
      <label className="campo"><span>Presentación (máx. 300)</span>
        <textarea rows={3} maxLength={300} value={d.bio} placeholder="Tu experiencia, cómo das clase…" onChange={(e) => set('bio', e.target.value)} />
        {intento && errores.bio && <small className="error-campo" role="alert">{errores.bio}</small>}
      </label>
      <div className="coach-dos">
        <label className="campo"><span>Nivel mínimo</span>
          <select value={d.nivelMin} onChange={(e) => set('nivelMin', Number(e.target.value))}>{niveles.map((n) => <option key={n} value={n}>{n.toFixed(1).replace('.', ',')}</option>)}</select>
        </label>
        <label className="campo"><span>Nivel máximo</span>
          <select value={d.nivelMax} onChange={(e) => set('nivelMax', Number(e.target.value))}>{niveles.map((n) => <option key={n} value={n}>{n.toFixed(1).replace('.', ',')}</option>)}</select>
        </label>
      </div>
      {intento && errores.nivelMax && <small className="error-campo" role="alert">{errores.nivelMax}</small>}
      <label className="campo"><span>Zona</span>
        <input value={d.zona} maxLength={80} placeholder="Ciudad o barrio" onChange={(e) => set('zona', e.target.value)} />
      </label>
      <div className="coach-dos">
        <label className="campo"><span>€ clase individual</span>
          <input inputMode="decimal" value={d.precioIndividual} placeholder="Opcional" onChange={(e) => set('precioIndividual', e.target.value)} />
          {intento && errores.precioIndividual && <small className="error-campo" role="alert">{errores.precioIndividual}</small>}
        </label>
        <label className="campo"><span>€ clase grupal</span>
          <input inputMode="decimal" value={d.precioGrupal} placeholder="Opcional" onChange={(e) => set('precioGrupal', e.target.value)} />
          {intento && errores.precioGrupal && <small className="error-campo" role="alert">{errores.precioGrupal}</small>}
        </label>
      </div>
      <p className="suave coach-nota">Los precios son orientativos: se mostrarán en tu ficha, no se cobra nada dentro de la app.</p>
      <div className="campo">
        <span>Clubes donde das clase (máx. 5)</span>
        {d.clubes.length > 0 && (
          <div className="coach-chips">
            {d.clubes.map((id) => <button type="button" key={id} className="chip activa" aria-label={`Quitar ${clubes.find((c) => c.id === id)?.nombre ?? 'club'}`} onClick={() => set('clubes', d.clubes.filter((x) => x !== id))}>{clubes.find((c) => c.id === id)?.nombre ?? 'Club'} ✕</button>)}
          </div>
        )}
        {d.clubes.length < 5 && <SelectorClub ubicacion={ubic} valor={club} onChange={anadirClub} etiqueta="Añadir club" opcional />}
      </div>
      <label className="coach-check"><input type="checkbox" checked={d.contacto} onChange={(e) => set('contacto', e.target.checked)} /> <span>Permitir que me escriban dentro de la app</span></label>
      <button className="btn" type="submit" disabled={ocupado}>{textoBoton}</button>
    </form>
  )
}

/** Fila de una clase con acciones según el rol. */
export function FilaClase({ clase, yo, onLista, onCancelar, nombreGrupo }: { clase: ClaseCoach; yo: string; onLista?: () => void; onCancelar?: () => void; nombreGrupo?: string }) {
  const toast = useToast()
  const jug = useJugadores()
  const ahora = Date.now()
  const esCoachDeClase = clase.coach === yo
  const mio = asistente(clase, yo)
  const titulo = clase.titulo || (clase.tipo === 'grupo' ? nombreGrupo ?? 'Clase de grupo' : `Clase con ${nombreAbreviado(jug(clase.alumnoId))}`)
  const responder = async (voy: boolean) => { const r = await confirmarAsistencia(clase.id, voy); if (!r.ok) toast(r.error) }
  const cancelada = clase.estado === 'cancelada'
  return (
    <div className={`coach-clase${cancelada ? ' cancelada' : ''}`} data-clase={clase.id}>
      <div className="fila-sep">
        <span className="fila-texto"><strong>{titulo}{cancelada ? ' · Cancelada' : ''}</strong><small>{textoClaseFecha(clase)}</small>{clase.lugar && <small>{clase.lugar}</small>}</span>
        {clase.plazas !== null && <small className="coach-plazas">{plazasOcupadas(clase)}/{clase.plazas} plazas</small>}
      </div>
      {!esCoachDeClase && mio && !cancelada && (
        <div className="fila-botones">
          {puedeConfirmar(clase, ahora) ? (
            <>
              <button className={`btn peq${mio.confirmacion === 'voy' ? '' : ' sec'}`} aria-pressed={mio.confirmacion === 'voy'} disabled={mio.confirmacion !== 'voy' && claseCompleta(clase)} onClick={() => void responder(true)}>Voy</button>
              <button className={`btn peq${mio.confirmacion === 'no_voy' ? ' peligro' : ' sec'}`} aria-pressed={mio.confirmacion === 'no_voy'} onClick={() => void responder(false)}>No voy</button>
            </>
          ) : <small className="suave">{mio.asistencia === 'asistio' ? 'Asististe' : mio.asistencia === 'falto' ? 'No asististe' : mio.confirmacion === 'voy' ? 'Dijiste que ibas' : ''}</small>}
        </div>
      )}
      {esCoachDeClase && !cancelada && (
        <>
          <small className="suave">{clase.asistentes.filter((a) => a.confirmacion === 'voy').length} van · {clase.asistentes.filter((a) => a.confirmacion === 'no_voy').length} no van · {clase.asistentes.filter((a) => a.confirmacion === 'pendiente').length} sin responder</small>
          <div className="fila-botones">
            {onLista && puedePasarLista(clase, ahora) && <button className="btn peq" onClick={onLista} data-tour="coach-lista">{clase.asistentes.some((a) => a.asistencia) ? 'Ver lista' : 'Pasar lista'}</button>}
            {onCancelar && esFuturaClase(clase, ahora) && <button className="btn peq sec" onClick={onCancelar}>Cancelar clase</button>}
          </div>
        </>
      )}
    </div>
  )
}
const esFuturaClase = (c: ClaseCoach, ahora: number) => Date.parse(c.inicio) + c.duracionMin * 60000 > ahora

/** Hoja para pasar lista. */
export function HojaLista({ clase, onCerrar }: { clase: ClaseCoach; onCerrar: () => void }) {
  const toast = useToast()
  const jug = useJugadores()
  const [lista, setLista] = useState<Record<string, boolean>>(() => Object.fromEntries(clase.asistentes.map((a) => [a.alumno, a.asistencia ? a.asistencia === 'asistio' : a.confirmacion === 'voy'])))
  const [ocupado, setOcupado] = useState(false)
  const guardar = async () => { setOcupado(true); const r = await pasarLista(clase.id, lista); setOcupado(false); if (r.ok) { toast('Lista guardada'); onCerrar() } else toast(r.error) }
  return (
    <Hoja titulo="Pasar lista" onCerrar={onCerrar}>
      <p className="suave">{textoClaseFecha(clase)}</p>
      <div className="lista">
        {clase.asistentes.map((a) => {
          const p = jug(a.alumno)
          return (
            <label className="fila coach-lista-fila" key={a.alumno}>
              {p && <Avatar avatar={p.avatar} size={36} />}
              <span className="fila-texto"><strong>{nombreAbreviado(p)}</strong><small>{a.confirmacion === 'voy' ? 'Confirmó que iba' : a.confirmacion === 'no_voy' ? 'Dijo que no iba' : 'No respondió'}</small></span>
              <input type="checkbox" checked={!!lista[a.alumno]} aria-label={`${nombreAbreviado(p)} asistió`} onChange={(e) => setLista((l) => ({ ...l, [a.alumno]: e.target.checked }))} />
              <span className="coach-lista-estado">{lista[a.alumno] ? 'Asistió' : 'Faltó'}</span>
            </label>
          )
        })}
      </div>
      <button className="btn" disabled={ocupado} onClick={() => void guardar()}>Guardar lista</button>
    </Hoja>
  )
}

/** Hoja de cancelación (con opción de toda la serie). */
export function HojaCancelar({ clase, onCerrar }: { clase: ClaseCoach; onCerrar: () => void }) {
  const toast = useToast()
  const [ocupado, setOcupado] = useState(false)
  const hacer = async (serie: boolean) => { setOcupado(true); const r = await cancelarClase(clase.id, serie); setOcupado(false); if (r.ok) { toast(r.valor > 1 ? `${r.valor} clases canceladas` : 'Clase cancelada'); onCerrar() } else toast(r.error) }
  if (!clase.serie) return <HojaConfirmar titulo="Cancelar la clase" texto={`Se avisará a los alumnos de la clase del ${textoClaseFecha(clase)}.`} confirmar="Cancelar clase" onConfirmar={() => void hacer(false)} onCerrar={onCerrar} />
  return (
    <Hoja titulo="Cancelar la clase" onCerrar={onCerrar}>
      <p>Se avisará a los alumnos. Esta clase se repite cada semana.</p>
      <div className="fila-botones">
        <button className="btn peligro" disabled={ocupado} onClick={() => void hacer(false)}>Solo esta clase</button>
        <button className="btn peligro" disabled={ocupado} onClick={() => void hacer(true)}>Esta y las siguientes</button>
        <button className="btn sec" onClick={onCerrar}>Volver</button>
      </div>
    </Hoja>
  )
}

/** Hoja para crear una clase (individual o de grupo), con repetición semanal opcional. */
export function HojaNuevaClase({ grupos, alumnos, grupoInicial, onCerrar }: { grupos: GrupoClase[]; alumnos: string[]; grupoInicial?: string; onCerrar: () => void }) {
  const toast = useToast()
  const jug = useJugadores()
  const { clubes } = useClubes()
  const { ubicacion: ubic } = useUbicacion()
  const manana = new Date(Date.now() + 86400000)
  const [tipo, setTipo] = useState<'individual' | 'grupo'>(grupoInicial || grupos.length ? 'grupo' : 'individual')
  const [grupoId, setGrupoId] = useState(grupoInicial ?? grupos[0]?.id ?? '')
  const [alumnoId, setAlumnoId] = useState(alumnos[0] ?? '')
  const [titulo, setTitulo] = useState('')
  const [fecha, setFecha] = useState(aInputFecha(manana))
  const [h, setH] = useState('19:00')
  const [dur, setDur] = useState(60)
  const [club, setClub] = useState<ValorClub>(SIN_CLUB)
  const [plazas, setPlazas] = useState('')
  const [repite, setRepite] = useState(false)
  const [semanas, setSemanas] = useState(8)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const guardar = async () => {
    const c = resolverValorClub(club, clubes)
    const datos = {
      tipo, grupoId: tipo === 'grupo' ? grupoId : null, alumnoId: tipo === 'individual' ? alumnoId : null, titulo: titulo.trim(), inicio: desdeInputs(fecha, h), duracionMin: dur,
      clubId: c.clubId ?? null, lugar: c.club, plazas: plazas.trim() ? Number(plazas) : null, semanas: repite ? semanas : 1,
    }
    const err = validarClase(datos)
    if (err) { setError(err); return }
    setOcupado(true)
    const r = await crearClase(datos)
    setOcupado(false)
    if (r.ok) { toast(datos.semanas > 1 ? `${datos.semanas} clases creadas` : 'Clase creada'); onCerrar() } else setError(r.error)
  }
  return (
    <Hoja titulo="Nueva clase" onCerrar={onCerrar}>
      <div className="coach-form">
        {!grupoInicial && (
          <div className="chips-fila" role="group" aria-label="Tipo de clase">
            <button type="button" className={`chip${tipo === 'grupo' ? ' activa' : ''}`} onClick={() => setTipo('grupo')} disabled={grupos.length === 0}>De grupo</button>
            <button type="button" className={`chip${tipo === 'individual' ? ' activa' : ''}`} onClick={() => setTipo('individual')} disabled={alumnos.length === 0}>Individual</button>
          </div>
        )}
        {tipo === 'grupo'
          ? !grupoInicial && <label className="campo"><span>Grupo</span><select value={grupoId} onChange={(e) => setGrupoId(e.target.value)}>{grupos.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}</select></label>
          : <label className="campo"><span>Alumno</span><select value={alumnoId} onChange={(e) => setAlumnoId(e.target.value)}>{alumnos.map((a) => <option key={a} value={a}>{jug(a)?.nombre ?? a}</option>)}</select></label>}
        <label className="campo"><span>Título (opcional)</span><input value={titulo} maxLength={60} onChange={(e) => setTitulo(e.target.value)} /></label>
        <div className="coach-dos">
          <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
          <label className="campo"><span>Hora</span><input type="time" value={h} onChange={(e) => setH(e.target.value)} /></label>
        </div>
        <div className="coach-dos">
          <label className="campo"><span>Duración</span><select value={dur} onChange={(e) => setDur(Number(e.target.value))}>{DURACIONES_CLASE.map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
          <label className="campo"><span>Plazas (opcional)</span><input inputMode="numeric" value={plazas} onChange={(e) => setPlazas(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <SelectorClub ubicacion={ubic} valor={club} onChange={setClub} etiqueta="Club o pista" opcional />
        <label className="coach-check"><input type="checkbox" checked={repite} onChange={(e) => setRepite(e.target.checked)} /> <span>Repetir cada semana</span></label>
        {repite && (
          <label className="campo"><span>Número de semanas (máx. {MAX_SEMANAS}) · mismo día y hora</span>
            <input type="number" min={2} max={MAX_SEMANAS} value={semanas} onChange={(e) => setSemanas(Number(e.target.value))} />
          </label>
        )}
        {error && <p className="error-campo" role="alert">{error}</p>}
        <button className="btn" disabled={ocupado} onClick={() => void guardar()}>{repite ? `Crear ${semanas} clases` : 'Crear clase'}</button>
      </div>
    </Hoja>
  )
}

/** «Crear americano, torneo o liga con este grupo»: crea el torneo e inscribe a los miembros. */
export function HojaCompeticionGrupo({ grupo, onCerrar }: { grupo: GrupoClase; onCerrar: () => void }) {
  const toast = useToast()
  const nav = useNavigate()
  const yo = useYo()
  const { clubes } = useClubes()
  const { ubicacion: ubic } = useUbicacion()
  const [tipo, setTipo] = useState<TipoCompeticionGrupo>('americano')
  const [nombre, setNombre] = useState(`Americano ${grupo.nombre}`)
  const [fecha, setFecha] = useState(aInputFecha(new Date(Date.now() + 7 * 86400000)))
  const [club, setClub] = useState<ValorClub>(SIN_CLUB)
  const cambiarTipo = (t: TipoCompeticionGrupo) => { setTipo(t); setNombre(`${t === 'americano' ? 'Americano' : t === 'torneo' ? 'Torneo' : 'Liga'} ${grupo.nombre}`) }
  const crear = () => {
    const formato = FORMATO_COMPETICION_GRUPO[tipo]
    const c = resolverValorClub(club, clubes)
    const t = crearTorneo({
      nombre: nombre.trim() || NOMBRE_COMPETICION_GRUPO[tipo], formato, fecha: desdeInputs(fecha, '10:00'), club: c.club || 'Por definir', ...(c.clubId ? { clubId: c.clubId } : {}),
      nivelMin: 1, nivelMax: 7, ...(esFormatoSocial(formato) ? { configSocial: configSocialPorDefecto(formato) } : {}),
    })
    for (const m of grupo.miembros) if (m !== yo.id) inscribirJugador(t.id, m)
    toast(`Creado con ${grupo.miembros.length} ${grupo.miembros.length === 1 ? 'alumno inscrito' : 'alumnos inscritos'}`)
    onCerrar()
    nav(`/torneos/${t.id}`)
  }
  return (
    <Hoja titulo="Competición con este grupo" onCerrar={onCerrar}>
      <div className="coach-form">
        <div className="chips-fila" role="group" aria-label="Tipo de competición">
          {(['americano', 'torneo', 'liga'] as const).map((t) => <button type="button" key={t} className={`chip${tipo === t ? ' activa' : ''}`} onClick={() => cambiarTipo(t)}>{t === 'americano' ? 'Americano' : t === 'torneo' ? 'Torneo' : 'Liga'}</button>)}
        </div>
        <p className="suave coach-nota">{NOMBRE_COMPETICION_GRUPO[tipo]}. Se inscribirá a los {grupo.miembros.length} miembros del grupo.</p>
        <label className="campo"><span>Nombre</span><input value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <SelectorClub ubicacion={ubic} valor={club} onChange={setClub} etiqueta="Club o pista" opcional />
        <button className="btn" disabled={grupo.miembros.length === 0} onClick={crear}>Crear y abrir</button>
      </div>
    </Hoja>
  )
}

/** Jugada compartida por enlace (tarjeta con «Abrir vídeo») y sus comentarios (alumno y coach). Las antiguas con archivo siguen con su vídeo. */
export function JugadaCoach({ jugada, puedeBorrar }: { jugada: JugadaCompartida; puedeBorrar: boolean }) {
  const toast = useToast()
  const jug = useJugadores()
  const yo = useYo()
  const [url, setUrl] = useState<string | null>(null)
  const [cargado, setCargado] = useState(false)
  const [sinMiniatura, setSinMiniatura] = useState(false)
  const miniatura = jugada.enlace ? miniaturaYoutube(jugada.enlace) : null
  const [texto, setTexto] = useState('')
  const [seg, setSeg] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => { if (jugada.enlace) return; let vivo = true; void urlJugada(jugada).then((u) => { if (vivo) { setUrl(u); setCargado(true) } }); return () => { vivo = false } }, [jugada])
  const enviar = async () => {
    if (!texto.trim()) return
    const s = leerSegundo(seg)
    if (seg.trim() && s === null) { toast('El segundo debe ser como 1:05 o 65.'); return }
    setOcupado(true)
    const r = await comentarJugada(jugada.id, texto.trim(), s)
    setOcupado(false)
    if (r.ok) { setTexto(''); setSeg('') } else toast(r.error)
  }
  return (
    <div className="coach-jugada" data-jugada={jugada.id}>
      <div className="fila-sep"><strong>{jugada.titulo}</strong>{puedeBorrar && <button className="btn peq sec" onClick={() => void borrarJugada(jugada).then((r) => { if (!r.ok) toast(r.error) })}>Quitar</button>}</div>
      <small className="suave">{fechaCorta(jugada.creado)}{jugada.enlace && ` · ${nombreSitioVideo(jugada.enlace)}`}</small>
      {jugada.enlace ? (
        <div className="coach-enlace">
          {miniatura && !sinMiniatura && (
            <a href={jugada.enlace} target="_blank" rel="noopener noreferrer" aria-label={`Abrir vídeo: ${jugada.titulo}`} tabIndex={-1}>
              <img className="coach-miniatura" src={miniatura} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setSinMiniatura(true)} />
            </a>
          )}
          <a className="btn peq" href={jugada.enlace} target="_blank" rel="noopener noreferrer">Abrir vídeo</a>
        </div>
      ) : url ? <video src={url} controls playsInline preload="metadata" className="coach-video" aria-label={jugada.titulo} /> : <p className="suave">{cargado ? 'El vídeo no está disponible en este dispositivo.' : 'Cargando el vídeo…'}</p>}
      {jugada.comentarios.length > 0 && (
        <ul className="coach-comentarios">
          {jugada.comentarios.map((c) => (
            <li key={c.id}><strong>{c.autor === yo.id ? 'Tú' : nombreAbreviado(jug(c.autor))}</strong>{c.segundo !== null && <span className="coach-seg"> · {textoSegundo(c.segundo)}</span>}<span>: {c.texto}</span></li>
          ))}
        </ul>
      )}
      <div className="coach-comentar">
        <input aria-label="Comentario" value={texto} maxLength={500} placeholder="Escribe un comentario" onChange={(e) => setTexto(e.target.value)} />
        <input aria-label="Segundo (opcional)" className="coach-seg-input" value={seg} placeholder="0:12" inputMode="text" maxLength={6} onChange={(e) => setSeg(e.target.value)} />
        <button className="btn peq" disabled={ocupado || !texto.trim()} onClick={() => void enviar()}>Comentar</button>
      </div>
    </div>
  )
}

/** Fila de alumno con mini gráfico. */
export function MiniGrafico({ puntos }: { puntos: string }) {
  if (!puntos) return null
  return <svg className="mini-grafico" width="64" height="26" viewBox="0 0 64 26" role="img" aria-label="Evolución del nivel"><polyline points={puntos} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

export function CabeceraAlumno({ id, sub }: { id: string; sub?: string }) {
  const jug = useJugadores()
  const p = jug(id)
  if (!p) return null
  return (
    <div className="fila-main coach-cab">
      <Avatar avatar={p.avatar} />
      <span className="fila-texto"><strong>{p.nombre}</strong>{sub && <small>{sub}</small>}</span>
      <NivelBadge nivel={p.nivel} />
    </div>
  )
}

export { Link }
