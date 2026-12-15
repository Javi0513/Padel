import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Cabecera, Hoja } from '../components/Comunes'
import { GraficoSemanas } from '../components/GraficoSemanas'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import {
  cargarResumen, cargarSemanas, cargarTodos, cargarUsuarios, darPlan, enviarmeInforme, quitarPlan, useEsAdmin,
} from '../data/admin'
import {
  FILTROS_ADMIN, aCsv, diasHastaFecha, etiquetaPlan, type FiltroAdmin, type ResumenAdmin, type SemanaAdmin, type UsuarioAdmin,
} from '../lib/admin'
import { euros } from '../lib/planes'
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

  const refrescar = async () => { await Promise.all([cargarCabecera(), cargarLista(0)]) }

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
      </div>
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
