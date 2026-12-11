# Dossier de producto de Palazo

Genera `Dossier-Palazo.pdf` (A4, 28 páginas) con el mismo formato que el dossier de JAVI AI.

## Archivos
- `plantilla.html` + `estilos.css`: el documento. Los textos se editan directamente en el HTML (una `<section class="pagina">` por página).
  Variables: `{{FECHA}}`, `{{MES}}`, `{{VERSION}}`; `{{CAB}}` y `{{PIE}}` insertan cabecera y pie con numeración.
- `capturas.mjs`: saca las capturas de la app con Playwright (móvil 390x844 @2x, tema oscuro, usuario demo; y ordenador 1440x900, tableta 1180x820 y móvil horizontal 844x390 @2x para «En cualquier pantalla») en `capturas/`.
- `generar.mjs`: capturas + variables + PDF.
- `assets/`: logo JaviAI e icono de la app.

## Requisitos
Node y Playwright con Chromium disponible (`require('playwright')`). La app debe estar compilada.

## Regenerar
```bash
npm ci && npm run build            # en la raíz de la app (genera dist/)
node dossier/generar.mjs           # capturas + PDF (arranca "vite preview" en el puerto 4180 y lo para al acabar)
node dossier/generar.mjs --sin-capturas   # reutiliza dossier/capturas/ y solo rehace el PDF
```
Opciones: `--app=RUTA` (otra copia compilada de la app; de ahí se lee la versión del `package.json`),
`--url=http://localhost:4180/` (usar una app que ya esté sirviéndose; si ya hay otro `vite preview` del mismo proyecto, arráncala con `--bypass-lock`).

La fecha es la del día de generación y la versión sale del `package.json`.
El vídeo P2P real necesita red, así que las capturas muestran el marcador del anotador sin emitir.

## Capturas de grabación y de móvil horizontal (v0.4.0 / v0.6.0)
Grabar necesita emitir con la cámara, y emitir necesita un servidor PeerJS. Para sacar `grabar-controles`, `grabar-lista` y `pantalla-movil-horizontal-directo`:
compila una copia de la app con `VITE_PEER_HOST=127.0.0.1 VITE_PEER_PORT=9100 VITE_PEER_PATH=/pj VITE_PEER_SECURE=false npx vite build --outDir <dir>`,
arranca un `PeerServer({ port: 9100, path: '/pj' })` (paquete `peer`), sirve esa copia (`vite preview --outDir <dir> --port 4182`)
y ejecuta el generador con `PALAZO_URL_EMISION=http://localhost:4182/`. Sin esa variable se omiten (se conservan las que haya).

## Capturas del partido programado (v0.7.0)
`programar-enlaces`, `equipo-estadisticas`, `anotador-mando` y `emision-controles-horizontal` también necesitan la copia con servidor PeerJS local (`PALAZO_URL_EMISION`): el organizador programa el partido, y el anotador y el equipo entran por enlace en otros contextos del navegador, sin cuenta. Los controles de grabación ahora están en la barra flotante y en Ajustes.

## Animación de inicio (v0.8.0)
El splash tapa la app en el arranque, así que `capturas.mjs` marca `palazo.inicio.visto` en sessionStorage (init script en todos los contextos). Los fotogramas `capturas/inicio-anim-1..5.jpg` salen de `portfolio/videos/animacion-inicio-1080x1920.mp4` con ffmpeg (t = 0.40, 0.62, 0.80, 1.05 y 1.75 s; `scale=540:-1,crop=540:400:0:190`).

## Todos los formatos (v0.9.0)
`capturas.mjs` usa `portfolio/lib/formatos.mjs` (selector con la lista desplegada, abierto con 10 sueltos -> parejas equilibradas -> todos contra todos, y consolación en tableta) y saca `cuadro-simetrico.jpg` del torneo demo «Abierto Palazo de Invierno» (1440x900 @2 recortado al cuadro). Las páginas 11 y 12 son nuevas. Las capturas con correo (Papelera) lo sustituyen por «tu correo».

## Modo demo para capturas

Desde la v0.9.0 la app publicada usa el servidor (Supabase, `.env.production`). Para capturas con datos de ejemplo compila el worktree en modo demo: `npx vite build --mode demo` (no carga `.env.production`).

## Ciudad automática y novedades (v0.9.1-0.9.2)
La página 16 es nueva (19 páginas). `capturas.mjs` marca `palazo.version.vista` en todos los contextos y saca `novedades-tarjeta` y `registro-ubicacion` con los helpers de `portfolio/lib/comun.mjs`.

## Confirmación del resultado por el rival (v0.10.0)
La página 17 es nueva (19 páginas). `capturas.mjs` usa `pantallasConfirmacion` (`portfolio/lib/comun.mjs`) y saca `confirmacion-inicio`, `confirmacion-hoja` y `confirmacion-disputa` con la app en modo demo (pendientes `mp1` y `mp2` del seed; la disputa se inyecta en el estado local).

## Avisos en el móvil y compartir historia (v0.11.0)
La página 18 es nueva (20 páginas; la comparativa pasa a la 19 y «Lo que viene» a la 20). `capturas.mjs` usa `pantallasAvisos` y `pantallasHistoria` (`portfolio/lib/comun.mjs`): `avisos-*.jpg`, `historia-hoja-*.jpg` y los PNG 1080x1920 descargados `historia-partido.png` / `historia-torneo.png` (modo demo).

## Chat del partido y del torneo (v0.12.0)
La página 19 es nueva (21 páginas; la comparativa pasa a la 20 y «Lo que viene» a la 21). `capturas.mjs` usa `pantallasChat` (`portfolio/lib/comun.mjs`): `chat-partido.jpg` (partido abierto `o6`), `chat-rapida.jpg` y `chat-torneo.jpg` (torneo `t2`), con la app en modo demo. Las capturas de avisos sustituyen el texto del modo demo por el de producción (`textoProduccion`).

## Amigos y peñas (v0.13.0)
Las páginas 20 (Amigos y mensajes) y 21 (Peñas y ligas) son nuevas (23 páginas; la comparativa pasa a la 22 y «Lo que viene» a la 23). `capturas.mjs` usa `pantallasSocial` (`portfolio/lib/comun.mjs`): `social-amigos`, `social-mi-qr`, `social-chat-directo`, `social-pena`, `social-pena-ranking` y `social-chat-pena` (viewport 390x844 @2, modo demo; la app se sirve bajo la URL real para que Mi QR no muestre localhost). La comparativa añade una fila de apps de comunidad y peñas.

## Retos y logros (v0.14.0)
Las páginas 22 (Retos entre amigos y peñas) y 23 (Logros y medallas) son nuevas (25 páginas; la comparativa pasa a la 24 y «Lo que viene» a la 25). `capturas.mjs` usa `pantallasRetos` (`portfolio/lib/comun.mjs`): `retos-*.jpg` y el PNG 1080x1920 `retos-historia-logro.png`, con la app en modo demo (`npx vite build --mode demo`). Las capturas de fechas usan un navegador propio con `--lang=es-ES` (y locale es-ES) para que el campo salga «dd/mm/aaaa»; se ocultan los avisos emergentes. La comparativa ya no presenta retos y logros como exclusivos (Zunderball también los tiene).

## Clubes (v0.15.0)
Las páginas 24 y 25 (Clubes y Clubes en tus partidos) son nuevas (27 páginas; la comparativa pasa a la 26 y «Lo que viene» a la 27); 0.14.0 pierde la etiqueta NUEVO. `capturas.mjs` usa `pantallasClubes` (`portfolio/lib/comun.mjs`): `clubes-lista`, `clubes-mapa`, `clubes-club`, `clubes-club-ranking`, `clubes-proponer-duplicado` y `clubes-selector-club` (viewport 390x844 @2, modo demo). Las teselas de OpenStreetMap se interceptan con `context.route` y se sirve una tesela oscura generada con canvas (si no, el mapa sale gris o con el aviso «No se pudo cargar el mapa»); geolocalización fija en Madrid y Nominatim simulado. «Lo que viene» ya no incluye «Clubes».

## Tutoriales y guía de uso (v0.16.0)
La página 26 (Tutoriales y guía de uso) es nueva (28 páginas; la comparativa pasa a la 27 y «Lo que viene» a la 28); 0.15.0 pierde la etiqueta NUEVO. `capturas.mjs` usa `pantallasTutorial` (`portfolio/lib/comun.mjs`): `tutorial-oferta`, `tutorial-bienvenida`, `tutorial-novedades`, `tutorial-guia` y `tutorial-guia-paso` (viewport 390x844 @2, tema oscuro, locale es-ES, modo demo). Se manipula localStorage como el e2e de la app: usuario nuevo = sin `palazo.version.vista` ni claves `palazo.tutorial*`; quien actualiza = `palazo.version.vista`=0.15.0 y sin claves `palazo.tutorial*`; el splash se salta con `palazo.inicio.visto` y se cierra la celebración de logros. La comparativa añade «guía paso a paso integrada».
