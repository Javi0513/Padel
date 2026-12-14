import { useState } from 'react'
import { Cabecera, Hoja } from '../components/Comunes'
import { TituloSeccion } from '../components/TituloSeccion'
import { Tarjeta } from '../components/Tarjeta'
import { PuntoChat } from '../components/BotonChat'
import { useMapaNoLeidos } from '../data/chat'
import { useToast } from '../components/Toast'
import { crearTorneo } from '../data/acciones'
import { useClubes } from '../data/clubes'
import { resolverValorClub, SelectorClub, SIN_CLUB, valorClubValido, type ValorClub } from '../components/SelectorClub'
import { usePlan, useUbicacion, useYo } from '../hooks'
import { mostrarLimite } from '../data/limites'
import { esTorneoActivo, puedeCrearTorneo } from '../lib/planes'
import { clubExentoDePlan } from '../lib/clubes'
import { useStore } from '../data/store'
import { useLocation, useNavigate } from 'react-router-dom'
import { aInputFecha, desdeInputs, fechaCorta } from '../lib/formato'
import { MAX_PISTAS, MAX_RONDAS, NOMBRE_FORMATO, PUNTOS_OPCIONES, configSocialPorDefecto, esFormatoSocial, validarConfig } from '../lib/formatosSociales'
import { GRUPOS_FORMATO, INFO_FORMATO, NOMBRE_SEXO, esParejasFijas, jueganPorSets, textoNivel, tieneCuadro } from '../lib/formatosTorneo'
import { DURACIONES_PARTIDO, MAX_PISTAS_TORNEO, validarHorario } from '../lib/horarios'
import { JUEGOS_OPCIONES, NOMBRE_REGLAS } from '../lib/reglasPartido'
import { CLASIFICAN_OPCIONES, CONFIG_ABIERTO_DEFECTO, esFormatoGrupos } from '../lib/torneoAbierto'
import { EditorCategorias, aBorradorCategoria, errorBorrador, nuevoBorrador, type BorradorForm } from '../components/Categorias'
import { crearCategorias, jugadoresDeTorneo, validarCategorias, variasCategorias } from '../lib/categorias'
import type { CategoriaSexo, ConfigAbierto, ConfigSocial, EstadoTorneo, FormatoTorneo, OpcionesTorneo, ReglasPartido, Tournament } from '../data/types'

const SECCIONES: { estado: EstadoTorneo; titulo: string }[] = [
  { estado: 'en_curso', titulo: 'En curso' },
  { estado: 'inscripcion', titulo: 'Inscripción abierta' },
  { estado: 'finalizado', titulo: 'Finalizados' },
]

export function TarjetaTorneo({ t }: { t: Tournament }) {
  const sinLeer = useMapaNoLeidos()
  const multi = variasCategorias(t)
  return (
    <Tarjeta to={`/torneos/${t.id}`}>
      <div className="fila-sep">
        <strong>{t.nombre} <PuntoChat n={sinLeer[`t:${t.id}`] ?? 0} /></strong>
        <span className="etiqueta">{multi ? `${t.categorias!.length} categorías` : NOMBRE_FORMATO[t.formato]}</span>
      </div>
      <small>{fechaCorta(t.fecha)} · {t.club}</small>
      {multi ? <small>{t.categorias!.map((c) => c.nombre).join(' · ')} · {jugadoresDeTorneo(t).length} jugadores</small> : <small>{textoNivel(t)} · {esFormatoSocial(t.formato) && t.formato !== 'rey' ? `${t.estado === 'inscripcion' ? t.sueltos.length : (t.participantesSociales?.length ?? 0)} jugadores · ${t.configSocial?.pistas ?? 1} pistas` : `${t.parejas.length} parejas${t.sueltos.length ? ` · ${t.sueltos.length} sueltos` : ''}`}</small>}
    </Tarjeta>
  )
}

export function Torneos() {
  const { torneos } = useStore()
  const loc = useLocation()
  const crearEn = (loc.state as { crearEn?: string } | null)?.crearEn
  const [crear, setCrear] = useState(!!crearEn)
  return (
    <>
      <Cabecera titulo="Torneos" accion={<button className="btn peq" onClick={() => setCrear(true)} data-tour="torneos-crear">+ Crear</button>} />
      <div className="pagina" data-tour="torneos-lista">
        {SECCIONES.map((s) => {
          const ts = torneos.filter((t) => t.estado === s.estado)
          if (!ts.length) return null
          return (
            <section key={s.estado} className="pagina" style={{ padding: 0 }} aria-label={s.titulo}>
              <TituloSeccion className="sec">{s.titulo}</TituloSeccion>
              {ts.map((t) => <TarjetaTorneo key={t.id} t={t} />)}
            </section>
          )
        })}
      </div>
      {crear && <FormularioTorneo clubInicial={crearEn} onCerrar={() => setCrear(false)} />}
    </>
  )
}

function FormularioTorneo({ onCerrar, clubInicial }: { onCerrar: () => void; clubInicial?: string }) {
  const { clubes, seguidos } = useClubes()
  const { ubicacion } = useUbicacion()
  const toast = useToast()
  const nav = useNavigate()
  const [nombre, setNombre] = useState('')
  const [formato, setFormato] = useState<FormatoTorneo>('eliminatoria')
  const [fecha, setFecha] = useState(aInputFecha(new Date(Date.now() + 14 * 86400000)))
  const [club, setClub] = useState<ValorClub>(() => {
    const c = clubes.find((x) => x.id === (clubInicial ?? seguidos[0]))
    return c ? { clubId: c.id, texto: c.nombre } : SIN_CLUB
  })
  const plan = usePlan()
  const yo = useYo()
  const { torneos } = useStore()
  const [categoria, setCategoria] = useState<'libre' | 'nivel'>('nivel')
  const [min, setMin] = useState(2)
  const [max, setMax] = useState(6)
  const [sexo, setSexo] = useState<CategoriaSexo>('libre')
  const [reglas, setReglas] = useState<ReglasPartido>({ formato: 'mejor3', puntoOro: false })
  const [tercer, setTercer] = useState(false)
  const [pistas, setPistas] = useState('')
  const [inicio, setInicio] = useState('')
  const [duracion, setDuracion] = useState(90)
  const [abierto, setAbierto] = useState<ConfigAbierto>(CONFIG_ABIERTO_DEFECTO)
  const [social, setSocial] = useState<ConfigSocial>(configSocialPorDefecto('americano'))
  const [multi, setMulti] = useState(false)
  const [claveCat, setClaveCat] = useState(3)
  const [cats, setCats] = useState<BorradorForm[]>([nuevoBorrador(1, 'Masculino 3ª'), nuevoBorrador(2, 'Femenino 3ª')])
  const errorCats = multi ? (validarCategorias(cats.map((c) => ({ nombre: c.nombre, plazas: c.plazas === '' ? undefined : Number(c.plazas) }))) ?? cats.map(errorBorrador).find(Boolean) ?? null) : null
  const esSocial = !multi && esFormatoSocial(formato)
  const fijas = multi || esParejasFijas(formato)
  const conGrupos = !multi && esFormatoGrupos(formato)
  const libre = formato === 'abierto' || categoria === 'libre'
  const errorSocial = esSocial ? validarConfig(formato, social) : null
  const horario = pistas !== '' && !esSocial && fijas ? { pistas: Number(pistas), ...(inicio ? { inicio } : {}), duracionMin: duracion } : undefined
  const errorHorario = horario ? validarHorario(horario) : null
  const valido = nombre.trim().length > 2 && (libre || min <= max) && !!fecha && !errorSocial && !errorHorario && !errorCats
  const num = (v: string) => (v === '' ? NaN : Number(v))
  return (
    <Hoja titulo="Crear torneo" onCerrar={onCerrar}>
      <label className="campo"><span>Nombre</span><input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Torneo de primavera" /></label>
      <label className="fila-sep" style={{ cursor: 'pointer' }} data-tour="torneo-multi">
        <span><strong>Varias categorías</strong><br /><small>Masculino, Femenino, Mixto, niveles… en un mismo torneo</small></span>
        <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
      </label>
      {multi && <EditorCategorias value={cats} onChange={setCats} siguienteClave={() => { setClaveCat((n) => n + 1); return claveCat }} />}
      {!multi && <>
      <label className="campo" data-tour="torneo-formato"><span>Formato</span>
        <select value={formato} onChange={(e) => {
          const f = e.target.value as FormatoTorneo
          setFormato(f)
          if (esFormatoSocial(f)) setSocial((c) => ({ ...configSocialPorDefecto(f), pistas: c.pistas, puntos: c.puntos }))
          if (f === 'abierto') setCategoria('libre')
          if (f === 'grupos') { setCategoria('nivel'); setAbierto((a) => ({ ...a, inscripcion: 'parejas' })) }
          if (f === 'abierto') setAbierto((a) => ({ ...a, inscripcion: 'ambas' }))
        }}>
          {GRUPOS_FORMATO.map((g) => (
            <optgroup key={g.titulo} label={g.titulo}>
              {g.formatos.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </optgroup>
          ))}
        </select></label>
      <small>{INFO_FORMATO[formato].descripcion}</small>
      </>}
      {esSocial && (
        <>
          <small>
            {formato === 'americano' && 'Parejas rotativas: cada jugador juega con compañeros distintos y suma los puntos que anota.'}
            {formato === 'mexicano' && 'Primera ronda al azar (o por nivel); después se empareja por clasificación: 1º+4º contra 2º+3º en cada pista.'}
          </small>
          <div className="dos">
            <label className="campo"><span>Pistas (1–{MAX_PISTAS})</span><input type="number" min={1} max={MAX_PISTAS} value={Number.isNaN(social.pistas) ? '' : social.pistas} onChange={(e) => setSocial({ ...social, pistas: num(e.target.value) })} /></label>
            <label className="campo"><span>Rondas (1–{MAX_RONDAS})</span><input type="number" min={1} max={MAX_RONDAS} value={Number.isNaN(social.rondas) ? '' : social.rondas} onChange={(e) => setSocial({ ...social, rondas: num(e.target.value) })} /></label>
          </div>
          <label className="campo"><span>Puntos por partido</span>
            <select value={PUNTOS_OPCIONES.includes(social.puntos) ? social.puntos : 'otro'} onChange={(e) => setSocial({ ...social, puntos: e.target.value === 'otro' ? 20 : Number(e.target.value) })}>
              {PUNTOS_OPCIONES.map((p) => <option key={p} value={p}>A {p} puntos</option>)}
              <option value="otro">Otro</option>
            </select></label>
          {!PUNTOS_OPCIONES.includes(social.puntos) && (
            <label className="campo"><span>Puntos (personalizado)</span><input type="number" min={1} max={99} value={Number.isNaN(social.puntos) ? '' : social.puntos} onChange={(e) => setSocial({ ...social, puntos: num(e.target.value) })} /></label>
          )}
          {formato === 'mexicano' && (
            <label className="fila-sep" style={{ cursor: 'pointer' }}>
              <span><strong>Primera ronda por nivel</strong><br /><small>Si no, se sortea al azar</small></span>
              <input type="checkbox" checked={!!social.primeraPorNivel} onChange={(e) => setSocial({ ...social, primeraPorNivel: e.target.checked })} style={{ width: 22, minHeight: 22 }} />
            </label>
          )}
          {errorSocial && <small role="alert" style={{ color: 'var(--peligro)' }}>{errorSocial}</small>}
        </>
      )}
      <div className="dos" data-tour="torneo-fecha">
        <label className="campo"><span>Fecha</span><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label>
        <SelectorClub valor={club} onChange={setClub} ubicacion={ubicacion} />
      </div>
      {fijas && !multi && (
        <>
          {formato === 'abierto' ? (
            <small>Sin categorías por nivel: cualquiera se inscribe y un jugador fuerte puede ir con uno más flojo.</small>
          ) : (
            <label className="campo"><span>Categoría por nivel</span>
              <select value={categoria} onChange={(e) => setCategoria(e.target.value as 'libre' | 'nivel')}>
                <option value="libre">Libre (cualquier nivel)</option>
                <option value="nivel">Por nivel (con rango)</option>
              </select></label>
          )}
          {!libre && (
            <div className="dos">
              <label className="campo"><span>Nivel mínimo</span><input type="number" min={1} max={7} step={0.5} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
              <label className="campo"><span>Nivel máximo</span><input type="number" min={1} max={7} step={0.5} value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
            </div>
          )}
          <label className="campo"><span>Categoría (solo informativa)</span>
            <select value={sexo} onChange={(e) => setSexo(e.target.value as CategoriaSexo)}>
              {(Object.keys(NOMBRE_SEXO) as CategoriaSexo[]).map((k) => <option key={k} value={k}>{NOMBRE_SEXO[k]}</option>)}
            </select></label>
        </>
      )}
      {conGrupos && (
        <>
          <label className="campo"><span>Inscripción</span>
            <select value={abierto.inscripcion} onChange={(e) => setAbierto({ ...abierto, inscripcion: e.target.value as ConfigAbierto['inscripcion'] })}>
              <option value="parejas">Solo por parejas (con compañero)</option>
              <option value="sueltos">Solo individual (parejas equilibradas por el organizador)</option>
              <option value="ambas">Ambas</option>
            </select></label>
          <label className="campo"><span>Si hay más de 8 parejas</span>
            <select value={abierto.grupos} onChange={(e) => setAbierto({ ...abierto, grupos: e.target.value as ConfigAbierto['grupos'] })}>
              <option value="dividir">Dividir en grupos equilibrados de 4 a 6</option>
              <option value="uno">Un solo grupo</option>
            </select></label>
          <label className="campo"><span>Pasan al cuadro final</span>
            <select value={abierto.clasifican} onChange={(e) => setAbierto({ ...abierto, clasifican: Number(e.target.value) as ConfigAbierto['clasifican'] })}>
              {CLASIFICAN_OPCIONES.map((n) => <option key={n} value={n}>{n === 0 ? 'Nadie: solo liguilla' : `Los mejores ${n}`}</option>)}
            </select></label>
        </>
      )}
      {!multi && jueganPorSets(formato) && (
        <>
          <label className="campo"><span>Formato de partido</span>
            <select value={reglas.formato} onChange={(e) => setReglas({ ...reglas, formato: e.target.value as ReglasPartido['formato'], ...(e.target.value === 'juegos' ? { juegos: reglas.juegos ?? 8 } : {}) })}>
              {(Object.keys(NOMBRE_REGLAS) as ReglasPartido['formato'][]).map((k) => <option key={k} value={k}>{NOMBRE_REGLAS[k]}</option>)}
            </select></label>
          {reglas.formato === 'juegos' && (
            <label className="campo"><span>Juegos del partido</span>
              <select value={reglas.juegos ?? 8} onChange={(e) => setReglas({ ...reglas, juegos: Number(e.target.value) })}>
                {JUEGOS_OPCIONES.map((j) => <option key={j} value={j}>A {j} juegos</option>)}
              </select></label>
          )}
          <label className="fila-sep" style={{ cursor: 'pointer' }}>
            <span><strong>Punto de oro</strong><br /><small>Con 40-40 se juega un único punto</small></span>
            <input type="checkbox" checked={reglas.puntoOro} onChange={(e) => setReglas({ ...reglas, puntoOro: e.target.checked })} style={{ width: 22, minHeight: 22 }} />
          </label>
        </>
      )}
      {!multi && tieneCuadro(formato) && (
        <label className="fila-sep" style={{ cursor: 'pointer' }}>
          <span><strong>Tercer y cuarto puesto</strong><br /><small>Partido entre los perdedores de las semifinales</small></span>
          <input type="checkbox" checked={tercer} onChange={(e) => setTercer(e.target.checked)} style={{ width: 22, minHeight: 22 }} />
        </label>
      )}
      {fijas && !esSocial && (
        <>
          <div className="dos">
            <label className="campo"><span>Pistas (opcional, 1–{MAX_PISTAS_TORNEO})</span><input type="number" min={1} max={MAX_PISTAS_TORNEO} value={pistas} onChange={(e) => setPistas(e.target.value)} placeholder="Sin definir" /></label>
            <label className="campo"><span>Hora de inicio (opcional)</span><input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} disabled={pistas === ''} /></label>
          </div>
          {pistas !== '' && (
            <label className="campo"><span>Duración orientativa por partido</span>
              <select value={duracion} onChange={(e) => setDuracion(Number(e.target.value))}>
                {DURACIONES_PARTIDO.map((d) => <option key={d} value={d}>{d} min</option>)}
              </select></label>
          )}
          {errorHorario && <small role="alert" style={{ color: 'var(--peligro)' }}>{errorHorario}</small>}
        </>
      )}
      <button className="btn" disabled={!valido || !valorClubValido(club, clubes)} onClick={() => {
        const clubGuardado = resolverValorClub(club, clubes)
        const activos = torneos.filter((x) => x.creador === yo.id && esTorneoActivo(x.estado)).length
        const exento = clubExentoDePlan(clubes.find((c) => c.id === clubGuardado.clubId))
        if (!puedeCrearTorneo(plan.plan, activos, exento)) { mostrarLimite('torneos'); return }
        const opciones: OpcionesTorneo | undefined = fijas
          ? {
            sexo,
            ...(jueganPorSets(formato) ? { reglas: { ...reglas, ...(reglas.formato === 'juegos' ? {} : { juegos: undefined }) } } : {}),
            ...(tieneCuadro(formato) && tercer ? { tercerPuesto: true } : {}),
            ...(horario ? { horario } : {}),
          }
          : undefined
        if (opciones?.reglas && opciones.reglas.juegos === undefined) delete opciones.reglas.juegos
        const categorias = multi ? crearCategorias(cats.map(aBorradorCategoria)) : undefined
        const t = crearTorneo({
          ...(categorias ? { categorias, ...(horario ? { horario } : {}) } : {}),
          nombre: nombre.trim(), formato: categorias ? categorias[0].formato : formato, fecha: desdeInputs(fecha, '10:00'), club: clubGuardado.club, ...(clubGuardado.clubId ? { clubId: clubGuardado.clubId } : {}),
          nivelMin: libre || multi ? 1 : min, nivelMax: libre || multi ? 7 : max,
          ...(esSocial ? { configSocial: social } : {}),
          ...(conGrupos ? { configAbierto: abierto } : {}),
          ...(opciones && !multi ? { opciones } : {}),
        })
        toast('Torneo creado')
        onCerrar()
        nav(`/torneos/${t.id}`)
      }}>Crear torneo</button>
    </Hoja>
  )
}
