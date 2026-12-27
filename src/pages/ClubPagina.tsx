import '../clubes.css'
import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Cabecera, EstadoVacio } from '../components/Comunes'
import { Icono } from '../components/Icono'
import { Mapa } from '../components/Mapa'
import { NivelBadge } from '../components/NivelBadge'
import { InicialClub } from '../components/SelectorClub'
import { useToast } from '../components/Toast'
import { TituloSeccion } from '../components/TituloSeccion'
import { apuntarse } from '../data/acciones'
import { CoachesDelClub } from '../components/TarjetaCoach'
import { infoReservas, useCarga } from '../data/reservas'
import { AVISO_PAGO } from '../lib/reservas'
import { alternarSeguir, fijarPatrocinadoresClub, rankingLocal, useClubes, useRankingClub } from '../data/clubes'
import { useStore } from '../data/store'
import { useSocial } from '../data/socialEstado'
import { usePlan, usePlayerMap, useYo } from '../hooks'
import { PruebaClub } from '../components/PruebaClub'
import { tuPlanClub } from '../lib/pruebaClub'
import { ApartadoPatrocinadores, EditorPatrocinadores } from '../components/EditorPatrocinadores'
import { puedePatrocinadores } from '../lib/patrocinadores'
import {
  abiertosDelClub, clubIdDe, esGestorClub, type Club, dominioWeb, enlaceTelefono, enlacesComoLlegar, enlaceWeb, nombreServicio, NOMBRE_TIPO_CLUB, partidosEsteMes, puedeEditarClub,
} from '../lib/clubes'
import { fechaCorta, hora } from '../lib/formato'
import { formatoNivel } from '../lib/nivel'
import { idsPenasDe, visibleParaMi } from '../lib/penas'
import { NOMBRE_FORMATO } from '../lib/formatosSociales'
import { esReal } from '../data/types'

/** Página de un club: ficha, cómo llegar, partidos abiertos y torneos allí, ranking y jugadores habituales. */
export function ClubPagina() {
  const { id = '' } = useParams()
  const { clubes, seguidos, disponible } = useClubes()
  const { abiertos, torneos, matches } = useStore()
  const yo = useYo()
  const players = usePlayerMap()
  const social = useSocial()
  const nav = useNavigate()
  const toast = useToast()
  const club = clubes.find((c) => c.id === id)
  const misPenas = idsPenasDe(social.penas, yo.id)
  const local = useMemo(() => (club ? rankingLocal(club.id) : []), [club, matches, clubes])
  const resumen = useRankingClub(id, local)
  const reservas = useCarga(() => infoReservas(id), `${id}|${yo.id}|${club?.clubPlan ?? ''}`)
  if (disponible === false) return <Navigate to="/" replace />
  if (disponible === null) return <><Cabecera titulo="Club" atras="/clubes" /><div className="pagina"><p className="aviso" role="status">Cargando…</p></div></>
  if (!club) return <><Cabecera titulo="Club" atras="/clubes" /><div className="pagina"><EstadoVacio titulo="Este club ya no existe" accion={<Link className="btn" to="/clubes">Ver clubes</Link>} /></div></>

  const sigue = seguidos.includes(club.id)
  const proximos = abiertosDelClub(abiertos, club.id, clubes, Date.now(), (o) => visibleParaMi(o, misPenas))
  const susTorneos = torneos.filter((t) => clubIdDe(t, clubes) === club.id && t.estado !== 'finalizado')
  const ruta = enlacesComoLlegar(club)
  const tel = enlaceTelefono(club.telefono)
  const web = enlaceWeb(club.web)
  const mes = resumen.partidosMes ?? partidosEsteMes(matches, club.id, clubes)
  const ranking = resumen.ranking.filter((f) => esReal({ id: f.jugador }))
  const habituales = ranking.slice(0, 6)

  return (
    <>
      <Cabecera titulo={club.nombre} atras="/clubes" />
      <div className="pagina club-pagina">
        <section className="tarjeta" aria-label="Ficha del club">
          <div className="club-cab">
            <InicialClub club={club} size={56} />
            <div className="fila-texto">
              <strong style={{ fontSize: 18 }}>{club.nombre}</strong>
              <small>{club.municipio}</small>
              <span className="filtros" style={{ gap: 6 }}>
                {club.verificado ? <span className="etiqueta">Verificado</span> : <span className="etiqueta amarilla">Añadido por la comunidad</span>}
              </span>
            </div>
          </div>
          <small><Icono n="pin" size={14} /> {club.direccion}</small>
          <div className="grid-est">
            <div className="estadistica"><strong>{club.pistas}</strong><small>{club.pistas === 1 ? 'Pista' : 'Pistas'}</small></div>
            <div className="estadistica"><strong>{NOMBRE_TIPO_CLUB[club.tipo]}</strong><small>Tipo</small></div>
            <div className="estadistica"><strong>{club.superficie ?? '—'}</strong><small>Superficie</small></div>
          </div>
          {club.servicios.length > 0 && (
            <div className="filtros" style={{ gap: 6 }} aria-label="Servicios">
              {club.servicios.map((s) => <span key={s} className="etiqueta">{nombreServicio(s)}</span>)}
            </div>
          )}
          {reservas.datos?.activo && (
            <>
              <Link className="btn block grande" to={`/clubes/${club.id}/reservar`} data-tour="club-reservar">Reservar pista</Link>
              <small className="suave">{AVISO_PAGO}</small>
            </>
          )}
          <div className="fila-botones">
            <button className={`btn${sigue ? ' sec' : ''}`} aria-pressed={sigue} onClick={async () => { const r = await alternarSeguir(club.id); toast(r.ok ? (r.valor ? 'Sigues este club: te avisaremos de partidos y torneos nuevos' : 'Has dejado de seguir el club') : r.error) }}>
              <Icono n="estrella" size={18} /> {sigue ? 'Siguiendo' : 'Seguir club'}
            </button>
            {puedeEditarClub(club, yo.id) && <Link className="btn sec" to={`/clubes/${club.id}/editar`}>Editar</Link>}
          </div>
          <div className="fila-botones" aria-label="Cómo llegar">
            <a className="btn sec peq" href={ruta.google} target="_blank" rel="noopener noreferrer"><Icono n="navegar" size={16} /> Cómo llegar · Google Maps</a>
            <a className="btn sec peq" href={ruta.apple} target="_blank" rel="noopener noreferrer">Apple Maps</a>
            {tel && <a className="btn sec peq" href={tel}><Icono n="llamar" size={16} /> Llamar</a>}
            {web && <a className="btn sec peq" href={web} target="_blank" rel="noopener noreferrer"><Icono n="web" size={16} /> Web · {dominioWeb(web)}</a>}
          </div>
          <Mapa etiqueta={`Mapa de ${club.nombre}`} centro={club} zoom={15} marcadores={[{ id: club.id, lat: club.lat, lng: club.lng, titulo: club.nombre }]} interactivo={false} alto={180} />
        </section>

        {esGestorClub(club, yo.id) && (
          <section className="tarjeta" aria-label="Reservas del club" data-tour="club-reservas">
            <TituloSeccion className="peq">Reservas</TituloSeccion>
            <small>Cuadrante del día, cobros y configuración de tus pistas, horarios, tarifas y formas de pago.</small>
            <Link className="btn" to={`/clubes/${club.id}/reservas`} data-tour="club-reservas-boton">Gestionar reservas</Link>
          </section>
        )}
        <CoachesDelClub club={club} gestor={esGestorClub(club, yo.id)} />
        {esGestorClub(club, yo.id) && <PlanDelClub club={club} />}
        {esGestorClub(club, yo.id) && <PatrocinadoresClub club={club} />}

        <section className="tarjeta" aria-label="Partidos abiertos en el club">
          <TituloSeccion className="peq">Próximos partidos abiertos</TituloSeccion>
          {proximos.length === 0 && <small>No hay partidos abiertos en este club ahora mismo.</small>}
          <div className="lista">
            {proximos.map((o) => {
              const creador = players.get(o.creador)
              const libres = 4 - o.jugadores.length
              const dentro = o.jugadores.includes(yo.id)
              const compatible = yo.nivel >= o.nivelMin && yo.nivel <= o.nivelMax
              return (
                <div key={o.id} className="fila club-abierto">
                  {creador && <Avatar avatar={creador.avatar} size={36} />}
                  <span className="fila-texto"><strong>{fechaCorta(o.fecha)} · {hora(o.fecha)}</strong><small>Nivel {formatoNivel(o.nivelMin)}–{formatoNivel(o.nivelMax)} · {libres === 0 ? 'Completo' : `${libres} ${libres === 1 ? 'plaza' : 'plazas'}`}</small></span>
                  {dentro ? <span className="etiqueta">Apuntado</span>
                    : compatible && libres > 0 ? <button className="btn peq" onClick={() => { apuntarse(o.id); toast('¡Apuntado!') }} aria-label={`Apuntarme al partido del ${fechaCorta(o.fecha)} ${hora(o.fecha)}`}>Apuntarme</button>
                    : <Link className="btn sec peq" to="/jugar" state={{ tab: 'abiertos' }}>Ver</Link>}
                </div>
              )
            })}
          </div>
          <div className="fila-botones">
            <button className="btn" onClick={() => nav('/jugar', { state: { tab: 'abiertos', crearEn: club.id } })}>Crear partido aquí</button>
            <button className="btn sec" onClick={() => nav('/torneos', { state: { crearEn: club.id } })}>Crear torneo aquí</button>
          </div>
        </section>

        {susTorneos.length > 0 && (
          <section className="tarjeta" aria-label="Torneos en el club">
            <TituloSeccion className="peq">Torneos aquí</TituloSeccion>
            <div className="lista">
              {susTorneos.map((t) => (
                <Link key={t.id} to={`/torneos/${t.id}`} className="fila" style={{ color: 'inherit' }}>
                  <span className="fila-texto"><strong>{t.nombre}</strong><small>{fechaCorta(t.fecha)} · {NOMBRE_FORMATO[t.formato]} · {t.estado === 'en_curso' ? 'En curso' : 'Inscripción abierta'}</small></span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="tarjeta" aria-label="Ranking del club">
          <TituloSeccion className="peq">Ranking del club · últimos 90 días</TituloSeccion>
          <small>Partidos confirmados jugados aquí · {mes} {mes === 1 ? 'partido' : 'partidos'} este mes</small>
          {ranking.length === 0 && <small>Aún no hay partidos confirmados en este club.</small>}
          <ol className="lista ranking-club">
            {ranking.slice(0, 10).map((f, i) => {
              const p = players.get(f.jugador)
              if (!p) return null
              return (
                <li key={f.jugador} className="fila">
                  <span className="pos">{i + 1}</span>
                  <Link to={`/jugador/${p.id}`} className="fila-main" style={{ color: 'inherit' }}>
                    <Avatar avatar={p.avatar} size={34} />
                    <span className="fila-texto"><strong>{p.nombre}</strong><small>{f.partidos} {f.partidos === 1 ? 'partido' : 'partidos'} · {f.victorias} {f.victorias === 1 ? 'victoria' : 'victorias'}</small></span>
                  </Link>
                  <NivelBadge nivel={p.nivel} />
                </li>
              )
            })}
          </ol>
        </section>

        {habituales.length > 0 && (
          <section className="tarjeta" aria-label="Jugadores habituales">
            <TituloSeccion className="peq">Jugadores habituales</TituloSeccion>
            <div className="habituales">
              {habituales.map((f) => {
                const p = players.get(f.jugador)
                return p ? <Link key={p.id} to={`/jugador/${p.id}`} className="habitual" style={{ color: 'inherit' }}><Avatar avatar={p.avatar} size={40} /><small>{p.nombre.split(' ')[0]}</small></Link> : null
              })}
            </div>
          </section>
        )}
      </div>
    </>
  )
}

/** Patrocinadores del club (solo su gestor): salen en el directo de sus torneos y partidos, salvo que el torneo ponga los suyos. */
function PatrocinadoresClub({ club }: { club: Club }) {
  const { plan } = usePlan()
  const toast = useToast()
  const permitido = puedePatrocinadores(plan, club)
  const guardar = async (l: NonNullable<Club['patrocinadores']>) => {
    const r = await fijarPatrocinadoresClub(club.id, l)
    toast(r.ok ? 'Patrocinadores guardados' : r.error)
  }
  return (
    <section className="tarjeta" aria-label="Patrocinadores del club" data-tour="club-patrocinadores">
      <TituloSeccion className="peq">Patrocinadores</TituloSeccion>
      <ApartadoPatrocinadores permitido={permitido} ayuda="Hasta 8 logos. Salen como «Patrocinado por» en el directo de los torneos de este club (cada torneo puede poner los suyos).">
        <EditorPatrocinadores lista={club.patrocinadores ?? []} onChange={(l) => void guardar(l)} />
      </ApartadoPatrocinadores>
    </section>
  )
}

/** Plan del club (solo su gestor): «Club Pro de prueba desde … hasta … · quedan N días», aviso cuando quedan 3 días o menos y «Contratar». */
function PlanDelClub({ club }: { club: Club }) {
  const t = tuPlanClub(club)
  const [contratar, setContratar] = useState(false)
  return (
    <section className="tarjeta" aria-label="Plan del club" data-tour="club-plan" data-estado={t.estado}>
      <TituloSeccion className="peq">Plan del club</TituloSeccion>
      <strong data-testid="plan-club-texto">{t.texto}</strong>
      {t.aviso && <p className="aviso" role="status">{t.aviso}</p>}
      <div className="fila-botones">
        {t.contratar && <button className="btn" onClick={() => setContratar(true)}>Contratar</button>}
        {(t.estado === 'sin_plan' || t.estado === 'caducado') && <Link className={t.estado === 'sin_plan' ? 'btn' : 'btn sec'} to="/planes">{t.estado === 'sin_plan' ? 'Ver planes y probar' : 'Ver planes'}</Link>}
      </div>
      {contratar && <PruebaClub plan={t.plan ?? 'club'} periodo="mensual" modo="contratar" clubInicial={club.id} onCerrar={() => setContratar(false)} />}
    </section>
  )
}
