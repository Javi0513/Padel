import { useState, type FormEvent } from 'react'
import { Campo } from './Campo'
import { Interruptor } from './ControlesEmision'
import { PruebaClub } from './PruebaClub'
import { TituloSeccion } from './TituloSeccion'
import { useToast } from './Toast'
import { guardarReservas, type ConfigGestor, type PistaEdit } from '../data/reservas'
import type { Club } from '../lib/clubes'
import { AVISO_PRUEBA_PISTAS, PISTAS_INCLUIDAS } from '../lib/planes'
import {
  AVISO_PAGO, DIAS_SEMANA, DURACIONES, PASOS_INICIO, configInicial, textoDuracion, pistasQueCuentan, superaMaximoPistas, validarConfig, type ConfigReservas, type Tarifa,
} from '../lib/reservas'

const HORAS = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
interface TarifaForm { dias: number[]; desde: string; hasta: string; precios: Record<string, string> }
const aForm = (t: Tarifa): TarifaForm => ({ ...t, precios: Object.fromEntries(Object.entries(t.precios).map(([k, v]) => [k, String(v).replace('.', ',')])) })

function Hora({ valor, onChange, etiqueta }: { valor: string; onChange: (v: string) => void; etiqueta: string }) {
  return (
    <select aria-label={etiqueta} value={valor} onChange={(e) => onChange(e.target.value)}>
      {(HORAS.includes(valor) ? HORAS : [valor, ...HORAS]).map((h) => <option key={h}>{h}</option>)}
    </select>
  )
}

function Numero({ id, etiqueta, valor, onChange, error }: { id: string; etiqueta: string; valor: number; onChange: (v: number) => void; error?: string }) {
  return <Campo id={id} etiqueta={etiqueta} type="number" inputMode="numeric" value={Number.isNaN(valor) ? '' : valor} error={error}
    onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} />
}

/** Configuración de las reservas de un club (la usa solo su gestor). */
export function ConfigReservasForm({ club, datos, onGuardado }: { club: Club; datos: ConfigGestor; onGuardado: () => void }) {
  const toast = useToast()
  const [c, setC] = useState<ConfigReservas>(datos.config ?? configInicial())
  const [pistas, setPistas] = useState<PistaEdit[]>(() => datos.pistas.length ? datos.pistas
    : Array.from({ length: club.pistas }, (_, i) => ({ nombre: `Pista ${i + 1}`, cubierta: club.tipo === 'indoor', activa: true })))
  const [tarifas, setTarifas] = useState<TarifaForm[]>(() => c.tarifas.map(aForm))
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [guardando, setGuardando] = useState(false)
  const [contratar, setContratar] = useState(false)
  const cambia = (x: Partial<ConfigReservas>) => setC((v) => ({ ...v, ...x }))
  const pista = (i: number, x: Partial<PistaEdit>) => setPistas((l) => l.map((p, n) => (n === i ? { ...p, ...x } : p)))
  const tarifa = (i: number, x: Partial<TarifaForm>) => setTarifas((l) => l.map((t, n) => (n === i ? { ...t, ...x } : t)))
  const mover = (i: number, paso: -1 | 1) => setPistas((l) => {
    const n = [...l]
    ;[n[i], n[i + paso]] = [n[i + paso], n[i]]
    return n
  })

  // Límite de pistas reservables (0019). Sin plan o en la prueba se enseña lo que incluye el plan.
  const activas = pistas.filter((p) => p.activa).length
  const incluidas = PISTAS_INCLUIDAS + (datos.pistas_extra ?? 0)
  const pasado = activas > incluidas
  const conLimite = !!datos.plan_vigente && !datos.en_prueba
  const cuentan = new Set(pistasQueCuentan(pistas, incluidas))
  const noSeGuarda = conLimite && superaMaximoPistas({
    activo: c.activo, activas, max: incluidas, antesActivo: !!datos.config?.activo, antesActivas: datos.pistas.filter((p) => p.activa).length,
  })

  const guardar = async (e: FormEvent) => {
    e.preventDefault()
    // Solo se guardan los precios de las duraciones permitidas; los huecos vacíos se omiten.
    const config: ConfigReservas = {
      ...c,
      tarifas: tarifas.map((t) => ({
        dias: t.dias, desde: t.desde, hasta: t.hasta,
        precios: Object.fromEntries(c.duraciones.filter((d) => t.precios[d]?.trim()).map((d) => [String(d), Number(t.precios[d].replace(',', '.'))])),
      })),
    }
    const err = validarConfig(config, pistas)
    setErrores(err)
    if (Object.keys(err).length) { toast('Revisa la configuración'); return }
    setGuardando(true)
    const r = await guardarReservas(club.id, config, pistas)
    setGuardando(false)
    toast(r.ok ? 'Configuración guardada' : r.error)
    if (r.ok) onGuardado()
  }
  const error = (k: string) => errores[k] && <small className="error-campo" role="alert">{errores[k]}</small>

  return (
    <>
    <form className="config-reservas" onSubmit={(e) => void guardar(e)} noValidate style={{ display: 'contents' }}>
      <section className="tarjeta config-reservas" aria-label="Activar reservas" data-tour="reservas-config">
        <Interruptor titulo="Reservas activas" ayuda="Los jugadores ven «Reservar pista» en la página de tu club." valor={c.activo} onChange={(v) => cambia({ activo: v })} />
        <small className="suave">{AVISO_PAGO}</small>
      </section>

      <section className="tarjeta config-reservas" aria-label="Pistas">
        <TituloSeccion className="peq">Pistas</TituloSeccion>
        <div className="pistas-limite" data-tour="reservas-limite">
          <strong>Pistas reservables: {activas} de {incluidas} incluidas</strong>
          {datos.en_prueba && <p className="aviso" role="status">{AVISO_PRUEBA_PISTAS}</p>}
          {pasado && (
            <>
              <p className="aviso" role="status">
                {noSeGuarda
                  ? `Con ${activas} pistas activas no se puede guardar: tu plan incluye ${incluidas}. Desactiva alguna o contrata pistas extra.`
                  : conLimite
                  ? `Solo admiten reservas nuevas las ${incluidas} primeras pistas activas. Cambia el orden para elegir cuáles. Las reservas ya hechas se mantienen.`
                  : `Tienes ${activas} pistas activas y el plan incluye ${incluidas}. Ordénalas: cuentan las primeras.`}
              </p>
              <button type="button" className="btn peq" onClick={() => setContratar(true)}>Contratar más pistas</button>
            </>
          )}
        </div>
        {pistas.map((p, i) => (
          <div key={p.id ?? i} className="fila-pista">
            <input type="text" aria-label={`Nombre de la pista ${i + 1}`} maxLength={40} value={p.nombre} onChange={(e) => pista(i, { nombre: e.target.value })} />
            <label className="marca"><input type="checkbox" checked={p.cubierta} onChange={(e) => pista(i, { cubierta: e.target.checked })} /> Cubierta</label>
            <label className="marca"><input type="checkbox" checked={p.activa} onChange={(e) => pista(i, { activa: e.target.checked })} /> Activa</label>
            <button type="button" className="icono-btn" aria-label={`Quitar ${p.nombre}`} onClick={() => setPistas((l) => l.filter((_, n) => n !== i))}>✕</button>
            {pasado && (
              <div className="orden-pista">
                <small className={cuentan.has(p) ? 'suave' : 'no-admite'}>{!p.activa ? 'Desactivada' : cuentan.has(p) ? 'Cuenta' : conLimite ? 'No admite reservas nuevas' : 'Fuera de las incluidas'}</small>
                <button type="button" className="icono-btn" aria-label={`Subir ${p.nombre}`} disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
                <button type="button" className="icono-btn" aria-label={`Bajar ${p.nombre}`} disabled={i === pistas.length - 1} onClick={() => mover(i, 1)}>↓</button>
              </div>
            )}
          </div>
        ))}
        <button type="button" className="btn sec peq" onClick={() => setPistas((l) => [...l, { nombre: `Pista ${l.length + 1}`, cubierta: false, activa: true }])}>Añadir pista</button>
        {error('pistas')}
      </section>

      <section className="tarjeta config-reservas" aria-label="Horario">
        <TituloSeccion className="peq">Horario (hora peninsular)</TituloSeccion>
        {DIAS_SEMANA.map((nombre, i) => {
          const k = String(i + 1)
          const h = c.horario[k]
          return (
            <div key={k} className="fila-horario">
              <label className="marca"><input type="checkbox" checked={!!h} onChange={(e) => cambia({ horario: { ...c.horario, [k]: e.target.checked ? { abre: '09:00', cierra: '23:00' } : null } })} /> {nombre}</label>
              {h ? (
                <>
                  <Hora etiqueta={`${nombre}: abre`} valor={h.abre} onChange={(v) => cambia({ horario: { ...c.horario, [k]: { ...h, abre: v } } })} />
                  <Hora etiqueta={`${nombre}: cierra`} valor={h.cierra} onChange={(v) => cambia({ horario: { ...c.horario, [k]: { ...h, cierra: v } } })} />
                </>
              ) : <small className="suave">Cerrado</small>}
            </div>
          )
        })}
        {error('horario')}
      </section>

      <section className="tarjeta config-reservas" aria-label="Duraciones y normas">
        <TituloSeccion className="peq">Duraciones y normas</TituloSeccion>
        <div className="filtros" role="group" aria-label="Duraciones permitidas">
          {DURACIONES.map((d) => {
            const si = c.duraciones.includes(d)
            return <button type="button" key={d} className={`chip${si ? ' activa' : ''}`} aria-pressed={si} onClick={() => cambia({ duraciones: si ? c.duraciones.filter((x) => x !== d) : [...c.duraciones, d].sort((a, b) => a - b) })}>{textoDuracion(d)}</button>
          })}
        </div>
        {error('duraciones')}
        <label className="campo"><span>Las reservas empiezan cada</span>
          <select value={c.paso_min} onChange={(e) => cambia({ paso_min: Number(e.target.value) })}>{PASOS_INICIO.map((p) => <option key={p} value={p}>{p} minutos</option>)}</select>
        </label>
        <Numero id="res-antelacion" etiqueta="Antelación máxima (días)" valor={c.antelacion_dias} onChange={(v) => cambia({ antelacion_dias: v })} error={errores.antelacion_dias} />
        <Numero id="res-cancelar" etiqueta="Se puede cancelar hasta (horas antes)" valor={c.horas_cancelacion} onChange={(v) => cambia({ horas_cancelacion: v })} error={errores.horas_cancelacion} />
        <Numero id="res-maximo" etiqueta="Máximo de reservas pendientes por jugador" valor={c.max_futuras} onChange={(v) => cambia({ max_futuras: v })} error={errores.max_futuras} />
      </section>

      <section className="tarjeta config-reservas" aria-label="Tarifas">
        <TituloSeccion className="peq">Tarifas</TituloSeccion>
        <small>Se aplica la primera franja que coincida con el día y la hora de inicio. Sin precio para una duración, no se puede reservar.</small>
        {tarifas.map((t, i) => (
          <div key={i} className="bloque-tarifa">
            <div className="filtros" role="group" aria-label={`Días de la tarifa ${i + 1}`}>
              {DIAS_SEMANA.map((n, d) => {
                const si = t.dias.includes(d + 1)
                return <button type="button" key={n} className={`chip${si ? ' activa' : ''}`} aria-pressed={si} aria-label={n} onClick={() => tarifa(i, { dias: si ? t.dias.filter((x) => x !== d + 1) : [...t.dias, d + 1].sort() })}>{n === 'Miércoles' ? 'X' : n[0]}</button>
              })}
            </div>
            <div className="fila-franja">
              <span>De</span><Hora etiqueta={`Tarifa ${i + 1}: desde`} valor={t.desde} onChange={(v) => tarifa(i, { desde: v })} />
              <span>a</span><Hora etiqueta={`Tarifa ${i + 1}: hasta`} valor={t.hasta} onChange={(v) => tarifa(i, { hasta: v })} />
              <button type="button" className="icono-btn" aria-label={`Quitar tarifa ${i + 1}`} onClick={() => setTarifas((l) => l.filter((_, n) => n !== i))}>✕</button>
            </div>
            <div className="precios-tarifa">
              {c.duraciones.map((d) => (
                <label key={d}>{textoDuracion(d)} (€)
                  <input type="text" inputMode="decimal" value={t.precios[d] ?? ''} onChange={(e) => tarifa(i, { precios: { ...t.precios, [d]: e.target.value } })} />
                </label>
              ))}
            </div>
          </div>
        ))}
        <button type="button" className="btn sec peq" onClick={() => setTarifas((l) => [...l, { dias: [1, 2, 3, 4, 5, 6, 7], desde: '00:00', hasta: '24:00', precios: {} }])}>Añadir tarifa</button>
        {error('tarifas')}
      </section>

      <section className="tarjeta config-reservas" aria-label="Formas de pago">
        <TituloSeccion className="peq">Cómo te pagan</TituloSeccion>
        <small>El dinero va del jugador a tu club. Estos datos solo los ve quien reserva en tu club.</small>
        <Interruptor titulo="Pago en el club" ayuda="En recepción, antes de jugar." valor={c.pago_club} onChange={(v) => cambia({ pago_club: v })} />
        <Campo id="res-bizum" etiqueta="Número de Bizum del club" type="tel" value={c.pago_bizum ?? ''} error={errores.pago_bizum} onChange={(e) => cambia({ pago_bizum: e.target.value })} />
        <Campo id="res-iban" etiqueta="IBAN para transferencias" value={c.pago_iban ?? ''} error={errores.pago_iban} onChange={(e) => cambia({ pago_iban: e.target.value })} autoCapitalize="characters" />
        <Campo id="res-titular" etiqueta="Titular de la cuenta" value={c.pago_titular ?? ''} error={errores.pago_titular} onChange={(e) => cambia({ pago_titular: e.target.value })} />
        <Campo id="res-enlace" etiqueta="Enlace de pago del club (https)" type="url" value={c.pago_enlace ?? ''} error={errores.pago_enlace} onChange={(e) => cambia({ pago_enlace: e.target.value })} />
        <label className="campo"><span>Instrucciones (opcional)</span>
          <textarea rows={3} maxLength={500} value={c.instrucciones ?? ''} onChange={(e) => cambia({ instrucciones: e.target.value })} />
        </label>
        {error('instrucciones')}
        {error('pago')}
      </section>

      <button type="submit" className="btn block grande" disabled={guardando}>Guardar configuración</button>
    </form>
    {/* Fuera del formulario: los botones de la hoja no deben enviarlo */}
    {contratar && <PruebaClub plan={club.clubPlan ?? 'club'} periodo="mensual" modo="contratar" clubInicial={club.id} pistasExtra={Math.max(0, activas - PISTAS_INCLUIDAS)} onCerrar={() => setContratar(false)} />}
    </>
  )
}
