import { useState } from 'react'
import { Tarjeta } from './Tarjeta'
import { useToast } from './Toast'
import { STORAGE_KEY } from '../data/store'
import { DEMO_ID } from '../data/types'
import { DEMO_PUBLICA } from '../lib/entorno'
import { supabase } from '../lib/supabase'
import {
  aJson, descargarTexto, exportarLocal, nombreArchivo, nombreArchivoPartidos, obtenerExportacion, partidosCsv, type Exportacion,
} from '../lib/exportarDatos'

/** Perfil → «Descargar mis datos»: portabilidad RGPD. JSON completo y CSV de partidos. */
export function DescargarDatos({ yoId }: { yoId: string }) {
  const toast = useToast()
  const [estado, setEstado] = useState<'libre' | 'cargando'>('libre')
  const [error, setError] = useState('')

  const obtener = async (): Promise<Exportacion | null> => {
    setError('')
    setEstado('cargando')
    const r = await obtenerExportacion({
      cliente: supabase,
      local: () => exportarLocal(localStorage, { claveEstado: STORAGE_KEY, demo: DEMO_PUBLICA, yoId: yoId || DEMO_ID, ahora: new Date() }),
    })
    setEstado('libre')
    if (!r.ok) { setError(r.error); return null }
    return r.datos
  }

  const json = async () => {
    const datos = await obtener()
    if (!datos) return
    descargarTexto(nombreArchivo(new Date()), aJson(datos), 'application/json')
    toast('Datos descargados')
  }
  const csv = async () => {
    const datos = await obtener()
    if (!datos) return
    descargarTexto(nombreArchivoPartidos(new Date()), partidosCsv(datos), 'text/csv')
    toast('Partidos descargados')
  }

  return (
    <Tarjeta titulo="Descargar mis datos" tour="perfil-exportar">
      <small>Llévate una copia de lo tuyo: perfil, partidos, torneos, amigos, chats que has escrito, logros y más. De los demás solo aparece su nombre.</small>
      <div className="accesos-social">
        <button className="btn sec peq" onClick={json} disabled={estado === 'cargando'} data-testid="descargar-datos">
          {estado === 'cargando' ? 'Preparando tus datos…' : 'Descargar mis datos'}
        </button>
        <button className="btn sec peq" onClick={csv} disabled={estado === 'cargando'}>Partidos en CSV</button>
      </div>
      {error && <small role="alert">{error}</small>}
    </Tarjeta>
  )
}
