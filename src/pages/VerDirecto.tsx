import { useParams } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { DirectoLayout } from '../components/DirectoLayout'
import { Icono } from '../components/Icono'
import { Marcador } from '../components/Marcador'
import { Tarjeta } from '../components/Tarjeta'
import { useStore } from '../data/store'
import { useSimulacion } from '../hooks'
import { nombrePareja, textoSets } from '../lib/formato'
import { esIdEmision, PREFIJO_EMISION } from '../lib/directoMensajes'
import { registroPuntos, reproducir } from '../lib/puntuacion'
import { VerRemoto } from './VerRemoto'

export function VerDirecto() {
  const { id } = useParams()
  if (id?.startsWith(PREFIJO_EMISION)) {
    return esIdEmision(id)
      ? <VerRemoto id={id.toLowerCase()} />
      : <><Cabecera titulo="Directo" atras="/directo" /><Vacio>El código del directo no es válido.</Vacio></>
  }
  return <VerSimulado id={id} />
}

function VerSimulado({ id }: { id: string | undefined }) {
  const { matches, players } = useStore()
  useSimulacion()
  const m = matches.find((x) => x.id === id)
  if (!m || !m.directo) return <><Cabecera titulo="Partido" atras="/directo" /><Vacio>No se encuentra el partido.</Vacio></>
  const estado = reproducir({ puntoOro: m.directo.puntoOro }, m.directo.puntos)
  const registro = registroPuntos({ puntoOro: m.directo.puntoOro }, m.directo.puntos).reverse()
  const nA = nombrePareja(m.parejaA, players)
  const nB = nombrePareja(m.parejaB, players)
  return (
    <>
      <Cabecera titulo="Partido" atras="/directo" accion={m.estado === 'en_directo' ? <span className="en-vivo">EN VIVO</span> : undefined} />
      <DirectoLayout video={
        <div className="video-caja ver">
          <div className="video-vacio"><Icono n="sincamara" size={34} /><strong>Este partido no tiene cámara</strong></div>
        </div>
      }>
        <Marcador estado={estado} nombreA={nA} nombreB={nB} />
        <small>{m.club} · {m.pista} · {m.directo.puntoOro ? 'Punto de oro' : 'Con ventajas'}</small>
        {m.estado === 'finalizado' && <Tarjeta><strong>Final: {textoSets(m.sets)}</strong><small>Ganan {m.ganador === 'A' ? nA : nB}</small></Tarjeta>}
        <Tarjeta titulo="Registro de puntos">
          {registro.length === 0 && <Vacio>El partido aún no ha empezado.</Vacio>}
          <div className="registro">
            {registro.slice(0, 40).map((r, i) => (
              <div key={registro.length - i}><span className="lado">{r.lado}</span><span className="reg-texto">Punto para {r.lado === 'A' ? nA : nB}</span><small>{r.marcador}</small></div>
            ))}
          </div>
        </Tarjeta>
      </DirectoLayout>
    </>
  )
}
