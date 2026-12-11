import { useState } from 'react'
import { HojaHistoria } from '../components/CompartirHistoria'
import { Cabecera, Hoja } from '../components/Comunes'
import { datosHistoriaLogro } from '../components/Logros'
import { Medalla } from '../components/Medalla'
import { CATEGORIAS_LOGRO, NOMBRE_NIVEL_LOGRO, textoProgreso, type CategoriaLogro, type EstadoLogro, type NivelLogro } from '../data/logros'
import { fechaDeMedalla, useDatosLogros, useEstadoLogros, useLogrosGuardados } from '../data/logrosEstado'
import { useYo } from '../hooks'
import { fechaCorta } from '../lib/formato'

type Filtro = 'todos' | CategoriaLogro

const textoFecha = (iso: string | null) => (iso ? `Conseguido el ${fechaCorta(iso)}` : 'Conseguido')

function HojaDetalle({ e, onCerrar }: { e: EstadoLogro; onCerrar: () => void }) {
  const yo = useYo()
  const datos = useDatosLogros()
  const guardados = useLogrosGuardados(yo.id)
  const [compartir, setCompartir] = useState<NivelLogro | null>(null)
  return (
    <>
      <Hoja titulo={e.def.nombre} onCerrar={onCerrar}>
        {!e.def.servidor && <small className="suave">Este logro se calcula solo en tu dispositivo: no se muestra en tu perfil público.</small>}
        {e.def.niveles.map((n) => {
          const logrado = e.conseguidos.includes(n.nivel)
          return (
            <div className="logro-detalle-nivel" key={n.nivel}>
              <Medalla glifo={e.def.glifo} nivel={n.nivel} bloqueada={!logrado} size={52} />
              <span className="fila-texto">
                <strong>{n.nivel === 'unico' ? e.def.nombre : NOMBRE_NIVEL_LOGRO[n.nivel]}</strong>
                <small>{e.def.descripcion(n.meta)}</small>
                <small>{logrado ? textoFecha(fechaDeMedalla(datos, e.def, n.nivel, guardados)) : 'Bloqueado'}</small>
              </span>
              {logrado && <button className="btn sec peq" aria-label={`Compartir ${e.def.nombre}`} onClick={() => setCompartir(n.nivel)}>Compartir</button>}
            </div>
          )
        })}
      </Hoja>
      {compartir && <HojaHistoria datos={datosHistoriaLogro(e.def, compartir, yo.nombre)} onCerrar={() => setCompartir(null)} />}
    </>
  )
}

function TarjetaLogro({ e, onAbrir }: { e: EstadoLogro; onAbrir: () => void }) {
  const yo = useYo()
  const datos = useDatosLogros()
  const guardados = useLogrosGuardados(yo.id)
  const nivelMostrado: NivelLogro = e.mejor ?? e.def.niveles[0].nivel
  const meta = e.siguiente?.meta ?? e.def.niveles[e.def.niveles.length - 1].meta
  const completo = !e.siguiente
  return (
    <button className={`logro-card${e.mejor ? ' conseguido' : ''}${completo ? ' completo' : ''}`} onClick={onAbrir} aria-label={`${e.def.nombre}: ${e.mejor ? `conseguido (${NOMBRE_NIVEL_LOGRO[e.mejor]})` : 'bloqueado'}. ${textoProgreso(e)}`}>
      <Medalla glifo={e.def.glifo} nivel={nivelMostrado} bloqueada={!e.mejor} size={64} />
      <span className="fila-texto">
        <strong>{e.def.nombre}</strong>
        <small>{e.def.descripcion(meta)}</small>
        {e.mejor && <small className="etiqueta-amigos">{e.mejor === 'unico' ? '' : `${NOMBRE_NIVEL_LOGRO[e.mejor]} · `}{textoFecha(fechaDeMedalla(datos, e.def, e.mejor, guardados))}</small>}
        {!completo && (
          <>
            <div className="logro-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(e.fraccion * 100)}><i style={{ width: `${Math.round(e.fraccion * 100)}%` }} /></div>
            <small>{textoProgreso(e)}</small>
          </>
        )}
        {completo && e.def.niveles.length > 1 && <small>Completado</small>}
        {!e.def.servidor && <span className="etiqueta local" style={{ alignSelf: 'flex-start' }}>Solo en tu móvil</span>}
      </span>
    </button>
  )
}

/** Pantalla «Logros»: conseguidos (con color y fecha) y bloqueados (en gris con su progreso), filtrables por categoría. */
export function Logros() {
  const estados = useEstadoLogros()
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abierto, setAbierto] = useState<string | null>(null)
  const lista = estados.filter((e) => filtro === 'todos' || e.def.categoria === filtro)
  const conseguidos = lista.filter((e) => e.mejor)
  const bloqueados = lista.filter((e) => !e.mejor)
  const totalMedallas = estados.reduce((a, e) => a + e.conseguidos.length, 0)
  const maxMedallas = estados.reduce((a, e) => a + e.def.niveles.length, 0)
  const detalle = estados.find((e) => e.def.id === abierto)
  return (
    <>
      <Cabecera titulo="Logros" atras="/perfil" />
      <div className="pagina">
        <div className="logros-resumen"><strong>{totalMedallas}</strong><span>de {maxMedallas} medallas · {estados.filter((e) => e.mejor).length} de {estados.length} logros</span></div>
        <div className="chips-logros" role="group" aria-label="Categorías" data-tour="logros-filtros">
          {[{ id: 'todos' as Filtro, nombre: 'Todos' }, ...CATEGORIAS_LOGRO].map((c) => (
            <button key={c.id} className="chip-logro" aria-pressed={filtro === c.id} onClick={() => setFiltro(c.id as Filtro)}>{c.nombre}</button>
          ))}
        </div>
        <div className="pagina" style={{ padding: 0 }} data-tour="logros-rejilla">
        {conseguidos.length > 0 && <h2 className="subtitulo">Conseguidos ({conseguidos.length})</h2>}
        <div className="rejilla-logros">{conseguidos.map((e) => <TarjetaLogro key={e.def.id} e={e} onAbrir={() => setAbierto(e.def.id)} />)}</div>
        {bloqueados.length > 0 && <h2 className="subtitulo">Por conseguir ({bloqueados.length})</h2>}
        <div className="rejilla-logros">{bloqueados.map((e) => <TarjetaLogro key={e.def.id} e={e} onAbrir={() => setAbierto(e.def.id)} />)}</div>
        </div>
      </div>
      {detalle && <HojaDetalle e={detalle} onCerrar={() => setAbierto(null)} />}
    </>
  )
}
