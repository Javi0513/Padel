# Dossier de producto de Palazo

Genera `Dossier-Palazo.pdf`: documento comercial **corto y visual** (A4, 9 páginas: 8 de producto y 1 de planes y precios) con el formato de marca JAVI AI. Se lee en 2-3 minutos: titulares que venden, frases cortas, iconos, cifras y pocas capturas grandes.

## Estructura (9 páginas)
1. **Portada**: logo, claim, captura de Inicio, 4 cifras clave, contacto, versión y fecha.
2. **Palazo en 30 segundos**: antes/ahora, ocho puntos fuertes con icono y «Para quién».
3. **Lo más top 1 · Directo**: marcador TV, enlaces sin cuenta, grabación de jugadas.
4. **Lo más top 2 · Juega a tu nivel**: partidos cerca, nivel real confirmado por el rival, clubes y rankings.
5. **Lo más top 3 · Compite**: los ocho formatos de torneo, varias categorías en un mismo torneo (NUEVO 0.18), retos y logros.
6. **Comunidad y coaches**: amigos con QR, peñas, chats, avisos, historias para Instagram y bloque «Para coaches» (NUEVO 0.24) con 2 capturas (panel de coach y «Mi coach»).
7. **Todo lo que incluye**: lista compacta en 3 columnas con TODAS las funciones por apartado (incluida la «Descarga de tus datos», v0.28) + «Tecnología y seguridad».
8. **Por qué Palazo**: comparativa resumida (criterio prudente y nota orientativa), «Lo que solo reúne Palazo» y «Lo que viene».
9. **Planes y precios**: Gratis, Pro (recomendado), Club y Club Pro, franja del plan Coach, banda de Coach con la «Garantía de torneo» (v0.27), comparación de precios y llamada a la acción con contacto.

## Archivos
- `plantilla.html` + `estilos-corto.css`: el documento (una `<section class="pagina">` por página; iconos como `<symbol>` SVG al principio). Variables: `{{FECHA}}`, `{{MES}}`, `{{VERSION}}`; `{{CAB}}` y `{{PIE}}` insertan cabecera y pie con numeración.
- `plantilla-completa.html` + `estilos.css`: el dossier largo anterior (28 páginas, con todo el detalle por versión). Ya no se mantiene; queda como archivo. Se puede generar a mano: `node dossier/generar.mjs --sin-capturas --plantilla=plantilla-completa.html --salida=/tmp/completo.pdf`. No se publica.
- `capturas.mjs`: saca las capturas de la app con Playwright (móvil 390x844 @2, tema oscuro, usuario demo; ordenador, tableta y móvil horizontal) en `capturas/`. Sigue sacando todas, aunque el dossier corto use pocas.
- `generar.mjs`: compila la app en modo demo (con un PeerServer local en puerto libre para el directo), saca las capturas y genera el PDF. Las capturas de emisión usan la cámara simulada de pista (`CAMARA_SIMULADA` en `portfolio/lib/comun.mjs`) y los logos ficticios de `assets/patro-demo/`.
- `assets/`: logo JaviAI e icono de la app.

## Mantenerlo (no crecer de 9 páginas)
Al añadir una versión: (1) actualiza la página que corresponda (directo, nivel, compite o comunidad) con una línea o un icono, no con una página nueva; (2) añade la función a «Todo lo que incluye» (página 7) en su apartado; (3) pon la etiqueta `NUEVO` (discreta) solo a lo de la última versión y quítala a lo anterior; (4) ajusta versión/cifras de la portada, comparativa, «Lo que viene» y planes si cambian; (5) si una captura nueva es mejor, cámbiala en su página. Las páginas son de altura fija: si algo no cabe, acorta texto.

## Requisitos
Node y Playwright con Chromium (`require('playwright')`) y las dependencias de la app (`npm ci`).

## Regenerar
```bash
node dossier/generar.mjs                  # compila la app en modo demo (carpeta temporal), saca capturas y genera el PDF
node dossier/generar.mjs --sin-capturas   # reutiliza dossier/capturas/ y solo rehace el PDF
```
Las capturas usan un puerto libre aleatorio y el `vite preview` se cierra al acabar. Opciones: `--app=RUTA` (raíz de otra copia de la app; de ahí se lee la versión), `--dist=RUTA` (carpeta ya compilada en modo demo), `--url=URL` (app ya servida), `--plantilla=` y `--salida=`.
La fecha es la del día de generación y la versión sale del `package.json`.
El entregable es solo `dossier/Dossier-Palazo.pdf`.

## Celebración de logros y avisos
`sinAvisos(ctx)` (`portfolio/lib/comun.mjs`) oculta `.toasts` y la celebración de logros (`[data-testid=celebracion-logro]`) en todo el contexto, para que no tapen clics. `capturas.mjs` lo aplica a todo contexto nuevo salvo en `pantallasRetos` (`browser.conCelebracion`), que sí captura la celebración. `pantallasTutorial` no lo usa: la app no muestra el tutorial con una celebración pendiente, así que la cierra con clic.

# Notas de capturas por versión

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
`capturas.mjs` usa `portfolio/lib/formatos.mjs` (selector con la lista desplegada, abierto con 10 sueltos -> parejas equilibradas -> todos contra todos, y consolación en tableta) y saca `cuadro-simetrico.jpg` del torneo demo «Abierto Palazo de Invierno» (1440x900 @2 recortado al cuadro). (dossier largo) páginas 11 y 12. Las capturas con correo (Papelera) lo sustituyen por «tu correo».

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
