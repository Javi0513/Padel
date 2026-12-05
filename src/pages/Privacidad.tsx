import { Link } from 'react-router-dom'
import { APP_NAME, AUTOR, TITULAR, CONTACTO } from '../brand'
import { Cabecera } from '../components/Comunes'

export function Privacidad() {
  return (
    <>
      <Cabecera titulo="Privacidad" atras />
      <div className="pagina">
        <p className="aviso">Borrador de ejemplo: este texto no es un documento legal definitivo.</p>
        <section className="tarjeta texto-legal">
          <h2>1. Titular</h2>
          <p>{APP_NAME} es una aplicación de {AUTOR}, marca de {TITULAR}, responsable del tratamiento de los datos. Contacto: {CONTACTO}.</p>
          <h2>2. Prototipo y datos</h2>
          <p>Esta versión es un prototipo: tu cuenta, tu perfil y tus partidos se guardan únicamente en este dispositivo (almacenamiento local del navegador). No se envían a ningún servidor.</p>
          <h2>3. Qué datos se tratan</h2>
          <p>Nombre, email, ciudad, nivel y preferencias de juego que introduces. La contraseña no se guarda en claro. La ubicación solo se usa si lo autorizas, para mostrar jugadores cercanos.</p>
          <h2>4. Tus derechos</h2>
          <p>Puedes editar tus datos desde el perfil y restablecerlos o borrarlos en cualquier momento eliminando los datos del sitio en tu navegador.</p>
          <h2>5. Cambios</h2>
          <p>Esta política cambiará antes del lanzamiento definitivo. Consulta también los <Link to="/terminos">términos de uso</Link>.</p>
        </section>
      </div>
    </>
  )
}
