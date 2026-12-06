import { useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Cabecera, Vacio } from '../components/Comunes'
import { buscarProgramado, useProgramados } from '../data/programados'
import { decodificarConfig } from '../lib/partidoProgramado'
import { PartidoProgramado } from './PartidoProgramado'

/** Enlace de anotador: `#/directo/anotar/<config>`. Funciona sin cuenta y sin datos locales: todo viene en el enlace. */
export function Anotar() {
  const { cfg } = useParams()
  const r = useMemo(() => (cfg ? decodificarConfig(cfg) : null), [cfg])
  if (!r) return <><Cabecera titulo="Anotador" atras="/directo" /><Vacio>El enlace de anotador no es válido o está incompleto.</Vacio></>
  return <PartidoProgramado key={r.config.id} config={r.config} tokenA={r.tokenA} prog={buscarProgramado(r.config.id)} />
}

/** «Empezar» desde Directo: el creador usa el partido guardado en su dispositivo (puede emitir y anotar él mismo). */
export function EmpezarProgramado() {
  const { id } = useParams()
  const lista = useProgramados()
  const prog = lista.find((p) => p.id === id)
  if (!prog) return <><Cabecera titulo="Partido" atras="/directo" /><Vacio>No se encuentra el partido programado.</Vacio><Link className="btn sec" to="/directo">Volver a Directo</Link></>
  return <PartidoProgramado key={prog.id} config={prog} tokenA={prog.tokenA} prog={prog} />
}
