import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { Marcador } from '../components/Marcador'
import { Tarjeta } from '../components/Tarjeta'
import { useToast } from '../components/Toast'
import { useProgramados } from '../data/programados'
import { registrarProgramado } from '../data/registroProgramado'
import { textoSets } from '../lib/formato'
import { decodificarResultado, hashToken } from '../lib/partidoProgramado'
import { reproducir, setsFinales } from '../lib/puntuacion'

/**
 * Importa el resultado que envía el anotador cuando el creador no estaba conectado al terminar
 * (`#/directo/resultado/<b64>`). Solo se acepta si el partido está programado en ESTE dispositivo y el token
 * de anotador del enlace coincide con el programado.
 */
export function ResultadoImportar() {
  const { data } = useParams()
  const toast = useToast()
  const lista = useProgramados()
  const r = useMemo(() => (data ? decodificarResultado(data) : null), [data])
  const prog = r ? lista.find((p) => p.id === r.config.id) : undefined
  const [autentico, setAutentico] = useState<boolean | null>(null)
  const [hecho, setHecho] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    if (!r || !prog) { setAutentico(null); return }
    void hashToken(r.tokenA).then((h) => { if (vivo) setAutentico(h === prog.hA) })
    return () => { vivo = false }
  }, [r, prog])

  if (!r) return <><Cabecera titulo="Resultado" atras="/directo" /><Vacio>El enlace de resultado no es válido.</Vacio></>
  if (!prog) return <><Cabecera titulo="Resultado" atras="/directo" /><Vacio>Este resultado es de un partido que no programaste en este dispositivo.</Vacio></>
  const estado = reproducir({ puntoOro: r.estado.puntoOro }, r.estado.puntos)
  const registrar = () => {
    const res = registrarProgramado(prog, r.estado)
    if (res?.tipo === 'registrado') { setHecho(res.matchId); toast('Partido registrado') } else if (res?.tipo === 'local') { setHecho(''); toast('Resultado guardado en este dispositivo') }
  }
  return (
    <>
      <Cabecera titulo="Resultado recibido" atras="/directo" />
      <div className="pagina">
        <Marcador estado={estado} nombreA={r.estado.nombreA} nombreB={r.estado.nombreB} />
        <Tarjeta>
          <strong>Final: {textoSets(setsFinales(estado)) || 'sin puntos'}</strong>
          {autentico === false && <p role="alert" className="aviso error">El resultado no coincide con el anotador de este partido. No se puede registrar.</p>}
          {prog.estado === 'terminado' && <p role="status" className="aviso">Este partido ya estaba registrado.</p>}
          {hecho !== null && (hecho ? <Link className="btn" to={`/partido/${hecho}`}>Ver el partido registrado</Link> : <small>Guardado solo en este dispositivo.</small>)}
          <button className="btn" disabled={autentico !== true || prog.estado === 'terminado' || r.estado.puntos.length === 0 || hecho !== null} onClick={registrar}>Registrar partido</button>
        </Tarjeta>
      </div>
    </>
  )
}
