---
nombre: Palazo
publicable: no
cliente: no
estado: en desarrollo
actualizado: 2026-12-11
---
## Qué es
Palazo es una app web de pádel (PWA) para encontrar partido, organizar torneos y emitir los partidos en directo desde el móvil.

## Problema que resuelve
Para jugadores de pádel, organizadores y familias. Hoy un partido o un americano se monta con grupos de WhatsApp, libretas y hojas de cálculo, y quien no está en la pista no ve nada. Palazo junta todo en un sitio: quedar, apuntar resultados, calcular clasificaciones y dejar que familia y amigos vean el partido en directo.

## Qué hace (3 a 5 puntos)
- **Encuentra partido y jugadores a tu nivel**, con un nivel Elo y su fiabilidad, para que los cruces sean equilibrados.
- **Torneos y ligas en 8 formatos** (eliminatoria, liguilla, grupos + cuadro, abierto, consolación, rey de la pista, americano y mexicano): el abierto no tiene categorías y forma parejas equilibradas solo; el cuadro es simétrico, con trofeo, y el ganador avanza solo.
- **Directo con vídeo y marcador TV desde el móvil**, con tres enlaces para tres papeles: familia (mira), equipo (estadísticas en vivo) y anotador (pone los puntos).
- **Grabación con el marcador incrustado** y guardado de jugadas de 15 s.
- **Ciudad automática y novedades al actualizar** (v0.9.1-0.9.2): «Usar mi ubicación» rellena la ciudad más cercana sin servicios externos, y al actualizar sale una tarjeta animada con lo nuevo.
- **Resultados confirmados por el rival** (v0.10.0): un partido competitivo queda «Pendiente» hasta que la pareja rival lo confirma (o pasan 72 h); «No es correcto» abre una disputa con motivo y quien lo registró puede corregirlo o anularlo, así el nivel solo cambia con resultados confirmados. Los correos de cuenta salen en español, con diseño Palazo y remitente propio.
- **Avisos en el móvil y compartir en Instagram** (v0.11.0): avisos push de confirmaciones, partidos abiertos y torneos (en iPhone, tras añadir la app a la pantalla de inicio), y «Compartir historia»: imagen 1080×1920 con el resultado del partido (Victoria/Derrota, sets, cambio de nivel, tipo, duración) o los campeones de un torneo.
- **Chat en partidos abiertos y torneos** (v0.12.0): sala por partido y por torneo con respuestas rápidas («Llevo bolas», «Llego 5 min tarde», «¿Qué pista?», «¡Allí estoy!»), contador de no leídos y avisos de mensajes (con freno de 2 min e interruptor en Perfil → Avisos).
- **Amigos y peñas** (v0.13.0): amigos con solicitudes, Mi QR y escaneo de QR, invitar amigos a partidos abiertos (se aceptan desde Inicio) y mensajes directos 1 a 1; peñas con miembros, invitación por amigos o enlace/QR con código, partidos «solo peña», ranking interno (90 días o total), últimos resultados y chat propio; invitaciones a ligas y salir de liga; aviso «Amigos y peñas» en Perfil.
- **Retos y logros** (v0.14.0): retas a un amigo o a un miembro de tu peña (el retado acepta, rechaza o propone hora y elige compañero; con cuatro plazas y fecha pasa a partido abierto con chat; «Ganó el reto», cara a cara con contra/con, últimos 5 y racha, revancha, caducidad a 7 días) y 24 logros con 62 medallas de bronce, plata y oro, con pantalla de progreso, animación de desbloqueo e historia 1080×1920 del logro; validados en servidor.
- **Clubes** (v0.15.0): catálogo de clubes propuesto por la comunidad (detección de duplicados, «Añadido por la comunidad» / «Verificado»), lista por distancia con filtros y vista mapa, página del club (pistas, servicios, Cómo llegar, partidos abiertos y torneos, ranking de 90 días, jugadores habituales), selector de club al crear partidos y torneos, «Mis clubes», filtro «En mis clubes», avisos «Mis clubes» (máx. 3 al día) y logros «Trotamundos» y «De la casa».
- **Tutoriales y guía de uso** (v0.16.0): la app enseña a usarla con un recorrido guiado que resalta los elementos reales (Siguiente/Atrás/Saltar, «3 de 12»): oferta «¿Te enseñamos cómo funciona? (1 min)» y Bienvenida de 12 pasos para usuarios nuevos, «Ver cómo funciona» en las novedades para quien actualiza, y pantalla «Guía de uso» (Perfil o «?» en Inicio) con 10 guías por apartado y tutoriales por versión (Visto/Saltado, Repetir); nunca durante un directo, al escribir ni en pantallas públicas.
- **Funciona en móvil, tableta y ordenador sin instalar nada**: se abre desde el navegador.

## Resultado o dato real
17 versiones publicadas en una semana (0.1 a 0.16.0), 553 tests automáticos, 28 páginas de dossier de producto y servidor activo desde el 7 de diciembre de 2026 (cuentas reales y datos compartidos entre dispositivos). Usuarios reales: pendiente. Los datos de las capturas y vídeos son de una cuenta de demostración, no de jugadores reales.

## Tecnologías
React 19, TypeScript, Vite, PWA, WebRTC (PeerJS), MediaRecorder/canvas, Supabase (preparado), GitHub Pages/Actions, Vitest, Playwright.

## Mejor material para publicar
0. `videos/reel-presentacion.mp4` (~32 s, 1080x1920, H.264 + AAC, con música propia) y `videos/reel-presentacion-sin-musica.mp4` (mismo reel solo con efectos de sonido, por si la plataforma prefiere poner audio de su biblioteca), portada `imagenes/reel-presentacion-portada.jpg`: **el reel de presentación estilo UGC** («POV: encuentras la app de pádel que lo tiene TODO»). Cortes de 1-2,5 s al ritmo del beat (128 BPM), grabaciones reales de la app en modo demo dentro de un móvil con inclinación, zoom y toques de dedo, subtítulos grandes con la palabra clave en lima, y cierre «Gratis. Sin descargar nada.» con la web y la firma de JaviAI. La pista (`videos/musica/reel-presentacion.wav`) está compuesta y sintetizada con código (sin música de terceros), a -14 LUFS. Ojo: las pantallas del directo son capturas de la demo con cámara simulada, no un partido real.
0. `imagenes/tutorial-bienvenida.png` y `imagenes/guia-de-uso.png` (v0.16.0, 390x844 @3): un paso de la Bienvenida con el foco sobre el elemento real y la pantalla Guía de uso con las guías por apartado. Cuenta demo, tema oscuro.
0. `imagenes/clubes-lista.png`, `imagenes/clubes-mapa.png` y `imagenes/club-pagina.png` (v0.15.0, 390x844 @3): la lista de clubes por distancia, el mapa (con teselas de OpenStreetMap simuladas en la captura) y la página de un club con servicios y Cómo llegar. Cuenta demo, clubes de ejemplo.
0. `imagenes/logro-desbloqueado.png`, `imagenes/historia-logro.png` (1080x1920, lista para Instagram), `imagenes/logros.png` y `imagenes/reto-cara-a-cara.png` (v0.14.0, 390x844 @3 salvo la historia): la animación al desbloquear una medalla, la historia del logro, la pantalla Logros (21 de 62 medallas, filtros y progreso) y el cara a cara con un rival. Cuenta demo, datos de ejemplo.
0. `imagenes/amigos.png`, `imagenes/mi-qr.png`, `imagenes/pena.png` y `imagenes/pena-ranking.png` (v0.13.0, 390x844 @3): la lista de amigos, «Mi QR» con el enlace de amistad, la peña «Los del jueves» (partido solo peña y ranking interno) y su ranking total con últimos resultados. Cuenta demo, datos de ejemplo, sin datos reales.
0. `imagenes/chat-partido.png` y `imagenes/chat-torneo.png` (v0.12.0, 390x844 @3): la sala de chat de un partido abierto y de un torneo, con burbujas, separadores por día y respuestas rápidas. Cuenta demo, datos de ejemplo.
0. `imagenes/historia-partido.png` y `imagenes/historia-torneo.png` (v0.11.0, 1080x1920): las historias que genera la app, listas para subir a Instagram tal cual. Con `imagenes/avisos-movil-perfil.png` y `imagenes/avisos-movil-inicio.png` (390x844 @2: sección «Avisos en el móvil» e invitación en Inicio). Cuenta demo, datos de ejemplo.
0. `imagenes/confirmacion-pendientes.png` y `imagenes/confirmacion-no-es-correcto.png` (v0.10.0): Inicio con «Pendientes de confirmar» y la hoja «No es correcto» (cuenta demo, datos de ejemplo).
0. `imagenes/novedades-movil.png` y `imagenes/ubicacion-ciudad.png` (v0.9.1-0.9.2): la tarjeta de novedades y la ciudad detectada al registrarse (geolocalización emulada, datos de ejemplo).
1. `videos/reel-torneo-abierto-1080x1920.mp4` (~25 s, novedad v0.9.0): crear un torneo abierto, parejas equilibradas, todos contra todos y cuadro simétrico con el ganador avanzando hasta el trofeo, con rótulos cortos. Acompañado de `imagenes/post-cuadro-1080x1350.png` («Tu cuadro de torneo, como en la tele») y las capturas `cuadro-simetrico-ordenador.png`, `cuadro-tableta.png` y `cuadro-movil-horizontal.png`.
2. `videos/directo-marcador-tv-1080x1920.mp4`: es lo más diferencial (programar, 3 enlaces, marcador TV con puntos sumándose, vista del equipo). Ojo: la cámara es una pista simulada, no un partido real.
3. `videos/recorrido-app-americano-1080x1920.mp4`: cuenta la historia completa en 34 s, de la bienvenida al podio, y sirve de reel de presentación.
4. `videos/animacion-inicio-1080x1920.mp4` (y `-1080x1080`): 3,4 s con sonido propio sintetizado (whoosh, golpe, boom y brillo). Es el reel más corto y llamativo; úsalo con el sonido activado. Versión cuadrada para el feed.
5. `imagenes/post-americano-1080x1350.png` y el carrusel `carrusel-01` a `carrusel-04`: titular claro, capturas legibles y firma de JaviAI, listos para subir.

## Ideas de publicación
- **Reel (32 s, con música): «La app de pádel que lo tiene TODO»**. Ángulo UGC de jugador que enseña la app que usa: partidos de tu nivel cerca, nivel real que solo cambia cuando el rival confirma, directo con marcador y enlace para la familia, torneos de todo tipo, amigos y peñas con chat, avisos e historia de la victoria, y «Gratis. Sin descargar nada.». Usa `reel-presentacion` (o la versión `-sin-musica` si prefieres un audio de moda) y `reel-presentacion-portada.jpg`. Copy sugerido: «POV: encuentras la app de pádel que lo tiene TODO 🎾 Partidos de tu nivel, torneos, directo para tu familia, peñas con ranking y chat… y es gratis y sin descargar nada. Guárdalo y mándaselo a tu compi de pádel 💬 Pruébala: javi0513.github.io/Padel · by JaviAI». Hashtags: #padel #pádel #padelespaña #padellovers #jugadoresdepadel #torneopadel #americanopadel #appdepadel #padeltime #palazo #javiai. Ojo: la cámara del directo es una pista simulada.
- **Post/story: "La app te enseña a usarla"**. Ángulo: un recorrido de un minuto que señala los botones reales, y una Guía de uso para repetirlo cuando quieras. Usa `tutorial-bienvenida` y `guia-de-uso`.
- **Post/story: "Encuentra tu club en el mapa"**. Ángulo: catálogo hecho por la comunidad, lista por distancia, mapa, página del club con ranking y «Crear partido aquí». Usa `clubes-lista`, `clubes-mapa` y `club-pagina`.
- **Post/story: "Reta a tu rival y colecciona medallas"**. Ángulo: retas desde la ficha, el cara a cara (contra, con, racha) y las 62 medallas con historia para compartir. Usa `reto-cara-a-cara`, `logros`, `logro-desbloqueado` e `historia-logro`.
- **Post/carrusel: "Crea tu peña"**. Ángulo: tu grupo fijo de pádel con ranking interno (90 días o total), partidos solo para la peña, chat propio y amigos que se añaden con un QR. Usa `pena`, `pena-ranking`, `amigos` y `mi-qr`.
- **Post/story: "Habla con tu partido sin salir de Palazo"**. Ángulo: chat en el partido abierto y en el torneo, con respuestas rápidas («Llevo bolas», «¡Allí estoy!») y aviso en el móvil. Usa `chat-partido` y `chat-torneo`.
- **Story/post: "Comparte tu partido en Instagram en un toque"**. Ángulo: del Resumen a una historia 1080×1920 con Victoria, sets y cambio de nivel; el campeón de torneo también. Usa `historia-partido` y `historia-torneo`.
- **Post: "Palazo te avisa en el móvil"**. Ángulo: tú eliges qué avisos (confirmaciones, partidos abiertos, torneos); en iPhone, añadiendo la app a la pantalla de inicio. Usa `avisos-movil-perfil` y `avisos-movil-inicio`.
- **Post/carrusel: "Tu nivel solo sube con resultados confirmados"**. Ángulo: el rival confirma (o disputa) el marcador antes de que cambie el nivel; si no responde en 72 h se confirma solo. Usa `confirmacion-pendientes` y `confirmacion-no-es-correcto`.
- **Reel corto (8-12 s): "Así te avisa Palazo de lo nuevo"**. Ángulo: la app se actualiza y al abrirla sale una tarjeta animada con las novedades, una vez por versión. Usa `imagenes/novedades-movil.png` (390x844 @3) y, para la ciudad, `imagenes/ubicacion-ciudad.png` («Ubicación detectada: cerca de Madrid»). Reel de vídeo pendiente de grabar.
- **Reel (25 s): "Tu torneo abierto en 4 pasos"**. Ángulo: sin categorías, Palazo junta al fuerte con el flojo, todos contra todos y cuadro simétrico donde el ganador avanza solo. Usa `reel-torneo-abierto`.
- **Post 4:5: "Tu cuadro de torneo, como en la tele"**. Ángulo: el cuadro de dos mitades con trofeo en la final, en ordenador y móvil. Usa `post-cuadro-1080x1350` (y `cuadro-simetrico-ordenador` para una story apaisada).
- **Carrusel/story: "8 formatos en un selector"**. Usa `selector-formatos`, `parejas-equilibradas` y `todos-contra-todos`.
- **Reel (3 s, con sonido): "La pelota, el golpe y… PALAZO"**. Ángulo: la animación de inicio de la app, sintetizada con código (sin audio de terceros), pensada para abrir sin esperar (se salta con un toque). Usa `animacion-inicio`.
- **Reel: "De WhatsApp a app: cómo organizo un americano en 1 minuto"**. Ángulo: antes (mensajes, libreta) frente a después (inscribir, rondas, podio). Usa `recorrido-app-americano`.
- **Reel: "Directo de pádel con marcador TV desde el móvil"**. Ángulo: sin material extra, el que anota emite y la familia mira. Usa `directo-marcador-tv`.
- **Post cuadrado: "3 enlaces, 3 papeles: familia, equipo y anotador"**. Ángulo: un partido, tres vistas distintas. Usa `post-enlaces-1080x1080`.
- **Carrusel (4 láminas): "Encuentra partido, sube de nivel"**. Ángulo: portada, nivel Elo, torneos y llamada a probarla. Usa `carrusel-01` a `carrusel-04`.
- **Reel corto: "Una app, cualquier pantalla"** (antes/después de PC: el mismo torneo en móvil, tableta y ordenador). Usa `app-movil-tableta-ordenador`.
- **Post: "Construida con IA por JaviAI"**. Ángulo: proceso y cifras reales (17 versiones en una semana, 553 tests), honesto sobre que aún no hay usuarios.
