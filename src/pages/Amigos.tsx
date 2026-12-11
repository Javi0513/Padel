import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Cabecera, EstadoVacio } from '../components/Comunes'
import { FilaAmigo, HojaEscanear, HojaMiQr } from '../components/Social'
import { NivelBadge } from '../components/NivelBadge'
import { Tabs } from '../components/Tabs'
import { useToast } from '../components/Toast'
import { abrirConversacion, cancelarSolicitudAmistad, responderAmistad, solicitarAmistad } from '../data/social'
import { datosAmistad, useSocial } from '../data/socialEstado'
import { useStore } from '../data/store'
import { useYo } from '../hooks'
import { buscarJugadores, estadoRelacion, ordenarAmigos } from '../lib/amistad'
import { Icono } from '../components/Icono'
import { BotonRetar } from '../components/Retos'

type Pestana = 'amigos' | 'solicitudes' | 'buscar'

export function Amigos() {
  const yo = useYo()
  const toast = useToast()
  const nav = useNavigate()
  const social = useSocial()
  const { players, matches } = useStore()
  const [tab, setTab] = useState<Pestana>('amigos')
  const [texto, setTexto] = useState('')
  const [hoja, setHoja] = useState<null | 'qr' | 'escanear'>(null)
  const datos = datosAmistad(social)
  const amigos = useMemo(() => ordenarAmigos(players.filter((p) => social.amigos.includes(p.id)), matches), [players, social.amigos, matches])
  const resultados = useMemo(() => buscarJugadores(players, texto, yo.id), [players, texto, yo.id])
  const porId = (id: string) => players.find((p) => p.id === id)
  const nPend = social.recibidas.length

  if (social.disponible === false) return <Navigate to="/perfil" replace />

  const accion = async (f: () => Promise<{ ok: true; valor?: unknown } | { ok: false; error: string }>, ok: string) => {
    const r = await f()
    toast(r.ok ? ok : r.error)
  }
  const escribir = async (id: string) => {
    const r = await abrirConversacion(id)
    if (r.ok) nav(`/chat/d/${r.valor}`)
    else toast(r.error)
  }

  return (
    <>
      <Cabecera titulo="Amigos" atras="/perfil" accion={<Link className="btn sec peq" to="/mensajes" data-tour="amigos-mensajes"><Icono n="chat" size={16} /> Mensajes</Link>} />
      <div className="pagina">
        <div className="fila-botones" data-tour="amigos-qr">
          <button className="btn sec" onClick={() => setHoja('qr')}>Mi QR</button>
          <button className="btn sec" onClick={() => setHoja('escanear')}>Escanear QR</button>
        </div>
        <div data-tour="amigos-tabs"><Tabs
          tabs={[{ id: 'amigos', label: `Amigos (${amigos.length})` }, { id: 'solicitudes', label: nPend > 0 ? `Solicitudes (${nPend})` : 'Solicitudes' }, { id: 'buscar', label: 'Buscar' }]}
          value={tab}
          onChange={setTab}
        /></div>

        {tab === 'amigos' && (
          amigos.length === 0
            ? <EstadoVacio titulo="Aún no tienes amigos" texto="Busca jugadores por su nombre o enseña tu QR para añadiros." accion={<button className="btn" onClick={() => setTab('buscar')}>Buscar jugadores</button>} />
            : <div className="lista">
              {amigos.map((p) => (
                <FilaAmigo key={p.id} p={p} derecha={<><BotonRetar jugador={p} className="icono-btn" compacto /><button className="icono-btn" aria-label={`Escribir a ${p.nombre}`} onClick={() => void escribir(p.id)}><Icono n="chat" size={20} /></button></>} />
              ))}
            </div>
        )}

        {tab === 'solicitudes' && (
          <>
            {social.recibidas.length === 0 && social.enviadas.length === 0 && <EstadoVacio titulo="Sin solicitudes" texto="Cuando alguien te pida ser amigo, aparecerá aquí." />}
            {social.recibidas.length > 0 && <h2 className="subtitulo">Recibidas</h2>}
            <div className="lista">
              {social.recibidas.map((s) => {
                const p = porId(s.de)
                if (!p) return null
                return (
                  <div className="solicitud" key={s.id}>
                    <Link to={`/jugador/${p.id}`} className="fila-main" style={{ color: 'inherit' }}><Avatar avatar={p.avatar} /><span className="fila-texto"><strong>{p.nombre}</strong><small>{p.ciudad}</small></span><NivelBadge nivel={p.nivel} /></Link>
                    <div className="fila-botones">
                      <button className="btn peq" onClick={() => void accion(() => responderAmistad(s.id, true), `Ahora sois amigos con ${p.nombre.split(' ')[0]}`)}>Aceptar</button>
                      <button className="btn sec peq" onClick={() => void accion(() => responderAmistad(s.id, false), 'Solicitud rechazada')}>Rechazar</button>
                    </div>
                  </div>
                )
              })}
            </div>
            {social.enviadas.length > 0 && <h2 className="subtitulo">Enviadas</h2>}
            <div className="lista">
              {social.enviadas.map((s) => {
                const p = porId(s.para)
                if (!p) return null
                return (
                  <div className="fila" key={s.id}>
                    <Link to={`/jugador/${p.id}`} className="fila-main" style={{ color: 'inherit' }}><Avatar avatar={p.avatar} /><span className="fila-texto"><strong>{p.nombre}</strong><small>Esperando respuesta</small></span></Link>
                    <button className="btn sec peq" onClick={() => void accion(() => cancelarSolicitudAmistad(p.id), 'Solicitud cancelada')}>Cancelar</button>
                  </div>
                )
              })}
            </div>
          </>
        )}

        {tab === 'buscar' && (
          <>
            <div className="campo">
              <label htmlFor="buscar-jugador"><span>Buscar por nombre</span></label>
              <input id="buscar-jugador" type="search" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Nombre del jugador" autoComplete="off" />
            </div>
            {texto.trim() && resultados.length === 0 && <p className="vacio">No hay jugadores con ese nombre.</p>}
            <div className="lista">
              {resultados.map((p) => {
                const rel = estadoRelacion(yo.id, p.id, datos)
                return (
                  <div className="fila" key={p.id}>
                    <Link to={`/jugador/${p.id}`} className="fila-main" style={{ color: 'inherit' }}><Avatar avatar={p.avatar} /><span className="fila-texto"><strong>{p.nombre}</strong><small>{p.ciudad}</small></span><NivelBadge nivel={p.nivel} /></Link>
                    {rel === 'ninguna' && <button className="btn peq" onClick={() => void accion(() => solicitarAmistad(p.id), `Solicitud enviada a ${p.nombre.split(' ')[0]}`)} aria-label={`Añadir a ${p.nombre}`}>Añadir</button>}
                    {rel === 'amigos' && <span className="etiqueta">Amigos</span>}
                    {rel === 'enviada' && <span className="etiqueta">Enviada</span>}
                    {rel === 'recibida' && <Link className="btn peq" to={`/jugador/${p.id}`}>Responder</Link>}
                    {rel === 'bloqueado' && <span className="etiqueta">Bloqueado</span>}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
      {hoja === 'qr' && <HojaMiQr onCerrar={() => setHoja(null)} />}
      {hoja === 'escanear' && <HojaEscanear onCerrar={() => setHoja(null)} />}
    </>
  )
}
