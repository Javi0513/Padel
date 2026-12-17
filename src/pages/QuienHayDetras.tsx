import { Link } from 'react-router-dom'
import { APP_NAME, AUTOR, AUTOR_LOGO, FOTO_AUTOR, TITULAR } from '../brand'
import { Cabecera } from '../components/Comunes'
import { GarantiaLista } from '../components/GarantiaTorneo'
import { NOVEDADES } from '../data/novedades'
import { GARANTIA_TORNEO } from '../lib/planes'
import { modoRemoto } from '../lib/supabase'

/** #/quien-hay-detras: quién hace Palazo, cómo trabaja, qué pasa con tus datos y la garantía de torneo. Pública (también sin sesión y en la demo). */
export function QuienHayDetras() {
  const base = import.meta.env.BASE_URL
  return (
    <>
      <Cabecera titulo="Quién hay detrás" atras />
      <div className="pagina quien">
        <section className="tarjeta quien-persona" data-tour="quien-persona">
          <div className="quien-fotos">
            <img src={`${base}${AUTOR_LOGO}`} alt={AUTOR} width={64} height={64} />
            {FOTO_AUTOR && <img className="quien-foto" src={`${base}${FOTO_AUTOR}`} alt={TITULAR} width={64} height={64} />}
          </div>
          <p><strong>{APP_NAME} lo hace una persona: {TITULAR} ({AUTOR}).</strong></p>
          <p>Es un proyecto independiente, sin inversores. Lo que ves lo decido y lo cuido yo.</p>
        </section>

        <section className="tarjeta">
          <h2 className="quien-h">Cómo trabajo</h2>
          <p>Saco versiones con frecuencia: ya van {NOVEDADES.length}, y la actual es la {__APP_VERSION__.split(' · ')[0]}. En cada una te cuento las novedades y te dejo un tutorial dentro de la app.</p>
        </section>

        <section className="tarjeta">
          <h2 className="quien-h">Tus datos</h2>
          <p>{modoRemoto
            ? 'Tu cuenta, tu perfil, tus partidos, inscripciones y torneos se guardan en Supabase, en servidores de la Unión Europea.'
            : 'En esta versión de prueba tus datos se guardan solo en este dispositivo y no se envían a ningún servidor.'} <Link to="/privacidad">Leer la privacidad</Link>.</p>
          <p>Si algún día Palazo cierra, avisaré con al menos 30 días y podrás llevarte tus datos. De hecho, ya puedes: <Link to="/perfil">Perfil → Descargar mis datos</Link>.</p>
        </section>

        <section className="tarjeta" data-tour="quien-garantia">
          <h2 className="quien-h">{GARANTIA_TORNEO.titulo}</h2>
          <GarantiaLista />
        </section>
      </div>
    </>
  )
}
