/**
 * Tutoriales guiados de Palazo: «Bienvenida» (usuarios nuevos), una guía por apartado (Perfil → Guía de uso) y un tutorial
 * por cada versión con novedades. Un paso resalta un elemento real de la interfaz (`data-tour="..."` en el código).
 *
 * CÓMO AÑADIR EL TUTORIAL DE UNA VERSIÓN NUEVA (obligatorio al publicar, ver también src/data/README.md):
 *  1. Si hay una pantalla o botón nuevo, ponle `data-tour="nombre-corto"` (en `Tarjeta` es la prop `tour`).
 *  2. Añade los pasos nuevos al catálogo `PASOS` (id con forma `apartado.accion`): `ruta` si hay que navegar,
 *     `objetivo: sel('nombre-corto')`, `titulo`, `texto` (máx. 2 frases), `accion` si hay que abrir una hoja,
 *     `requiere` si depende del servidor, de la sesión o del dispositivo, `opcional` si el elemento puede no existir.
 *  3. Si cambia un apartado, actualiza el paso o la guía (`guia-*`) correspondiente: no dupliques textos,
 *     los tutoriales de versión reutilizan los ids de los pasos de las guías.
 *  4. Añade el tutorial de la versión al principio de `VERSIONES` (id `v<versión>`, `version`, `titulo`, `resumen`, `pasos`).
 *  5. Si la versión solo arregla errores o no se puede enseñar, no hagas tutorial: añádela a `SIN_TUTORIAL` con el motivo.
 *  Los tests (src/data/tutoriales.test.ts) fallan si la versión de package.json tiene entrada en novedades.ts pero ni
 *  tutorial ni motivo, y si algún `objetivo` no existe como `data-tour` en src/.
 */
import { pulsar, type AccionPaso, type CatalogoPasos, type PasoTutorial, type Tutorial } from '../lib/tutorial'

const sel = (nombre: string) => `[data-tour="${nombre}"]`

const CERRAR_HOJA = () => { pulsar('hoja-cerrar') }

/** Cambia a una pestaña de Jugar. */
const enPestana = (id: 'cerca' | 'abiertos' | 'emparejar'): AccionPaso => ({
  clave: `jugar-${id}`,
  abrir: () => pulsar(`jugar-tab-${id}`),
  cerrar: () => {},
})

/** Abre una hoja pulsando su botón y la cierra al salir. */
const hoja = (clave: string, boton: string): AccionPaso => ({ clave, abrir: () => pulsar(boton), cerrar: CERRAR_HOJA })

/** Rellena con una sugerencia de parejas y abre «Registrar resultado». */
const hojaRegistrar: AccionPaso = {
  clave: 'emparejar-registrar',
  abrir: () => {
    pulsar('jugar-tab-emparejar')
    if (!document.querySelector(sel('emparejar-registrar'))) { pulsar('emparejar-sugerir'); return false }
    return pulsar('emparejar-registrar')
  },
  cerrar: CERRAR_HOJA,
}

/** Abre «Crear torneo» y activa «Varias categorías» (espera a que aparezca cada cosa). */
const hojaCategorias: AccionPaso = {
  clave: 'torneo-categorias',
  abrir: () => {
    if (!document.querySelector(sel('torneo-multi'))) { pulsar('torneos-crear'); return false }
    if (!document.querySelector(sel('torneo-categorias-editor'))) { pulsar('torneo-multi'); return false }
    return true
  },
  cerrar: CERRAR_HOJA,
}

/** Abre el primer torneo de la lista (si hay) para enseñar su botón de imprimir. */
const abrirPrimerTorneo: AccionPaso = {
  clave: 'torneo-abrir-primero',
  abrir: () => {
    const enlace = document.querySelector<HTMLElement>('[data-tour="torneos-lista"] a')
    if (!enlace) return true
    enlace.click()
    return true
  },
  cerrar: () => {},
}

/**
 * Abre la página del club que gestionas (si hay) y, según el destino, su cuadrante o su configuración de reservas. Los pasos
 * no llevan `ruta`: se navega desde donde se esté, en varios tiempos.
 */
const abrirMiClub = (destino: 'club' | 'cuadrante' | 'config'): AccionPaso => ({
  clave: `reservas-${destino}`,
  abrir: () => {
    const hay = (n: string) => !!document.querySelector(sel(n))
    if (hay(destino === 'club' ? 'club-reservas' : destino === 'cuadrante' ? 'reservas-cuadrante' : 'reservas-config')) return true
    if (destino === 'config' && hay('reservas-tab-config')) { pulsar('reservas-tab-config'); return false }
    if (destino === 'cuadrante' && hay('reservas-tab-cuadrante')) { pulsar('reservas-tab-cuadrante'); return false }
    if (destino !== 'club' && hay('club-reservas')) { pulsar('club-reservas-boton'); return false }
    if (pulsar('clubes-mio')) return false
    if (hay('clubes-seguir')) return true // la lista está pintada y no gestionas ningún club: el paso se enseña centrado
    window.location.hash = '#/clubes'
    return false
  },
  cerrar: () => {},
})

const lista: PasoTutorial[] = [
  // ---------- Inicio y navegación ----------
  { id: 'nav', ruta: '/', objetivo: sel('nav'), icono: 'inicio', titulo: 'Cinco pestañas', texto: 'Inicio, Jugar, Torneos, Directo y Perfil: desde aquí llegas a todo lo de Palazo.' },
  { id: 'inicio.confirmar', ruta: '/', objetivo: sel('inicio-confirmar'), opcional: true, icono: 'fin', titulo: 'Resultados por confirmar', texto: 'Cuando alguien registra un partido contra ti, te aparece en Inicio. Tu nivel solo cambia cuando lo confirmas; si algo no cuadra, pulsa «No es correcto».' },
  { id: 'inicio.primeros', ruta: '/', objetivo: sel('inicio-primeros'), opcional: true, icono: 'lista', titulo: 'Primeros pasos', texto: 'Una lista corta para empezar: completa tu perfil, apúntate a un partido y registra el primero. Puedes ocultarla cuando quieras.' },
  { id: 'inicio.social', ruta: '/', objetivo: sel('inicio-social'), icono: 'chat', titulo: 'Amigos y peñas', texto: 'Las invitaciones y solicitudes te esperan en esta tarjeta. Con estos botones entras a Amigos, Mensajes y Peñas.', requiere: (c) => c.social },

  // ---------- Jugar ----------
  { id: 'jugar.cerca', ruta: '/jugar', accion: enPestana('cerca'), objetivo: sel('jugar-filtros'), icono: 'jugar', titulo: 'Jugadores de tu nivel', texto: 'Elige la distancia (5 a 50 km), el rango de nivel y cuándo puedes jugar. Te ordenamos por compatibilidad.' },
  { id: 'jugar.lista', ruta: '/jugar', accion: enPestana('cerca'), objetivo: sel('jugar-lista'), icono: 'perfil', titulo: 'Elige con quién jugar', texto: 'Toca un jugador para ver su ficha o pulsa «Invitar» para proponerle un partido.' },
  { id: 'jugar.abiertos', ruta: '/jugar', accion: enPestana('abiertos'), objetivo: sel('jugar-abiertos-filtros'), icono: 'jugar', titulo: 'Partidos abiertos', texto: 'Filtra por tipo, fecha, distancia o tu nivel. «Apuntarme» te une; si tu nivel queda fuera del rango, puedes solicitar plaza.' },
  { id: 'jugar.crear', ruta: '/jugar', accion: enPestana('abiertos'), objetivo: sel('jugar-crear-abierto'), icono: 'mas', titulo: 'Crea un partido abierto', texto: 'Publica día, hora, club y nivel: los jugadores compatibles se apuntan y solo tienes que aparecer.' },
  { id: 'jugar.crear-nivel', ruta: '/jugar', accion: hoja('abierto-hoja', 'jugar-crear-abierto'), objetivo: sel('abierto-nivel'), icono: 'ajustes', titulo: 'Rango de nivel', texto: 'Marca el nivel mínimo y máximo que buscas. Si perteneces a una peña, también puedes hacerlo solo para ella.' },
  { id: 'jugar.crear-publicar', ruta: '/jugar', accion: hoja('abierto-hoja', 'jugar-crear-abierto'), objetivo: sel('abierto-publicar'), icono: 'fin', titulo: 'Publicar', texto: 'Al publicar, el partido aparece en la lista y avisamos a quien siga tu club.' },
  { id: 'jugar.clubes', ruta: '/jugar', objetivo: sel('jugar-clubes'), icono: 'pin', titulo: 'Clubes', texto: 'El catálogo de clubes con mapa: encuentra el más cercano y mira sus pistas y servicios.', requiere: (c) => c.clubes },
  { id: 'jugar.emparejar', ruta: '/jugar', accion: enPestana('emparejar'), objetivo: sel('emparejar-jugadores'), icono: 'espadas', titulo: 'Emparejar', texto: 'Elige a cuatro jugadores y pulsa «Sugerir»: te proponemos las parejas más equilibradas.' },
  { id: 'jugar.registrar', ruta: '/jugar', accion: hojaRegistrar, objetivo: sel('emparejar-sets'), icono: 'lista', titulo: 'Registra el resultado', texto: 'Anota los sets y guarda. El resultado queda pendiente de que la pareja rival lo confirme.' },
  { id: 'jugar.tipo', ruta: '/jugar', accion: hojaRegistrar, objetivo: sel('emparejar-tipo'), icono: 'ajustes', titulo: 'Competitivo o amistoso', texto: 'Los competitivos cambian el nivel de los cuatro; los amistosos no cuentan para él.' },

  // ---------- Resultados ----------
  { id: 'resultado.plazo', ruta: '/', posicion: 'centro', icono: 'reloj', titulo: 'Si nadie responde', texto: 'Si la pareja rival no contesta en el plazo indicado, el resultado se confirma solo. Si lo disputan, el nivel no cambia hasta que se aclare.' },

  // ---------- Torneos ----------
  { id: 'torneos.lista', ruta: '/torneos', objetivo: sel('torneos-lista'), icono: 'torneos', titulo: 'Tus torneos', texto: 'Verás los que están en curso, con inscripción abierta y finalizados. Toca uno para ver cuadro, partidos y chat.' },
  { id: 'torneos.crear', ruta: '/torneos', objetivo: sel('torneos-crear'), icono: 'mas', titulo: 'Crea tu torneo', texto: 'Pulsa «+ Crear»: nombre, formato, fecha y club. Después los jugadores se inscriben solos o en pareja.' },
  { id: 'torneos.formato', ruta: '/torneos', accion: hoja('torneo-hoja', 'torneos-crear'), objetivo: sel('torneo-formato'), icono: 'torneos', titulo: 'Tipos de torneo', texto: 'Eliminatoria, liguilla, grupos con cuadro final, abierto, consolación, rey de la pista, americano o mexicano. Debajo te explicamos cada uno.' },
  { id: 'torneos.fecha', ruta: '/torneos', accion: hoja('torneo-hoja', 'torneos-crear'), objetivo: sel('torneo-fecha'), icono: 'pin', titulo: 'Fecha y club', texto: 'Elige el día y el club de la lista (o escríbelo). Los jugadores que sigan ese club recibirán un aviso.' },
  { id: 'categorias.activar', ruta: '/torneos', accion: hoja('torneo-hoja', 'torneos-crear'), objetivo: sel('torneo-multi'), icono: 'torneos', titulo: 'Varias categorías', texto: 'Activa esta opción para Masculino, Femenino, Mixto y niveles (2ª, 3ª, A, B…) en un mismo torneo. Fecha, club y pistas se comparten.' },
  { id: 'categorias.editor', ruta: '/torneos', accion: hojaCategorias, objetivo: sel('torneo-categorias-editor'), icono: 'lista', titulo: 'Cada categoría, a su manera', texto: 'Pon nombre con las sugerencias rápidas, plazas máximas opcionales y su propio formato. Una puede ser eliminatoria y otra liguilla o americano.' },
  { id: 'categorias.detalle', ruta: '/torneos', posicion: 'centro', icono: 'torneos', titulo: 'Elige categoría en el torneo', texto: 'Dentro del torneo, la barra de categorías cambia inscritos, cuadro, clasificación y campeón. Si solo tiene una categoría no verás selector.' },
  { id: 'categorias.calendario', ruta: '/torneos', posicion: 'centro', icono: 'reloj', titulo: 'Calendario compartido', texto: 'Al empezar, la pestaña «Calendario» reparte los partidos de todas las categorías por turno y pista, sin solapes, con filtro por categoría.' },
  { id: 'categorias.inscripcion', ruta: '/torneos', posicion: 'centro', icono: 'fin', titulo: 'Inscripción y plazas', texto: 'Al inscribirte eliges una o varias categorías; cada una tiene sus plazas. El organizador puede mover una pareja de categoría antes de empezar.' },
  { id: 'torneos.inscribirse', ruta: '/torneos', posicion: 'centro', icono: 'fin', titulo: 'Inscribirse y jugar', texto: 'Abre un torneo con inscripción abierta y pulsa «Inscribirme». Cuando el organizador lo inicia, se generan los partidos y el ganador avanza solo.' },

  // ---------- Directo ----------
  { id: 'directo.programar', ruta: '/directo', objetivo: sel('directo-programar'), icono: 'reloj', titulo: 'Programar un partido', texto: 'Elige jugadores, club, fecha y hora y te damos enlaces para la familia, el equipo y el anotador.' },
  { id: 'directo.enlaces', ruta: '/directo/programar', objetivo: sel('programar-guardar'), icono: 'compartir', titulo: 'Tres enlaces', texto: 'Al guardar: familia (solo ve el marcador), equipo (ve y sigue el partido) y anotador (suma los puntos). Los recuperas luego en «Próximo».' },
  { id: 'directo.anotador', ruta: '/directo/programar', posicion: 'centro', icono: 'directo', titulo: 'Anotador sin cuenta', texto: 'Quien anota no necesita cuenta: abre su enlace en el móvil y suma los puntos. Los demás ven el marcador al instante.' },
  { id: 'directo.proximo', ruta: '/directo', objetivo: sel('directo-proximo'), opcional: true, icono: 'reloj', titulo: 'Próximo partido', texto: 'Tu partido programado aparece aquí: «Empezar», «Enlaces» para volver a compartirlos y «Eliminar».' },
  { id: 'directo.enlace', ruta: '/directo', objetivo: sel('directo-enlace'), icono: 'ver', titulo: '¿Te han pasado un enlace?', texto: 'Pega el enlace o el código palazo-… y verás el partido en vivo, sin registrarte.' },
  { id: 'directo.emitir', ruta: '/directo', objetivo: sel('directo-emitir'), icono: 'directo', titulo: 'Emitir un partido', texto: 'Tu móvil enseña la pista con el marcador y los demás lo ven en directo mientras tú sumas los puntos. Si gestionas un club Club Pro, el directo admite hasta 300 espectadores.' },
  { id: 'directo.emitir-config', ruta: '/directo/emitir', objetivo: sel('emitir-empezar'), icono: 'play', titulo: 'Empezar a emitir', texto: 'Elige a los cuatro jugadores y pulsa «Empezar partido». Dentro, «Empezar a emitir» te da el enlace y el QR para compartir.' },
  { id: 'directo.grabar', ruta: '/directo/emitir', posicion: 'centro', icono: 'rec', titulo: 'Grabar y guardar jugadas', texto: 'En el partido, REC graba el vídeo en tu móvil (con o sin marcador). «Jugadas de 15 s» guarda al momento los últimos segundos como clip.' },

  // ---------- Amigos, mensajes y peñas ----------
  { id: 'amigos.qr', ruta: '/amigos', objetivo: sel('amigos-qr'), icono: 'perfil', titulo: 'Añade amigos con el QR', texto: '«Mi QR» lo enseñas para que te añadan; «Escanear QR» lee el de otro jugador.', requiere: (c) => c.social },
  { id: 'amigos.tabs', ruta: '/amigos', objetivo: sel('amigos-tabs'), icono: 'lista', titulo: 'Amigos, solicitudes y búsqueda', texto: 'Busca jugadores por nombre y envía la solicitud. Las que te lleguen las aceptas desde «Solicitudes» o desde Inicio.', requiere: (c) => c.social },
  { id: 'amigos.mensajes', ruta: '/amigos', objetivo: sel('amigos-mensajes'), icono: 'chat', titulo: 'Mensajes directos', texto: 'Escribe a tus amigos desde aquí o desde su ficha. Las conversaciones están en Mensajes.', requiere: (c) => c.social },
  { id: 'amigos.invitar', ruta: '/amigos', posicion: 'centro', icono: 'enviar', titulo: 'Invita a tus partidos', texto: 'En el detalle de tu partido abierto, «Invitar amigos» les manda la invitación; la aceptan desde Inicio.', requiere: (c) => c.social },
  { id: 'penas.crear', ruta: '/penas', objetivo: sel('penas-crear'), icono: 'torneos', titulo: 'Crea tu peña', texto: 'Una peña tiene ranking interno, partidos solo para sus miembros y chat de grupo.', requiere: (c) => c.social },
  { id: 'penas.codigo', ruta: '/penas', objetivo: sel('penas-codigo'), icono: 'mas', titulo: 'Únete con un código', texto: 'Si te pasan el código de una peña o su QR, entra desde aquí.', requiere: (c) => c.social },

  // ---------- Retos y logros ----------
  { id: 'retos.retar', ruta: '/retos', objetivo: sel('retos-retar'), icono: 'espadas', titulo: 'Reta a un amigo', texto: 'Forma dos parejas y lanza un reto desde la ficha de tu amigo o de alguien de tu peña.', requiere: (c) => c.social },
  { id: 'retos.lista', ruta: '/retos', objetivo: sel('retos-tabs'), icono: 'lista', titulo: 'Activos e historial', texto: 'Aquí sigues cada reto: pendiente de respuesta, con hora propuesta o ya jugado.', requiere: (c) => c.social },
  { id: 'retos.flujo', ruta: '/retos', posicion: 'centro', icono: 'fin', titulo: 'Del reto al partido', texto: 'Si aceptan y completáis las cuatro plazas, se crea el partido con su chat. Si pierdes, puedes pedir la revancha.', requiere: (c) => c.social },
  { id: 'logros.rejilla', ruta: '/logros', objetivo: sel('logros-rejilla'), icono: 'medalla', titulo: 'Tus medallas', texto: 'Cada logro tiene bronce, plata y oro. Toca uno para ver qué falta para conseguirlo.' },
  { id: 'logros.filtros', ruta: '/logros', objetivo: sel('logros-filtros'), icono: 'lista', titulo: 'Por categorías', texto: 'Filtra las medallas por categoría para encontrar la siguiente que te falta.' },

  // ---------- Clubes ----------
  { id: 'clubes.buscar', ruta: '/clubes', objetivo: sel('clubes-buscar'), icono: 'pin', titulo: 'Busca tu club', texto: 'Escribe el nombre o el municipio. Con «Usar mi ubicación» los ordenamos por cercanía.', requiere: (c) => c.clubes },
  { id: 'clubes.filtros', ruta: '/clubes', objetivo: sel('clubes-filtros'), icono: 'ajustes', titulo: 'Filtros', texto: 'Limita por distancia, indoor u outdoor, clubes con partidos abiertos o tus favoritos.', requiere: (c) => c.clubes },
  { id: 'clubes.vista', ruta: '/clubes', objetivo: sel('clubes-vista'), icono: 'mapa', titulo: 'Lista o mapa', texto: 'Cambia a «Mapa» para ver dónde están y toca un marcador para abrir el club.', requiere: (c) => c.clubes },
  { id: 'clubes.seguir', ruta: '/clubes', objetivo: sel('clubes-seguir'), opcional: true, icono: 'estrella', titulo: 'Sigue tus clubes', texto: 'La estrella marca un club como favorito: te avisamos de partidos de tu nivel y torneos nuevos allí.', requiere: (c) => c.clubes },
  { id: 'clubes.proponer', ruta: '/clubes', objetivo: sel('clubes-proponer'), icono: 'mas', titulo: '¿Falta el tuyo?', texto: 'Propónlo con tu ubicación o buscando su dirección. Al crear partidos y torneos eliges el club de la lista.', requiere: (c) => c.clubes },
  { id: 'clubes.perfil', ruta: '/perfil', objetivo: sel('perfil-clubes'), opcional: true, icono: 'estrella', titulo: 'Mis clubes', texto: 'En tu perfil tienes los clubes que sigues. Dentro de cada uno: ranking, jugadores habituales y sus partidos.', requiere: (c) => c.clubes },

  // ---------- Chat ----------
  { id: 'chat.abiertos', ruta: '/jugar', accion: enPestana('abiertos'), objetivo: sel('jugar-abierto-1'), opcional: true, icono: 'chat', titulo: 'Chat del partido', texto: 'Abre «Ver detalle» de un partido en el que estés apuntado: arriba verás el botón «Chat». En los torneos, igual para los inscritos.' },
  { id: 'chat.rapidas', ruta: '/jugar', accion: enPestana('abiertos'), posicion: 'centro', icono: 'enviar', titulo: 'Respuestas rápidas', texto: '«Llevo bolas», «Llego 5 min tarde», «¿Qué pista?» y «¡Allí estoy!»: un toque y enviado.' },
  { id: 'chat.contador', ruta: '/jugar', accion: enPestana('abiertos'), posicion: 'centro', icono: 'chat', titulo: 'Mensajes sin leer', texto: 'Un punto en la tarjeta del partido o del torneo te avisa de que hay mensajes nuevos.' },

  // ---------- Perfil ----------
  { id: 'perfil.nivel', ruta: '/perfil', objetivo: sel('perfil-nivel'), icono: 'perfil', titulo: 'Tu nivel', texto: 'Se ajusta con tus resultados confirmados. Con pocos partidos puedes rehacer el cuestionario.' },
  { id: 'perfil.avisos', ruta: '/perfil', objetivo: sel('perfil-avisos'), icono: 'chat', titulo: 'Avisos en el móvil', texto: 'Actívalos para enterarte al momento de confirmaciones, partidos y mensajes. Más arriba tienes tus logros y los clubes que sigues.' },
  { id: 'cuenta.correo', ruta: '/perfil', objetivo: sel('perfil-correo'), icono: 'perfil', titulo: 'Tu correo', texto: 'En Perfil → Cuenta ves el correo con el que te registraste y, si cambias de correo, el nuevo pendiente de confirmar.' },
  { id: 'cuenta.seguridad', ruta: '/perfil', objetivo: sel('perfil-seguridad'), icono: 'ajustes', titulo: 'Contraseña y correo', texto: 'Cambia tu contraseña (con el ojo para verla) o tu correo. Con el correo nuevo conservas tu plan Pro y todo tu historial.' },
  { id: 'cuenta.dispositivos', ruta: '/perfil', objetivo: sel('perfil-dispositivos'), opcional: true, icono: 'perfil', titulo: 'Dispositivos y cierre de sesión', texto: 'También dentro de Cuenta: dónde está abierta tu sesión y el botón para cerrarla.' },
  { id: 'cuenta.privacidad', ruta: '/perfil', objetivo: sel('perfil-cuenta'), icono: 'fin', titulo: 'Todo en Cuenta', texto: 'Correo, contraseña, dispositivos y «Cerrar sesión» están juntos en esta tarjeta. Tu plan y tu historial van con la cuenta, no con el correo.' },
  { id: 'perfil.guia', ruta: '/perfil', objetivo: sel('perfil-guia'), icono: 'lista', titulo: 'Guía de uso', texto: 'Puedes repasar cada apartado cuando quieras en Perfil → Guía de uso.' },

  // ---------- Avisos ----------
  { id: 'avisos.tipos', ruta: '/perfil', objetivo: sel('perfil-avisos'), icono: 'ajustes', titulo: 'Elige qué avisos', texto: 'Con los avisos activos eliges cuáles quieres: confirmaciones, partidos, torneos, mensajes, amigos, clubes y retos.' },
  { id: 'avisos.activar', ruta: '/perfil', objetivo: sel('perfil-avisos'), icono: 'fin', titulo: 'Activarlos', texto: 'Pulsa el interruptor y acepta el permiso del navegador. Si lo bloqueaste, actívalo en los ajustes del sitio.', requiere: (c) => !c.iphone },
  { id: 'avisos.iphone1', ruta: '/perfil', posicion: 'centro', icono: 'compartir', titulo: 'En iPhone: Compartir', texto: 'Abre Palazo en Safari y toca «Compartir» (el cuadrado con la flecha hacia arriba).', requiere: (c) => c.iphone },
  { id: 'avisos.iphone2', ruta: '/perfil', posicion: 'centro', icono: 'mas', titulo: 'En iPhone: pantalla de inicio', texto: 'Elige «Añadir a pantalla de inicio» y confirma con «Añadir».', requiere: (c) => c.iphone },
  { id: 'avisos.iphone3', ruta: '/perfil', posicion: 'centro', icono: 'fin', titulo: 'En iPhone: abre desde el icono', texto: 'Abre Palazo desde el nuevo icono y activa los avisos en Perfil. Solo así iOS permite recibirlos.', requiere: (c) => c.iphone },
  { id: 'avisos.invitacion', ruta: '/', posicion: 'centro', icono: 'chat', titulo: 'Te lo recordamos', texto: 'Si tienes resultados por confirmar y no has activado los avisos, Inicio te lo sugerirá una vez.' },

  // ---------- Instagram ----------
  { id: 'ig.logros', ruta: '/logros', objetivo: sel('logros-rejilla'), icono: 'medalla', titulo: 'Comparte tus medallas', texto: 'Toca una medalla conseguida y pulsa «Compartir».' },
  { id: 'ig.imagen', posicion: 'centro', icono: 'compartir', titulo: 'Una imagen para tu historia', texto: 'Palazo crea una imagen vertical (1080×1920) con tu resultado o medalla, lista para Instagram.' },
  { id: 'ig.compartir', posicion: 'centro', icono: 'enviar', titulo: 'Compartir o descargar', texto: 'Pulsa «Compartir» y elige Instagram → Historia. Si tu móvil no lo permite, usa «Descargar» y súbela desde la galería.' },
  { id: 'ig.partido', posicion: 'centro', icono: 'espadas', titulo: 'Partidos y torneos', texto: 'También puedes compartir cualquier partido terminado desde su resumen, y los torneos ganados, con «Compartir historia».' },

  // ---------- Planes (0.17) ----------
  { id: 'planes.cabecera', ruta: '/', objetivo: sel('cabecera-pro'), icono: 'estrella', titulo: 'El botón PRO', texto: 'Desde la cabecera de Inicio llegas a los planes en cualquier momento. Si ya eres Pro, aquí brilla.' },
  { id: 'planes.perfil', ruta: '/perfil', objetivo: sel('perfil-plan'), icono: 'perfil', titulo: 'Tu plan', texto: 'En Perfil ves si estás en Gratis o en Pro y hasta cuándo. Desde aquí abres la pantalla de planes.' },
  { id: 'planes.tarjetas', ruta: '/planes', objetivo: sel('planes-tarjetas'), icono: 'lista', titulo: 'Gratis, Pro y Club', texto: 'Gratis incluye todo lo social y de juego con algunos límites; Pro los quita por 4,99 €/mes o 39,99 €/año. Club (29 €/mes o 290 €/año) y Club Pro (49 €/mes o 490 €/año) son para clubes: se prueban 14 días gratis y después se contratan.' },
  { id: 'planes.periodo', ruta: '/planes', objetivo: sel('planes-periodo'), icono: 'ajustes', titulo: 'Mensual o anual', texto: 'Cambia entre pago mensual y anual: los precios de Pro, Club y Club Pro se actualizan al momento. Con el anual ahorras un 33 % en Pro y un 17 % en Club y Club Pro.' },
  { id: 'planes.club-pro', ruta: '/planes', objetivo: sel('planes-club-pro'), icono: 'directo', titulo: 'Directo Club Pro', texto: 'Club Pro cuesta 49 €/mes o 490 €/año e incluye directo para muchos espectadores: hasta 300 por directo y 600 horas de espectador al mes. El gestor del club emite como siempre y el enlace funciona igual.' },
  { id: 'planes.prueba', ruta: '/planes', objetivo: sel('planes-boton-pro'), icono: 'fin', titulo: '7 días gratis', texto: 'Pruébalo sin tarjeta. Al terminar vuelves a Gratis automáticamente, sin ningún cobro.' },
  { id: 'planes.tabla', ruta: '/planes', objetivo: sel('planes-tabla'), icono: 'lista', titulo: 'Qué incluye cada plan', texto: 'La tabla compara límites y funciones, y debajo ves cómo queda Palazo Pro frente a otras apps.' },
  { id: 'planes.dispositivos', ruta: '/perfil', objetivo: sel('perfil-dispositivos'), opcional: true, icono: 'perfil', titulo: 'Tus dispositivos', texto: 'Con Gratis puedes tener la cuenta abierta en 2 dispositivos a la vez; con Pro, en 5. Aquí cierras la sesión en los demás.' },
  { id: 'planes.stats', ruta: '/perfil', objetivo: sel('perfil-stats-pro'), opcional: true, icono: 'medalla', titulo: 'Estadísticas Pro', texto: 'Con Pro, tu perfil añade la evolución del nivel, el % de victorias por compañero y por club, y tus rachas.' },
  { id: 'planes.limites', ruta: '/planes', posicion: 'centro', icono: 'ajustes', titulo: 'Avisos de límite', texto: 'Si llegas a un límite (torneos, peñas, retos o jugadas guardadas) te lo explicamos y te llevamos a «Ver planes».' },

  // ---------- Coach (0.24) ----------
  { id: 'coach.activar', ruta: '/perfil', objetivo: sel('perfil-coach'), icono: 'perfil', titulo: 'Soy coach', texto: 'En Perfil activas tu ficha de coach: presentación, niveles, zona, precios orientativos y clubes. Si eres alumno, aquí también entras a «Mi coach».', requiere: (c) => c.coach },
  { id: 'coach.plan', ruta: '/coach', objetivo: sel('coach-plan'), opcional: true, icono: 'estrella', titulo: 'Gratis hasta 5 alumnos', texto: 'Con el plan Gratis puedes tener hasta 5 alumnos. Con Coach, sin límite: pruébalo 14 días gratis desde aquí o desde Planes.', requiere: (c) => c.coach },
  { id: 'coach.invitar', ruta: '/coach', objetivo: sel('coach-invitar'), opcional: true, icono: 'compartir', titulo: 'Invita a tus alumnos', texto: 'Comparte tu enlace o tu QR y se unen directamente. También pueden pedirlo desde tu página y tú decides si aceptas.', requiere: (c) => c.coach },
  { id: 'coach.alumnos', ruta: '/coach', objetivo: sel('coach-alumnos'), opcional: true, icono: 'lista', titulo: 'Tus alumnos', texto: 'Nivel, fiabilidad, partidos del último mes, evolución, última clase y asistencia de cada alumno. Toca uno para ver su ficha, notas y ejercicios.', requiere: (c) => c.coach },
  { id: 'coach.grupos', ruta: '/coach', objetivo: sel('coach-tab-grupos'), opcional: true, icono: 'chat', titulo: 'Grupos de clase', texto: 'Crea grupos como «Iniciación martes 19:00»: tienen chat, avisos con notificación y puedes crear un americano, torneo o liga con sus miembros.', requiere: (c) => c.coach },
  { id: 'coach.agenda', ruta: '/coach', objetivo: sel('coach-tab-agenda'), opcional: true, icono: 'reloj', titulo: 'Agenda de clases', texto: 'Crea clases individuales o de grupo, repítelas cada semana, cancela con aviso y pasa lista. Tus alumnos responden «Voy» o «No voy».', requiere: (c) => c.coach },
  { id: 'coach.mi-coach', ruta: '/mi-coach', objetivo: sel('mi-coach'), opcional: true, icono: 'perfil', titulo: 'Mi coach', texto: 'Si eres alumno: tus próximas clases con «Voy / No voy», ejercicios para marcar como hechos, notas de tu coach y las jugadas que compartes con él (por enlace).', requiere: (c) => c.coach },
  { id: 'coach.jugada-enlace', ruta: '/mi-coach', objetivo: sel('mi-coach-jugada'), opcional: true, icono: 'compartir', titulo: 'Jugadas por enlace', texto: 'Sube tu vídeo a YouTube (oculto), Google Drive o iCloud y pega aquí el enlace; Palazo no guarda tu vídeo. Tu coach lo abre con «Abrir vídeo» y lo comenta.', requiere: (c) => c.coach },
  { id: 'coach.planes', ruta: '/planes', objetivo: sel('planes-coach'), icono: 'estrella', titulo: 'Plan Coach', texto: 'Coach cuesta 9,99 €/mes o 99 €/año (ahorras 20,88 €) y se prueba 14 días gratis, una vez por usuario. Si un club con plan te añade, lo tienes incluido.', requiere: (c) => c.coach },
  { id: 'coach.club', ruta: '/clubes', posicion: 'centro', icono: 'pin', titulo: 'Coaches del club', texto: 'En la página de un club ves sus coaches. Si gestionas el club, puedes añadir coaches y tendrán el plan Coach incluido mientras el club tenga plan.', requiere: (c) => c.coach },

  // ---------- Prueba gratis para clubes (0.23) ----------
  { id: 'planes.prueba-club', ruta: '/planes', objetivo: sel('planes-boton-club'), icono: 'estrella', titulo: 'Prueba tu club 14 días gratis', texto: 'Si gestionas un club, «Probar 14 días gratis» te deja elegir tu club y activar Club o Club Pro al momento, sin tarjeta. Solo una prueba por club y por persona; si ya la usaste, el botón es «Contratar».' },
  { id: 'imprimir.abrir', ruta: '/torneos', accion: abrirPrimerTorneo, posicion: 'centro', icono: 'torneos', titulo: 'Imprime tu torneo', texto: 'Abrimos un torneo para enseñarte el botón de imprimir: la hoja con el cuadro y los horarios que te sirve de plan B en papel.', opcional: true },
  { id: 'imprimir.boton', objetivo: sel('torneo-imprimir'), icono: 'lista', titulo: 'Imprimir cuadro y horarios', texto: 'Genera una hoja A4 con parejas, cuadro o grupos y el calendario por turno y pista, con casillas para anotar a mano los resultados. Imprímela la víspera.', opcional: true },
  { id: 'planes.garantia', ruta: '/planes', objetivo: sel('planes-garantia'), icono: 'estrella', titulo: 'Garantía de torneo', texto: 'Plan B en papel, contacto directo el día del torneo, sin permanencia y tu primer torneo dentro de la prueba gratuita. Toca para desplegarla.' },
  { id: 'perfil.exportar', ruta: '/perfil', objetivo: sel('perfil-exportar'), icono: 'perfil', titulo: 'Descargar mis datos', texto: 'Pulsa el botón para bajarte un archivo con todo lo tuyo: perfil, partidos, torneos, chats que has escrito y más. También hay CSV de partidos.' },
  { id: 'perfil.quien', ruta: '/perfil', objetivo: sel('perfil-quien'), icono: 'perfil', titulo: 'Quién hay detrás', texto: 'Una página corta con quién hace Palazo, cómo trabaja, qué pasa con tus datos y la garantía de torneo.' },
  { id: 'planes.club-estado', ruta: '/clubes', posicion: 'centro', icono: 'estrella', titulo: 'El plan de tu club', texto: 'En la página de tu club ves su plan, desde cuándo y hasta cuándo, y los días que quedan. Con 3 días o menos te avisamos y aparece «Contratar»; también lo ves en Perfil → Cuenta.', requiere: (c) => c.clubes },

  // ---------- Tu plan (0.22) ----------
  { id: 'planes.tu-plan', ruta: '/perfil', objetivo: sel('perfil-tu-plan'), icono: 'perfil', titulo: 'Tu plan, con fechas', texto: 'En Perfil → Cuenta ves cuándo creaste la cuenta y desde cuándo y hasta cuándo tienes tu plan, con los días que quedan. También en la pantalla de planes.' },

  // ---------- Patrocinadores en el directo (0.21) ----------
  { id: 'patro.plan', ruta: '/planes', objetivo: sel('planes-tabla'), icono: 'patro', titulo: 'Patrocinadores en el directo', texto: 'Los logos de patrocinadores son de Pro y de los clubes con plan Club o Club Pro. En Gratis ves el apartado con candado y «Hazte Pro».' },
  { id: 'patro.club', ruta: '/clubes', posicion: 'centro', icono: 'patro', titulo: 'Los logos de tu club', texto: 'Si gestionas un club, en su página añades hasta 8 logos, con nombre opcional y en el orden que quieras. Sus torneos los heredan.', requiere: (c) => c.clubes },
  { id: 'patro.torneo', ruta: '/torneos', posicion: 'centro', icono: 'patro', titulo: 'Patrocinadores del torneo', texto: 'En un torneo que organizas, la tarjeta «Patrocinadores del torneo» usa los del club. Con «Personalizar» pones otros hasta 8.' },
  { id: 'patro.emitir', ruta: '/directo/emitir', objetivo: sel('emitir-patro'), icono: 'patro', titulo: 'Logos de este directo', texto: 'Elige los del club, los de un torneo tuyo o sube logos solo para este directo, y enciende o apaga «Mostrar patrocinadores». También está en Ajustes durante el partido.' },
  { id: 'patro.ver', ruta: '/directo', objetivo: sel('directo-enlace'), icono: 'directo', titulo: 'Así lo ve el público', texto: 'Quien abre el enlace ve los logos en una franja «Patrocinado por» que rota cada pocos segundos, también en pantalla completa y en la tele. Si graban con marcador, sale en la esquina.' },

  // ---------- Reservas de pista (0.29) ----------
  { id: 'reservas.jugador', accion: abrirMiClub('club'), objetivo: sel('club-reservar'), opcional: true, icono: 'pin', titulo: 'Reserva pista', texto: 'En la página de un club con reservas activas, pulsa «Reservar pista» y elige día, duración y hora con su precio. Pagas directamente al club: Palazo no cobra ni guarda tu dinero.', requiere: (c) => c.clubes },
  { id: 'reservas.mis', ruta: '/', objetivo: sel('inicio-reservas'), icono: 'lista', titulo: 'Mis reservas', texto: 'Aquí tienes tus reservas, cómo pagarlas y su código. Puedes cancelarlas dentro del plazo que marca el club.', requiere: (c) => c.clubes },
  { id: 'reservas.gestor', accion: abrirMiClub('club'), objetivo: sel('club-reservas'), opcional: true, icono: 'ajustes', titulo: 'Si gestionas un club', texto: 'En la página de tu club tienes el apartado Reservas. Para activarlas, el club tiene que estar verificado y tener plan Club o Club Pro, o su prueba gratis.', requiere: (c) => c.clubes },
  { id: 'reservas.cuadrante', accion: abrirMiClub('cuadrante'), objetivo: sel('reservas-cuadrante'), opcional: true, icono: 'torneos', titulo: 'El cuadrante del día', texto: 'Ves cada pista por horas: toca una reserva para marcarla pagada o cancelarla. Toca una hora libre para bloquearla por clase, torneo o mantenimiento.', requiere: (c) => c.clubes },
  { id: 'reservas.limite', accion: abrirMiClub('config'), objetivo: sel('reservas-limite'), opcional: true, icono: 'torneos', titulo: 'Cuántas pistas puedes activar', texto: 'El contador «Pistas reservables» muestra las de tu plan: 4, más +5 €/mes o +50 €/año por pista extra (en la prueba, todas). Si te pasas, elige con las flechas cuáles cuentan o pulsa «Contratar más pistas».', requiere: (c) => c.clubes },
  { id: 'reservas.config', accion: abrirMiClub('config'), objetivo: sel('reservas-config'), opcional: true, icono: 'ajustes', titulo: 'Configura tus reservas', texto: 'En «Configuración» pones pistas, horario, duraciones, tarifas y cómo te pagan. Actívalas cuando esté todo listo.', requiere: (c) => c.clubes },

  // ---------- Nueva guía (0.16) ----------
  { id: 'guia.novedad', ruta: '/', posicion: 'centro', icono: 'lista', titulo: 'Nueva guía de uso', texto: 'Ahora cada apartado tiene su tutorial paso a paso, y cada novedad que llegue traerá el suyo.' },
  { id: 'guia.ayuda', ruta: '/', objetivo: sel('inicio-ayuda'), icono: 'lista', titulo: 'El botón «?»', texto: 'Desde Inicio, este botón abre la Guía de uso en cualquier momento.' },
  { id: 'guia.pagina', ruta: '/guia', objetivo: sel('guia-inicio'), icono: 'fin', titulo: 'Repite lo que quieras', texto: 'Empieza por el recorrido general; debajo, las guías por apartado y las novedades por versión. Marcamos las que ya has visto.' },

]

export const PASOS: CatalogoPasos = Object.fromEntries(lista.map((p) => [p.id, p]))

/** Pasos propios de la Bienvenida: la presentación. */
PASOS['bienvenida.hola'] = {
  id: 'bienvenida.hola', ruta: '/', posicion: 'centro', icono: 'jugar', titulo: 'Bienvenido a Palazo',
  texto: 'En un minuto te enseñamos lo esencial: dónde encontrar partido, cómo registrar resultados y emitir en directo. Puedes saltarlo cuando quieras.',
}

const guia = (id: string, titulo: string, resumen: string, pasos: string[], requiere?: Tutorial['requiere']): Tutorial => ({ id, tipo: 'guia', titulo, resumen, pasos, requiere })
const version = (v: string, titulo: string, resumen: string, pasos: string[], requiere?: Tutorial['requiere']): Tutorial => ({ id: `v${v}`, tipo: 'version', version: v, titulo, resumen, pasos, requiere })

/** Recorrido general para usuarios nuevos (12 pasos). */
export const BIENVENIDA: Tutorial = {
  id: 'bienvenida', tipo: 'bienvenida', titulo: 'Bienvenida a Palazo', resumen: 'Un recorrido de un minuto por las cinco pestañas.',
  pasos: [
    'bienvenida.hola', 'inicio.confirmar', 'inicio.primeros', 'inicio.social', 'jugar.cerca', 'jugar.crear', 'torneos.crear',
    'directo.programar', 'directo.emitir', 'perfil.nivel', 'perfil.avisos', 'perfil.guia',
  ],
}

/** Guías por apartado (Perfil → Guía de uso). */
export const GUIAS: Tutorial[] = [
  guia('guia-partidos', 'Encontrar y crear partidos', 'Jugadores cerca, partidos abiertos y cómo publicar el tuyo.', ['jugar.cerca', 'jugar.lista', 'jugar.abiertos', 'jugar.crear', 'jugar.crear-nivel', 'jugar.crear-publicar', 'jugar.emparejar']),
  guia('guia-resultados', 'Registrar un resultado y confirmación del rival', 'Anota el partido y deja que la otra pareja lo confirme.', ['jugar.emparejar', 'jugar.registrar', 'jugar.tipo', 'inicio.confirmar', 'resultado.plazo']),
  guia('guia-torneos', 'Torneos', 'Crear un torneo, elegir formato, varias categorías e inscribirse.', ['torneos.lista', 'torneos.crear', 'torneos.formato', 'categorias.activar', 'categorias.editor', 'torneos.inscribirse', 'imprimir.abrir', 'imprimir.boton']),
  guia('guia-directo', 'Directo y grabación', 'Programar, enlaces, anotador sin cuenta, emitir y grabar clips.', ['directo.programar', 'directo.enlaces', 'directo.anotador', 'directo.enlace', 'directo.emitir', 'directo.emitir-config', 'patro.emitir', 'directo.grabar']),
  guia('guia-amigos', 'Amigos, mensajes y peñas', 'Añade amigos, escribe mensajes y crea tu peña.', ['amigos.qr', 'amigos.tabs', 'amigos.mensajes', 'amigos.invitar', 'penas.crear', 'penas.codigo'], (c) => c.social),
  guia('guia-retos', 'Retos y logros', 'Reta a tus amigos y colecciona medallas.', ['retos.retar', 'retos.lista', 'retos.flujo', 'logros.rejilla', 'logros.filtros'], (c) => c.social),
  guia('guia-clubes', 'Clubes', 'Catálogo con mapa, favoritos y cómo proponer el tuyo.', ['clubes.buscar', 'clubes.filtros', 'clubes.vista', 'clubes.seguir', 'clubes.proponer', 'clubes.perfil', 'planes.club-estado', 'patro.club'], (c) => c.clubes),
  guia('guia-reservas', 'Reservas de pista', 'Reservar pista y, si gestionas un club, el cuadrante y la configuración.', ['reservas.jugador', 'reservas.mis', 'reservas.gestor', 'reservas.cuadrante', 'reservas.config', 'reservas.limite'], (c) => c.clubes),
  guia('guia-coach', 'Coach', 'Ficha de coach, alumnos, grupos, agenda y plan Coach; y la vista de alumno.', ['coach.activar', 'coach.invitar', 'coach.alumnos', 'coach.grupos', 'coach.agenda', 'coach.mi-coach', 'coach.jugada-enlace', 'coach.planes'], (c) => c.coach),
  guia('guia-cuenta', 'Tu cuenta', 'Correo, contraseña, cambio de correo, dispositivos y descarga de tus datos.', ['cuenta.privacidad', 'cuenta.correo', 'planes.tu-plan', 'cuenta.seguridad', 'cuenta.dispositivos', 'perfil.exportar']),
  guia('guia-planes', 'Planes Gratis y Pro', 'Qué incluye cada plan, las pruebas gratis (7 días Pro, 14 días club) y los límites.', ['planes.cabecera', 'planes.perfil', 'planes.tarjetas', 'planes.club-pro', 'planes.prueba-club', 'planes.garantia', 'planes.tabla', 'planes.tu-plan']),
  guia('guia-chat', 'Chat del partido', 'Habla con los jugadores de tu partido o torneo.', ['chat.abiertos', 'chat.rapidas', 'chat.contador', 'perfil.avisos']),
  guia('guia-avisos', 'Avisos en el móvil', 'Actívalos (también en iPhone) y elige cuáles recibir.', ['perfil.avisos', 'avisos.tipos', 'avisos.activar', 'avisos.iphone1', 'avisos.iphone2', 'avisos.iphone3', 'avisos.invitacion']),
  guia('guia-instagram', 'Compartir en Instagram', 'Convierte un partido, torneo o medalla en una historia.', ['ig.logros', 'ig.imagen', 'ig.compartir', 'ig.partido']),
]

/** Tutoriales de novedades, de la más nueva a la más antigua. */
export const VERSIONES: Tutorial[] = [
  version('0.30.0', 'Precio por pista', 'Cuántas pistas reservables incluye tu plan y cómo contratar más.', ['reservas.limite'], (c) => c.clubes),
  version('0.29.0', 'Reservas de pista', 'Reserva pista desde el club y, si lo gestionas, lleva el cuadrante y los cobros.', ['reservas.jugador', 'reservas.mis', 'reservas.gestor', 'reservas.cuadrante', 'reservas.config'], (c) => c.clubes),
  version('0.28.0', 'Descargar mis datos', 'Llévate una copia de tus datos desde Perfil.', ['perfil.exportar']),
  version('0.27.0', 'Imprimir el torneo y garantía', 'Imprime cuadro y horarios, y conoce la garantía de torneo y quién hay detrás.', ['imprimir.abrir', 'imprimir.boton', 'planes.garantia', 'perfil.quien']),
  version('0.26.0', 'Jugadas por enlace', 'Comparte una jugada con tu coach pegando el enlace de tu vídeo.', ['coach.jugada-enlace'], (c) => c.coach),
  version('0.24.0', 'Coach', 'Ficha de coach, alumnos, grupos, clases y plan Coach con 14 días gratis.', ['coach.activar', 'coach.plan', 'coach.invitar', 'coach.alumnos', 'coach.grupos', 'coach.agenda', 'coach.mi-coach', 'coach.planes', 'coach.club'], (c) => c.coach),
  version('0.23.0', 'Prueba gratis para clubes', 'Prueba Club o Club Pro 14 días gratis con tu club, y mira su plan.', ['planes.prueba-club', 'planes.club-estado', 'planes.tu-plan'], (c) => c.clubes),
  version('0.22.0', 'Tu plan, con fechas', 'Ves desde cuándo y hasta cuándo tienes tu plan.', ['planes.tu-plan']),
  version('0.21.0', 'Patrocinadores en el directo', 'Logos de patrocinadores en tu club, tus torneos y cada directo.', ['patro.plan', 'patro.club', 'patro.torneo', 'patro.emitir', 'patro.ver']),
  version('0.20.0', 'Tu cuenta', 'Cambia tu contraseña y tu correo sin perder tu plan ni tu historial.', ['cuenta.privacidad', 'cuenta.correo', 'cuenta.seguridad', 'cuenta.dispositivos']),
  version('0.19.0', 'Directo para muchos espectadores y precios anuales de club', 'Plan anual de Club y Club Pro, y directo Club Pro con hasta 300 espectadores.', ['planes.periodo', 'planes.club-pro', 'directo.emitir']),
  version('0.18.0', 'Categorías en un mismo torneo', 'Masculino, Femenino, Mixto y niveles en un solo torneo.', ['categorias.activar', 'categorias.editor', 'categorias.detalle', 'categorias.calendario', 'categorias.inscripcion']),
  version('0.17.0', 'Planes Gratis y Pro', 'Precios claros, prueba de 7 días, límites y estadísticas Pro.', ['planes.cabecera', 'planes.tarjetas', 'planes.prueba', 'planes.dispositivos', 'planes.stats', 'planes.limites']),
  version('0.16.0', 'Nueva guía de uso', 'Tutoriales de cada apartado y de cada novedad.', ['guia.novedad', 'guia.ayuda', 'perfil.guia', 'guia.pagina']),
  version('0.15.0', 'Clubes', 'Catálogo con mapa, favoritos y proponer clubes.', ['clubes.buscar', 'clubes.filtros', 'clubes.vista', 'clubes.seguir', 'clubes.proponer', 'clubes.perfil'], (c) => c.clubes),
  version('0.14.0', 'Retos y logros', 'Retos entre parejas, revanchas y medallas.', ['retos.retar', 'retos.lista', 'retos.flujo', 'logros.rejilla', 'logros.filtros'], (c) => c.social),
  version('0.13.0', 'Amigos y peñas', 'Amigos con QR, mensajes directos y peñas.', ['amigos.qr', 'amigos.tabs', 'amigos.mensajes', 'amigos.invitar', 'penas.crear', 'penas.codigo'], (c) => c.social),
  version('0.12.0', 'Chat en partidos y torneos', 'Chat con respuestas rápidas.', ['chat.abiertos', 'chat.rapidas', 'chat.contador']),
  version('0.11.0', 'Avisos en el móvil e historias', 'Avisos configurables y resultados como historia de Instagram.', ['perfil.avisos', 'avisos.tipos', 'avisos.activar', 'avisos.iphone1', 'avisos.iphone2', 'avisos.iphone3', 'ig.imagen', 'ig.compartir', 'ig.partido']),
  version('0.10.0', 'Resultados confirmados', 'La otra pareja confirma el resultado antes de cambiar el nivel.', ['inicio.confirmar', 'jugar.registrar', 'resultado.plazo']),
]

/**
 * Versiones sin tutorial a propósito: `versión → motivo`. Hace falta una de las dos cosas (tutorial o motivo) por cada
 * versión con entrada en novedades.ts desde la 0.10.
 */
export const SIN_TUTORIAL: Record<string, string> = {
  '0.25.0': 'Solo añade el botón «Ver la demo sin registrarme» en las pantallas de acceso (no se pueden enseñar con la sesión iniciada) y publica la demo aparte; la app con sesión no cambia.',
  '0.18.1': 'Solo corrige el reparto del calendario cuando un jugador está en dos categorías; no añade pantallas ni funciones nuevas.',
  '0.13.1': 'Solo añade el ojo para ver la contraseña en las pantallas de acceso (entrar, registro, nueva contraseña), que no se pueden enseñar con la sesión iniciada.',
}

export const TUTORIALES: Tutorial[] = [BIENVENIDA, ...GUIAS, ...VERSIONES]
