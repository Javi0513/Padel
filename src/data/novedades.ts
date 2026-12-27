/**
 * Novedades de cada versión, de la más nueva a la más antigua. Se muestran con una animación rápida
 * al abrir la app tras actualizar (ver lib/novedades.ts). Al publicar una versión nueva, añade su
 * entrada ARRIBA: versión, fecha ISO, título corto y 2-4 puntos en lenguaje de usuario.
 */
export interface Novedad {
  version: string
  /** AAAA-MM-DD */
  fecha: string
  titulo: string
  puntos: string[]
}

export const NOVEDADES: Novedad[] = [
  {
    version: '0.30.0',
    fecha: '2026-12-27',
    titulo: 'Precio por pista en las reservas',
    puntos: [
      'Club y Club Pro incluyen reservas en hasta 4 pistas; cada pista extra cuesta +5 €/mes o +50 €/año.',
      'Durante la prueba de 14 días puedes activar las reservas en todas tus pistas.',
      'En la configuración de reservas ves tu contador, eliges qué pistas cuentan y puedes contratar más.',
    ],
  },
  {
    version: '0.29.0',
    fecha: '2026-12-27',
    titulo: 'Reservas de pista',
    puntos: [
      'Reserva pista desde la página del club: elige día, duración y hora, con el precio a la vista, y cancela desde «Mis reservas» dentro del plazo.',
      'Pagas directamente al club (en recepción, Bizum, transferencia o su enlace de pago). Palazo no cobra ni guarda tu dinero.',
      'Si gestionas un club: configura pistas, horario, tarifas y formas de pago, y lleva el cuadrante del día con cobros y bloqueos (planes Club y Club Pro, con el club verificado).',
    ],
  },
  {
    version: '0.28.0',
    fecha: '2026-12-17',
    titulo: 'Descargar mis datos',
    puntos: [
      'Nuevo botón «Descargar mis datos» en Perfil: te llevas un archivo con tu perfil, partidos, torneos, amigos, chats que has escrito, logros y más.',
      'También puedes bajarte tus partidos en CSV para abrirlos en Excel. De los demás jugadores solo aparece su nombre.',
    ],
  },
  {
    version: '0.27.0',
    fecha: '2026-12-17',
    titulo: 'Imprimir el torneo y garantía de torneo',
    puntos: [
      'Nuevo botón «Imprimir cuadro y horarios» en cada torneo: una hoja A4 con las parejas, el cuadro o los grupos y el calendario por turno y pista, con casillas para anotar a mano los resultados. Tu plan B en papel.',
      'Garantía de torneo: plan B en papel, contacto directo el día del torneo, sin permanencia y tu primer torneo dentro de la prueba. La ves en Planes.',
      'Nueva página «Quién hay detrás de Palazo», desde Perfil y Planes: quién hace la app, cómo trabaja y qué pasa con tus datos.',
    ],
  },
  {
    version: '0.26.0',
    fecha: '2026-12-16',
    titulo: 'Jugadas por enlace',
    puntos: [
      'Comparte una jugada con tu coach pegando el enlace de tu vídeo (YouTube oculto, Google Drive, iCloud...): Palazo ya no guarda tu vídeo, solo el enlace.',
      'Tu coach la ve como tarjeta con «Abrir vídeo» y la comenta igual que antes; las jugadas anteriores se siguen viendo.',
    ],
  },
  {
    version: '0.25.0',
    fecha: '2026-12-16',
    titulo: 'Demo sin registro',
    puntos: [
      'Ya puedes probar Palazo sin crear cuenta: «Ver la demo sin registrarme» en la pantalla de entrada abre una demo con datos de ejemplo.',
      'En la demo no se guarda nada fuera de tu navegador y puedes reiniciarla cuando quieras desde Perfil; si te gusta, «Crear mi cuenta gratis» te lleva al registro.',
    ],
  },
  {
    version: '0.24.0',
    fecha: '2026-12-15',
    titulo: 'Coach',
    puntos: [
      'Si das clases, activa «Soy coach» en Perfil: ficha pública, enlace y QR para que tus alumnos se unan, grupos con chat y avisos, y una agenda de clases con repetición semanal y pase de lista.',
      'Sigue a cada alumno: nivel, fiabilidad, partidos del mes y evolución; guarda notas privadas, asigna ejercicios y comenta sus jugadas en vídeo.',
      'Como alumno, «Mi coach» reúne tus próximas clases (Voy / No voy), ejercicios y notas; en Inicio verás tus próximas clases.',
      'Gratis hasta 5 alumnos; el plan Coach (9,99 €/mes o 99 €/año) los quita y se prueba 14 días gratis. Va incluido si un club con plan te añade.',
    ],
  },
  {
    version: '0.23.0',
    fecha: '2026-12-15',
    titulo: 'Prueba gratis para clubes',
    puntos: [
      'Si gestionas un club, prueba Club o Club Pro 14 días gratis desde Planes: eliges tu club, confirmas y se activa al momento, sin tarjeta.',
      'Ves el plan de tu club (desde cuándo, hasta cuándo y los días que quedan) en la página del club y en Perfil → Cuenta, con aviso cuando quedan 3 días o menos.',
      'Cada club y cada persona tiene una prueba. Si ya la usaste, el botón pasa a «Contratar» y te prepara la solicitud por correo.',
    ],
  },
  {
    version: '0.22.0',
    fecha: '2026-12-15',
    titulo: 'Tu plan, con fechas',
    puntos: [
      'Ves desde cuándo y hasta cuándo tienes tu plan, en Perfil → Cuenta y en la pantalla de planes.',
      'Si tienes Pro o una prueba, te decimos cuántos días te quedan; en la prueba te avisamos cuando queden 3 días o menos.',
      'Si tu Pro ya terminó, ves la fecha en que terminó. También ves cuándo creaste tu cuenta.',
    ],
  },
  {
    version: '0.21.0',
    fecha: '2026-12-15',
    titulo: 'Patrocinadores en el directo',
    puntos: [
      'Sube hasta 8 logos de patrocinadores y salen como «Patrocinado por» en tu directo, en rotación y sin tapar el marcador ni los botones.',
      'Los clubes ponen los suyos en la página del club; cada torneo los hereda y puede personalizarlos. En Emitir eliges qué logos salen en ese directo.',
      'Los ven los espectadores, la pantalla completa y la tele del bar, y salen en la esquina de las grabaciones con marcador.',
      'Es una función de Pro y de los clubes con plan Club o Club Pro.',
    ],
  },
  {
    version: '0.20.0',
    fecha: '2026-12-14',
    titulo: 'Tu cuenta',
    puntos: [
      'Nueva sección «Cuenta» en Perfil: ves el correo con el que te registraste, tus dispositivos y cierras sesión desde un solo sitio.',
      'Puedes cambiar tu contraseña cuando quieras, con el ojo para comprobar lo que escribes.',
      'Puedes cambiar tu correo: te enviamos un enlace al nuevo y conservas tu plan Pro, tu nivel, tus partidos y tus amigos.',
    ],
  },
  {
    version: '0.19.0',
    fecha: '2026-12-14',
    titulo: 'Directo para muchos espectadores',
    puntos: [
      'Los clubes con plan Club Pro pueden emitir un directo para hasta 300 espectadores a la vez, con un cupo de 600 horas de espectador al mes.',
      'Club y Club Pro ya tienen precio anual: Club 290 €/año y Club Pro 490 €/año; ahorras un 17 % frente a pagar cada mes.',
      'Club Pro baja a 49 €/mes. El selector Mensual/Anual de Planes cambia ahora también los precios de los clubes.',
    ],
  },
  {
    version: '0.18.1',
    fecha: '2026-12-14',
    titulo: 'Sin dobles partidos en el calendario',
    puntos: [
      'Si un jugador está en dos categorías del mismo torneo, el calendario ya no le pone dos partidos en el mismo turno.',
      'Al avanzar el cuadro, los partidos se recolocan respetando también a los jugadores que ya se conocen.',
    ],
  },
  {
    version: '0.18.0',
    fecha: '2026-12-14',
    titulo: 'Categorías en un mismo torneo',
    puntos: [
      'Un solo torneo con varias categorías: Masculino, Femenino, Mixto y niveles (2ª, 3ª, A, B…), cada una con su formato, plazas, cuadro y campeón.',
      'Al inscribirte eliges una o varias categorías y respetas sus plazas; el organizador puede mover una pareja de categoría antes de empezar.',
      'El calendario reparte los partidos de todas las categorías por las mismas pistas sin solaparse, con filtro por categoría y su chip en cada partido.',
      'Los torneos de siempre se ven y funcionan igual. El límite de jugadores de tu plan cuenta el total del torneo, no cada categoría.',
    ],
  },
  {
    version: '0.17.0',
    fecha: '2026-12-12',
    titulo: 'Planes Gratis y Pro',
    puntos: [
      'Ya hay planes: Gratis (todo lo social y de juego) y Pro por 4,99 €/mes o 39,99 €/año, con 7 días de prueba sin tarjeta.',
      'Gratis permite 2 torneos activos, 1 peña, 3 retos a la vez y 5 jugadas guardadas por partido; Pro lo quita todo y añade estadísticas avanzadas en tu Perfil.',
      'Tu cuenta Gratis se puede abrir en 2 dispositivos a la vez (5 con Pro). En Perfil → Mis dispositivos ves dónde y cierras sesión en los demás.',
      'Toca el «PRO» de la cabecera para ver los planes y compararlos. Sin letra pequeña: al acabar la prueba vuelves a Gratis, sin cobro.',
    ],
  },
  {
    version: '0.16.0',
    fecha: '2026-12-11',
    titulo: 'Tutoriales y guía de uso',
    puntos: [
      'Recorridos guiados que resaltan cada botón y te explican paso a paso cómo usar Palazo.',
      'Si acabas de llegar, te enseñamos lo esencial; si ya eras de la casa, verás cómo funciona cada novedad con «Ver cómo funciona».',
      'Toda la Guía de uso en Perfil (o con el botón «?» de Inicio): guías por apartado y tutoriales de cada versión, para repetirlos cuando quieras.',
      'Arreglo en Clubes: la estrella de favorito vuelve a quedar a la derecha de cada club.',
    ],
  },
  {
    version: '0.15.0',
    fecha: '2026-12-10',
    titulo: 'Clubes',
    puntos: [
      'Nuevo catálogo de clubes con mapa: encuentra el más cercano, mira sus pistas y servicios, y toca «Cómo llegar».',
      'Sigue tus clubes y recibe un aviso cuando haya un partido abierto de tu nivel o un torneo nuevo allí.',
      '¿Falta el tuyo? Propónlo con tu ubicación o buscando la dirección; al crear un partido o un torneo eliges el club de la lista.',
      'Cada club tiene su ranking de los últimos 90 días, sus jugadores habituales y nuevos logros: Trotamundos y De la casa.',
    ],
  },
  {
    version: '0.14.0',
    fecha: '2026-12-10',
    titulo: 'Retos y logros',
    puntos: [
      'Reta a un amigo o a alguien de tu peña a una pareja contra pareja: si acepta y completáis las cuatro plazas, se crea el partido con su chat.',
      'En cada ficha verás vuestro cara a cara y, si pierdes un reto, podrás pedir la revancha.',
      'Nuevos logros con medallas de bronce, plata y oro: míralos en Perfil y compártelos como historia al conseguirlos.',
    ],
  },
  {
    version: '0.13.1',
    fecha: '2026-12-10',
    titulo: 'Ver la contraseña',
    puntos: [
      'Toca el ojo de los campos de contraseña para ver lo que escribes y evitar errores.',
      'Funciona al entrar, al crear tu cuenta y al cambiar la contraseña.',
    ],
  },
  {
    version: '0.13.0',
    fecha: '2026-12-09',
    titulo: 'Amigos y peñas',
    puntos: [
      'Añade amigos con su QR o buscándolos por nombre, e invítalos a tus partidos abiertos.',
      'Escribe mensajes directos a tus amigos desde la nueva pantalla Mensajes.',
      'Crea tu peña: ranking interno, partidos solo para la peña y chat de grupo.',
      'Las invitaciones a partidos, peñas y ligas te esperan en Inicio para aceptarlas o rechazarlas.',
    ],
  },
  {
    version: '0.12.0',
    fecha: '2026-12-09',
    titulo: 'Chat en partidos y torneos',
    puntos: [
      'Chatea con los jugadores de tu partido abierto y con los inscritos de tu torneo.',
      'Respuestas rápidas: «Llevo bolas», «Llego 5 min tarde», «¿Qué pista?» y «¡Allí estoy!».',
      'Avisos de mensajes nuevos en el móvil (los puedes quitar desde tu perfil).',
    ],
  },
  {
    version: '0.11.0',
    fecha: '2026-12-08',
    titulo: 'Avisos en el móvil',
    puntos: [
      'Recibe un aviso en el móvil cuando te piden confirmar un resultado o cambia uno de tus partidos.',
      'Elige qué avisos quieres desde tu perfil: confirmaciones, partidos abiertos y torneos.',
      'Comparte tus resultados como historia de Instagram.',
    ],
  },
  {
    version: '0.10.0',
    fecha: '2026-12-08',
    titulo: 'Resultados confirmados',
    puntos: [
      'Ahora el rival confirma los partidos competitivos antes de que cambie el nivel.',
      'Si no responde en 72 h, el resultado se confirma solo.',
      'Puedes avisar si un resultado no es correcto, y quien lo registró lo corrige o lo anula.',
    ],
  },
  {
    version: '0.9.2',
    fecha: '2026-12-07',
    titulo: 'Novedades al actualizar',
    puntos: [
      'Cuando Palazo se actualiza, te enseñamos al instante qué ha cambiado.',
      'Puedes repasar todas las novedades cuando quieras desde tu perfil.',
      'Si prefieres no verlas, las desactivas en un toque.',
    ],
  },
  {
    version: '0.9.1',
    fecha: '2026-12-07',
    titulo: 'Tu ciudad, sin escribirla',
    puntos: [
      'Al usar tu ubicación, Palazo rellena tu ciudad automáticamente.',
      'Arreglada la barra superior del iPhone: ya no tapa ni se mezcla con la app.',
    ],
  },
  {
    version: '0.9.0',
    fecha: '2026-12-07',
    titulo: 'Todos los formatos de torneo',
    puntos: [
      'Torneos abiertos con parejas equilibradas por nivel.',
      'Fase de grupos con cuadro final y cuadro de consolación.',
      'Cuadros simétricos y más fáciles de leer.',
      'Cuentas reales y datos compartidos entre jugadores: el servidor ya está activo.',
    ],
  },
  {
    version: '0.8.0',
    fecha: '2026-12-07',
    titulo: 'Una entrada con estilo',
    puntos: [
      'Nueva animación al abrir la app, con su propio sonido.',
      'Puedes saltarla con un toque, o apagarla y quitar el sonido en tu perfil.',
    ],
  },
  {
    version: '0.7.0',
    fecha: '2026-12-06',
    titulo: 'Partidos programados',
    puntos: [
      'Programa un partido y comparte enlaces distintos para familia, equipo y anotador.',
      'Cada persona ve justo lo que necesita: seguir el marcador o apuntar los puntos.',
      'Controles flotantes durante la emisión para no perder de vista el partido.',
    ],
  },
  {
    version: '0.6.0',
    fecha: '2026-12-06',
    titulo: 'En cualquier pantalla',
    puntos: [
      'Palazo se adapta a ordenador, tableta y móvil.',
      'Al girar la pantalla, todo se recoloca sin cortes.',
    ],
  },
  {
    version: '0.5.0',
    fecha: '2026-12-05',
    titulo: 'Cuentas y datos compartidos',
    puntos: [
      'Preparados para crear tu cuenta y guardar tus datos en la nube.',
      'Partidos, torneos y rankings compartidos entre todos los jugadores.',
    ],
  },
]
