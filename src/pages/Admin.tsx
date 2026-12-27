import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Cabecera, Hoja } from '../components/Comunes'
import { GraficoSemanas } from '../components/GraficoSemanas'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import {
  cargarClubes, cargarCoaches, darPlanCoach, quitarPlanCoach, cargarResumen, cargarSemanas, cargarTodos, cargarUsuarios, darPlan, darPlanClub, enviarmeInforme, fijarPistasExtra, quitarPlan, quitarPlanClub, useEsAdmin,
} from '../data/admin'
import {
  importeClub,
  FILTROS_ADMIN, FILTROS_CLUB_ADMIN, FILTROS_COACH_ADMIN, etiquetaPlanCoach, coachConPlan, aCsv, diasHastaFecha, etiquetaPlan, etiquetaPlanClub, clubConPlan,
  type ClubAdmin, type CoachAdmin, type FiltroCoachAdmin, type FiltroAdmin, type FiltroClubAdmin, type ResumenAdmin, type SemanaAdmin, type UsuarioAdmin,
} from '../lib/admin'
import { NOMBRE_PLAN_CLUB, PISTAS_INCLUIDAS, euros, type OrigenPlan, type PlanClub } from '../lib/planes'
import { fechaConAnio, sinFechaDeFin, textoDias } from '../lib/miPlan'

const PAGINA = 50

const claseChip = (u: UsuarioAdmin) => `plan-chip ${u.plan !== 'pro' ? 'gratis' : u.origen === 'prueba' ? 'prueba' : u.origen === 'regalo' ? 'regalo' : 'pago'}`

/** Texto «desde – hasta» y «quedan N días» de una fila. */
function PeriodoUsuario({ u }: { u: UsuarioAdmin }) {
  if (!u.proHasta) return <small>Sin Pro</small>
  const desde = u.proDesde ? fechaConAnio(u.proDesde) : '?'
  if (u.plan !== 'pro') return <small>{desde} – {fechaConAnio(u.proHasta)} · terminó</small>
  if (sinFechaDeFin(u.proHasta)) return <small>{desde} – sin fecha de fin</small>
  return (
    <small>
      {desde} – {fechaConAnio(u.proHasta)} · <span className={u.diasRestantes <= 7 ? 'quedan urgente' : 'quedan'}>{textoDias(u.diasRestantes)}</span>
    </small>
  )
}

/** «desde – hasta · quedan N días» de un club con plan. */
function PeriodoClub({ c }: { c: ClubAdmin }) {
  if (!c.plan) return <small>{c.pruebaUsada ? 'Sin plan · ya usó su prueba' : 'Sin plan'}</small>
  const desde = c.desde ? fechaConAnio(c.desde) : '?'
  if (!c.hasta) return <small>{desde} – sin fecha de fin</small>
  if (!clubConPlan(c, Date.now())) return <small>{desde} – {fechaConAnio(c.hasta)} · terminó</small>
  return <small>{desde} – {fechaConAnio(c.hasta)} · <span className={c.diasRestantes <= 7 ? 'quedan urgente' : 'quedan'}>{textoDias(c.diasRestantes)}</span></small>
}

/** «desde – hasta · quedan N días» de un coach con plan. */
function PeriodoCoach({ c }: { c: CoachAdmin }) {
  if (!c.plan) return <small>{c.pruebaUsada ? 'Sin plan · ya usó su prueba' : c.porClub ? 'Plan incluido por un club' : 'Sin plan'}</small>
  const desde = c.desde ? fechaConAnio(c.desde) : '?'
  if (!c.hasta) return <small>{desde} – sin fecha de fin</small>
  return <small>{desde} – {fechaConAnio(c.hasta)} · <span className={c.diasRestantes <= 7 ? 'quedan urgente' : 'quedan'}>{textoDias(c.diasRestantes)}</span></small>
}

function descargarCsv(nombre: string, texto: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** #/admin: panel del administrador. Solo accesible si el servidor dice que lo eres (es_admin); si no, vuelve a Perfil. */
export function Admin() {
  const esAdmin = useEsAdmin()
  const [listo, setListo] = useState(false)
  useEffect(() => { const t = setTimeout(() => setListo(true), 1200); return () => clearTimeout(t) }, [])
  if (!esAdmin) return listo ? <Navigate to="/perfil" replace /> : <Cabecera titulo="Administración" atras="/perfil" />
  return <PanelAdmin />
}

function PanelAdmin() {
  const toast = useToast()
  const [resumen, setResumen] = useState<ResumenAdmin | null>(null)
  const [semanas, setSemanas] = useState<SemanaAdmin[]>([])
  const [filas, setFilas] = useState<UsuarioAdmin[]>([])
  const [total, setTotal] = useState(0)
  const [busqueda, setBusqueda] = useState('')
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState<FiltroAdmin>('todos')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(true)
  const [sel, setSel] = useState<UsuarioAdmin | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => { const t = setTimeout(() => setQ(busqueda), 250); return () => clearTimeout(t) }, [busqueda])

  const cargarCabecera = useCallback(async () => {
    const [r, s] = await Promise.all([cargarResumen(), cargarSemanas(12)])
    if (r.ok) setResumen(r.datos); else setError(r.error)
    if (s.ok) setSemanas(s.datos)
  }, [])
  const cargarLista = useCallback(async (offset: number) => {
    setCargando(true)
    const r = await cargarUsuarios({ busqueda: q, filtro, limite: PAGINA, offset })
    setCargando(false)
    if (!r.ok) { setError(r.error); return }
    setError('')
    setFilas((prev) => (offset === 0 ? r.datos.filas : [...prev, ...r.datos.filas]))
    setTotal(r.datos.total)
  }, [q, filtro])

  useEffect(() => { void cargarCabecera() }, [cargarCabecera])
  useEffect(() => { void cargarLista(0) }, [cargarLista])

  const refrescar = async () => { await Promise.all([cargarCabecera(), cargarLista(0), cargarListaClubes(), cargarListaCoaches()]) }

  // Clubes (0014)
  const [clubes, setClubes] = useState<ClubAdmin[]>([])
  const [totalClubes, setTotalClubes] = useState(0)
  const [filtroClub, setFiltroClub] = useState<FiltroClubAdmin>('con_plan')
  const [selClub, setSelClub] = useState<ClubAdmin | null>(null)
  const cargarListaClubes = useCallback(async () => {
    const r = await cargarClubes({ busqueda: q, filtro: filtroClub, limite: 200, offset: 0 })
    if (!r.ok) { setError(r.error); return }
    setClubes(r.datos.filas)
    setTotalClubes(r.datos.total)
  }, [q, filtroClub])
  useEffect(() => { void cargarListaClubes() }, [cargarListaClubes])
  // Coaches (0015)
  const [coaches, setCoaches] = useState<CoachAdmin[]>([])
  const [totalCoaches, setTotalCoaches] = useState(0)
  const [filtroCoach, setFiltroCoach] = useState<FiltroCoachAdmin>('con_plan')
  const [selCoach, setSelCoach] = useState<CoachAdmin | null>(null)
  const cargarListaCoaches = useCallback(async () => {
    const r = await cargarCoaches({ busqueda: q, filtro: filtroCoach, limite: 200, offset: 0 })
    if (!r.ok) return
    setCoaches(r.datos.filas)
    setTotalCoaches(r.datos.total)
  }, [q, filtroCoach])
  useEffect(() => { void cargarListaCoaches() }, [cargarListaCoaches])

  const csv = async () => {
    setOcupado(true)
    const r = await cargarTodos(q, filtro)
    setOcupado(false)
    if (!r.ok) { toast(r.error); return }
    descargarCsv(`palazo-usuarios-${filtro}-${new Date().toISOString().slice(0, 10)}.csv`, aCsv(r.datos))
    toast(`CSV descargado (${r.datos.length} usuarios)`)
  }

  const informe = async () => {
    setOcupado(true)
    const r = await enviarmeInforme()
    setOcupado(false)
    toast(r.ok ? r.datos : r.error)
  }

  const tarjetas: { etiqueta: string; valor: string }[] = resumen ? [
    { etiqueta: 'Usuarios', valor: String(resumen.usuarios) },
    { etiqueta: 'Nuevos esta semana', valor: String(resumen.nuevos7) },
    { etiqueta: 'Pro de pago', valor: String(resumen.proPago) },
    { etiqueta: 'En prueba', valor: String(resumen.enPrueba) },
    { etiqueta: 'Regalo', valor: String(resumen.regalo) },
    { etiqueta: 'Caducan en 7 días', valor: String(resumen.caducan7) },
    { etiqueta: 'Clubes en prueba', valor: String(resumen.clubesEnPrueba) },
    { etiqueta: 'Clubes de pago', valor: String(resumen.clubesPago) },
    { etiqueta: 'Coaches en prueba', valor: String(resumen.coachesEnPrueba) },
    { etiqueta: 'Coaches de pago', valor: String(resumen.coachesPago) },
    { etiqueta: 'Coaches caducan en 7 días', valor: String(resumen.coachesCaducan7) },
    { etiqueta: 'Ingresos estimados / mes', valor: euros(resumen.ingresosMes) },
  ] : []

  return (
    <>
      <Cabecera titulo="Administración" atras="/perfil" />
      <div className="pagina admin">
        <p className="aviso" role="note">Aquí ves correos de usuarios: no hagas capturas ni compartas el CSV con nadie.</p>
        {error && <p className="aviso error" role="alert">{error}</p>}

        <Tarjeta titulo="Resumen" tour="admin-resumen">
          <div className="admin-tarjetas">
            {tarjetas.map((t) => <div key={t.etiqueta} className="admin-dato"><strong>{t.valor}</strong><small>{t.etiqueta}</small></div>)}
          </div>
          {resumen && <small className="suave">{resumen.confirmados} con correo confirmado · {resumen.nuevosHoy} hoy · {resumen.nuevos30} en 30 días · ingresos: estimación, no contabilidad.</small>}
        </Tarjeta>

        <Tarjeta titulo="Registros por semana" tour="admin-grafico">
          {semanas.length > 0 && <GraficoSemanas datos={semanas} />}
        </Tarjeta>

        <Tarjeta titulo={`Usuarios (${total})`} tour="admin-usuarios">
          <label className="campo">
            <span>Buscar por nombre o correo</span>
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar…" autoComplete="off" data-testid="admin-buscar" />
          </label>
          <div className="filtros" role="group" aria-label="Filtro de usuarios">
            {FILTROS_ADMIN.map((f) => (
              <button key={f.id} className={`chip${filtro === f.id ? ' activa' : ''}`} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.etiqueta}</button>
            ))}
          </div>
          <div className="fila-botones">
            <button className="btn sec peq" disabled={ocupado} onClick={() => void csv()}>Descargar CSV</button>
            <button className="btn sec peq" disabled={ocupado} onClick={() => void informe()}>Enviarme el informe ahora</button>
          </div>
          <div className="lista admin-lista">
            {filas.map((u) => (
              <button key={u.id} className="admin-fila" onClick={() => setSel(u)} aria-label={`Abrir la ficha de ${u.nombre || u.correo}`}>
                <span className="admin-fila-texto">
                  <strong>{u.nombre || 'Sin nombre'}</strong>
                  <small>{u.correo}</small>
                  <small>Alta {fechaConAnio(u.alta)}</small>
                  <PeriodoUsuario u={u} />
                </span>
                <span className={claseChip(u)}>{etiquetaPlan(u)}</span>
              </button>
            ))}
            {!cargando && filas.length === 0 && <p className="vacio">Ningún usuario coincide.</p>}
          </div>
          {filas.length < total && <button className="btn sec block" disabled={cargando} onClick={() => void cargarLista(filas.length)}>Cargar más ({total - filas.length})</button>}
        </Tarjeta>

        <Tarjeta titulo={`Clubes (${totalClubes})`} tour="admin-clubes">
          <small className="suave">Planes de club: pruebas, contratados y regalados. La búsqueda de arriba también filtra esta lista.</small>
          <div className="filtros" role="group" aria-label="Filtro de clubes">
            {FILTROS_CLUB_ADMIN.map((f) => (
              <button key={f.id} className={`chip${filtroClub === f.id ? ' activa' : ''}`} aria-pressed={filtroClub === f.id} onClick={() => setFiltroClub(f.id)}>{f.etiqueta}</button>
            ))}
          </div>
          <div className="lista admin-lista" data-testid="admin-clubes">
            {clubes.map((c) => (
              <button key={c.id} className="admin-fila" onClick={() => setSelClub(c)} aria-label={`Abrir la ficha del club ${c.nombre}`}>
                <span className="admin-fila-texto">
                  <strong>{c.nombre}</strong>
                  <small>{c.municipio}{c.verificado ? '' : ' · sin verificar'}</small>
                  <small>{c.gestorNombre || 'Sin gestor'}{c.gestorCorreo ? ` · ${c.gestorCorreo}` : ''}</small>
                  <PeriodoClub c={c} />
                </span>
                <span className={`plan-chip ${!c.plan || !clubConPlan(c, Date.now()) ? 'gratis' : c.origen === 'prueba' ? 'prueba' : c.origen === 'regalo' ? 'regalo' : 'pago'}`}>{etiquetaPlanClub(c)}</span>
              </button>
            ))}
            {clubes.length === 0 && <p className="vacio">Ningún club coincide.</p>}
          </div>
        </Tarjeta>

        <Tarjeta titulo={`Coaches (${totalCoaches})`} tour="admin-coaches">
          <small className="suave">Planes Coach: pruebas, contratados y regalados. La búsqueda de arriba también filtra esta lista.</small>
          <div className="filtros" role="group" aria-label="Filtro de coaches">
            {FILTROS_COACH_ADMIN.map((f) => (
              <button key={f.id} className={`chip${filtroCoach === f.id ? ' activa' : ''}`} aria-pressed={filtroCoach === f.id} onClick={() => setFiltroCoach(f.id)}>{f.etiqueta}</button>
            ))}
          </div>
          <div className="lista admin-lista" data-testid="admin-coaches">
            {coaches.map((c) => (
              <button key={c.id} className="admin-fila" onClick={() => setSelCoach(c)} aria-label={`Abrir la ficha del coach ${c.nombre}`}>
                <span className="admin-fila-texto">
                  <strong>{c.nombre || 'Sin nombre'}</strong>
                  <small>{c.correo}</small>
                  <small>{c.alumnos} {c.alumnos === 1 ? 'alumno' : 'alumnos'}</small>
                  <PeriodoCoach c={c} />
                </span>
                <span className={`plan-chip ${!coachConPlan(c, Date.now()) ? 'gratis' : c.origen === 'prueba' ? 'prueba' : c.origen === 'regalo' ? 'regalo' : 'pago'}`}>{etiquetaPlanCoach(c)}</span>
              </button>
            ))}
            {coaches.length === 0 && <p className="vacio">Ningún coach coincide.</p>}
          </div>
        </Tarjeta>
      </div>
      {selCoach && <FichaCoach c={selCoach} onCerrar={() => setSelCoach(null)} onCambio={async (m) => { toast(m); setSelCoach(null); await refrescar() }} />}
      {selClub && <FichaClub c={selClub} onCerrar={() => setSelClub(null)} onCambio={async (m) => { toast(m); setSelClub(null); await refrescar() }} />}
      {sel && <Ficha u={sel} onCerrar={() => setSel(null)} onCambio={async (m) => { toast(m); setSel(null); await refrescar() }} />}
    </>
  )
}

type Accion = null | { tipo: 'dar'; dias: number; origen: 'prueba' | 'regalo' } | { tipo: 'quitar' }

function Ficha({ u, onCerrar, onCambio }: { u: UsuarioAdmin; onCerrar: () => void; onCambio: (mensaje: string) => Promise<void> }) {
  const toast = useToast()
  const [personal, setPersonal] = useState('')
  const [hasta, setHasta] = useState('')
  const [accion, setAccion] = useState<Accion>(null)
  const [ocupado, setOcupado] = useState(false)

  const confirmar = async () => {
    if (!accion) return
    setOcupado(true)
    const r = accion.tipo === 'quitar' ? await quitarPlan(u.id) : await darPlan(u.id, accion.dias, accion.origen)
    setOcupado(false)
    if (!r.ok) { toast(r.error); setAccion(null); return }
    await onCambio(accion.tipo === 'quitar' ? 'Pro quitado' : accion.origen === 'prueba' ? `Prueba de ${accion.dias} días dada` : `Pro regalado: ${accion.dias} días`)
  }

  const diasPersonal = Math.floor(Number(personal))
  const diasFecha = hasta ? diasHastaFecha(hasta) : 0
  const textoAccion = !accion ? '' : accion.tipo === 'quitar'
    ? `Se quitará el Pro a ${u.nombre || u.correo} ahora mismo y volverá a Gratis.`
    : `${accion.origen === 'prueba' ? 'Prueba Pro' : 'Pro regalado'} de ${accion.dias} días para ${u.nombre || u.correo}${u.plan === 'pro' ? ' (se suma al Pro que ya tiene)' : ''}.`

  return (
    <Hoja titulo={u.nombre || 'Usuario'} onCerrar={onCerrar}>
      <div className="admin-ficha" data-testid="admin-ficha">
        <div className="fila-sep"><small>Correo</small><strong>{u.correo}</strong></div>
        <div className="fila-sep"><small>Alta</small><span>{fechaConAnio(u.alta)}</span></div>
        <div className="fila-sep"><small>Último acceso</small><span>{u.ultimoAcceso ? fechaConAnio(u.ultimoAcceso) : '—'}</span></div>
        <div className="fila-sep"><small>Correo confirmado</small><span>{u.confirmado ? 'Sí' : 'No'}</span></div>
        <div className="fila-sep"><small>Dispositivos activos</small><span>{u.dispositivos}</span></div>
        <div className="fila-sep"><small>Plan</small><span className={claseChip(u)}>{etiquetaPlan(u)}</span></div>
        {u.proHasta && <div className="fila-sep"><small>Periodo</small><PeriodoUsuario u={u} /></div>}
        {u.periodo && u.plan === 'pro' && <div className="fila-sep"><small>Facturación</small><span>{u.periodo === 'anual' ? 'Anual' : 'Mensual'}</span></div>}
      </div>

      {!accion ? (
        <>
          <h3 className="admin-sub">Dar prueba</h3>
          <div className="filtros">
            {[7, 15, 30].map((d) => <button key={d} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d, origen: 'prueba' })}>{d} días</button>)}
          </div>
          <div className="admin-personal">
            <label className="campo"><span>Días personalizados</span><input type="number" min={1} max={3650} inputMode="numeric" value={personal} onChange={(e) => setPersonal(e.target.value)} data-testid="admin-dias" /></label>
            <button className="btn sec peq" disabled={!(diasPersonal >= 1 && diasPersonal <= 3650)} onClick={() => setAccion({ tipo: 'dar', dias: diasPersonal, origen: 'prueba' })}>Dar prueba</button>
          </div>

          <h3 className="admin-sub">Regalar Pro</h3>
          <div className="filtros">
            {[30, 90, 365].map((d) => <button key={d} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d, origen: 'regalo' })}>{d} días</button>)}
            <button className="chip" onClick={() => setAccion({ tipo: 'dar', dias: 36500, origen: 'regalo' })}>Sin fecha de fin</button>
          </div>
          <div className="admin-personal">
            <label className="campo"><span>Hasta una fecha</span><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} /></label>
            <button className="btn sec peq" disabled={diasFecha < 1} onClick={() => setAccion({ tipo: 'dar', dias: diasFecha, origen: 'regalo' })}>Regalar</button>
          </div>

          <h3 className="admin-sub">Quitar Pro</h3>
          <button className="btn peligro" disabled={u.plan !== 'pro'} onClick={() => setAccion({ tipo: 'quitar' })}>Quitar Pro</button>
        </>
      ) : (
        <div className="admin-confirmar" role="alertdialog" aria-label="Confirmar acción">
          <p><strong>¿Confirmas?</strong> {textoAccion}</p>
          <div className="fila-botones">
            <button className={accion.tipo === 'quitar' ? 'btn peligro' : 'btn'} disabled={ocupado} onClick={() => void confirmar()}>Confirmar</button>
            <button className="btn sec" disabled={ocupado} onClick={() => setAccion(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </Hoja>
  )
}

type AccionClub = null | { tipo: 'dar'; dias: number; origen: OrigenPlan } | { tipo: 'quitar' }
const DURACIONES: { etiqueta: string; dias: number }[] = [{ etiqueta: '1 mes', dias: 30 }, { etiqueta: '3 meses', dias: 90 }, { etiqueta: '6 meses', dias: 180 }, { etiqueta: '12 meses', dias: 365 }]

/** Ficha de un club en el panel: activar Club o Club Pro N meses (de pago), regalar, dar prueba o quitar el plan. */
function FichaClub({ c, onCerrar, onCambio }: { c: ClubAdmin; onCerrar: () => void; onCambio: (mensaje: string) => Promise<void> }) {
  const toast = useToast()
  const [plan, setPlan] = useState<PlanClub>(c.plan ?? 'club_pro')
  const [accion, setAccion] = useState<AccionClub>(null)
  const [ocupado, setOcupado] = useState(false)
  const nombre = NOMBRE_PLAN_CLUB[plan]
  const [extra, setExtra] = useState(String(c.pistasExtra))
  const nExtra = Number(extra)
  const extraValida = extra.trim() !== '' && Number.isInteger(nExtra) && nExtra >= 0 && nExtra <= 50
  const importe = importeClub(c, extraValida ? nExtra : c.pistasExtra)
  const guardarExtra = async () => {
    setOcupado(true)
    const r = await fijarPistasExtra(c.id, nExtra)
    setOcupado(false)
    if (!r.ok) { toast(r.error); return }
    await onCambio(`Pistas extra de ${c.nombre}: ${nExtra}`)
  }

  const confirmar = async () => {
    if (!accion) return
    setOcupado(true)
    const r = accion.tipo === 'quitar' ? await quitarPlanClub(c.id) : await darPlanClub(c.id, plan, accion.dias, accion.origen)
    setOcupado(false)
    if (!r.ok) { toast(r.error); setAccion(null); return }
    await onCambio(accion.tipo === 'quitar' ? 'Plan de club quitado' : accion.origen === 'prueba' ? `Prueba de ${accion.dias} días dada` : accion.origen === 'regalo' ? `${nombre} regalado: ${accion.dias} días` : `${nombre} activado: ${accion.dias} días`)
  }

  const textoAccion = !accion ? '' : accion.tipo === 'quitar'
    ? `Se quitará el plan a ${c.nombre} ahora mismo y volverá al plan gratuito.`
    : `${accion.origen === 'prueba' ? `Prueba ${nombre}` : accion.origen === 'regalo' ? `${nombre} regalado` : `${nombre} de pago`} de ${accion.dias} días para ${c.nombre}${clubConPlan(c, Date.now()) ? ' (se suma al plan que ya tiene)' : ''}.${accion.origen !== 'prueba' && !c.verificado ? ' Ojo: el club no está verificado y los planes de pago y regalo solo valen con el club verificado.' : ''}`

  return (
    <Hoja titulo={c.nombre} onCerrar={onCerrar}>
      <div className="admin-ficha" data-testid="admin-ficha-club">
        <div className="fila-sep"><small>Municipio</small><span>{c.municipio || '—'}</span></div>
        <div className="fila-sep"><small>Verificado</small><span>{c.verificado ? 'Sí' : 'No'}</span></div>
        <div className="fila-sep"><small>Gestor</small><strong>{c.gestorNombre || 'Sin gestor'}</strong></div>
        {c.gestorCorreo && <div className="fila-sep"><small>Correo</small><span>{c.gestorCorreo}</span></div>}
        <div className="fila-sep"><small>Plan</small><span>{etiquetaPlanClub(c)}</span></div>
        <div className="fila-sep"><small>Periodo</small><PeriodoClub c={c} /></div>
        <div className="fila-sep"><small>Prueba usada</small><span>{c.pruebaUsada ? 'Sí' : 'No'}</span></div>
      </div>

      {!accion ? (
        <>
          <h3 className="admin-sub">Pistas extra</h3>
          <div className="fila-botones">
            <input type="number" inputMode="numeric" min={0} max={50} aria-label="Pistas reservables extra" value={extra} onChange={(e) => setExtra(e.target.value)} />
            <button className="btn" disabled={ocupado || !extraValida || nExtra === c.pistasExtra} onClick={() => void guardarExtra()}>Guardar</button>
          </div>
          <small className="suave">{PISTAS_INCLUIDAS} pistas incluidas en el plan. {importe ? `Importe: ${importe}.` : 'Sin plan: no admite reservas.'}</small>

          <h3 className="admin-sub">Plan</h3>
          <div className="filtros" role="group" aria-label="Plan de club">
            {(['club', 'club_pro'] as const).map((p) => <button key={p} className={`chip${plan === p ? ' activa' : ''}`} aria-pressed={plan === p} onClick={() => setPlan(p)}>{NOMBRE_PLAN_CLUB[p]}</button>)}
          </div>
          <h3 className="admin-sub">Activar {nombre} (de pago)</h3>
          <div className="filtros">
            {DURACIONES.map((d) => <button key={d.dias} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d.dias, origen: 'pago' })}>{d.etiqueta}</button>)}
          </div>
          <h3 className="admin-sub">Regalar {nombre}</h3>
          <div className="filtros">
            {DURACIONES.map((d) => <button key={d.dias} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d.dias, origen: 'regalo' })}>{d.etiqueta}</button>)}
          </div>
          <h3 className="admin-sub">Dar prueba</h3>
          <div className="filtros">
            {[14, 30].map((d) => <button key={d} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d, origen: 'prueba' })}>{d} días</button>)}
          </div>
          <h3 className="admin-sub">Quitar plan</h3>
          <button className="btn peligro" disabled={!c.plan} onClick={() => setAccion({ tipo: 'quitar' })}>Quitar plan</button>
        </>
      ) : (
        <div className="admin-confirmar" role="alertdialog" aria-label="Confirmar acción">
          <p><strong>¿Confirmas?</strong> {textoAccion}</p>
          <div className="fila-botones">
            <button className={accion.tipo === 'quitar' ? 'btn peligro' : 'btn'} disabled={ocupado} onClick={() => void confirmar()}>Confirmar</button>
            <button className="btn sec" disabled={ocupado} onClick={() => setAccion(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </Hoja>
  )
}

type AccionCoach = null | { tipo: 'dar'; dias: number; origen: OrigenPlan } | { tipo: 'quitar' }

/** Ficha de un coach: plan, origen, desde/hasta, nº de alumnos; dar prueba, regalo o de pago, o quitar el plan. */
function FichaCoach({ c, onCerrar, onCambio }: { c: CoachAdmin; onCerrar: () => void; onCambio: (mensaje: string) => Promise<void> }) {
  const toast = useToast()
  const [accion, setAccion] = useState<AccionCoach>(null)
  const [ocupado, setOcupado] = useState(false)
  const confirmar = async () => {
    if (!accion) return
    setOcupado(true)
    const r = accion.tipo === 'quitar' ? await quitarPlanCoach(c.id) : await darPlanCoach(c.id, accion.dias, accion.origen)
    setOcupado(false)
    if (!r.ok) { toast(r.error); setAccion(null); return }
    await onCambio(accion.tipo === 'quitar' ? 'Plan Coach quitado' : accion.origen === 'prueba' ? `Prueba de ${accion.dias} días dada` : accion.origen === 'regalo' ? `Plan Coach regalado: ${accion.dias} días` : `Plan Coach activado: ${accion.dias} días`)
  }
  const textoAccion = !accion ? '' : accion.tipo === 'quitar'
    ? `Se quitará el plan Coach a ${c.nombre || c.correo} ahora mismo y volverá al plan gratuito (hasta 5 alumnos).`
    : `${accion.origen === 'prueba' ? 'Prueba' : accion.origen === 'regalo' ? 'Plan Coach regalado' : 'Plan Coach de pago'} de ${accion.dias} días para ${c.nombre || c.correo}${coachConPlan(c, Date.now()) ? ' (se suma al plan que ya tiene)' : ''}.`
  return (
    <Hoja titulo={c.nombre || 'Coach'} onCerrar={onCerrar}>
      <div className="admin-ficha" data-testid="admin-ficha-coach">
        {c.correo && <div className="fila-sep"><small>Correo</small><span>{c.correo}</span></div>}
        <div className="fila-sep"><small>Alumnos</small><span>{c.alumnos}</span></div>
        <div className="fila-sep"><small>Plan</small><span>{etiquetaPlanCoach(c)}</span></div>
        <div className="fila-sep"><small>Origen</small><span>{c.origen === 'prueba' ? 'Prueba' : c.origen === 'regalo' ? 'Regalo' : c.origen === 'pago' ? 'Pago' : c.porClub ? 'Club' : '—'}</span></div>
        <div className="fila-sep"><small>Periodo</small><PeriodoCoach c={c} /></div>
        <div className="fila-sep"><small>Prueba usada</small><span>{c.pruebaUsada ? 'Sí' : 'No'}</span></div>
      </div>
      {!accion ? (
        <>
          <h3 className="admin-sub">Activar plan Coach (de pago)</h3>
          <div className="filtros">{DURACIONES.map((d) => <button key={d.dias} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d.dias, origen: 'pago' })}>{d.etiqueta}</button>)}</div>
          <h3 className="admin-sub">Regalar plan Coach</h3>
          <div className="filtros">{DURACIONES.map((d) => <button key={d.dias} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d.dias, origen: 'regalo' })}>{d.etiqueta}</button>)}</div>
          <h3 className="admin-sub">Dar prueba</h3>
          <div className="filtros">{[14, 30].map((d) => <button key={d} className="chip" onClick={() => setAccion({ tipo: 'dar', dias: d, origen: 'prueba' })}>{d} días</button>)}</div>
          <h3 className="admin-sub">Quitar plan</h3>
          <button className="btn peligro" disabled={!c.plan} onClick={() => setAccion({ tipo: 'quitar' })}>Quitar plan</button>
        </>
      ) : (
        <div className="admin-confirmar" role="alertdialog" aria-label="Confirmar acción">
          <p><strong>¿Confirmas?</strong> {textoAccion}</p>
          <div className="fila-botones">
            <button className={accion.tipo === 'quitar' ? 'btn peligro' : 'btn'} disabled={ocupado} onClick={() => void confirmar()}>Confirmar</button>
            <button className="btn sec" disabled={ocupado} onClick={() => setAccion(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </Hoja>
  )
}
