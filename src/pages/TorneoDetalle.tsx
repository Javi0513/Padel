import { useMemo, useState } from 'react'
import { modoRemoto } from '../lib/supabase'
import { useNavigate, useParams } from 'react-router-dom'
import { NombreClub } from '../components/NombreClub'
import { Cabecera, Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { CuadroSimetrico } from '../components/CuadroSimetrico'
import { EntradaSets } from '../components/EntradaSets'
import { InscritosGrupos, TorneoGrupos } from '../components/TorneoGrupos'
import { Tabs } from '../components/Tabs'
import { Tarjeta } from '../components/Tarjeta'
import { TorneoSocial } from '../components/TorneoSocial'
import { useToast } from '../components/Toast'
import { cancelarInscripcion, inscribirJugador, inscribirPareja, inscribirSuelto, iniciarTorneo, quitarInscrito, registrarResultadoTorneo } from '../data/acciones'
import { useStore } from '../data/store'
import { useEliminar, usePlayerMap, useYo } from '../hooks'
import { calcularClasificacion } from '../lib/clasificacion'
import { fechaCorta, nombreAbreviado, nombreCorto, nombrePareja, textoSets } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import { NOMBRE_SEXO, semillasPorNivel, textoNivel, tieneRangoNivel } from '../lib/formatosTorneo'
import { programarPartidos, textoProgramacion, type Programacion } from '../lib/horarios'
import { textoReglas } from '../lib/reglasPartido'
import { CompartirHistoria } from '../components/CompartirHistoria'
import { BotonChat } from '../components/BotonChat'
import { campeon, tercerPuesto } from '../lib/torneo'
import { campeonAbierto, esFormatoGrupos, gruposPorDefecto, opcionesGrupos, parejasPrevistas } from '../lib/torneoAbierto'
import { campeonConsolacion } from '../lib/torneoConsolacion'
import { NOMBRE_FORMATO, esFormatoSocial, maxParticipantes, pistasEfectivas, validarParticipantes } from '../lib/formatosSociales'
import { esReal, type PartidoTorneo, type Tournament } from '../data/types'

const SIN_PROGRAMA = new Map<string, Programacion>()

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
  const [errorResultado, setErrorResultado] = useState<string | null>(null)
  const [gruposSel, setGruposSel] = useState<number | null>(null)
  const [tabCuadro, setTabCuadro] = useState<'principal' | 'consolacion'>('principal')
  const eliminar = useEliminar()
  const nav = useNavigate()
  const t = torneos.find((x) => x.id === id)
  const programa = useMemo(() => (t ? programarPartidos(t, t.opciones?.horario) : SIN_PROGRAMA), [t])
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
  const conGrupos = esFormatoGrupos(t.formato)
  const nombreAbr = (pid: string) => {
    const p = t.parejas.find((x) => x.id === pid)
    return p ? p.jugadores.map((j) => nombreAbreviado(players.find((x) => x.id === j))).join(' / ') : '—'
  }
  const ganadorFinal = t.formato === 'eliminatoria' || t.formato === 'consolacion' ? campeon(t.partidos) : conGrupos ? campeonAbierto(t) : null
  const tercero = t.formato === 'eliminatoria' || t.formato === 'consolacion' ? tercerPuesto(t.partidos) : conGrupos && t.cuadroFinal ? tercerPuesto(t.cuadroFinal) : null
  const opc = t.opciones
  const nivelPar = (i: string) => t.parejas.find((p) => p.id === i)?.nivel
  const semillas = semillasPorNivel(t.parejas)
  const idsCons = new Set((t.consolacion ?? []).flatMap((p) => [p.a, p.b]).filter(Boolean) as string[])
  const semillasCons = semillasPorNivel(t.parejas.filter((p) => idsCons.has(p.id)))
  const inscripcionAbierta = t.configAbierto?.inscripcion ?? 'ambas'
  const previstas = parejasPrevistas(t)
  const opcionesG = opcionesGrupos(previstas)
  const gruposActual = gruposSel && opcionesG.includes(gruposSel) ? gruposSel : gruposPorDefecto(previstas, t.configAbierto?.grupos ?? 'dividir')

  return (
    <>
      <Cabecera titulo={t.nombre} atras="/torneos" />
      <div className="pagina detalle">
        <Tarjeta className="ancha">
          <div className="fila-sep"><span className="etiqueta">{NOMBRE_FORMATO[t.formato]}</span>
            <span className={`etiqueta${t.estado === 'finalizado' ? ' amarilla' : ''}`}>{t.estado === 'inscripcion' ? 'Inscripción abierta' : t.estado === 'en_curso' ? 'En curso' : 'Finalizado'}</span></div>
          <small>{fechaCorta(t.fecha)} · <NombreClub o={t} /></small>
          <small>{textoNivel(t)}{opc?.sexo && opc.sexo !== 'libre' ? ` · ${NOMBRE_SEXO[opc.sexo]}` : ''}</small>
          {opc?.reglas && <small>{textoReglas(opc.reglas)}{opc.tercerPuesto ? ' · tercer y cuarto puesto' : ''}</small>}
          {opc?.horario && <small>{opc.horario.pistas} {opc.horario.pistas === 1 ? 'pista' : 'pistas'}{opc.horario.inicio ? ` · desde las ${opc.horario.inicio}` : ''} · {opc.horario.duracionMin} min por partido (orientativo)</small>}
          {t.configSocial && <small>{t.configSocial.pistas} {t.configSocial.pistas === 1 ? 'pista' : 'pistas'} · partidos a {t.configSocial.puntos} puntos · {t.configSocial.rondas} rondas</small>}
          {ganadorFinal && <strong>Campeones: {nombreP(ganadorFinal)}</strong>}
          {ganadorFinal && t.estado === 'finalizado' && (
            <CompartirHistoria className="btn sec" datos={{ tipo: 'torneo', nombre: t.nombre, fecha: fechaCorta(t.fecha), club: t.club, formato: NOMBRE_FORMATO[t.formato], campeones: nombreAbr(ganadorFinal).split(' / ') }} />
          )}
          {tercero && <small>Tercer puesto: {nombreP(tercero)}</small>}
          <BotonChat sala={{ tipo: 't', id: t.id }} />
          {t.formato === 'consolacion' && campeonConsolacion(t) && <small>Campeones de la consolación: {nombreP(campeonConsolacion(t))}</small>}
        </Tarjeta>

        {t.estado === 'inscripcion' && (
          <>
            {conGrupos ? (
              <>
                <InscritosGrupos t={t} puedeGestionar={puedeGestionar} />
                <div className="fila-botones">
                  {yoInscrito ? (
                    <button className="btn sec" onClick={() => { cancelarInscripcion(t.id); toast('Inscripción cancelada') }}>Cancelar mi inscripción</button>
                  ) : (
                    <>
                      {inscripcionAbierta !== 'sueltos' && <button className="btn" onClick={() => setInscribir(true)}>Inscribirme con compañero</button>}
                      {inscripcionAbierta !== 'parejas' && <button className="btn sec" onClick={() => { inscribirSuelto(t.id); toast('Inscrito como suelto: el organizador formará las parejas') }}>Inscribirme como suelto</button>}
                    </>
                  )}
                  {puedeGestionar && <button className="btn sec" onClick={() => setAnadir(true)}>Añadir jugador</button>}
                </div>
                {puedeGestionar && opcionesG.length > 1 && (
                  <label className="campo"><span>Grupos de la liguilla ({previstas} parejas)</span>
                    <select value={gruposActual} onChange={(e) => setGruposSel(Number(e.target.value))}>
                      {opcionesG.map((g) => <option key={g} value={g}>{g === 1 ? 'Un solo grupo' : `${g} grupos de ${Math.floor(previstas / g)}–${Math.ceil(previstas / g)} parejas`}</option>)}
                    </select></label>
                )}
              </>
            ) : (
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
              {!individual && puedeGestionar && <button className="btn sec" onClick={() => setAnadir(true)}>Añadir jugador</button>}
            </div>
              </>
            )}
            {puedeGestionar ? (
              <button className="btn acento" onClick={() => {
                iniciarTorneo(t.id, conGrupos ? gruposActual : undefined)
                toast('Torneo iniciado: sueltos emparejados')
              }} disabled={social ? !!errorSocial : conGrupos ? previstas < 2 : nParticipantes < 2}>Cerrar inscripción e iniciar torneo</button>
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
            <small>El organizador cierra la inscripción desde aquí. Los jugadores sueltos que queden se emparejan por nivel (el más alto con el más bajo).</small>
          </>
        )}

        {t.estado !== 'inscripcion' && social && <TorneoSocial t={t} nombre={nombreSocial} puedeGestionar={puedeGestionar} />}
        {t.estado !== 'inscripcion' && t.formato === 'eliminatoria' && (
          <Tarjeta className="ancha">
            <small>{puedeGestionar ? 'Toca un partido para meter el resultado: el ganador avanza solo.' : 'Solo el organizador anota resultados.'}</small>
            <CuadroSimetrico titulo={t.nombre} partidos={t.partidos} nombre={nombreAbr} nivel={nivelPar} semilla={(i) => semillas[i]} programa={(i) => textoProgramacion(programa.get(i))}
              onElegir={puedeGestionar ? setEditando : undefined} campeon={ganadorFinal} />
          </Tarjeta>
        )}
        {t.estado !== 'inscripcion' && t.formato === 'consolacion' && (
          <>
            <Tabs tabs={[{ id: 'principal', label: 'Principal' }, { id: 'consolacion', label: 'Consolación' }]} value={tabCuadro} onChange={setTabCuadro} />
            <Tarjeta className="ancha">
              {tabCuadro === 'principal' ? (
                <>
                  <small>{puedeGestionar ? 'Toca un partido para meter el resultado. Quien pierde su primer partido pasa a la consolación.' : 'Solo el organizador anota resultados.'}</small>
                  <CuadroSimetrico titulo={`${t.nombre} · Principal`} partidos={t.partidos} nombre={nombreAbr} nivel={nivelPar} semilla={(i) => semillas[i]} programa={(i) => textoProgramacion(programa.get(i))}
                    onElegir={puedeGestionar ? setEditando : undefined} campeon={ganadorFinal} />
                </>
              ) : t.consolacion?.length ? (
                <>
                  <small>Cuadro de los que perdieron su primer partido (también los que empezaron con bye).</small>
                  <CuadroSimetrico titulo={`${t.nombre} · Consolación`} partidos={t.consolacion} nombre={nombreAbr} nivel={nivelPar} semilla={(i) => semillasCons[i]} programa={(i) => textoProgramacion(programa.get(i))}
                    onElegir={puedeGestionar ? setEditando : undefined} campeon={campeonConsolacion(t)} etiquetaCampeon="Ganadores" />
                </>
              ) : <Vacio>El cuadro de consolación se genera cuando se juegan los primeros partidos del cuadro principal.</Vacio>}
            </Tarjeta>
          </>
        )}
        {t.estado !== 'inscripcion' && conGrupos && <TorneoGrupos t={t} nombreP={nombreP} nombreAbr={nombreAbr} puedeGestionar={puedeGestionar} onElegir={puedeGestionar ? setEditando : undefined} programa={programa} />}
        {t.estado !== 'inscripcion' && t.formato === 'liguilla' && <Liguilla t={t} nombreP={nombreP} onElegir={puedeGestionar ? setEditando : undefined} programa={programa} />}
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
        <Hoja titulo="Resultado del partido" onCerrar={() => { setEditando(null); setErrorResultado(null) }}>
          <EntradaSets
            nombreA={nombreP(editando.a) ?? ''}
            nombreB={nombreP(editando.b) ?? ''}
            inicial={editando.sets}
            reglas={opc?.reglas}
            errorExterno={errorResultado}
            onGuardar={(sets) => {
              const error = registrarResultadoTorneo(t.id, editando.id, sets)
              if (error) return setErrorResultado(error)
              setErrorResultado(null)
              setEditando(null)
              toast('Resultado guardado')
            }}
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
  const libres = players.filter((p) => esReal(p) && p.id !== yo.id && !ocupados.has(p.id) && (!tieneRangoNivel(t) || (p.nivel >= t.nivelMin - 0.5 && p.nivel <= t.nivelMax + 0.5)))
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

interface VistaProps { t: Tournament; nombreP: (id: string | null) => string | null; onElegir?: (p: PartidoTorneo) => void; programa?: Map<string, Programacion> }

function Liguilla({ t, nombreP, onElegir, programa }: VistaProps) {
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
                  <span className="fila-texto"><strong>{nombreP(p.a)}</strong><small>vs {nombreP(p.b)}{textoProgramacion(programa?.get(p.id)) ? ` · ${textoProgramacion(programa?.get(p.id))}` : ''}</small></span>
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
