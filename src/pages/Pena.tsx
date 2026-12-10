import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { BotonChat } from '../components/BotonChat'
import { Cabecera, EstadoVacio, Hoja, HojaConfirmar } from '../components/Comunes'
import { EnlaceCompartible } from '../components/EnlacesPartido'
import { NivelBadge } from '../components/NivelBadge'
import { Escudo, SelectorAmigos } from '../components/Social'
import { Tabs } from '../components/Tabs'
import { BotonRetar } from '../components/Retos'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { cederAdminPena, crearCodigoPena, expulsarDePena, infoCodigoPena, invitarAPena, salirPena, unirsePorCodigo, type InfoCodigoPena } from '../data/social'
import { useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { enlacePena } from '../lib/enlacesSociales'
import { fechaCorta, hora, nombreAbreviado, nombrePareja, textoSets } from '../lib/formato'
import { esAdminPena, esMiembro, historialPena, ordenarMiembros, rankingPena, textoDifNivel } from '../lib/penas'
import { urlBase } from '../lib/supabase'

type Ventana = '90' | 'total'

export function PenaPagina() {
  const { id } = useParams()
  const social = useSocial()
  const yo = useYo()
  const pena = social.penas.find((p) => p.id === id)
  if (social.disponible === false) return <Navigate to="/perfil" replace />
  if (!pena || !esMiembro(pena, yo.id)) return <><Cabecera titulo="Peña" atras="/penas" /><p className="vacio">{social.cargado || !social.disponible ? 'Esta peña no existe o ya no formas parte de ella.' : 'Cargando…'}</p></>
  return <PenaVista key={pena.id} id={pena.id} />
}

function PenaVista({ id }: { id: string }) {
  const yo = useYo()
  const nav = useNavigate()
  const toast = useToast()
  const social = useSocial()
  const { players, matches, abiertos } = useStore()
  const pena = social.penas.find((p) => p.id === id)!
  const [ventana, setVentana] = useState<Ventana>('90')
  const [hoja, setHoja] = useState<null | 'invitar' | 'codigo' | 'salir'>(null)
  const [accionMiembro, setAccionMiembro] = useState<string | null>(null)
  const admin = esAdminPena(pena, yo.id)
  const ids = useMemo(() => pena.miembros.map((m) => m.id), [pena.miembros])
  const nivelDe = (j: string) => players.find((p) => p.id === j)?.nivel ?? 0
  const miembros = useMemo(() => ordenarMiembros(pena, nivelDe), [pena, players]) // eslint-disable-line react-hooks/exhaustive-deps
  const ranking = useMemo(() => rankingPena(ids, matches, Date.now(), ventana === '90' ? 90 : null), [ids, matches, ventana])
  const historial = useMemo(() => historialPena(ids, matches).slice(0, 8), [ids, matches])
  const proximos = abiertos.filter((o) => o.penaId === pena.id && Date.parse(o.fecha) > Date.now()).sort((a, b) => a.fecha.localeCompare(b.fecha))
  const porId = (j: string) => players.find((p) => p.id === j)
  const nombre = (j: string) => porId(j)?.nombre.split(' ')[0] ?? 'Jugador'

  const salir = async () => {
    const r = await salirPena(pena.id)
    setHoja(null)
    if (r.ok) { toast(`Has salido de ${pena.nombre}`); nav('/penas', { replace: true }) } else toast(r.error)
  }
  const accion = async (f: () => Promise<{ ok: true } | { ok: false; error: string }>, ok: string) => {
    const r = await f()
    setAccionMiembro(null)
    toast(r.ok ? ok : r.error)
  }
  const nMiembro = accionMiembro ? porId(accionMiembro) : undefined

  return (
    <>
      <Cabecera titulo="Peña" atras="/penas" />
      <div className="pagina pagina-pena">
        <Tarjeta>
          <div className="fila-main">
            <Escudo pena={pena} size={56} />
            <span className="fila-texto"><strong style={{ fontSize: 18 }}>{pena.nombre}</strong><small>{pena.ciudad || 'Sin ciudad'} · {pena.miembros.length} {pena.miembros.length === 1 ? 'miembro' : 'miembros'}</small></span>
          </div>
          {pena.descripcion && <p>{pena.descripcion}</p>}
          <div className="fila-botones">
            <BotonChat sala={{ tipo: 'g', id: pena.id }} />
            <button className="btn sec" onClick={() => setHoja('invitar')}>Invitar amigos</button>
            {admin && <button className="btn sec" onClick={() => setHoja('codigo')}>Enlace y QR</button>}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Próximos partidos" accion={<Link to="/jugar" state={{ tab: 'abiertos', pena: pena.id }}>Crear partido</Link>}>
          {proximos.length === 0 && <p className="vacio">No hay partidos de la peña programados.</p>}
          <div className="lista">
            {proximos.map((o) => (
              <Link key={o.id} to="/jugar" state={{ tab: 'abiertos' }} className="fila" style={{ color: 'inherit' }}>
                <span className="fila-texto"><strong>{fechaCorta(o.fecha)} · {hora(o.fecha)}</strong><small>{o.club} · {4 - o.jugadores.length} {4 - o.jugadores.length === 1 ? 'plaza libre' : 'plazas libres'}</small></span>
                <span className="etiqueta">Solo peña</span>
              </Link>
            ))}
          </div>
        </Tarjeta>

        <Tarjeta titulo="Ranking interno">
          <Tabs<Ventana> tabs={[{ id: '90', label: 'Últimos 90 días' }, { id: 'total', label: 'Total' }]} value={ventana} onChange={setVentana} />
          <div className="scroll-x">
            <table className="tabla ranking-pena">
              <thead><tr><th>#</th><th>Jugador</th><th>PJ</th><th>PG</th><th>Dif. nivel</th></tr></thead>
              <tbody>
                {ranking.map((f) => (
                  <tr key={f.id} className={f.id === yo.id ? 'yo' : ''}>
                    <td>{f.posicion}</td>
                    <td><Link to={`/jugador/${f.id}`}>{nombreAbreviado(porId(f.id))}</Link></td>
                    <td>{f.partidos}</td>
                    <td><strong>{f.victorias}</strong></td>
                    <td>{f.partidos ? textoDifNivel(f.difNivel) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>Solo cuentan partidos confirmados entre cuatro miembros de la peña.</small>
        </Tarjeta>

        <Tarjeta titulo="Últimos resultados">
          {historial.length === 0 && <p className="vacio">Aún no hay partidos confirmados entre miembros.</p>}
          <div className="lista">
            {historial.map((m) => (
              <Link key={m.id} to={`/partido/${m.id}`} className="fila" style={{ color: 'inherit' }}>
                <span className="fila-texto resultado-pena">
                  <strong>Ganan {nombrePareja(m.ganador === 'A' ? m.parejaA : m.parejaB, players)}</strong>
                  <small>vs {nombrePareja(m.ganador === 'A' ? m.parejaB : m.parejaA, players)}</small>
                  <small>{fechaCorta(m.fecha)} · {textoSets(m.sets)}</small>
                </span>
              </Link>
            ))}
          </div>
        </Tarjeta>

        <Tarjeta titulo={`Miembros (${pena.miembros.length})`}>
          <div className="lista">
            {miembros.map((m) => {
              const p = porId(m.id)
              if (!p) return null
              return (
                <div className="fila" key={m.id}>
                  <Link to={`/jugador/${p.id}`} className="fila-main" style={{ color: 'inherit' }}>
                    <Avatar avatar={p.avatar} size={36} />
                    <span className="fila-texto"><strong>{p.nombre}{m.id === yo.id ? ' (tú)' : ''}</strong><small>{p.ciudad}{m.rol === 'admin' ? ' · admin' : ''}</small></span>
                    <NivelBadge nivel={p.nivel} />
                  </Link>
                  {m.id !== yo.id && <BotonRetar jugador={p} className="icono-btn" compacto />}
                  {admin && m.id !== yo.id && <button className="btn sec peq" aria-label={`Gestionar a ${p.nombre}`} onClick={() => setAccionMiembro(m.id)}>Gestionar</button>}
                </div>
              )
            })}
          </div>
        </Tarjeta>

        <button className="btn peligro" onClick={() => setHoja('salir')}>Salir de la peña</button>
      </div>

      {hoja === 'invitar' && (
        <SelectorAmigos
          titulo="Invitar a la peña" confirmar="Enviar invitación" candidatos={social.amigos.filter((a) => !esMiembro(pena, a))}
          vacio="No tienes amigos a quienes invitar. También puedes compartir el enlace o el QR de la peña."
          onCerrar={() => setHoja(null)}
          onConfirmar={async (sel) => {
            const r = await invitarAPena(pena.id, sel)
            toast(r.ok ? (sel.length === 1 ? 'Invitación enviada' : `${sel.length} invitaciones enviadas`) : r.error)
            if (r.ok) setHoja(null)
          }}
        />
      )}
      {hoja === 'codigo' && <HojaCodigo penaId={pena.id} onCerrar={() => setHoja(null)} />}
      {hoja === 'salir' && (
        <HojaConfirmar
          titulo="Salir de la peña" confirmar="Salir"
          texto={admin && pena.miembros.length > 1 && pena.miembros.filter((m) => m.rol === 'admin').length === 1 ? 'Eres el único admin: el cargo pasará automáticamente a otro miembro.' : `Dejarás de ver los partidos y el chat de ${pena.nombre}.`}
          onConfirmar={() => void salir()} onCerrar={() => setHoja(null)}
        />
      )}
      {nMiembro && (
        <Hoja titulo={nMiembro.nombre} onCerrar={() => setAccionMiembro(null)}>
          <div className="fila-botones">
            {pena.miembros.find((m) => m.id === nMiembro.id)?.rol !== 'admin' && (
              <button className="btn" onClick={() => void accion(() => cederAdminPena(pena.id, nMiembro.id), `${nombre(nMiembro.id)} es ahora el admin`)}>Ceder el cargo de admin</button>
            )}
            <button className="btn peligro" onClick={() => void accion(() => expulsarDePena(pena.id, nMiembro.id), `${nombre(nMiembro.id)} ya no está en la peña`)}>Expulsar de la peña</button>
          </div>
          <small>Ceder el cargo te convierte en miembro. Expulsar quita a la persona de la peña.</small>
        </Hoja>
      )}
    </>
  )
}

/** Enlace y QR para invitar a la peña (código de 7 días). */
function HojaCodigo({ penaId, onCerrar }: { penaId: string; onCerrar: () => void }) {
  const toast = useToast()
  const [codigo, setCodigo] = useState('')
  const [cargando, setCargando] = useState(false)
  const crear = async () => {
    setCargando(true)
    const r = await crearCodigoPena(penaId)
    setCargando(false)
    if (r.ok) setCodigo(r.valor)
    else toast(r.error)
  }
  useEffect(() => { void crear() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Hoja titulo="Enlace y QR de la peña" onCerrar={onCerrar}>
      {codigo ? (
        <>
          <p className="codigo-pena" aria-label={`Código ${codigo}`}>{codigo}</p>
          <EnlaceCompartible titulo="Unirse a la peña" explicacion="Quien lo abra podrá unirse. Caduca a los 7 días." aviso="Un código nuevo anula el anterior." url={enlacePena(codigo, urlBase())} textoCompartir="Únete a mi peña en Palazo" />
          <button className="btn sec" disabled={cargando} onClick={() => void crear()}>Generar un código nuevo</button>
        </>
      ) : <p className="vacio">{cargando ? 'Generando código…' : 'No se pudo generar el código.'}</p>}
    </Hoja>
  )
}

/** Entrada por código/QR: muestra la peña y pide confirmar. */
export function PenaUnirse() {
  const { codigo } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const social = useSocial()
  const [info, setInfo] = useState<InfoCodigoPena | null | undefined>(undefined)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    let vivo = true
    void infoCodigoPena(codigo ?? '').then((r) => { if (vivo) setInfo(r.ok ? r.valor : null) })
    return () => { vivo = false }
  }, [codigo])
  if (social.disponible === false) return <Navigate to="/" replace />
  const unirse = async () => {
    setOcupado(true)
    const r = await unirsePorCodigo(codigo ?? '')
    setOcupado(false)
    if (r.ok) { toast('Te has unido a la peña'); nav(`/pena/${r.valor}`, { replace: true }) } else toast(r.error)
  }
  return (
    <>
      <Cabecera titulo="Unirse a una peña" atras="/penas" />
      <div className="pagina">
        {info === undefined && <p className="vacio" role="status">Comprobando el código…</p>}
        {info === null && <EstadoVacio titulo="Código no válido" texto="El código no existe o ha caducado. Pide uno nuevo a un admin de la peña." accion={<Link className="btn sec" to="/penas">Mis peñas</Link>} />}
        {info && (
          <Tarjeta className="hero">
            <div className="fila-main"><Escudo pena={info} size={56} /><span className="fila-texto"><strong style={{ fontSize: 18 }}>{info.nombre}</strong><small>{info.ciudad || 'Sin ciudad'} · {info.miembros} miembros</small></span></div>
            {info.yaMiembro
              ? <Link className="btn" to={`/pena/${info.penaId}`}>Ya eres miembro: abrir peña</Link>
              : <button className="btn" disabled={ocupado} onClick={() => void unirse()}>Unirme a la peña</button>}
          </Tarjeta>
        )}
      </div>
    </>
  )
}
