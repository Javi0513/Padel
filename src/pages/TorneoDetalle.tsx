import { useState } from 'react'
import { modoRemoto } from '../lib/supabase'
import { useNavigate, useParams } from 'react-router-dom'
import { Cabecera, Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { EntradaSets } from '../components/EntradaSets'
import { Tarjeta } from '../components/Tarjeta'
import { TorneoSocial } from '../components/TorneoSocial'
import { useToast } from '../components/Toast'
import { cancelarInscripcion, inscribirJugador, inscribirPareja, inscribirSuelto, iniciarTorneo, quitarInscrito, registrarResultadoTorneo } from '../data/acciones'
import { useStore } from '../data/store'
import { useEliminar, usePlayerMap, useYo } from '../hooks'
import { calcularClasificacion } from '../lib/clasificacion'
import { fechaCorta, nombreCorto, nombrePareja, textoSets } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import { campeon, nombreRonda } from '../lib/torneo'
import { NOMBRE_FORMATO, esFormatoSocial, maxParticipantes, pistasEfectivas, validarParticipantes } from '../lib/formatosSociales'
import { esReal, type PartidoTorneo, type Tournament } from '../data/types'

export function TorneoDetalle() {
  const { id } = useParams()
  return <TorneoVista key={id} id={id} />
}

function TorneoVista({ id }: { id?: string }) {
  const { torneos, players } = useStore()
  const yo = useYo()
  const pm = usePlayerMap()
  const toast = useToast()
  const [editando, setEditando] = useState<PartidoTorneo | null>(null)
  const [inscribir, setInscribir] = useState(false)
  const [anadir, setAnadir] = useState(false)
  const [confirmarElim, setConfirmarElim] = useState(false)
  const eliminar = useEliminar()
  const nav = useNavigate()
  const t = torneos.find((x) => x.id === id)
  if (!t) return <><Cabecera titulo="Torneo" atras="/torneos" /><Vacio>Torneo no encontrado.</Vacio></>

  const nombreP = (pid: string | null) => {
    if (!pid) return null
    const p = t.parejas.find((x) => x.id === pid)
    return p ? nombrePareja(p.jugadores, players) : null
  }
  const social = esFormatoSocial(t.formato)
  const individual = t.formato === 'americano' || t.formato === 'mexicano'
  const jugadoresInscritos = [...t.sueltos, ...t.parejas.flatMap((p) => p.jugadores)]
  const nombreSocial = (pid: string) => (individual ? nombreCorto(players.find((p) => p.id === pid)) : (nombreP(pid) ?? pid))
  const nParticipantes = individual ? jugadoresInscritos.length : t.parejas.length + Math.floor(t.sueltos.length / 2)
  const errorSocial = social && t.configSocial ? validarParticipantes(t.formato as 'americano', t.configSocial, nParticipantes) : null
  const yoInscrito = t.sueltos.includes(yo.id) || t.parejas.some((p) => p.jugadores.includes(yo.id))
  // Con servidor solo el organizador gestiona el torneo (lo imponen las políticas RLS); en local, cualquiera.
  const puedeGestionar = !modoRemoto || t.creador === yo.id
  const ganadorFinal = t.formato === 'eliminatoria' ? campeon(t.partidos) : null

  return (
    <>
      <Cabecera titulo={t.nombre} atras="/torneos" />
      <div className="pagina detalle">
        <Tarjeta className="ancha">
          <div className="fila-sep"><span className="etiqueta">{NOMBRE_FORMATO[t.formato]}</span>
            <span className={`etiqueta${t.estado === 'finalizado' ? ' amarilla' : ''}`}>{t.estado === 'inscripcion' ? 'Inscripción abierta' : t.estado === 'en_curso' ? 'En curso' : 'Finalizado'}</span></div>
          <small>{fechaCorta(t.fecha)} · {t.club}</small>
          <small>Nivel {formatoNivel(t.nivelMin)}–{formatoNivel(t.nivelMax)}</small>
          {t.configSocial && <small>{t.configSocial.pistas} {t.configSocial.pistas === 1 ? 'pista' : 'pistas'} · partidos a {t.configSocial.puntos} puntos · {t.configSocial.rondas} rondas</small>}
          {ganadorFinal && <strong>Campeones: {nombreP(ganadorFinal)}</strong>}
        </Tarjeta>

        {t.estado === 'inscripcion' && (
          <>
            <Tarjeta titulo={individual ? `Inscritos (${t.sueltos.length} jugadores)` : `Inscritos (${t.parejas.length} parejas, ${t.sueltos.length} sueltos)`}>
              {t.parejas.length + t.sueltos.length === 0 && <Vacio>Nadie inscrito todavía.</Vacio>}
              <div className="lista">
                {t.parejas.map((p) => (
                  <div className="fila" key={p.id}><div className="fila-main"><span className="fila-texto"><strong>{nombrePareja(p.jugadores, players)}</strong><small>Nivel medio {formatoNivel(p.nivel)}</small></span></div></div>
                ))}
                {t.sueltos.map((s) => (
                  <div className="fila" key={s}><div className="fila-main"><span className="fila-texto"><strong>{pm.get(s)?.nombre}</strong><small>{individual ? 'Jugador' : 'Jugador suelto'} · nivel {formatoNivel(pm.get(s)!.nivel)}</small></span>{individual && puedeGestionar && <button className="btn peq sec" onClick={() => quitarInscrito(t.id, s)} aria-label={`Quitar a ${pm.get(s)?.nombre}`}>Quitar</button>}</div></div>
                ))}
              </div>
            </Tarjeta>
            <div className="fila-botones">
              {individual ? (
                <>
                  {!yoInscrito && <button className="btn" onClick={() => { inscribirSuelto(t.id); toast('Te has inscrito') }}>Inscribirme</button>}
                  {yoInscrito && <button className="btn sec" onClick={() => { cancelarInscripcion(t.id); toast('Inscripción cancelada') }}>Cancelar mi inscripción</button>}
                  {puedeGestionar && <button className="btn sec" onClick={() => setAnadir(true)}>Añadir jugador</button>}
                </>
              ) : yoInscrito ? (
                <button className="btn sec" onClick={() => { cancelarInscripcion(t.id); toast('Inscripción cancelada') }}>Cancelar mi inscripción</button>
              ) : (
                <>
                  <button className="btn" onClick={() => setInscribir(true)}>Inscribirme con compañero</button>
                  <button className="btn sec" onClick={() => { inscribirSuelto(t.id); toast('Inscrito como suelto: se te emparejará automáticamente') }}>Inscribirme como suelto</button>
                </>
              )}
            </div>
            {puedeGestionar ? (
              <button className="btn acento" onClick={() => {
                iniciarTorneo(t.id)
                toast('Torneo iniciado: sueltos emparejados')
              }} disabled={social ? !!errorSocial : nParticipantes < 2}>Cerrar inscripción e iniciar torneo</button>
            ) : <small>Solo el organizador puede iniciar el torneo.</small>}
            {social && t.configSocial && (
              <small role={errorSocial ? 'alert' : undefined}>
                {errorSocial ?? (() => {
                  const pistas = pistasEfectivas(t.formato as 'americano', t.configSocial, nParticipantes)
                  const juegan = pistas * (individual ? 4 : 2)
                  return `${nParticipantes} ${individual ? 'jugadores' : 'parejas'} en ${pistas} ${pistas === 1 ? 'pista' : 'pistas'}${nParticipantes > juegan ? ` · descansan ${nParticipantes - juegan} por ronda, por turnos` : ''}. Máximo ${maxParticipantes(t.formato as 'americano', t.configSocial.pistas)}.`
                })()}
              </small>
            )}
            <small>Prototipo: el organizador cierra la inscripción desde aquí. Los jugadores sueltos se emparejan por nivel (el más alto con el más bajo).</small>
          </>
        )}

        {t.estado !== 'inscripcion' && social && <TorneoSocial t={t} nombre={nombreSocial} puedeGestionar={puedeGestionar} />}
        {t.estado !== 'inscripcion' && t.formato === 'eliminatoria' && <Cuadro t={t} nombreP={nombreP} onElegir={puedeGestionar ? setEditando : undefined} />}
        {t.estado !== 'inscripcion' && t.formato === 'liguilla' && <Liguilla t={t} nombreP={nombreP} onElegir={puedeGestionar ? setEditando : undefined} />}
        {t.estado !== 'inscripcion' && !puedeGestionar && !social && <small>Solo el organizador puede anotar resultados.</small>}
        {t.creador === yo.id && <button className="btn peligro" onClick={() => setConfirmarElim(true)}>Eliminar torneo</button>}
        {t.estado !== 'inscripcion' && t.sueltos.length > 0 && <small>Jugador sin pareja: {t.sueltos.map((s) => pm.get(s)?.nombre).join(', ')}</small>}
      </div>

      {confirmarElim && (
        <HojaConfirmar
          titulo="Eliminar torneo"
          texto="El torneo irá a la papelera durante 24 h y podrás restaurarlo desde tu perfil."
          onConfirmar={() => { eliminar('torneo', t.id, 'Torneo'); nav('/torneos', { replace: true }) }}
          onCerrar={() => setConfirmarElim(false)}
        />
      )}
      {anadir && <AnadirJugador t={t} onCerrar={() => setAnadir(false)} />}
      {inscribir && <ElegirCompanero t={t} onCerrar={() => setInscribir(false)} />}
      {editando && editando.a && editando.b && (
        <Hoja titulo="Resultado del partido" onCerrar={() => setEditando(null)}>
          <EntradaSets
            nombreA={nombreP(editando.a) ?? ''}
            nombreB={nombreP(editando.b) ?? ''}
            inicial={editando.sets}
            onGuardar={(sets) => { registrarResultadoTorneo(t.id, editando.id, sets); setEditando(null); toast('Resultado guardado') }}
          />
        </Hoja>
      )}
    </>
  )
}

function ElegirCompanero({ t, onCerrar }: { t: Tournament; onCerrar: () => void }) {
  const { players } = useStore()
  const toast = useToast()
  const yo = useYo()
  const ocupados = new Set(t.parejas.flatMap((p) => p.jugadores))
  const libres = players.filter((p) => esReal(p) && p.id !== yo.id && !ocupados.has(p.id) && p.nivel >= t.nivelMin - 0.5 && p.nivel <= t.nivelMax + 0.5)
  const [c, setC] = useState(libres[0]?.id ?? '')
  return (
    <Hoja titulo="Elige a tu compañero" onCerrar={onCerrar}>
      <label className="campo"><span>Compañero</span>
        <select value={c} onChange={(e) => setC(e.target.value)}>
          {libres.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {formatoNivel(p.nivel)}</option>)}
        </select></label>
      <button className="btn" disabled={!c} onClick={() => { inscribirPareja(t.id, c); toast('Pareja inscrita'); onCerrar() }}>Inscribir pareja</button>
    </Hoja>
  )
}

function AnadirJugador({ t, onCerrar }: { t: Tournament; onCerrar: () => void }) {
  const { players } = useStore()
  const toast = useToast()
  const libres = players.filter((p) => esReal(p) && !t.sueltos.includes(p.id))
  const [c, setC] = useState(libres[0]?.id ?? '')
  return (
    <Hoja titulo="Añadir jugador" onCerrar={onCerrar}>
      <label className="campo"><span>Jugador</span>
        <select value={c} onChange={(e) => setC(e.target.value)}>
          {libres.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {formatoNivel(p.nivel)}</option>)}
        </select></label>
      <button className="btn" disabled={!c} onClick={() => { inscribirJugador(t.id, c); toast('Jugador inscrito'); onCerrar() }}>Añadir</button>
    </Hoja>
  )
}

interface VistaProps { t: Tournament; nombreP: (id: string | null) => string | null; onElegir?: (p: PartidoTorneo) => void }

function Cuadro({ t, nombreP, onElegir }: VistaProps) {
  const total = Math.max(...t.partidos.map((p) => p.ronda)) + 1
  const rondas = Array.from({ length: total }, (_, r) => t.partidos.filter((p) => p.ronda === r).sort((a, b) => a.posicion - b.posicion))
  return (
    <Tarjeta className="ancha" titulo="Cuadro">
      <small>Pulsa un cruce para introducir el resultado. Desliza para ver las rondas.</small>
      <div className="cuadro" tabIndex={0} aria-label="Cuadro de eliminatoria">
        {rondas.map((ps, r) => (
          <div className="ronda" key={r}>
            <h3>{nombreRonda(r, total)}</h3>
            {ps.map((p) => {
              const listo = !!(p.a && p.b) && !p.bye
              return (
                <button key={p.id} className={`cruce${p.bye ? ' bye' : ''}`} disabled={!listo || !onElegir} onClick={() => onElegir?.(p)}
                  aria-label={`${nombreP(p.a) ?? 'Por decidir'} contra ${nombreP(p.b) ?? 'Por decidir'}`}>
                  <span className={`lado${p.ganador === 'A' ? ' gana' : ''}`}><span>{nombreP(p.a) ?? (p.bye ? 'Descansa' : 'Por decidir')}</span><em>{p.sets.map((s) => s[0]).join(' ')}</em></span>
                  <span className={`lado${p.ganador === 'B' ? ' gana' : ''}`}><span>{nombreP(p.b) ?? (p.bye ? 'Descansa' : 'Por decidir')}</span><em>{p.sets.map((s) => s[1]).join(' ')}</em></span>
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </Tarjeta>
  )
}

function Liguilla({ t, nombreP, onElegir }: VistaProps) {
  const tabla = calcularClasificacion(t.parejas.map((p) => p.id), t.partidos.filter((p) => p.a && p.b).map((p) => ({ a: p.a!, b: p.b!, sets: p.sets, ganador: p.ganador })))
  const jornadas = [...new Set(t.partidos.map((p) => p.ronda))].sort((a, b) => a - b)
  return (
    <>
      <Tarjeta className="ancha" titulo="Clasificación">
        <div className="scroll-x">
          <table className="tabla">
            <thead><tr><th>#</th><th>Pareja</th><th>PJ</th><th>PG</th><th>Sets</th><th>Pts</th></tr></thead>
            <tbody>
              {tabla.map((f) => (
                <tr key={f.id}><td>{f.posicion}</td><td>{nombreP(f.id)}</td><td>{f.pj}</td><td>{f.pg}</td><td>{f.setsF}-{f.setsC}</td><td><strong>{f.puntos}</strong></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Tarjeta>
      {jornadas.map((j) => (
        <Tarjeta key={j} titulo={`Jornada ${j + 1}`}>
          <div className="lista">
            {t.partidos.filter((p) => p.ronda === j).map((p) => (
              <div className="fila" key={p.id}>
                <button className="fila-main" disabled={!onElegir} onClick={() => onElegir?.(p)} aria-label={`${nombreP(p.a)} contra ${nombreP(p.b)}`}>
                  <span className="fila-texto"><strong>{nombreP(p.a)}</strong><small>vs {nombreP(p.b)}</small></span>
                  <strong>{p.ganador ? textoSets(p.sets) : 'Añadir'}</strong>
                </button>
              </div>
            ))}
          </div>
        </Tarjeta>
      ))}
    </>
  )
}
