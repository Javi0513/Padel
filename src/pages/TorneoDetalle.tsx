import { useMemo, useState } from 'react'
import { modoRemoto } from '../lib/supabase'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { NombreClub } from '../components/NombreClub'
import { Cabecera, Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { CuadroSimetrico } from '../components/CuadroSimetrico'
import { EntradaSets } from '../components/EntradaSets'
import { InscritosGrupos, TorneoGrupos } from '../components/TorneoGrupos'
import { Tabs } from '../components/Tabs'
import { Tarjeta } from '../components/Tarjeta'
import { TorneoSocial } from '../components/TorneoSocial'
import { useToast } from '../components/Toast'
import { cancelarInscripcion, inscribirJugador, inscribirPareja, inscribirSuelto, iniciarTorneo, moverInscritoTorneo, quitarCategoriaVacia, quitarInscrito, registrarResultadoTorneo } from '../data/acciones'
import { useStore } from '../data/store'
import { useEliminar, usePlayerMap, useYo } from '../hooks'
import { calcularClasificacion } from '../lib/clasificacion'
import { fechaCorta, nombreAbreviado, nombreCorto, nombrePareja, textoSets } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import { NOMBRE_SEXO, semillasPorNivel, textoNivel, tieneRangoNivel } from '../lib/formatosTorneo'
import { claveSocial, programarTorneo, textoProgramacion, type Programacion } from '../lib/horarios'
import { textoReglas } from '../lib/reglasPartido'
import { CompartirHistoria } from '../components/CompartirHistoria'
import { BotonChat } from '../components/BotonChat'
import { campeon, nombreRonda, tercerPuesto } from '../lib/torneo'
import { campeonAbierto, esFormatoGrupos, gruposPorDefecto, nombreGrupo, opcionesGrupos, parejasPrevistas } from '../lib/torneoAbierto'
import { campeonConsolacion } from '../lib/torneoConsolacion'
import { NOMBRE_FORMATO, esFormatoSocial, maxParticipantes, pistasEfectivas, validarParticipantes } from '../lib/formatosSociales'
import { ChipCategoria, SelectorCategoria, detalleOcupacion } from '../components/Categorias'
import {
  categoriaActiva, categoriasDe, categoriasDeJugador, cabeEnCategoria, errorIniciarCategoria, idCompuesto, jugadoresDeTorneo, separarId, textoPlazas, variasCategorias, vistaCategoria, vistasDe,
} from '../lib/categorias'
import { useClubes } from '../data/clubes'
import { clubIdDe } from '../lib/clubes'
import { ApartadoPatrocinadores, EditorPatrocinadores } from '../components/EditorPatrocinadores'
import { puedePatrocinadores, patrocinadoresEfectivos } from '../lib/patrocinadores'
import { fijarPatrocinadoresTorneo } from '../data/acciones'
import { usePlan } from '../hooks'
import { esReal, type CategoriaTorneo, type PartidoTorneo, type Player, type Tournament } from '../data/types'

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
  const [editando, setEditando] = useState<{ p: PartidoTorneo; v: Tournament } | null>(null)
  const [catSel, setCatSel] = useState('')
  const [vistaTab, setVistaTab] = useState<'categoria' | 'calendario'>('categoria')
  const [hojaMulti, setHojaMulti] = useState<'pareja' | 'suelto' | null>(null)
  const [inscribir, setInscribir] = useState(false)
  const [anadir, setAnadir] = useState(false)
  const [confirmarElim, setConfirmarElim] = useState(false)
  const [errorResultado, setErrorResultado] = useState<string | null>(null)
  const [gruposSel, setGruposSel] = useState<Record<string, number>>({})
  const [tabCuadro, setTabCuadro] = useState<'principal' | 'consolacion'>('principal')
  const eliminar = useEliminar()
  const nav = useNavigate()
  const tFull = torneos.find((x) => x.id === id)
  const programa = useMemo(() => (tFull ? programarTorneo(tFull) : SIN_PROGRAMA), [tFull])
  if (!tFull) return <><Cabecera titulo="Torneo" atras="/torneos" /><Vacio>Torneo no encontrado.</Vacio></>
  // Con varias categorías, `t` es la categoría seleccionada proyectada como un torneo (su id es compuesto); sin ellas, el propio torneo.
  const multi = variasCategorias(tFull)
  const cats = categoriasDe(tFull)
  const cat = categoriaActiva(tFull, catSel)
  const t = vistaCategoria(tFull, cat.id)
  const tituloCat = multi ? `${tFull.nombre} · ${cat.nombre}` : t.nombre
  const verCategoria = !multi || vistaTab === 'categoria' || tFull.estado === 'inscripcion'
  const elegir = (p: PartidoTorneo) => setEditando({ p, v: t })
  const abrirPareja = () => (multi ? setHojaMulti('pareja') : setInscribir(true))
  const inscribirmeSuelto = (msg: string) => { if (multi) setHojaMulti('suelto'); else { inscribirSuelto(t.id); toast(msg) } }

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
  const gruposDe = (v: Tournament) => {
    const prev = parejasPrevistas(v)
    const sel = gruposSel[v.id]
    return sel && opcionesGrupos(prev).includes(sel) ? sel : gruposPorDefecto(prev, v.configAbierto?.grupos ?? 'dividir')
  }
  const gruposActual = gruposDe(t)
  /** Por qué no se puede iniciar una categoría (null = se puede). */
  const errorInicio = (v: Tournament, c: CategoriaTorneo) => {
    const base = errorIniciarCategoria(c)
    if (base) return base
    if (esFormatoSocial(v.formato) && v.configSocial) {
      const ind = v.formato === 'americano' || v.formato === 'mexicano'
      const n = ind ? v.sueltos.length + v.parejas.length * 2 : v.parejas.length + Math.floor(v.sueltos.length / 2)
      const e = validarParticipantes(v.formato as 'americano', v.configSocial, n)
      return e ? `«${c.nombre}»: ${e}` : null
    }
    return null
  }
  const erroresInicio = multi ? cats.map((c) => errorInicio(vistaCategoria(tFull, c.id), c)).filter((e): e is string => !!e) : []

  return (
    <>
      <Cabecera titulo={tFull.nombre} atras="/torneos" />
      <div className="pagina detalle">
        <Link className="btn sec" to={`/torneos/${tFull.id}/imprimir`} data-tour="torneo-imprimir">Imprimir cuadro y horarios</Link>
        {tFull.creador === yo.id && <PatrocinadoresTorneo t={tFull} />}
        {multi && (
          <>
            <Tarjeta className="ancha">
              <div className="fila-sep"><span className="etiqueta">{cats.length} categorías</span>
                <span className={`etiqueta${tFull.estado === 'finalizado' ? ' amarilla' : ''}`}>{tFull.estado === 'inscripcion' ? 'Inscripción abierta' : tFull.estado === 'en_curso' ? 'En curso' : 'Finalizado'}</span></div>
              <small>{fechaCorta(tFull.fecha)} · <NombreClub o={tFull} /></small>
              {tFull.horario && <small>{tFull.horario.pistas} {tFull.horario.pistas === 1 ? 'pista compartida' : 'pistas compartidas'} por todas las categorías{tFull.horario.inicio ? ` · desde las ${tFull.horario.inicio}` : ''} · {tFull.horario.duracionMin} min por partido (orientativo)</small>}
              <small>{jugadoresDeTorneo(tFull).length} jugadores en total</small>
              <BotonChat sala={{ tipo: 't', id: tFull.id }} />
            </Tarjeta>
            {tFull.estado !== 'inscripcion' && (
              <Tabs tabs={[{ id: 'categoria', label: 'Por categoría', tour: 'torneo-tab-categoria' }, { id: 'calendario', label: 'Calendario', tour: 'torneo-tab-calendario' }]} value={vistaTab} onChange={setVistaTab} />
            )}
            {verCategoria && <SelectorCategoria categorias={cats} value={cat.id} onChange={setCatSel} detalle={tFull.estado === 'inscripcion' ? detalleOcupacion : undefined} />}
          </>
        )}
        {multi && vistaTab === 'calendario' && tFull.estado !== 'inscripcion' && (
          <Calendario t={tFull} programa={programa} puedeGestionar={puedeGestionar} onElegir={(p, v) => setEditando({ p, v })} />
        )}
        {verCategoria && <>
        <Tarjeta className="ancha">
          <div className="fila-sep"><span className="etiqueta">{NOMBRE_FORMATO[t.formato]}</span>{multi && <ChipCategoria nombre={cat.nombre} />}
            <span className={`etiqueta${t.estado === 'finalizado' ? ' amarilla' : ''}`}>{t.estado === 'inscripcion' ? 'Inscripción abierta' : t.estado === 'en_curso' ? 'En curso' : 'Finalizado'}</span></div>
          {!multi && <small>{fechaCorta(t.fecha)} · <NombreClub o={t} /></small>}
          {multi && <small>{textoPlazas(cat)}</small>}
          {!multi && <small>{textoNivel(t)}{opc?.sexo && opc.sexo !== 'libre' ? ` · ${NOMBRE_SEXO[opc.sexo]}` : ''}</small>}
          {opc?.reglas && <small>{textoReglas(opc.reglas)}{opc.tercerPuesto ? ' · tercer y cuarto puesto' : ''}</small>}
          {!multi && opc?.horario && <small>{opc.horario.pistas} {opc.horario.pistas === 1 ? 'pista' : 'pistas'}{opc.horario.inicio ? ` · desde las ${opc.horario.inicio}` : ''} · {opc.horario.duracionMin} min por partido (orientativo)</small>}
          {t.configSocial && <small>{t.configSocial.pistas} {t.configSocial.pistas === 1 ? 'pista' : 'pistas'} · partidos a {t.configSocial.puntos} puntos · {t.configSocial.rondas} rondas</small>}
          {ganadorFinal && <strong>Campeones: {nombreP(ganadorFinal)}</strong>}
          {ganadorFinal && t.estado === 'finalizado' && (
            <CompartirHistoria className="btn sec" datos={{ tipo: 'torneo', nombre: tituloCat, fecha: fechaCorta(t.fecha), club: t.club, formato: NOMBRE_FORMATO[t.formato], campeones: nombreAbr(ganadorFinal).split(' / ') }} />
          )}
          {tercero && <small>Tercer puesto: {nombreP(tercero)}</small>}
          {!multi && <BotonChat sala={{ tipo: 't', id: t.id }} />}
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
                      {inscripcionAbierta !== 'sueltos' && <button className="btn" onClick={abrirPareja}>Inscribirme con compañero</button>}
                      {inscripcionAbierta !== 'parejas' && <button className="btn sec" onClick={() => inscribirmeSuelto('Inscrito como suelto: el organizador formará las parejas')}>Inscribirme como suelto</button>}
                    </>
                  )}
                  {puedeGestionar && <button className="btn sec" onClick={() => setAnadir(true)}>Añadir jugador</button>}
                </div>
                {puedeGestionar && opcionesG.length > 1 && (
                  <label className="campo"><span>Grupos de la liguilla ({previstas} parejas)</span>
                    <select value={gruposActual} onChange={(e) => setGruposSel({ ...gruposSel, [t.id]: Number(e.target.value) })}>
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
                  {!yoInscrito && <button className="btn" onClick={() => inscribirmeSuelto('Te has inscrito')}>Inscribirme</button>}
                  {yoInscrito && <button className="btn sec" onClick={() => { cancelarInscripcion(t.id); toast('Inscripción cancelada') }}>Cancelar mi inscripción</button>}
                  {puedeGestionar && <button className="btn sec" onClick={() => setAnadir(true)}>Añadir jugador</button>}
                </>
              ) : yoInscrito ? (
                <button className="btn sec" onClick={() => { cancelarInscripcion(t.id); toast('Inscripción cancelada') }}>Cancelar mi inscripción</button>
              ) : (
                <>
                  <button className="btn" onClick={abrirPareja}>Inscribirme con compañero</button>
                  <button className="btn sec" onClick={() => inscribirmeSuelto('Inscrito como suelto: se te emparejará automáticamente')}>Inscribirme como suelto</button>
                </>
              )}
              {!individual && puedeGestionar && <button className="btn sec" onClick={() => setAnadir(true)}>Añadir jugador</button>}
            </div>
              </>
            )}
            {multi && puedeGestionar && <MoverInscritos tFull={tFull} cat={cat} />}
            {multi && puedeGestionar ? (
              <>
                <button className="btn acento" data-tour="torneo-iniciar" disabled={erroresInicio.length > 0} onClick={() => {
                  const grupos = Object.fromEntries(cats.filter((c) => esFormatoGrupos(c.formato)).map((c) => [c.id, gruposDe(vistaCategoria(tFull, c.id))]))
                  iniciarTorneo(tFull.id, grupos)
                  toast('Torneo iniciado: todas las categorías generadas')
                }}>Cerrar inscripción e iniciar todas las categorías</button>
                {erroresInicio.map((e) => <small key={e} role="alert" style={{ color: 'var(--peligro)' }}>{e}</small>)}
                {cat.parejas.length + cat.sueltos.length === 0 && cats.length > 2 && (
                  <button className="btn sec" onClick={() => { quitarCategoriaVacia(tFull.id, cat.id); setCatSel(''); toast('Categoría eliminada') }}>Quitar la categoría «{cat.nombre}» (vacía)</button>
                )}
              </>
            ) : puedeGestionar ? (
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

        {t.estado !== 'inscripcion' && social && <TorneoSocial t={t} nombre={nombreSocial} puedeGestionar={puedeGestionar} programa={multi ? programa : undefined} />}
        {t.estado !== 'inscripcion' && t.formato === 'eliminatoria' && (
          <Tarjeta className="ancha">
            <small>{puedeGestionar ? 'Toca un partido para meter el resultado: el ganador avanza solo.' : 'Solo el organizador anota resultados.'}</small>
            <CuadroSimetrico titulo={tituloCat} partidos={t.partidos} nombre={nombreAbr} nivel={nivelPar} semilla={(i) => semillas[i]} programa={(i) => textoProgramacion(programa.get(i))}
              onElegir={puedeGestionar ? elegir : undefined} campeon={ganadorFinal} />
          </Tarjeta>
        )}
        {t.estado !== 'inscripcion' && t.formato === 'consolacion' && (
          <>
            <Tabs tabs={[{ id: 'principal', label: 'Principal' }, { id: 'consolacion', label: 'Consolación' }]} value={tabCuadro} onChange={setTabCuadro} />
            <Tarjeta className="ancha">
              {tabCuadro === 'principal' ? (
                <>
                  <small>{puedeGestionar ? 'Toca un partido para meter el resultado. Quien pierde su primer partido pasa a la consolación.' : 'Solo el organizador anota resultados.'}</small>
                  <CuadroSimetrico titulo={`${tituloCat} · Principal`} partidos={t.partidos} nombre={nombreAbr} nivel={nivelPar} semilla={(i) => semillas[i]} programa={(i) => textoProgramacion(programa.get(i))}
                    onElegir={puedeGestionar ? elegir : undefined} campeon={ganadorFinal} />
                </>
              ) : t.consolacion?.length ? (
                <>
                  <small>Cuadro de los que perdieron su primer partido (también los que empezaron con bye).</small>
                  <CuadroSimetrico titulo={`${tituloCat} · Consolación`} partidos={t.consolacion} nombre={nombreAbr} nivel={nivelPar} semilla={(i) => semillasCons[i]} programa={(i) => textoProgramacion(programa.get(i))}
                    onElegir={puedeGestionar ? elegir : undefined} campeon={campeonConsolacion(t)} etiquetaCampeon="Ganadores" />
                </>
              ) : <Vacio>El cuadro de consolación se genera cuando se juegan los primeros partidos del cuadro principal.</Vacio>}
            </Tarjeta>
          </>
        )}
        {t.estado !== 'inscripcion' && conGrupos && <TorneoGrupos t={t} nombreP={nombreP} nombreAbr={nombreAbr} puedeGestionar={puedeGestionar} onElegir={puedeGestionar ? elegir : undefined} programa={programa} />}
        {t.estado !== 'inscripcion' && t.formato === 'liguilla' && <Liguilla t={t} nombreP={nombreP} onElegir={puedeGestionar ? elegir : undefined} programa={programa} />}
        {t.estado !== 'inscripcion' && !puedeGestionar && !social && <small>Solo el organizador puede anotar resultados.</small>}
        {t.estado !== 'inscripcion' && t.sueltos.length > 0 && <small>Jugador sin pareja: {t.sueltos.map((s) => pm.get(s)?.nombre).join(', ')}</small>}
        </>}
        {tFull.creador === yo.id && <button className="btn peligro" onClick={() => setConfirmarElim(true)}>Eliminar torneo</button>}
      </div>

      {confirmarElim && (
        <HojaConfirmar
          titulo="Eliminar torneo"
          texto="El torneo irá a la papelera durante 24 h y podrás restaurarlo desde tu perfil."
          onConfirmar={() => { eliminar('torneo', tFull.id, 'Torneo'); nav('/torneos', { replace: true }) }}
          onCerrar={() => setConfirmarElim(false)}
        />
      )}
      {anadir && <AnadirJugador t={t} onCerrar={() => setAnadir(false)} />}
      {inscribir && <ElegirCompanero t={t} onCerrar={() => setInscribir(false)} />}
      {hojaMulti && <InscribirmeCategorias tFull={tFull} modo={hojaMulti} inicial={cat.id} onCerrar={() => setHojaMulti(null)} />}
      {editando && editando.p.a && editando.p.b && (
        <Hoja titulo="Resultado del partido" onCerrar={() => { setEditando(null); setErrorResultado(null) }}>
          {multi && <div><ChipCategoria nombre={etiquetaDe(tFull, editando.v.id)} /></div>}
          <EntradaSets
            nombreA={nombreDe(editando.v, editando.p.a, players) ?? ''}
            nombreB={nombreDe(editando.v, editando.p.b, players) ?? ''}
            inicial={editando.p.sets}
            reglas={editando.v.opciones?.reglas}
            errorExterno={errorResultado}
            onGuardar={(sets) => {
              const error = registrarResultadoTorneo(editando.v.id, editando.p.id, sets)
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

const etiquetaDe = (tFull: Tournament, idVista: string) => categoriasDe(tFull).find((c) => c.id === separarId(idVista).catId)?.nombre ?? ''
const nombreDe = (v: Tournament, pid: string | null, players: Player[]) => {
  const p = v.parejas.find((x) => x.id === pid)
  return p ? nombrePareja(p.jugadores, players) : null
}

/** Organizador: mueve una pareja o un jugador suelto a otra categoría antes de empezar (respeta las plazas). */
function MoverInscritos({ tFull, cat }: { tFull: Tournament; cat: CategoriaTorneo }) {
  const { players } = useStore()
  const toast = useToast()
  const otras = categoriasDe(tFull).filter((c) => c.id !== cat.id)
  const filas = [
    ...cat.parejas.map((p) => ({ id: p.id, texto: nombrePareja(p.jugadores, players) })),
    ...cat.sueltos.map((j) => ({ id: j, texto: players.find((p) => p.id === j)?.nombre ?? j })),
  ]
  if (!filas.length) return null
  return (
    <Tarjeta titulo="Mover entre categorías" tour="torneo-mover">
      <small>Cambia a una pareja de categoría antes de empezar el torneo.</small>
      <div className="lista">
        {filas.map((f) => (
          <div className="fila" key={f.id}>
            <div className="fila-main cat-mover">
              <strong style={{ flex: '1 1 140px' }}>{f.texto}</strong>
              <select aria-label={`Mover a ${f.texto} a otra categoría`} value="" onChange={(e) => {
                const destino = e.target.value
                if (!destino) return
                const error = moverInscritoTorneo(tFull.id, f.id, cat.id, destino)
                toast(error ?? `Movido a «${otras.find((c) => c.id === destino)?.nombre}»`)
              }}>
                <option value="">Mover a…</option>
                {otras.map((c) => {
                  const dentro = categoriasDe(tFull).find((x) => x.id === c.id) as CategoriaTorneo
                  const jug = cat.parejas.some((p) => p.id === f.id) ? 2 : 1
                  return <option key={c.id} value={c.id} disabled={!cabeEnCategoria(dentro, jug)}>{c.nombre}{cabeEnCategoria(dentro, jug) ? '' : ' (completa)'}</option>
                })}
              </select>
            </div>
          </div>
        ))}
      </div>
    </Tarjeta>
  )
}

/** Inscripción en una o varias categorías a la vez (suelto, o con un compañero). */
function InscribirmeCategorias({ tFull, modo, inicial, onCerrar }: { tFull: Tournament; modo: 'pareja' | 'suelto'; inicial: string; onCerrar: () => void }) {
  const { players } = useStore()
  const toast = useToast()
  const yo = useYo()
  const cats = categoriasDe(tFull)
  const enMias = new Set(categoriasDeJugador(tFull, yo.id).map((c) => c.id))
  const permitida = (c: CategoriaTorneo) => !enMias.has(c.id) && cabeEnCategoria(c, modo === 'pareja' ? 2 : 1)
  const [sel, setSel] = useState<string[]>(() => (cats.some((c) => c.id === inicial && permitida(c)) ? [inicial] : []))
  const elegidas = cats.filter((c) => sel.includes(c.id))
  const ocupados = new Set(elegidas.flatMap((c) => [...c.sueltos, ...c.parejas.flatMap((p) => p.jugadores)]))
  const libres = players.filter((p) => esReal(p) && p.id !== yo.id && !ocupados.has(p.id))
  const [comp, setComp] = useState('')
  const compañero = comp && libres.some((p) => p.id === comp) ? comp : (libres[0]?.id ?? '')
  return (
    <Hoja titulo={modo === 'pareja' ? 'Inscribirme con compañero' : 'Inscribirme como suelto'} onCerrar={onCerrar}>
      <fieldset className="campo" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend><span>Categorías (puedes elegir varias)</span></legend>
        {cats.map((c) => (
          <label key={c.id} className="cat-check" style={{ cursor: permitida(c) ? 'pointer' : 'default', opacity: permitida(c) ? 1 : 0.6 }}>
            <span><strong>{c.nombre}</strong><br /><small>{enMias.has(c.id) ? 'Ya estás inscrito' : textoPlazas(c)}</small></span>
            <input type="checkbox" checked={sel.includes(c.id)} disabled={!permitida(c)} style={{ width: 22, minHeight: 22 }}
              onChange={(e) => setSel(e.target.checked ? [...sel, c.id] : sel.filter((x) => x !== c.id))} aria-label={`Categoría ${c.nombre}`} />
          </label>
        ))}
      </fieldset>
      {modo === 'pareja' && (
        <label className="campo"><span>Compañero</span>
          <select value={compañero} onChange={(e) => setComp(e.target.value)}>
            {libres.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {formatoNivel(p.nivel)}</option>)}
          </select></label>
      )}
      <button className="btn" disabled={!sel.length || (modo === 'pareja' && !compañero)} onClick={() => {
        for (const c of elegidas) {
          const idc = idCompuesto(tFull.id, c.id)
          if (modo === 'pareja') inscribirPareja(idc, compañero)
          else inscribirSuelto(idc)
        }
        toast(elegidas.length > 1 ? `Inscrito en ${elegidas.length} categorías` : 'Inscripción hecha')
        onCerrar()
      }}>Inscribirme</button>
    </Hoja>
  )
}

interface FilaCalendario {
  clave: string
  catNombre: string
  indiceCat: number
  ronda: string
  lugar?: string
  turno: number
  pista: number
  a: string
  b: string
  marcador: string
  p?: PartidoTorneo
  v: Tournament
}

/** Calendario del torneo: partidos de todas las categorías por turno y pista (comparten pistas sin solaparse), con filtro por categoría. */
function Calendario({ t, programa, puedeGestionar, onElegir }: { t: Tournament; programa: Map<string, Programacion>; puedeGestionar: boolean; onElegir: (p: PartidoTorneo, v: Tournament) => void }) {
  const { players } = useStore()
  const [filtro, setFiltro] = useState('')
  const filas: FilaCalendario[] = []
  vistasDe(t).forEach((v, i) => {
    const catNombre = etiquetaDe(t, v.id)
    const nombre = (pid: string | null) => nombreDe(v, pid, players) ?? 'Por determinar'
    const anadir = (ps: PartidoTorneo[], prefijo: string, cuadro: boolean) => {
      const rondas = Math.max(0, ...ps.filter((p) => !p.tercer).map((p) => p.ronda)) + 1
      for (const p of ps) {
        if (p.bye) continue
        const g = programa.get(p.id)
        const ronda = p.tercer ? 'Tercer puesto' : cuadro ? nombreRonda(p.ronda, rondas) : v.formato === 'liguilla' ? `Jornada ${p.ronda + 1}` : `${nombreGrupo(p.grupo ?? 0)} · jornada ${p.ronda + 1}`
        filas.push({
          clave: p.id, catNombre, indiceCat: i, ronda: `${prefijo}${ronda}`, lugar: textoProgramacion(g), turno: g?.turno ?? -1, pista: g?.pista ?? 0,
          a: nombre(p.a), b: nombre(p.b), marcador: p.ganador ? textoSets(p.sets) : p.a && p.b ? 'Añadir' : '—', p, v,
        })
      }
    }
    if (v.formato === 'eliminatoria' || v.formato === 'consolacion') anadir(v.partidos, '', true)
    else anadir(v.partidos, '', false)
    if (v.cuadroFinal?.length) anadir(v.cuadroFinal, 'Cuadro final · ', true)
    if (v.consolacion?.length) anadir(v.consolacion, 'Consolación · ', true)
    for (const r of v.rondasSociales ?? []) {
      for (const p of r.partidos) {
        const g = programa.get(claveSocial(v.id, r.numero, p.pista))
        const nom = (ids: string[]) => ids.map((x) => (v.formato === 'rey' ? (nombreDe(v, x, players) ?? x) : nombreCorto(players.find((y) => y.id === x)))).join(' / ')
        filas.push({
          clave: `${v.id}:${r.numero}:${p.pista}`, catNombre, indiceCat: i, ronda: `Ronda ${r.numero}`, lugar: textoProgramacion(g), turno: g?.turno ?? -1, pista: g?.pista ?? p.pista,
          a: nom(p.a), b: nom(p.b), marcador: p.pa !== null && p.pb !== null ? `${p.pa}–${p.pb}` : '—', v,
        })
      }
    }
  })
  const visibles = filas.filter((f) => !filtro || f.v.id === idCompuesto(t.id, filtro)).sort((x, y) => x.turno - y.turno || x.pista - y.pista || x.indiceCat - y.indiceCat)
  const turnos = [...new Set(visibles.map((f) => f.turno))]
  const cats = [{ id: '', nombre: 'Todas' }, ...categoriasDe(t)]
  return (
    <>
      <SelectorCategoria categorias={cats} value={filtro} onChange={setFiltro} etiqueta="Filtrar el calendario por categoría" tour="torneo-filtro-calendario" />
      {!t.horario && <small>Define las pistas del torneo al crearlo para ver pista y hora de cada partido.</small>}
      {turnos.map((turno) => {
        const delTurno = visibles.filter((f) => f.turno === turno)
        const hora = delTurno[0] && programa.get(delTurno[0].clave)?.hora
        return (
          <Tarjeta key={turno} className="ancha" titulo={turno < 0 ? 'Partidos' : `Turno ${turno + 1}${hora ? ` · ${hora}` : ''}`}>
            <div className="lista">
              {delTurno.map((f) => (
                <div className="fila" key={f.clave}>
                  <button className="fila-main" disabled={!puedeGestionar || !f.p || !f.p.a || !f.p.b} onClick={() => f.p && onElegir(f.p, f.v)} aria-label={`${f.catNombre}: ${f.a} contra ${f.b}`}>
                    <span className="fila-texto">
                      <span><ChipCategoria nombre={f.catNombre} /> <small>{f.ronda}</small></span>
                      <strong>{f.a}</strong>
                      <small>vs {f.b}{f.lugar ? ` · ${f.lugar}` : ''}</small>
                    </span>
                    <strong>{f.marcador}</strong>
                  </button>
                </div>
              ))}
            </div>
          </Tarjeta>
        )
      })}
      {!visibles.length && <Vacio>Todavía no hay partidos.</Vacio>}
    </>
  )
}

/**
 * Patrocinadores del torneo (organizador). Por defecto hereda los del club del torneo; «Personalizar» los copia para editarlos
 * (también se puede dejar la lista vacía) y «Volver a los del club» los hereda otra vez.
 */
function PatrocinadoresTorneo({ t }: { t: Tournament }) {
  const { plan } = usePlan()
  const { clubes } = useClubes()
  const club = clubes.find((c) => c.id === clubIdDe(t, clubes))
  const permitido = puedePatrocinadores(plan, club)
  const heredados = patrocinadoresEfectivos({ club: club?.patrocinadores })
  const propios = t.patrocinadores
  return (
    <Tarjeta titulo="Patrocinadores del torneo" tour="torneo-patrocinadores">
      <ApartadoPatrocinadores permitido={permitido} ayuda="Hasta 8 logos que salen como «Patrocinado por» en el directo.">
        {propios === undefined ? (
          <>
            <small>{heredados.length ? `Usa los ${heredados.length} ${heredados.length === 1 ? 'logo' : 'logos'} de ${club?.nombre ?? 'tu club'}.` : club ? `Tu club (${club.nombre}) aún no tiene patrocinadores.` : 'Este torneo no tiene club del catálogo: añade tus propios logos.'}</small>
            {heredados.length > 0 && (
              <ul className="patro-lista" aria-label="Logos heredados del club">
                {heredados.map((p) => <li key={p.id} className="patro-item"><span className="patro-miniatura"><img src={p.url} alt={p.nombre ?? 'Logo'} /></span><span>{p.nombre ?? ''}</span></li>)}
              </ul>
            )}
            <button type="button" className="btn sec" data-tour="torneo-patro-personalizar" onClick={() => fijarPatrocinadoresTorneo(t.id, heredados)}>Personalizar para este torneo</button>
          </>
        ) : (
          <>
            <EditorPatrocinadores lista={propios} onChange={(l) => fijarPatrocinadoresTorneo(t.id, l)} />
            {club && <button type="button" className="btn sec" onClick={() => fijarPatrocinadoresTorneo(t.id, undefined)}>Volver a los del club</button>}
          </>
        )}
      </ApartadoPatrocinadores>
    </Tarjeta>
  )
}
