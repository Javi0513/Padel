import { APP_NAME, AUTOR, TITULAR } from '../brand'
import { Cabecera } from '../components/Comunes'

export function Terminos() {
  return (
    <>
      <Cabecera titulo="Términos de uso" atras />
      <div className="pagina">
        <p className="aviso">Borrador de ejemplo: este texto no es un documento legal definitivo.</p>
        <section className="tarjeta texto-legal">
          <h2>1. Titular y objeto</h2>
          <p>{APP_NAME} es una aplicación de {AUTOR}, marca de {TITULAR}, titular y editor de la aplicación. Es un prototipo para encontrar jugadores, organizar partidos y seguir torneos de pádel.</p>
          <h2>2. Cuenta y datos</h2>
          <p>En esta versión de prueba, tu cuenta y tus datos se guardan únicamente en este dispositivo. Tu contraseña nunca se almacena en claro.</p>
          <h2>3. Uso aceptable</h2>
          <p>Te comprometes a usar la aplicación con respeto hacia el resto de jugadores y a facilitar información veraz sobre tu nivel de juego.</p>
          <h2>4. Responsabilidad</h2>
          <p>La práctica deportiva es responsabilidad de cada jugador. El servicio se ofrece «tal cual», sin garantías, mientras sea un prototipo.</p>
          <h2>5. Cambios</h2>
          <p>Estos términos pueden cambiar antes del lanzamiento definitivo.</p>
        </section>
      </div>
    </>
  )
}
