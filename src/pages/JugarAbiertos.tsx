import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Escudo, SelectorAmigos } from '../components/Social'
import { invitarAPartido } from '../data/social'
import { useSocial } from '../data/socialEstado'
import { invitables } from '../lib/amistad'
import { esMiembro, idsPenasDe, penasDe, visibleParaMi } from '../lib/penas'
import { Avatar } from '../components/Avatar'
import { Hoja, HojaConfirmar, Vacio } from '../components/Comunes'
import { EtiquetaTipo, SelectorTipo } from '../components/SelectorTipo'
import { NivelBadge } from '../components/NivelBadge'
import { BotonChat, PuntoChat } from '../components/BotonChat'
import { useMapaNoLeidos } from '../data/chat'
import { useToast } from '../components/Toast'
import { apuntarse, cancelarSolicitud, crearAbierto, desapuntarse, resolverSolicitud, solicitarPlaza } from '../data/acciones'
import type { TipoPartido } from '../data/types'
import { useClubes } from '../data/clubes'
import { NombreClub } from '../components/NombreClub'
import { resolverValorClub, SelectorClub, SIN_CLUB, valorClubValido, type ValorClub } from '../components/SelectorClub'
import { clubIdDe } from '../lib/clubes'
import { useStore } from '../data/store'
import { useEliminar, useUbicacion, usePlayerMap, useYo } from '../hooks'
import { haversineKm } from '../lib/distancia'
import { aInputFecha, desdeInputs, euros, fechaCorta, hora, km } from '../lib/formato'
import { DURACIONES, FILTROS_INICIALES, filtrarAbiertos, precioPorPersona, tipoDe, type FiltroFecha, type FiltrosAbiertos } from '../lib/abiertos'
import { formatoNivel } from '../lib/nivel'

const KMS = [5, 10, 25, 50]
const FECHAS: { id: FiltroFecha; et: string }[] = [{ id: 'todas', et: 'Cualquier fecha' }, { id: 'hoy', et: 'Hoy' }, { id: 'manana', et: 'Mañana' }, { id: 'semana', et: 'Esta semana' }]

export function JugarAbiertos() {
  const { abiertos } = useStore()
  const yo = useYo()
  const players = usePlayerMap()
  const toast = useToast()
  const { ubicacion } = useUbicacion()
  const loc = useLocation()
  const social = useSocial()
  const penaInicial = (loc.state as { pena?: string } | null)?.pena
  const crearEn = (loc.state as { crearEn?: string } | null)?.crearEn
  const { clubes, seguidos, disponible: clubesOk } = useClubes()
  const misPenas = idsPenasDe(social.penas, yo.id)
  const [crear, setCrear] = useState(!!penaInicial || !!crearEn)
  const [aEliminar, setAEliminar] = useState<string | null>(null)
  const [detalle, setDetalle] = useState<string | null>(null)
  const [f, setF] = useState<FiltrosAbiertos>(FILTROS_INICIALES)
  const eliminar = useEliminar()
  const sinLeer = useMapaNoLeidos()
  const lista = filtrarAbiertos(abiertos.filter((o) => visibleParaMi(o, misPenas)), f, yo.nivel, ubicacion, Date.now(), (o) => { const c = clubIdDe(o, clubes); return !!c && seguidos.includes(c) }).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const hayFiltros = f.tipo !== 'todos' || f.compatibles || f.maxKm !== null || f.fecha !== 'todas' || f.misClubes

  return (
    <>
      <button className="btn" onClick={() => setCrear(true)} data-tour="jugar-crear-abierto">+ Crear partido abierto</button>
      <div className="tarjeta filtros-abiertos" data-tour="jugar-abiertos-filtros">
        <div className="filtros" role="group" aria-label="Tipo de partido">
          {([['todos', 'Todos'], ['competitivo', 'Competitivos'], ['amistoso', 'Amistosos']] as const).map(([id, et]) => (
            <button key={id} className={`chip${f.tipo === id ? ' activa' : ''}`} aria-pressed={f.tipo === id} onClick={() => setF({ ...f, tipo: id })}>{et}</button>
          ))}
        </div>
        <div className="filtros" role="group" aria-label="Fecha">
          {FECHAS.map((x) => (
            <button key={x.id} className={`chip${f.fecha === x.id ? ' activa' : ''}`} aria-pressed={f.fecha === x.id} onClick={() => setF({ ...f, fecha: x.id })}>{x.et}</button>
          ))}
        </div>
        <div className="filtros" role="group" aria-label="Distancia">
          <button className={`chip${f.maxKm === null ? ' activa' : ''}`} aria-pressed={f.maxKm === null} onClick={() => setF({ ...f, maxKm: null })}>Cualquier distancia</button>
          {KMS.map((k) => (
            <button key={k} className={`chip${f.maxKm === k ? ' activa' : ''}`} aria-pressed={f.maxKm === k} onClick={() => setF({ ...f, maxKm: k })}>{k} km</button>
          ))}
        </div>
        <div className="filtros">
          <button className={`chip${f.compatibles ? ' activa' : ''}`} aria-pressed={f.compatibles} onClick={() => setF({ ...f, compatibles: !f.compatibles })}>Compatibles con mi nivel ({formatoNivel(yo.nivel)})</button>
          {clubesOk && <button className={`chip${f.misClubes ? ' activa' : ''}`} aria-pressed={f.misClubes} onClick={() => setF({ ...f, misClubes: !f.misClubes })}>En mis clubes</button>}
          {hayFiltros && <button className="chip" onClick={() => setF(FILTROS_INICIALES)}>Quitar filtros</button>}
        </div>
      </div>
      {lista.length === 0 && <Vacio>{abiertos.length === 0 ? 'No hay partidos abiertos. ¡Crea el primero!' : 'Ningún partido con esos filtros.'}</Vacio>}
      {lista.map((o, idx) => {
        const dentro = o.jugadores.includes(yo.id)
        const libres = 4 - o.jugadores.length
        const compatible = yo.nivel >= o.nivelMin && yo.nivel <= o.nivelMax
        const pendiente = (o.solicitudes ?? []).includes(yo.id)
        const nSol = o.creador === yo.id ? (o.solicitudes ?? []).length : 0
        return (
          <article key={o.id} className="tarjeta" aria-label={`Partido en ${o.club}`} data-tour={idx === 0 ? 'jugar-abierto-1' : undefined}>
            <div className="fila-sep">
              <strong>{fechaCorta(o.fecha)} · {hora(o.fecha)} <PuntoChat n={sinLeer[`p:${o.id}`] ?? 0} /></strong>
              <span className={`etiqueta${libres === 0 ? ' amarilla' : ''}`}>{libres === 0 ? 'Completo' : `${libres} ${libres === 1 ? 'plaza libre' : 'plazas libres'}`}</span>
            </div>
            <small><NombreClub o={o} /> · {km(haversineKm(ubicacion, o))} · Nivel {formatoNivel(o.nivelMin)}–{formatoNivel(o.nivelMax)}</small>
            <div className="filtros" style={{ gap: 6 }}>
              <EtiquetaTipo tipo={tipoDe(o)} />
              {o.penaId && <span className="etiqueta">Solo peña{social.penas.find((x) => x.id === o.penaId) ? ` · ${social.penas.find((x) => x.id === o.penaId)?.nombre}` : ''}</span>}
              {o.duracionMin && <span className="etiqueta">{o.duracionMin} min</span>}
              {o.precio ? <span className="etiqueta">{euros(precioPorPersona(o.precio))} por persona</span> : null}
              {nSol > 0 && <span className="etiqueta amarilla">{nSol} {nSol === 1 ? 'solicitud' : 'solicitudes'}</span>}
            </div>
            <div className="fila-sep" style={{ flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 4 }}>
                {Array.from({ length: 4 }, (_, i) => {
                  const p = players.get(o.jugadores[i])
                  return p ? <Avatar key={i} avatar={p.avatar} size={36} /> : (
                    <span key={i} className="avatar" style={{ width: 36, height: 36, background: 'var(--superficie-2)', color: 'var(--suave)', textShadow: 'none' }} aria-label="Plaza libre">+</span>
                  )
                })}
              </div>
              {dentro ? (
                <button className="btn sec peq" onClick={() => { desapuntarse(o.id); toast('Te has desapuntado') }}>Desapuntarme</button>
              ) : compatible ? (
                <button className="btn peq" disabled={libres === 0} onClick={() => { apuntarse(o.id); toast('¡Apuntado!') }}>Apuntarme</button>
              ) : pendiente ? (
                <button className="btn sec peq" onClick={() => { cancelarSolicitud(o.id); toast('Solicitud cancelada') }}>Cancelar solicitud</button>
              ) : (
                <button className="btn peq" disabled={libres === 0} onClick={() => { solicitarPlaza(o.id); toast('Solicitud enviada: queda pendiente del creador') }}>Solicitar plaza</button>
              )}
            </div>
            {!compatible && !dentro && <small>{pendiente ? 'Solicitud pendiente de respuesta del creador.' : `Tu nivel (${formatoNivel(yo.nivel)}) está fuera del rango: puedes solicitar plaza.`}</small>}
            <div className="fila-botones">
              <button className="btn sec peq" onClick={() => setDetalle(o.id)} aria-label={`Ver detalle del partido en ${o.club}`}>Ver detalle{nSol > 0 ? ` (${nSol})` : ''}</button>
              {o.creador === yo.id && <button className="btn peligro peq" onClick={() => setAEliminar(o.id)}>Eliminar partido</button>}
            </div>
          </article>
        )
      })}
      {crear && <FormularioAbierto penaInicial={penaInicial} clubInicial={crearEn} onCerrar={() => setCrear(false)} />}
      {detalle && <HojaDetalleAbierto id={detalle} onCerrar={() => setDetalle(null)} />}
      {aEliminar && (
        <HojaConfirmar
          titulo="Eliminar partido abierto"
          texto="Dejará de verse para los demás jugadores. Irá a la papelera 24 h y podrás restaurarlo desde tu perfil."
          onConfirmar={() => { eliminar('abierto', aEliminar, 'Partido abierto'); setAEliminar(null) }}
          onCerrar={() => setAEliminar(null)}
        />
      )}
    </>
  )
}

/** Detalle del partido abierto; el creador ve y resuelve las solicitudes de plaza. */
function HojaDetalleAbierto({ id, onCerrar }: { id: string; onCerrar: () => void }) {
  const { abiertos } = useStore()
  const yo = useYo()
  const players = usePlayerMap()
  const toast = useToast()
  const { ubicacion } = useUbicacion()
  const social = useSocial()
  const [invitar, setInvitar] = useState(false)
  const o = abiertos.find((x) => x.id === id)
  if (!o) return null
  const pena = o.penaId ? social.penas.find((x) => x.id === o.penaId) : undefined
  const pendientes = social.invitacionesPartido.filter((i) => i.partidoId === o.id).map((i) => i.para)
  // Un partido «solo peña» solo admite invitar a miembros de esa peña.
  const candidatos = invitables(social.amigos, o.jugadores, pendientes).filter((a) => !o.penaId || (pena ? esMiembro(pena, a) : false))
  const esCreador = o.creador === yo.id
  const solicitudes = o.solicitudes ?? []
  const libres = 4 - o.jugadores.length
  return (
    <Hoja titulo="Detalle del partido" onCerrar={onCerrar}>
      <div className="fila-sep"><strong>{fechaCorta(o.fecha)} · {hora(o.fecha)}</strong><EtiquetaTipo tipo={tipoDe(o)} /></div>
      {pena && <div className="fila-main"><Escudo pena={pena} size={28} /><small>Partido solo para la peña {pena.nombre}</small></div>}
      <small><NombreClub o={o} /> · {km(haversineKm(ubicacion, o))} · Nivel {formatoNivel(o.nivelMin)}–{formatoNivel(o.nivelMax)}</small>
      <div className="grid-est">
        <div className="estadistica"><strong>{o.duracionMin ?? 90} min</strong><small>Duración</small></div>
        <div className="estadistica"><strong>{o.precio ? euros(o.precio) : '—'}</strong><small>Pista</small></div>
        <div className="estadistica"><strong>{o.precio ? euros(precioPorPersona(o.precio)) : '—'}</strong><small>Por persona</small></div>
      </div>
      <TituloJug n={o.jugadores.length} />
      <div className="lista">
        {o.jugadores.map((jid) => {
          const p = players.get(jid)
          return p ? (
            <div key={jid} className="fila">
              <Avatar avatar={p.avatar} size={36} />
              <span className="fila-texto"><strong>{p.nombre}{jid === o.creador ? ' · creador' : ''}</strong><small>{p.ciudad} · {p.posicion}</small></span>
              <NivelBadge nivel={p.nivel} />
            </div>
          ) : null
        })}
        {libres > 0 && <small>{libres} {libres === 1 ? 'plaza libre' : 'plazas libres'}</small>}
      </div>
      <BotonChat sala={{ tipo: 'p', id: o.id }} />
      {social.disponible && o.jugadores.includes(yo.id) && libres > 0 && <button className="btn sec" onClick={() => setInvitar(true)}>Invitar amigos</button>}
      {invitar && (
        <SelectorAmigos
          titulo="Invitar amigos al partido" candidatos={candidatos} confirmar="Enviar invitación"
          vacio={o.penaId ? 'No hay amigos de la peña a quienes invitar.' : 'No tienes amigos disponibles a quienes invitar. Añade amigos desde Amigos.'}
          onCerrar={() => setInvitar(false)}
          onConfirmar={async (ids) => {
            const r = await invitarAPartido(o.id, ids)
            toast(r.ok ? (ids.length === 1 ? 'Invitación enviada' : `${ids.length} invitaciones enviadas`) : r.error)
            if (r.ok) setInvitar(false)
          }}
        />
      )}
      {esCreador ? (
        <>
          <strong>Solicitudes de plaza ({solicitudes.length})</strong>
          {solicitudes.length === 0 && <small>No hay solicitudes pendientes.</small>}
          <div className="lista">
            {solicitudes.map((sid) => {
              const p = players.get(sid)
              if (!p) return null
              return (
                <div key={sid} className="solicitud" data-solicitud={sid}>
                  <Avatar avatar={p.avatar} size={36} />
                  <span className="fila-texto"><strong>{p.nombre}</strong><small>Nivel {formatoNivel(p.nivel)}</small></span>
                  <div className="fila-botones" style={{ flexWrap: 'nowrap' }}>
                    <button className="btn peq" disabled={libres === 0} aria-label={`Aceptar a ${p.nombre}`} onClick={() => { resolverSolicitud(o.id, sid, true); toast(`${p.nombre.split(' ')[0]} se ha unido al partido`) }}>Aceptar</button>
                    <button className="btn sec peq" aria-label={`Rechazar a ${p.nombre}`} onClick={() => { resolverSolicitud(o.id, sid, false); toast('Solicitud rechazada') }}>Rechazar</button>
                  </div>
                </div>
              )
            })}
          </div>
          {solicitudes.length > 0 && libres === 0 && <small>El partido está completo: no puedes aceptar más solicitudes.</small>}
        </>
      ) : (
        solicitudes.includes(yo.id) && <p className="aviso" role="note">Tu solicitud está pendiente de respuesta del creador.</p>
      )}
    </Hoja>
  )
}

const TituloJug = ({ n }: { n: number }) => <strong>Jugadores ({n}/4)</strong>

function FormularioAbierto({ onCerrar, penaInicial, clubInicial }: { onCerrar: () => void; penaInicial?: string; clubInicial?: string }) {
  const { clubes, seguidos } = useClubes()
  const { ubicacion } = useUbicacion()
  const yo = useYo()
  const social = useSocial()
  const mias = penasDe(social.penas, yo.id)
  const [penaId, setPenaId] = useState(penaInicial && mias.some((p) => p.id === penaInicial) ? penaInicial : '')
  const toast = useToast()
  const manana = new Date(Date.now() + 86400000)
  const [fecha, setFecha] = useState(aInputFecha(manana))
  const [h, setH] = useState('19:00')
  const [club, setClub] = useState<ValorClub>(() => {
    const id = clubInicial && clubes.some((c) => c.id === clubInicial) ? clubInicial : seguidos[0]
    const c = clubes.find((x) => x.id === id)
    return c ? { clubId: c.id, texto: c.nombre } : SIN_CLUB
  })
  const [min, setMin] = useState(Math.max(1, Math.round((yo.nivel - 0.8) * 10) / 10))
  const [max, setMax] = useState(Math.min(7, Math.round((yo.nivel + 0.8) * 10) / 10))
  const [tipo, setTipo] = useState<TipoPartido>('competitivo')
  const [duracion, setDuracion] = useState<number>(90)
  const [precio, setPrecio] = useState('')
  const total = Number(precio.replace(',', '.'))
  const precioValido = precio === '' || (Number.isFinite(total) && total >= 0)
  const valido = fecha && h && min <= max && precioValido && valorClubValido(club, clubes)
  const guardar = () => {
    const c = resolverValorClub(club, clubes)
    crearAbierto({ fecha: desdeInputs(fecha, h), club: c.club, ...(c.clubId ? { clubId: c.clubId } : {}), lat: c.lat ?? ubicacion.lat, lng: c.lng ?? ubicacion.lng, nivelMin: min, nivelMax: max, tipo, duracionMin: duracion, ...(total > 0 ? { precio: total } : {}), ...(penaId ? { penaId } : {}) })
    toast('Partido abierto creado')
    onCerrar()
  }
  return (
    <Hoja titulo="Nuevo partido abierto" onCerrar={onCerrar}>
      <div className="dos">
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <label className="campo"><span>Hora</span><input type="time" value={h} onChange={(e) => setH(e.target.value)} /></label>
      </div>
      <SelectorClub valor={club} onChange={setClub} ubicacion={ubicacion} />
      <div className="dos" data-tour="abierto-nivel">
        <label className="campo"><span>Nivel mínimo</span><input type="number" min={1} max={7} step={0.1} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
        <label className="campo"><span>Nivel máximo</span><input type="number" min={1} max={7} step={0.1} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
      </div>
      <SelectorTipo valor={tipo} onChange={setTipo} />
      {mias.length > 0 && (
        <label className="campo"><span>¿Quién puede verlo?</span>
          <select value={penaId} onChange={(e) => setPenaId(e.target.value)}>
            <option value="">Todos los jugadores</option>
            {mias.map((p) => <option key={p.id} value={p.id}>Solo la peña {p.nombre}</option>)}
          </select>
        </label>
      )}
      <div className="campo">
        <span>Duración</span>
        <div className="filtros" role="radiogroup" aria-label="Duración">
          {DURACIONES.map((d) => <button key={d} type="button" role="radio" aria-checked={duracion === d} className={`chip${duracion === d ? ' activa' : ''}`} onClick={() => setDuracion(d)}>{d} min</button>)}
        </div>
      </div>
      <label className="campo"><span>Precio total de la pista (opcional, €)</span>
        <input inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="Ej.: 36" aria-describedby="precio-pp" />
        <small id="precio-pp" aria-live="polite">{total > 0 ? `${euros(precioPorPersona(total))} por persona` : 'Se divide entre 4 jugadores.'}</small>
      </label>
      {min > max && <small role="alert" style={{ color: 'var(--peligro)' }}>El mínimo no puede superar al máximo.</small>}
      <button className="btn" disabled={!valido} onClick={guardar} data-tour="abierto-publicar">Publicar partido</button>
    </Hoja>
  )
}
