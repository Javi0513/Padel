---
nombre: Palazo
publicable: no
cliente: no
estado: en desarrollo
actualizado: 2026-12-07
---
## Qué es
Palazo es una app web de pádel (PWA) para encontrar partido, organizar torneos y emitir los partidos en directo desde el móvil.

## Problema que resuelve
Para jugadores de pádel, organizadores y familias. Hoy un partido o un americano se monta con grupos de WhatsApp, libretas y hojas de cálculo, y quien no está en la pista no ve nada. Palazo junta todo en un sitio: quedar, apuntar resultados, calcular clasificaciones y dejar que familia y amigos vean el partido en directo.

## Qué hace (3 a 5 puntos)
- **Encuentra partido y jugadores a tu nivel**, con un nivel Elo y su fiabilidad, para que los cruces sean equilibrados.
- **Torneos y ligas**: americano, mexicano, rey de la pista y ligas, con rondas, clasificación y podio calculados solos.
- **Directo con vídeo y marcador TV desde el móvil**, con tres enlaces para tres papeles: familia (mira), equipo (estadísticas en vivo) y anotador (pone los puntos).
- **Grabación con el marcador incrustado** y guardado de jugadas de 15 s.
- **Funciona en móvil, tableta y ordenador sin instalar nada**: se abre desde el navegador.

## Resultado o dato real
8 versiones publicadas en una semana (0.1 a 0.8), 247 tests automáticos, 15 páginas de dossier de producto. Usuarios reales: pendiente. Los datos de las capturas y vídeos son de una cuenta de demostración, no de jugadores reales.

## Tecnologías
React 19, TypeScript, Vite, PWA, WebRTC (PeerJS), MediaRecorder/canvas, Supabase (preparado), GitHub Pages/Actions, Vitest, Playwright.

## Mejor material para publicar
1. `videos/directo-marcador-tv-1080x1920.mp4`: es lo más diferencial (programar, 3 enlaces, marcador TV con puntos sumándose, vista del equipo). Ojo: la cámara es una pista simulada, no un partido real.
2. `videos/recorrido-app-americano-1080x1920.mp4`: cuenta la historia completa en 34 s, de la bienvenida al podio, y sirve de reel de presentación.
3. `videos/animacion-inicio-1080x1920.mp4` (y `-1080x1080`): 3,4 s con sonido propio sintetizado (whoosh, golpe, boom y brillo). Es el reel más corto y llamativo; úsalo con el sonido activado. Versión cuadrada para el feed.
4. `imagenes/post-americano-1080x1350.png` y el carrusel `carrusel-01` a `carrusel-04`: titular claro, capturas legibles y firma de JaviAI, listos para subir.

## Ideas de publicación
- **Reel (3 s, con sonido): "La pelota, el golpe y… PALAZO"**. Ángulo: la animación de inicio de la app, sintetizada con código (sin audio de terceros), pensada para abrir sin esperar (se salta con un toque). Usa `animacion-inicio`.
- **Reel: "De WhatsApp a app: cómo organizo un americano en 1 minuto"**. Ángulo: antes (mensajes, libreta) frente a después (inscribir, rondas, podio). Usa `recorrido-app-americano`.
- **Reel: "Directo de pádel con marcador TV desde el móvil"**. Ángulo: sin material extra, el que anota emite y la familia mira. Usa `directo-marcador-tv`.
- **Post cuadrado: "3 enlaces, 3 papeles: familia, equipo y anotador"**. Ángulo: un partido, tres vistas distintas. Usa `post-enlaces-1080x1080`.
- **Carrusel (4 láminas): "Encuentra partido, sube de nivel"**. Ángulo: portada, nivel Elo, torneos y llamada a probarla. Usa `carrusel-01` a `carrusel-04`.
- **Reel corto: "Una app, cualquier pantalla"** (antes/después de PC: el mismo torneo en móvil, tableta y ordenador). Usa `app-movil-tableta-ordenador`.
- **Post: "Construida con IA por JaviAI"**. Ángulo: proceso y cifras reales (8 versiones en una semana, 247 tests), honesto sobre que aún no hay usuarios.
