import { useMemo, useState } from 'react'
import { juegaEnTorneo } from '../lib/categorias'
import { Link } from 'react-router-dom'
import { FirmaAutor } from '../components/FirmaAutor'
import { Avatar } from '../components/Avatar'
import { Cabecera, EstadoVacio, Estadistica, Hoja } from '../components/Comunes'
import { CuestionarioNivel } from '../components/CuestionarioNivel'
import { Fiabilidad } from '../components/Fiabilidad'
import { RejillaDisponibilidad } from '../components/RejillaDisponibilidad'
import { GraficoBarras } from '../components/GraficoBarras'
import { NivelBadge } from '../components/NivelBadge'
import { PanelJugador } from '../components/PanelJugador'
import { AvisosMovil } from '../components/AvisosMovil'
import { Tabs } from '../components/Tabs'
import { Tarjeta } from '../components/Tarjeta'
import { Interruptor } from '../components/ControlesEmision'
import { guardarMostrarNovedades, mostrarNovedadesActivado } from '../lib/novedades'
import { verNovedadesAhora } from '../novedades'
import { CLAVE_ANIMACION, CLAVE_SONIDO, guardarAjuste, leerAjustes } from '../lib/inicio'
import { verSplashAhora } from '../splash'
import { useToast } from '../components/Toast'
import { HojaEscanear, HojaMiQr } from '../components/Social'
import { restablecerSocialDemo } from '../data/social'
import { restablecerClubesDemo } from '../data/clubes'
import { restablecerCoachDemo } from '../data/coach'
import { restablecerReservasDemo } from '../data/reservas'
import { TarjetaCoachPerfil } from '../components/TarjetaCoach'
import { TarjetaMisClubes } from '../components/MisClubes'
import { FilaMedallas } from '../components/Logros'
import { useMedallasDe } from '../data/logrosEstado'
import { totalPendientesSociales, useSocial } from '../data/socialEstado'
import { actualizarPerfil, rehacerNivel, restaurarDePapelera } from '../data/acciones'
import { useStore } from '../data/store'
import { borrarCuenta, cuentaActual, restablecerDatos, useAuth } from '../data/authStore'
import { modoRemoto } from '../lib/supabase'
import type { Mano, Posicion } from '../data/types'
import { usePlan, useUbicacion, useYo } from '../hooks'
import { InsigniaPro } from '../components/InsigniaPro'
import { EstadisticasPro } from '../components/EstadisticasPro'
import { Cuenta } from '../components/Cuenta'
import { DescargarDatos } from '../components/DescargarDatos'
import { useEsAdmin } from '../data/admin'
import { borrarDatosDemo, DEMO_PUBLICA } from '../lib/entorno'
import { estadisticasGlobales } from '../lib/estadisticas'
import { ciudadCercana } from '../lib/ciudadCercana'
import { MUNICIPIOS } from '../data/municipios'
import { clasificacionLiga, ligaDeJugador } from '../lib/liga'
import { fechaCorta, fechaLarga, pct } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import { PARTIDOS_REHACER, competitivosDe, FIABILIDAD_MIN_RANKING } from '../lib/fiabilidad'
import { Ambito, ciudadesConJugadores, clubesConJugadores, clubesDeJugador, miPosicion, rankingPor } from '../lib/ranking'
import { msRestantes, tituloElemento } from '../lib/papelera'

type Tab = 'perfil' | 'global'

export function Perfil() {
  const [tab, setTab] = useState<Tab>('perfil')
  return (
    <>
      <Cabecera titulo="Perfil" />
      <div className="pagina detalle">
        <Tabs<Tab> tabs={[{ id: 'perfil', label: 'Mi perfil' }, { id: 'global', label: 'Estadísticas globales' }]} value={tab} onChange={setTab} />
        {tab === 'perfil' ? <MiPerfil /> : <Globales />}
      </div>
    </>
  )
}

function MiPerfil() {
  const yo = useYo()
  const { ligas, torneos, papelera, matches } = useStore()
  const [rehaciendo, setRehaciendo] = useState(false)
  const social = useSocial()
  const medallas = useMedallasDe(yo.id)
  const [hojaSocial, setHojaSocial] = useState<null | 'qr' | 'escanear'>(null)
  const nCompetitivos = competitivosDe(yo.id, matches).length
  const enPapelera = papelera.filter((e) => e.por === yo.id)
  const toast = useToast()
  const { pedir, ubicacion, error } = useUbicacion()
  const misTorneos = torneos.filter((t) => juegaEnTorneo(t, yo.id))
  const [confirmar, setConfirmar] = useState(false)
  const auth = useAuth()
  const cuenta = cuentaActual(auth)
  const miLiga = ligaDeJugador(ligas, yo.id)
  const plan = usePlan()
  const esAdmin = useEsAdmin()

  const setNombre = (nombre: string) => {
    const ini = nombre.split(' ').filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase() || '?'
    actualizarPerfil({ nombre, avatar: { ...yo.avatar, iniciales: ini } })
  }
  const cercana = ubicacion.fuente === 'gps' ? ciudadCercana(ubicacion) : null
  const aplicarUbicacion = () => {
    actualizarPerfil({ lat: Math.round(ubicacion.lat * 100) / 100, lng: Math.round(ubicacion.lng * 100) / 100 })
    toast('Ubicación del perfil actualizada')
  }

  return (
    <>
      <Tarjeta tour="perfil-nivel">
        <div className="fila-sep">
          <div className="fila-main"><Avatar avatar={yo.avatar} size={56} /><span className="fila-texto"><strong style={{ fontSize: 18 }}>{yo.nombre}<InsigniaPro pro={plan.pro} /></strong><small>{yo.ciudad}</small></span></div>
          <NivelBadge nivel={yo.nivel} grande />
        </div>
        <Fiabilidad valor={yo.fiabilidad} />
        {nCompetitivos < PARTIDOS_REHACER && (
          <button className="btn sec peq" onClick={() => setRehaciendo(true)}>Rehacer cuestionario</button>
        )}
        <Link to={`/jugador/${yo.id}`}>Ver mi ficha pública</Link>
      </Tarjeta>
      {rehaciendo && <HojaRehacerNivel onCerrar={() => setRehaciendo(false)} />}

      <Tarjeta titulo="Mi plan" tour="perfil-plan">
        <div className="fila-sep"><strong>Tu plan: {plan.texto}</strong>{plan.pro && <InsigniaPro pro />}</div>
        <small>{plan.pro ? 'Sin límites de torneos, peñas ni retos, y estadísticas avanzadas.' : `Gratis: todo lo social y de juego, con límites. Prueba Pro ${plan.puedePrueba ? 'durante 7 días sin pagar' : 'cuando quieras'}.`}</small>
        <Link className="btn sec peq" to="/planes">Ver planes</Link>
      </Tarjeta>

      <TarjetaCoachPerfil />

      {esAdmin && (
        <Tarjeta titulo="Administración" tour="perfil-admin">
          <small>Usuarios, planes e informe semanal. Solo lo ves tú, como administrador.</small>
          <Link className="btn sec peq" to="/admin">Abrir administración</Link>
        </Tarjeta>
      )}

      <Tarjeta titulo="Guía de uso" tour="perfil-guia">
        <small>Tutoriales paso a paso de cada apartado y de las novedades de cada versión.</small>
        <Link className="btn sec peq" to="/guia">Abrir la guía de uso</Link>
      </Tarjeta>

      <Tarjeta titulo="Quién hay detrás" tour="perfil-quien">
        <small>Quién hace Palazo, cómo trabaja, qué pasa con tus datos y la garantía de torneo.</small>
        <Link className="btn sec peq" to="/quien-hay-detras">Conocer a quién hay detrás</Link>
      </Tarjeta>

      <Tarjeta titulo="Mis datos">
        <label className="campo"><span>Nombre</span><input value={yo.nombre} onChange={(e) => setNombre(e.target.value)} /></label>
        <label className="campo"><span>Ciudad</span><input list="municipios" value={yo.ciudad} onChange={(e) => actualizarPerfil({ ciudad: e.target.value })} /></label>
        <datalist id="municipios">{MUNICIPIOS.map((m) => <option key={m[0]} value={m[0]} />)}</datalist>
        <div className="dos">
          <label className="campo"><span>Posición preferida</span>
            <select value={yo.posicion} onChange={(e) => actualizarPerfil({ posicion: e.target.value as Posicion })}>
              <option value="drive">Drive</option><option value="revés">Revés</option><option value="indiferente">Indiferente</option></select></label>
          <label className="campo"><span>Mano</span>
            <select value={yo.mano} onChange={(e) => actualizarPerfil({ mano: e.target.value as Mano })}>
              <option value="diestro">Diestro</option><option value="zurdo">Zurdo</option></select></label>
        </div>
        <div className="campo">
          <span>Disponibilidad semanal</span>
          <RejillaDisponibilidad valor={yo.franjas} onChange={(franjas) => actualizarPerfil({ franjas })} />
          <small>Toca para marcar cuándo sueles poder jugar. Lo usamos para sugerirte compañeros compatibles.</small>
        </div>
        <label className="campo"><span>Nota de disponibilidad (opcional)</span><input value={yo.disponibilidad} onChange={(e) => actualizarPerfil({ disponibilidad: e.target.value })} placeholder="Ej.: prefiero pistas cubiertas" /></label>
        <div className="fila-sep">
          <small>Ubicación: {yo.lat.toFixed(2)}, {yo.lng.toFixed(2)}</small>
          {ubicacion.fuente === 'gps' ? <button className="btn sec peq" onClick={aplicarUbicacion}>Guardar mi posición</button> : <button className="btn sec peq" onClick={pedir}>Detectar</button>}
        </div>
        {error && <small role="alert">{error}</small>}
        {cercana && cercana !== yo.ciudad && (
          <div className="fila-sep">
            <small>Estás cerca de {cercana}.</small>
            <button className="btn sec peq" onClick={() => actualizarPerfil({ ciudad: cercana })}>Usar “{cercana}” como ciudad</button>
          </div>
        )}
      </Tarjeta>

      <DescargarDatos yoId={yo.id} />

      <Tarjeta titulo="Logros y retos" tour="perfil-logros">
        <FilaMedallas medallas={medallas} propio />
        <div className="accesos-social">
          <Link className="btn sec peq" to="/logros">Ver logros</Link>
          {social.disponible && <Link className="btn sec peq" to="/retos">Mis retos</Link>}
        </div>
      </Tarjeta>

      {social.disponible && (
        <Tarjeta titulo="Amigos y peñas">
          <div className="accesos-social">
            <Link className="btn sec peq" to="/amigos">Amigos · {social.amigos.length}{social.recibidas.length > 0 ? ` (${social.recibidas.length} nuevas)` : ''}</Link>
            <Link className="btn sec peq" to="/mensajes">Mensajes</Link>
            <Link className="btn sec peq" to="/penas">Mis peñas · {social.penas.length}</Link>
          </div>
          <div className="accesos-social">
            <button className="btn sec peq" onClick={() => setHojaSocial('qr')}>Mi QR</button>
            <button className="btn sec peq" onClick={() => setHojaSocial('escanear')}>Escanear QR</button>
          </div>
          {totalPendientesSociales(social) > 0 && <small className="suave">Tienes {totalPendientesSociales(social)} {totalPendientesSociales(social) === 1 ? 'invitación o solicitud' : 'invitaciones o solicitudes'} en Inicio.</small>}
        </Tarjeta>
      )}
      <TarjetaMisClubes yo={yo.id} />
      {hojaSocial === 'qr' && <HojaMiQr onCerrar={() => setHojaSocial(null)} />}
      {hojaSocial === 'escanear' && <HojaEscanear onCerrar={() => setHojaSocial(null)} />}

      <PanelJugador player={yo} />
      <EstadisticasPro player={yo} />

      <Tarjeta titulo="Mis competiciones">
        {miLiga && (() => {
          const l = miLiga
          const pos = clasificacionLiga(l).find((f) => f.id === l.miEquipoId)
          return <Link key={l.id} to={`/liga/${l.id}`} className="fila-sep fila"><span><strong>{l.nombre}</strong><br /><small>Liga {l.temporada}</small></span><span className="etiqueta">{pos?.posicion}º</span></Link>
        })()}
        {!miLiga && misTorneos.length === 0 && (
          <EstadoVacio titulo="Aún no juegas ninguna competición" texto="Apúntate a un torneo y aparecerá aquí." accion={<Link className="btn sec peq" to="/torneos">Ver torneos</Link>} />
        )}
        {misTorneos.map((t) => <Link key={t.id} to={`/torneos/${t.id}`} className="fila-sep fila"><span><strong>{t.nombre}</strong><br /><small>Torneo · {t.estado === 'inscripcion' ? 'inscrito' : t.estado === 'en_curso' ? 'en curso' : 'finalizado'}</small></span></Link>)}
      </Tarjeta>

      <Tarjeta titulo="Papelera" className="papelera">
        {enPapelera.length === 0 ? (
          <small>Lo que elimines (partidos, partidos abiertos y torneos) se guarda aquí 24 h por si quieres recuperarlo.</small>
        ) : (
          <div className="lista">
            {enPapelera.map((e) => {
              const h = Math.max(1, Math.ceil(msRestantes(e) / 3600000))
              return (
                <div key={e.id} className="fila">
                  <span className="fila-texto">
                    <strong>{e.tipo === 'partido' ? `Partido del ${fechaCorta(e.dato.fecha)}` : tituloElemento(e)}</strong>
                    <small>{e.tipo === 'partido' ? 'Historial' : e.tipo === 'abierto' ? 'Partido abierto' : 'Torneo'} · se borra en {h} h</small>
                  </span>
                  <button className="btn sec peq" aria-label={`Restaurar ${tituloElemento(e)}`} onClick={() => { restaurarDePapelera(e.id); toast('Restaurado') }}>Restaurar</button>
                </div>
              )
            })}
          </div>
        )}
      </Tarjeta>

      <Cuenta email={cuenta?.email ?? ''} alta={cuenta ? fechaLarga(cuenta.creada) : ''} creada={cuenta?.creada ?? ''} />

      {modoRemoto ? (
        <Tarjeta titulo="Borrar mi cuenta">
          <small>Se borran para siempre tu cuenta, tu perfil, tus inscripciones, los partidos abiertos que creaste y los torneos que organizas (también para sus inscritos). Los partidos que ya jugaste se conservan para los demás jugadores con tu nombre anonimizado como «Jugador eliminado». No se puede deshacer.</small>
          {confirmar ? (
            <div className="fila-botones">
              <button className="btn peligro" onClick={async () => { const r = await borrarCuenta(); if (!r.ok) toast(r.error) }}>Sí, borrar todo</button>
              <button className="btn sec" onClick={() => setConfirmar(false)}>Cancelar</button>
            </div>
          ) : <button className="btn peligro" onClick={() => setConfirmar(true)}>Borrar mi cuenta</button>}
        </Tarjeta>
      ) : DEMO_PUBLICA ? (
      <Tarjeta titulo="Reiniciar demo">
        <small>Los datos de esta demo viven solo en este navegador y no se envían a ningún sitio. Reiniciar la borra y vuelve a empezar desde cero.</small>
        {confirmar ? (
          <div className="fila-botones">
            <button className="btn peligro" onClick={() => { borrarDatosDemo(); window.location.reload() }}>Sí, reiniciar</button>
            <button className="btn sec" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
        ) : <button className="btn peligro" onClick={() => setConfirmar(true)}>Reiniciar demo</button>}
      </Tarjeta>
      ) : (
      <Tarjeta titulo="Datos de prueba">
        <small>Todos los datos se guardan solo en este dispositivo (localStorage). Restablecer conserva tus cuentas.</small>
        {confirmar ? (
          <div className="fila-botones">
            <button className="btn peligro" onClick={() => { restablecerDatos(); restablecerSocialDemo(); restablecerClubesDemo(); restablecerReservasDemo(); restablecerCoachDemo(); setConfirmar(false); toast('Datos de prueba restablecidos') }}>Sí, restablecer</button>
            <button className="btn sec" onClick={() => setConfirmar(false)}>Cancelar</button>
          </div>
        ) : <button className="btn peligro" onClick={() => setConfirmar(true)}>Restablecer datos de prueba</button>}
      </Tarjeta>
      )}

      <AvisosMovil />

      <AjustesInicio />

      <Tarjeta titulo="Acerca de Palazo">
        <FirmaAutor variante="completa" />
        <div className="fila-sep"><small>Versión</small><small>{__APP_VERSION__}</small></div>
        <div className="fila-sep enlaces-legales"><Link to="/terminos">Términos de uso</Link><Link to="/privacidad">Privacidad</Link><Link to="/quien-hay-detras">Quién hay detrás</Link></div>
      </Tarjeta>
    </>
  )
}

function AjustesInicio() {
  const [aj, setAj] = useState(leerAjustes)
  const [novedades, setNovedades] = useState(mostrarNovedadesActivado)
  const cambiar = (clave: typeof CLAVE_ANIMACION | typeof CLAVE_SONIDO, v: boolean) => {
    guardarAjuste(clave, v)
    setAj(leerAjustes())
  }
  return (
    <Tarjeta titulo="Animación de inicio">
      <Interruptor titulo="Animación de inicio" ayuda="Al abrir la app, una vez por sesión." valor={aj.animacion} onChange={(v) => cambiar(CLAVE_ANIMACION, v)} />
      <Interruptor titulo="Sonido de inicio" ayuda="Si el navegador lo bloquea, suena al tocar la pantalla durante la animación." valor={aj.sonido} onChange={(v) => cambiar(CLAVE_SONIDO, v)} />
      <button className="btn sec peq" onClick={verSplashAhora}>Ver ahora</button>
      <Interruptor titulo="Mostrar novedades al actualizar" ayuda="Una pantalla rápida con lo nuevo, justo después de actualizar." valor={novedades} onChange={(v) => { guardarMostrarNovedades(v); setNovedades(v) }} />
      <button className="btn sec peq" onClick={verNovedadesAhora}>Ver novedades</button>
    </Tarjeta>
  )
}

function Globales() {
  const { players, matches } = useStore()
  const g = estadisticasGlobales(players, matches)
  const nom = (id: string) => players.find((p) => p.id === id)?.nombre ?? '—'
  const yo = useYo()
  const miRango = g.distribucion.find((d) => yo.nivel >= d.min && yo.nivel < d.max + (d.max === 7 ? 0.01 : 0))?.etiqueta
  return (
    <>
      <Tarjeta titulo="Comunidad">
        <div className="grid-est">
          <Estadistica valor={g.totalPartidos} etiqueta="Partidos" />
          <Estadistica valor={g.totalJugadores} etiqueta="Jugadores" />
          <Estadistica valor={formatoNivel(g.nivelMedio)} etiqueta="Nivel medio" />
        </div>
      </Tarjeta>
      <Tarjeta titulo="Distribución de niveles">
        <GraficoBarras datos={g.distribucion.map((d) => ({ etiqueta: d.etiqueta, valor: d.cantidad }))} resaltar={miRango} />
        <small>En verde neón, tu tramo de nivel.</small>
      </Tarjeta>
      <RankingNivel />
      <Tarjeta titulo="Ranking por victorias">
        <div className="lista">{g.topVictorias.map((r, i) => (
          <Link key={r.id} to={`/jugador/${r.id}`} className="fila-sep fila"><span>{i + 1}. {nom(r.id)}</span><small>{r.valor} victorias ({pct(r.valor / r.partidos)})</small></Link>
        ))}</div>
      </Tarjeta>
      <Tarjeta titulo="Récords">
        {g.masActivo && <div className="fila-sep"><small>Jugador más activo</small><strong>{nom(g.masActivo.id)} ({g.masActivo.partidos})</strong></div>}
        {g.mejorPareja && <div className="fila-sep"><small>Pareja con más victorias</small><strong>{g.mejorPareja.ids.map((i) => nom(i).split(' ')[0]).join(' y ')} ({g.mejorPareja.victorias})</strong></div>}
      </Tarjeta>
    </>
  )
}

function HojaRehacerNivel({ onCerrar }: { onCerrar: () => void }) {
  const toast = useToast()
  const [nivel, setNivel] = useState<number | null>(null)
  return (
    <Hoja titulo="Rehacer cuestionario" onCerrar={onCerrar}>
      <CuestionarioNivel onNivel={setNivel}>
        <button className="btn block" onClick={() => { if (nivel !== null) { rehacerNivel(nivel); toast(`Nivel actualizado a ${formatoNivel(nivel)}`); onCerrar() } }}>Guardar nivel</button>
      </CuestionarioNivel>
    </Hoja>
  )
}

type TipoAmbito = Ambito['tipo']

function RankingNivel() {
  const { players, matches } = useStore()
  const yo = useYo()
  const [tipo, setTipo] = useState<TipoAmbito>('global')
  const misClubes = useMemo(() => clubesDeJugador(yo.id, matches), [yo.id, matches])
  const clubes = useMemo(() => clubesConJugadores(players, matches), [players, matches])
  const [club, setClub] = useState<string>('')
  const clubSel = club && clubes.includes(club) ? club : (misClubes[0] ?? clubes[0] ?? '')
  const ciudad = yo.ciudad.trim() || ciudadesConJugadores(players)[0] || ''
  const ambito: Ambito = tipo === 'global' ? { tipo: 'global' } : tipo === 'ciudad' ? { tipo: 'ciudad', ciudad } : { tipo: 'club', club: clubSel }
  const r = useMemo(() => rankingPor(players, matches, ambito), [players, matches, tipo, ciudad, clubSel])
  const mi = miPosicion(r, yo.id)
  const top = r.clasificados.slice(0, 10)
  const yoFuera = mi && mi.posicion > 10 ? r.clasificados[mi.posicion - 1] : null
  const yoSin = r.sinClasificar.some((p) => p.id === yo.id)
  const fila = (e: { player: typeof yo; posicion: number }) => (
    <Link key={e.player.id} to={`/jugador/${e.player.id}`} className={`fila-rank${e.player.id === yo.id ? ' yo' : ''}`} aria-current={e.player.id === yo.id ? 'true' : undefined}>
      <span className="pos">{e.posicion}</span>
      <span className="nom">{e.player.id === yo.id ? `${e.player.nombre} (tú)` : e.player.nombre}</span>
      <small>{e.player.fiabilidad} %</small>
      <NivelBadge nivel={e.player.nivel} />
    </Link>
  )
  return (
    <Tarjeta titulo="Ranking por nivel">
      <div className="filtros" role="group" aria-label="Ámbito del ranking">
        {([['global', 'Global'], ['ciudad', 'Mi ciudad'], ['club', 'Club']] as const).map(([id, et]) => (
          <button key={id} className={`chip${tipo === id ? ' activa' : ''}`} aria-pressed={tipo === id} onClick={() => setTipo(id)}>{et}</button>
        ))}
      </div>
      {tipo === 'club' && (
        clubes.length === 0 ? <small>Aún no hay clubes con jugadores (hacen falta {2} partidos en un club).</small> : (
          <label className="campo"><span>Club</span>
            <select value={clubSel} onChange={(e) => setClub(e.target.value)}>{clubes.map((c) => <option key={c}>{c}</option>)}</select></label>
        )
      )}
      {tipo === 'ciudad' && <small>Jugadores de {ciudad || 'tu ciudad'}.</small>}
      {mi ? (
        <p className="resumen-pos" aria-live="polite">
          Eres el <strong>nº {mi.posicion}</strong> de {mi.total}.{' '}
          {mi.puntosParaSubir === null ? '¡Vas el primero!' : `Te faltan ${mi.puntosParaSubir.toFixed(2).replace('.', ',')} puntos de nivel para subir un puesto.`}
        </p>
      ) : yoSin ? (
        <p className="aviso" role="note">Aún no estás clasificado: necesitas una fiabilidad del {FIABILIDAD_MIN_RANKING} % (ahora {yo.fiabilidad} %). Juega partidos competitivos.</p>
      ) : tipo === 'club' ? <small>No perteneces a este club (hacen falta 2 partidos jugados allí).</small> : null}
      {top.length === 0 && <small>Nadie clasificado en este ámbito todavía.</small>}
      <div className="lista">
        {top.map(fila)}
        {yoFuera && <><small className="suave">…</small>{fila(yoFuera)}</>}
      </div>
      {r.sinClasificar.length > 0 && (
        <details className="sin-clasificar">
          <summary>Sin clasificar ({r.sinClasificar.length})</summary>
          <small>Necesitan una fiabilidad del {FIABILIDAD_MIN_RANKING} % para entrar al ranking.</small>
          <div className="lista">
            {r.sinClasificar.map((p) => (
              <Link key={p.id} to={`/jugador/${p.id}`} className="fila-rank"><span className="nom">{p.id === yo.id ? `${p.nombre} (tú)` : p.nombre}</span><small>{p.fiabilidad} %</small><NivelBadge nivel={p.nivel} /></Link>
            ))}
          </div>
        </details>
      )}
    </Tarjeta>
  )
}
