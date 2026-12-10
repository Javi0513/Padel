import '../clubes.css'
import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Cabecera } from '../components/Comunes'
import { Mapa } from '../components/Mapa'
import { useToast } from '../components/Toast'
import { crearClub, editarClub, useClubes } from '../data/clubes'
import { useUbicacion, useYo } from '../hooks'
import { ciudadCercana } from '../lib/ciudadCercana'
import {
  duplicadosCercanos, esDuplicadoExacto, limpiarDatosClub, puedeEditarClub, SERVICIOS_CLUB, SUPERFICIES_CLUB, TIPOS_CLUB, validarClub,
  type DatosClub, type ErroresClub, type TipoClub,
} from '../lib/clubes'
import type { Coord } from '../lib/distancia'
import { km } from '../lib/formato'
import { MSG_GEO_NO_DISPONIBLE, mensajeErrorGeo } from '../lib/geoloc'
import { buscarDireccion, ErrorBusqueda, type ResultadoDireccion } from '../lib/nominatim'

/** Proponer un club nuevo (/clubes/nuevo) o editar uno propio sin verificar (/clubes/:id/editar). */
export function ClubForm() {
  const { id } = useParams()
  const { clubes, disponible } = useClubes()
  const yo = useYo()
  const existente = id ? clubes.find((c) => c.id === id) : undefined
  if (disponible === false) return <Navigate to="/" replace />
  if (id && disponible === true && (!existente || !puedeEditarClub(existente, yo.id))) return <Navigate to={id ? `/clubes/${id}` : '/clubes'} replace />
  if (disponible === null) return <><Cabecera titulo="Club" atras="/clubes" /><div className="pagina"><p className="aviso" role="status">Cargando…</p></div></>
  return <Formulario key={existente?.id ?? 'nuevo'} inicial={existente} />
}

function Formulario({ inicial }: { inicial?: DatosClub & { id: string } }) {
  const { clubes } = useClubes()
  const { ubicacion } = useUbicacion()
  const nav = useNavigate()
  const toast = useToast()
  const [nombre, setNombre] = useState(inicial?.nombre ?? '')
  const [direccion, setDireccion] = useState(inicial?.direccion ?? '')
  const [municipio, setMunicipio] = useState(inicial?.municipio ?? '')
  const [punto, setPunto] = useState<Coord | null>(inicial ? { lat: inicial.lat, lng: inicial.lng } : null)
  const [pistas, setPistas] = useState(String(inicial?.pistas ?? 4))
  const [tipo, setTipo] = useState<TipoClub>(inicial?.tipo ?? 'mixto')
  const [superficie, setSuperficie] = useState(inicial?.superficie ?? '')
  const [servicios, setServicios] = useState<string[]>(inicial?.servicios ?? [])
  const [web, setWeb] = useState(inicial?.web ?? '')
  const [telefono, setTelefono] = useState(inicial?.telefono ?? '')
  const [consulta, setConsulta] = useState('')
  const [resultados, setResultados] = useState<ResultadoDireccion[] | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [avisoUbic, setAvisoUbic] = useState<string | null>(null)
  const [intentado, setIntentado] = useState(false)
  const [confirmaNuevo, setConfirmaNuevo] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null)

  const datos: DatosClub = {
    nombre, direccion, municipio, lat: punto?.lat ?? NaN, lng: punto?.lng ?? NaN, pistas: Number(pistas), tipo, servicios,
    ...(superficie ? { superficie } : {}), ...(web ? { web } : {}), ...(telefono ? { telefono } : {}),
  }
  const errores: ErroresClub = validarClub(datos)
  const duplicados = useMemo(
    () => (punto && nombre.trim().length >= 2 ? duplicadosCercanos(clubes, { nombre, lat: punto.lat, lng: punto.lng }, inicial?.id) : []),
    [clubes, nombre, punto, inicial?.id],
  )
  const hayExacto = !!punto && nombre.trim().length >= 2 && esDuplicadoExacto(clubes, { nombre, lat: punto.lat, lng: punto.lng }, inicial?.id)

  const ponerPunto = (c: Coord, rellenar = true) => {
    setPunto({ lat: Math.round(c.lat * 1e6) / 1e6, lng: Math.round(c.lng * 1e6) / 1e6 })
    setAvisoUbic(null)
    if (rellenar && !municipio.trim()) setMunicipio(ciudadCercana(c) ?? '')
  }
  const usarMiUbicacion = () => {
    if (!('geolocation' in navigator)) { setAvisoUbic(MSG_GEO_NO_DISPONIBLE); return }
    navigator.geolocation.getCurrentPosition(
      (p) => ponerPunto({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => setAvisoUbic(mensajeErrorGeo(e)),
      { timeout: 10000, maximumAge: 60000 },
    )
  }
  const buscar = async () => {
    setBuscando(true); setAvisoUbic(null)
    try { setResultados(await buscarDireccion(consulta)) } catch (e) { setResultados(null); setAvisoUbic(e instanceof ErrorBusqueda ? e.message : 'No se pudo buscar la dirección.') }
    setBuscando(false)
  }
  const elegirResultado = (r: ResultadoDireccion) => {
    ponerPunto({ lat: r.lat, lng: r.lng }, false)
    if (r.direccion && !direccion.trim()) setDireccion(r.direccion)
    if (r.municipio && !municipio.trim()) setMunicipio(r.municipio)
    setResultados(null)
  }

  const bloqueoDup = !inicial && duplicados.length > 0 && !confirmaNuevo
  const guardar = async () => {
    setIntentado(true); setErrorGuardar(null)
    if (Object.keys(errores).length || bloqueoDup) return
    setGuardando(true)
    const limpio = limpiarDatosClub(datos)
    const r = inicial ? await editarClub(inicial.id, limpio) : await crearClub(limpio)
    setGuardando(false)
    if (!r.ok) { setErrorGuardar(r.error); return }
    toast(inicial ? 'Club actualizado' : 'Club añadido. Gracias por ayudar a la comunidad')
    nav(inicial ? `/clubes/${inicial.id}` : `/clubes/${(r.valor as { id: string }).id}`, { replace: true })
  }
  const err = (k: keyof ErroresClub) => (intentado && errores[k] ? <small role="alert" className="error-campo">{errores[k]}</small> : null)

  return (
    <>
      <Cabecera titulo={inicial ? 'Editar club' : 'Proponer un club'} atras />
      <div className="pagina">
        <div className="tarjeta ancha form-club">
          <p className="aviso" role="note">Solo datos públicos del club. {inicial ? 'Puedes editarlo mientras no esté verificado.' : 'Aparecerá como «Añadido por la comunidad» hasta que se verifique.'}</p>
          <label className="campo"><span>Nombre del club</span>
            <input value={nombre} maxLength={80} onChange={(e) => setNombre(e.target.value)} aria-invalid={intentado && !!errores.nombre} />{err('nombre')}</label>

          <fieldset className="campo ubic-club">
            <legend>Ubicación</legend>
            <div className="fila-botones">
              <button type="button" className="btn sec peq" onClick={usarMiUbicacion}>Usar mi ubicación</button>
            </div>
            <div className="busca-dir">
              <input value={consulta} placeholder="Buscar dirección (calle y ciudad)" aria-label="Buscar dirección" maxLength={120}
                onChange={(e) => setConsulta(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void buscar() } }} />
              <button type="button" className="btn sec peq" disabled={buscando || consulta.trim().length < 3} onClick={() => void buscar()}>{buscando ? 'Buscando…' : 'Buscar'}</button>
            </div>
            <small>La búsqueda usa Nominatim (OpenStreetMap) solo al pulsar «Buscar» y envía únicamente el texto de la dirección.</small>
            {resultados && (
              <div className="lista" role="listbox" aria-label="Resultados de la búsqueda">
                {resultados.length === 0 && <small>Sin resultados. Prueba con otra dirección o elige el punto en el mapa.</small>}
                {resultados.map((r, i) => (
                  <button key={i} type="button" role="option" aria-selected={false} className="fila" onClick={() => elegirResultado(r)}><span className="fila-texto"><strong>{r.direccion || r.nombre}</strong><small>{r.nombre}</small></span></button>
                ))}
              </div>
            )}
            {avisoUbic && <small role="alert" className="error-campo">{avisoUbic}</small>}
            <Mapa etiqueta="Mapa para elegir la ubicación del club" centro={punto ?? ubicacion} zoom={punto ? 15 : 12} punto={punto} onPunto={(c) => ponerPunto(c)} alto={240} />
            <small>{punto ? `Punto elegido: ${punto.lat.toFixed(5)}, ${punto.lng.toFixed(5)}. Toca el mapa para moverlo.` : 'Toca el mapa para marcar dónde está el club.'}</small>
            {err('ubicacion')}
          </fieldset>

          <label className="campo"><span>Dirección</span>
            <input value={direccion} maxLength={200} placeholder="Calle y número" onChange={(e) => setDireccion(e.target.value)} aria-invalid={intentado && !!errores.direccion} />{err('direccion')}</label>
          <label className="campo"><span>Municipio</span>
            <input value={municipio} maxLength={80} onChange={(e) => setMunicipio(e.target.value)} aria-invalid={intentado && !!errores.municipio} />{err('municipio')}</label>

          {!inicial && duplicados.length > 0 && (
            <div className="duplicados" role="region" aria-label="Posibles duplicados">
              <strong>¿Es alguno de estos clubes?</strong>
              <small>Ya hay clubes con nombre parecido o a menos de 300 m. Si es el tuyo, no lo dupliques.</small>
              {duplicados.map(({ club, motivo, km: d }) => (
                <div key={club.id} className="fila">
                  <span className="fila-texto"><strong>{club.nombre}</strong><small>{club.municipio} · a {km(d)} · {motivo === 'cerca' ? 'está muy cerca' : motivo === 'nombre' ? 'nombre parecido' : 'mismo nombre y lugar'}</small></span>
                  <Link className="btn sec peq" to={`/clubes/${club.id}`}>Es este</Link>
                </div>
              ))}
              {hayExacto && <small role="alert" className="error-campo">Ya existe un club con ese nombre en ese sitio: no se puede crear otro igual.</small>}
              <label className="fila-sep" style={{ cursor: 'pointer' }}>
                <span>No es ninguno de estos: crear club nuevo</span>
                <input type="checkbox" checked={confirmaNuevo} onChange={(e) => setConfirmaNuevo(e.target.checked)} style={{ width: 22, minHeight: 22 }} disabled={hayExacto} />
              </label>
            </div>
          )}

          <div className="dos">
            <label className="campo"><span>Nº de pistas</span>
              <input type="number" inputMode="numeric" min={1} max={60} value={pistas} onChange={(e) => setPistas(e.target.value)} />{err('pistas')}</label>
            <label className="campo"><span>Tipo</span>
              <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoClub)}>{TIPOS_CLUB.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>
          </div>
          <label className="campo"><span>Superficie (opcional)</span>
            <input list="superficies-club" value={superficie} maxLength={30} onChange={(e) => setSuperficie(e.target.value)} />
            <datalist id="superficies-club">{SUPERFICIES_CLUB.map((s) => <option key={s} value={s} />)}</datalist>{err('superficie')}</label>
          <fieldset className="campo">
            <legend>Servicios</legend>
            <div className="filtros">
              {SERVICIOS_CLUB.map((s) => {
                const on = servicios.includes(s.id)
                return <button key={s.id} type="button" className={`chip${on ? ' activa' : ''}`} aria-pressed={on} onClick={() => setServicios(on ? servicios.filter((x) => x !== s.id) : [...servicios, s.id])}>{s.nombre}</button>
              })}
            </div>
          </fieldset>
          <label className="campo"><span>Web del club (opcional)</span>
            <input type="url" inputMode="url" value={web} maxLength={200} placeholder="https://" onChange={(e) => setWeb(e.target.value)} />{err('web')}</label>
          <label className="campo"><span>Teléfono del club (opcional)</span>
            <input type="tel" inputMode="tel" value={telefono} maxLength={30} onChange={(e) => setTelefono(e.target.value)} />{err('telefono')}</label>
          {errorGuardar && <p className="aviso error" role="alert">{errorGuardar}</p>}
          {intentado && bloqueoDup && <small role="alert" className="error-campo">Confirma que no es ninguno de los clubes sugeridos.</small>}
          <button className="btn" disabled={guardando || hayExacto} onClick={() => void guardar()}>{guardando ? 'Guardando…' : inicial ? 'Guardar cambios' : 'Añadir club'}</button>
        </div>
      </div>
    </>
  )
}
