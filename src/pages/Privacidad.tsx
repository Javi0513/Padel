import { Link } from 'react-router-dom'
import { APP_NAME, AUTOR, TITULAR, CONTACTO } from '../brand'
import { Cabecera } from '../components/Comunes'
import { modoRemoto } from '../lib/supabase'

export function Privacidad() {
  return (
    <>
      <Cabecera titulo="Privacidad" atras />
      <div className="pagina">
        <p className="aviso">Borrador de ejemplo: este texto no es un documento legal definitivo.</p>
        <section className="tarjeta texto-legal">
          <h2>1. Titular</h2>
          <p>{APP_NAME} es una aplicación de {AUTOR}, marca de {TITULAR}, responsable del tratamiento de los datos. Contacto: {CONTACTO}.</p>
          {modoRemoto ? (
            <>
              <h2>2. Dónde se guardan tus datos</h2>
              <p>En esta versión con servidor, tu cuenta, tu perfil (con tu ubicación aproximada, redondeada a unos 1 km), tus partidos, inscripciones y torneos se guardan en Supabase, en servidores de la Unión Europea. Los vídeos que grabes se guardan solo en tu dispositivo y no se suben a ningún servidor. Una copia de los datos también queda en la memoria del navegador para que la app funcione más rápido.</p>
            </>
          ) : (
            <>
              <h2>2. Prototipo y datos</h2>
              <p>Esta versión es un prototipo: tu cuenta, tu perfil y tus partidos se guardan únicamente en este dispositivo (almacenamiento local del navegador). No se envían a ningún servidor.</p>
            </>
          )}
          <h2>3. Qué datos se tratan</h2>
          <p>Nombre, email, ciudad, nivel y preferencias de juego que introduces. La contraseña no se guarda en claro. La ubicación solo se usa si lo autorizas, para mostrar jugadores cercanos.</p>
          <h2>4. Tus derechos</h2>
          {modoRemoto ? (
            <p>Puedes editar tus datos desde el perfil y borrar tu cuenta en cualquier momento desde «Borrar mi cuenta». Se eliminan tu perfil, tus inscripciones, los partidos abiertos que creaste y los torneos que organizas. Los partidos ya jugados se conservan para los demás jugadores con tu identidad anonimizada («Jugador eliminado»). Los demás jugadores ven tu nombre, ciudad, nivel y estadísticas, pero nunca tu email. Puedes descargar una copia de tus datos desde Perfil → Descargar mis datos.</p>
          ) : (
            <p>Puedes editar tus datos desde el perfil y restablecerlos o borrarlos en cualquier momento eliminando los datos del sitio en tu navegador. Puedes descargar una copia de tus datos desde Perfil → Descargar mis datos.</p>
          )}
          <h2>5. Cambios</h2>
          <p>Esta política cambiará antes del lanzamiento definitivo. Consulta también los <Link to="/terminos">términos de uso</Link>.</p>
        </section>
      </div>
    </>
  )
}
