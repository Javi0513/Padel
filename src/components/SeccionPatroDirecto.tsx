import { ApartadoPatrocinadores, EditorPatrocinadores } from './EditorPatrocinadores'
import { Interruptor } from './ControlesEmision'
import type { AjustesPatroDirecto } from '../data/patrocinadores'
import type { Club } from '../lib/clubes'
import type { Patrocinador } from '../lib/patrocinadores'
import type { Tournament } from '../data/types'

/** Sección «Patrocinadores» de un directo: interruptor, de dónde salen los logos y, si son propios, su editor. */
export function SeccionPatroDirecto({ ajustes, onChange, permitido, club, torneos, efectivos }: {
  ajustes: AjustesPatroDirecto
  onChange(a: AjustesPatroDirecto): void
  permitido: boolean
  club?: Club
  /** Torneos entre los que se puede heredar (los que organizas y siguen vivos) */
  torneos: Tournament[]
  /** Logos que saldrán con estos ajustes (para mostrar la vista previa de los heredados) */
  efectivos: Patrocinador[]
}) {
  const valor = ajustes.fuente === 'propios' ? 'propios' : ajustes.torneoId ? `torneo:${ajustes.torneoId}` : 'club'
  const elegir = (v: string) => {
    if (v === 'propios') onChange({ ...ajustes, fuente: 'propios', torneoId: undefined })
    else if (v.startsWith('torneo:')) onChange({ ...ajustes, fuente: 'heredado', torneoId: v.slice(7) })
    else onChange({ ...ajustes, fuente: 'heredado', torneoId: undefined })
  }
  return (
    <div data-tour="emitir-patro" className="patro-editor">
      <strong>Patrocinadores</strong>
      <ApartadoPatrocinadores permitido={permitido} ayuda="Los logos salen como «Patrocinado por» en la retransmisión (espectadores, pantalla completa y grabaciones con marcador).">
        <Interruptor titulo="Mostrar patrocinadores" valor={ajustes.mostrar} onChange={(mostrar) => onChange({ ...ajustes, mostrar })} />
        <label className="campo"><span>Qué logos salen</span>
          <select value={valor} onChange={(e) => elegir(e.target.value)} aria-label="Origen de los logos">
            <option value="club">{club ? `Los del club ${club.nombre} (${club.patrocinadores?.length ?? 0})` : 'Los del club (este partido no tiene club del catálogo)'}</option>
            {torneos.map((t) => <option key={t.id} value={`torneo:${t.id}`}>Los del torneo «{t.nombre}»</option>)}
            <option value="propios">Subir logos solo para este directo</option>
          </select></label>
        {ajustes.fuente === 'propios'
          ? <EditorPatrocinadores lista={[...ajustes.propios]} onChange={(propios) => onChange({ ...ajustes, propios })} />
          : efectivos.length === 0
            ? <small>No hay logos en el origen elegido. Añádelos en el club o el torneo, o sube logos solo para este directo.</small>
            : (
              <ul className="patro-lista" aria-label="Logos que saldrán">
                {efectivos.map((p) => <li key={p.id} className="patro-item"><span className="patro-miniatura"><img src={p.url} alt={p.nombre ?? 'Logo'} /></span><span>{p.nombre ?? ''}</span></li>)}
              </ul>
            )}
      </ApartadoPatrocinadores>
    </div>
  )
}
