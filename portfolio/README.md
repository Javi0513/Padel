# Portfolio de Palazo (Instagram, JAVI AI)

Material listo para publicar sobre la app Palazo y su ficha (`portfolio.md`). Nada de esto se publica solo: `publicable` lo cambia el usuario.

## Contenido
- `portfolio.md`: ficha (frontmatter + secciones fijas).
- `logo/`: `palazo-logo.svg`, `palazo-mark.svg`, `icon-512.png` (copiados de `public/brand/`) y `palazo-logo-1080x1080.png` (logo centrado sobre #080b08).
- `imagenes/`: capturas limpias (JPG; v0.16.0: `tutorial-bienvenida` y `guia-de-uso` (PNG 390x844 @3, `pantallasTutorial`, tema oscuro); v0.15.0: `clubes-lista`, `clubes-mapa` y `club-pagina` (PNG 390x844 @3, teselas del mapa simuladas); v0.14.0: `logro-desbloqueado`, `logros`, `reto-cara-a-cara` (PNG 390x844 @3) e `historia-logro` (PNG 1080x1920, la descarga de la app); v0.13.0: `amigos`, `mi-qr`, `pena` y `pena-ranking` en PNG 390x844 @3; v0.9.2: `novedades-movil.png` y `ubicacion-ciudad.png`, PNG 390x844 @3; móvil 390x844 a 3x, ordenador 1440x900 y tableta 1180x820; v0.9.0: `selector-formatos`, `parejas-equilibradas`, `todos-contra-todos` y los PNG recortados del cuadro simétrico del torneo demo `cuadro-simetrico-ordenador` 1440x900@2, `cuadro-tableta` 1180x820@2 y `cuadro-movil-horizontal` 844x390@3) y piezas para Instagram (PNG 1080x1350 y 1080x1080: `post-*`, `carrusel-*`; `post-cuadro-1080x1350` es «Tu cuadro de torneo, como en la tele»).
- `videos/`: MP4 verticales 1080x1920, H.264 + yuv420p, 30 fps, sin audio salvo el reel de la animación de inicio.
  - `recorrido-app-americano-1080x1920.mp4` (~34 s): bienvenida, inicio, jugar, americano, podio.
  - `directo-marcador-tv-1080x1920.mp4` (~37 s): programar, enlaces, emisión con marcador TV, vista del equipo.
  - `app-movil-tableta-ordenador-1080x1920.mp4` (~16 s): la app adaptándose de móvil a ordenador.
  - `reel-torneo-abierto-1080x1920.mp4` (~25 s, v0.9.0): crear abierto, parejas equilibradas, todos contra todos y cuadro simétrico con el ganador avanzando hasta el trofeo. Las tres primeras partes son móvil vertical; el cuadro se ve en una tableta horizontal (iframe 1024x720 escalado dentro de un escenario 1080x1920) porque en vertical es demasiado pequeño.
  - `reel-presentacion.mp4` (35,6 s, v0.20.0, con música) y `reel-presentacion-sin-musica.mp4` (solo efectos): reel UGC de presentación de Palazo con la portada `imagenes/reel-presentacion-portada.jpg` y la pista `videos/musica/reel-presentacion.wav` (ver «Reel de presentación»).
  - `reel-tutorial-coach.mp4` (~39 s, con música propia, sin voz): tutorial del modo Coach para entrenadores (ver «Reel tutorial Coach»).
  - `reel-tutorial-reservas.mp4` (39,8 s, con música propia, sin voz): tutorial de las reservas de pista para jugadores y clubes (ver «Reel tutorial Reservas de pista»).
  - `animacion-inicio-1080x1920.mp4` y `animacion-inicio-1080x1080.mp4` (3,4 s, con audio AAC 128k): animación de inicio con su sonido sintetizado + 1 s de Bienvenida. Fotogramas deterministas (reloj virtual) y sonido renderizado con `OfflineAudioContext` desde el mismo módulo `src/lib/sonidoInicio.ts`.
- `audio/sonido-inicio.wav`: el sonido de inicio renderizado (16 bit, 44,1 kHz, mono).
- `generar.mjs` (todo), `capturas.mjs`, `piezas.mjs`, `videos.mjs`, `lib/comun.mjs` (utilidades) y `lib/formatos.mjs` (flujo de torneos v0.9.0, compartido con el dossier).

## Regenerar
Requisitos: Node, Playwright con Chromium (`require('playwright')`), `ffmpeg`, y la app compilada.
```bash
npm ci && npm run build                       # en la raíz de la app (genera dist/)
node portfolio/generar.mjs                    # capturas + piezas + vídeos (omite directo si no hay copia de emisión)
node portfolio/generar.mjs --app=/ruta/a/worktree-compilado
node portfolio/generar.mjs --solo=piezas      # solo piezas y logo (a partir de las capturas existentes)
node portfolio/generar.mjs --solo=videos --videos=recorrido
node portfolio/generar.mjs --solo=videos --videos=cuadro    # reel del torneo abierto (v0.9.0)
node portfolio/generar.mjs --solo=videos --videos=inicio   # reel de la animación de inicio (necesita `npx rolldown`, incluido con Vite 8)
```
Opciones: `--app=RUTA` (app compilada; de ahí se leen `dist/assets` para las fuentes y `public/brand`), `--url=URL` (app ya servida),
`--solo=capturas,piezas,videos`, `--videos=recorrido,directo,pantallas,inicio,cuadro`, `--emision=DIR`.

### Directo (emisión con PeerJS local)
Emitir necesita un servidor PeerJS. Compila una copia con
`VITE_PEER_HOST=127.0.0.1 VITE_PEER_PORT=9100 VITE_PEER_PATH=/pj VITE_PEER_SECURE=false npx vite build --outDir <dir>` y pásala con `--emision=<dir>`:
el script arranca un `PeerServer` en el puerto 9100 (paquete `peer`), sirve la copia en el 4182 y lo para todo al acabar.
Todas las capturas y vídeos marcan `palazo.inicio.visto` en sessionStorage (`SALTAR_INICIO` en `lib/comun.mjs`) para que la animación de inicio no tape la app; solo el reel `inicio` la muestra.
Las páginas se sirven bajo `https://javi0513.github.io/Padel/` con `context.route`, así que nunca se ve `localhost`.

## Cómo está hecho y notas
- Cuenta demo con datos de ejemplo; se oculta el correo (no aparece Perfil con datos de contacto) y no se muestran Términos ni Privacidad.
- Los enlaces de equipo y anotador contienen tokens: en capturas y vídeo solo se muestra el inicio del enlace (`https://javi0513.github.io/Padel/#/direc…`) y no se abre el QR.
- La cámara de Chromium es un vídeo verde; se sustituye por una **pista de pádel genérica dibujada en canvas** (`lib/comun.mjs`, `CAMARA_SIMULADA`). Es imagen simulada, no un partido real: conviene decirlo si se publica.
- En el vídeo del directo se estira el área de vídeo (CSS inyectado) para llenar el móvil vertical.
- Vídeos: se graban fotogramas con el screencast de Chromium (CDP), con rótulos y ondas de toque inyectados en la página, y se montan con ffmpeg (concat con duraciones reales). En el recorrido, las rondas 2 y 3 se juegan fuera de cámara para ajustar la duración.
- Peso total: unos 24 MB.

## Modo demo para capturas

Desde la v0.9.0 la app publicada usa el servidor (Supabase, `.env.production`). Para capturas con datos de ejemplo compila el worktree en modo demo: `npx vite build --mode demo` (no carga `.env.production`).

## Novedades al actualizar (v0.9.2)
Las capturas ponen `localStorage['palazo.version.vista']` = versión del `package.json` (`saltarNovedades` en `lib/comun.mjs`) para que la tarjeta no tape la app; `tarjetaNovedades` y `registroUbicacion` (geolocalización emulada 40.4168,-3.7038) sacan las capturas específicas.

## Confirmación del resultado (v0.10.0)
`imagenes/confirmacion-pendientes.png` (Inicio con «Pendientes de confirmar») y `imagenes/confirmacion-no-es-correcto.png` (hoja de disputa), PNG 390x844 @3, con `pantallasConfirmacion` de `lib/comun.mjs` (app compilada en modo demo; la disputa se inyecta en el estado local). Los vídeos no se han regenerado en esta versión.

## Avisos e historias (v0.11.0)
`imagenes/historia-partido.png` y `imagenes/historia-torneo.png` (1080x1920, descargados de la app con `pantallasHistoria` de `lib/comun.mjs`; al partido demo se le inyecta cambio de nivel y duración) y `imagenes/avisos-movil-perfil.png` / `avisos-movil-inicio.png` (390x844 @2, `pantallasAvisos`). Salen de `node dossier/generar.mjs` (`dossier/capturas/`) con la app compilada en modo demo; los vídeos no se han regenerado.

## Chat (v0.12.0)
`imagenes/chat-partido.png` y `imagenes/chat-torneo.png` (390x844 @3, `pantallasChat` de `lib/comun.mjs`, modo demo: partido abierto `o6` y torneo `t2`). `avisos-movil-perfil.png` y `avisos-movil-inicio.png` se regeneran con `pantallasAvisos`, que cambia en el DOM el texto del modo demo («Modo de prueba…») por el de producción (`textoProduccion`). Los vídeos no se han regenerado.

## Amigos y peñas (v0.13.0)
`imagenes/amigos.png`, `mi-qr.png`, `pena.png` y `pena-ranking.png` (390x844 @3, `pantallasSocial` de `lib/comun.mjs`, modo demo). La app se sirve bajo la URL real (`servirReal`) para que Mi QR muestre `https://javi0513.github.io/Padel/` y no localhost. El dossier usa las mismas pantallas (`social-*.jpg`).

## Reel de presentación (UGC, v0.20.0)
`node portfolio/reel.mjs` genera `videos/reel-presentacion.mp4` (H.264 + AAC, 1080x1920, 30 fps, 35,6 s), `videos/reel-presentacion-sin-musica.mp4` (solo efectos de sonido), `videos/musica/reel-presentacion.wav` y `imagenes/reel-presentacion-portada.jpg`.
Requisitos: Node + Playwright con Chromium, `ffmpeg` y Python 3 con `numpy`, `scipy` y `pillow` (`pip install numpy scipy pillow`).
- Opciones: `--app=RUTA` (raíz de la app; por defecto la del repositorio), `--demo=DIR` (build demo ya compilado; si no, compila `npx vite build --mode demo` en `<tmp>/demo` con `VITE_PEER_*` hacia un PeerServer local de puerto libre —para el directo con marcador— y lo sirve en otro puerto libre; con `--demo` pasa también `--peer=PUERTO`), `--tmp=DIR` (por defecto `<tmp del sistema>/palazo-reel`), `--paso=escenas,textos,musica,video` (rehacer solo algunos pasos).
- `lib/reel_guion.json`: guion único (BPM, cada plano con su escena, inicio, zoom, giro y texto; los cortes caen en los golpes del beat: 128 BPM, 76 pulsos = 35,6 s). Cambiar un texto o un plano solo exige rehacer `textos`, `musica` y `video`.
- `lib/reel_escenas.mjs`: graba las pantallas de la app (cuenta demo, 390x844 @2, URL de producción con `servirReal`, anillo de toque inyectado) con `Page.captureScreenshot` en bucle (el screencast de Chromium entrega 1x). `lib/reel_textos.mjs`: subtítulos y tarjetas de cierre en PNG con las fuentes de la app. `lib/reel_componer.py`: móvil con inclinación, temblor de mano, punch-in en los toques y «pop» de subtítulos con PIL + numpy, codificado con ffmpeg.
- `lib/musica.py`: pista original sintetizada con numpy/scipy (128 BPM, La menor; kick, palmas, hi-hats, bajo con sidechain, lead en tresillo, risers antes del gancho, del drop (compás 7, el directo) y del cierre, golpe de pala al inicio y SFX: whoosh en cada corte, pop en cada texto y tic al pulsar). Normalizada a -14 LUFS (ffmpeg `loudnorm`, 2 pasadas, pico real <= -1,5 dBTP). La versión «sin música» lleva solo los efectos.
- Zona segura: ningún texto en los 250 px superiores, ni en los ~380 inferiores, ni en los 120 px del borde derecho; los subtítulos se centran en x=500 y se anclan a y=1530. Sin retos ni logros (v0.14). Las pantallas del directo salen de capturas existentes (`imagenes/`), porque en el build demo no se puede emitir.

## Reel tutorial Coach
`node portfolio/reel-coach.mjs` genera `videos/reel-tutorial-coach.mp4` (H.264 + AAC, 1080x1920, 30 fps, ~39 s) y `videos/musica/reel-tutorial-coach.wav`. Mismo método y estilo que el reel de presentación (build demo + Playwright + `lib/reel_componer.py` + `lib/musica.py`), con su propio guion `lib/reel_coach_guion.json` y sus escenas `lib/reel_coach_escenas.mjs` (perfil, prueba, invitar, une, grupo, lista, alumno). Mismas opciones que `reel.mjs` (`--app`, `--demo`, `--tmp`, `--paso`) y `--solo=escena,...` para regrabar solo algunas escenas. Los textos y precios del cierre salen de `src/lib/planes.ts` (sin IVA). La tarjeta «Modo demostración» se oculta con CSS y sus botones se pulsan por código.

## Reel tutorial Reservas de pista
`node portfolio/reel-reservas.mjs` genera `videos/reel-tutorial-reservas.mp4` (H.264 + AAC, 1080x1920, 30 fps, 39,8 s) y `videos/musica/reel-tutorial-reservas.wav`. Mismo método y estilo que el reel Coach, con su guion `lib/reel_reservas_guion.json` y sus escenas `lib/reel_reservas_escenas.mjs` (club, huecos, pagar, mis, cuadrante, cobrar, config) y las mismas opciones (`--app`, `--demo`, `--tmp`, `--paso`, `--solo`). Precios y días de prueba del cierre se leen de `src/lib/planes.ts`. `cap_base` en un plano del guion sube el rótulo cuando la app muestra una hoja inferior. La grabación falla si aparece texto de administración o un IBAN. Las fechas que se ven son las del día en que se graba.
