# Palazo — by JaviAI

Palazo es una app desarrollada y editada por **JaviAI** (© 2026 JaviAI). Es un prototipo funcional de una app web instalable (PWA) para jugadores de pádel. Interfaz en español, sin backend: todos los datos viven en `localStorage` y se generan con datos de prueba deterministas la primera vez.

## Funcionalidades

- **Inicio**: próximo partido de liga y posición del equipo, partidos abiertos compatibles con tu nivel, último resultado y accesos rápidos.
- **Jugar**: jugadores cerca de ti (geolocalización o ubicación del perfil, filtros de radio y nivel, invitar), partidos abiertos (apuntarse, crear) y emparejador de 4 jugadores con parejas equilibradas, probabilidad de victoria y registro de resultado con actualización de nivel.
- **Torneos**: eliminatoria (cabezas de serie y byes) y liguilla; inscripción en pareja o como jugador suelto (emparejado automático), cuadro visual y resultados que hacen avanzar el cuadro.
- **Competición** (`/liga/:id`): clasificación, próximas jornadas, resultados y ficha de equipos rivales.
- **Directo**: partidos simulados que avanzan solos, programados, y emisión de un partido propio con marcador de pádel (ventaja o punto de oro, tie-break, deshacer), cámara con marcador superpuesto y guardado con actualización de niveles. La retransmisión a otros usuarios es solo un aviso de prototipo.
- **Perfil**: datos editables, evolución del nivel (SVG), estadísticas, historial, competiciones, estadísticas globales y restablecer datos de prueba.
- Modo oscuro (`prefers-color-scheme`), diseño mobile-first y soporte PWA (`vite-plugin-pwa`).

## Cómo ejecutarlo

```bash
npm install
npm run dev         # desarrollo
npm run build       # typecheck + build de producción en dist/
npm run preview     # sirve dist/ en http://127.0.0.1:4173
npm test            # tests de la lógica pura (vitest)
npm run typecheck   # TypeScript estricto
```

La cámara requiere HTTPS o `localhost`.

## Estructura

```
src/
  lib/          Lógica pura con tests: distancia, puntuacion, nivel, emparejamiento,
                torneo, clasificacion, estadisticas (+ liga y formato)
  data/         Tipos, PRNG con semilla, seed, store (useSyncExternalStore + localStorage "padel-v1") y acciones
  components/   Avatar, NivelBadge, Tarjeta, Tabs, BottomNav, Marcador, GraficoLinea, GraficoBarras, Toast...
  pages/        Inicio, Jugar, Torneos, Liga, Directo, Emitir, VerDirecto, Perfil, Jugador
  styles.css    CSS propio con variables
public/brand/   Isotipo, logo (SVG) e iconos PNG de la PWA
```

## Próximos pasos

- Backend con Supabase y autenticación (usuarios reales, partidos y torneos compartidos).
- Streaming real con WebRTC o un servicio de vídeo para la retransmisión de partidos.
- Notificaciones push (invitaciones, recordatorios de partido, resultados).
- Chat entre jugadores y por partido.

## Demo pública (sin registro)

`npm run build:demo` compila la demo (`--mode demo-publica`, base `/Padel/demo/`, sin Supabase, sin service worker ni manifest)
en `dist/demo`; el workflow la publica junto a la app real en gh-pages (https://javi0513.github.io/Padel/demo/).
Comparte origen con la app real, así que todas las claves de almacenamiento pasan por `clave()` (`src/lib/entorno.ts`) y en la
demo llevan el prefijo `palazo-demo.`. El SW de la app real excluye `/demo/` (no lo precachea ni responde a sus navegaciones).
