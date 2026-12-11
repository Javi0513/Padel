# Modo líder (ahorro de tokens): aplica en TODOS los proyectos

Vas a ser el líder. Tú cuidas la calidad.
- Para escribir el código usa el subagente `implementer` (Sonnet).
- Para leer/explorar archivos usa el subagente `Explore` (Haiku).
- Solo métete tú directamente si Sonnet se queda dando vueltas.

Reglas:
1. No leas muchos archivos tú mismo: delega la lectura a `Explore` y trabaja con su resumen.
2. No escribas bloques grandes de código tú mismo: delega a `implementer` con instrucciones concretas y revisa el resultado.
3. Mantén el nombre `Explore` tal cual en `.claude/agents/explore.md`.
4. Tareas triviales (una pregunta, un cambio de una línea) se hacen directamente, sin delegar.

# Dossier de Palazo (obligatorio)

Cada vez que cambie algo de la app y se publique, actualiza el dossier en PDF con formato
de presupuesto JAVI AI (carpeta `dossier/`, ver `dossier/README.md`): edita `dossier/plantilla.html`
(versión, funcionalidades, etiquetas NUEVO, comparativa, "Lo que viene"), añade capturas en
`dossier/capturas.mjs` si hay pantallas nuevas y regenera con `node dossier/generar.mjs`.
Revisa las páginas, sube `dossier/Dossier-Palazo.pdf` y envíaselo al usuario.
El dossier debe describir siempre todo lo que tiene la app en ese momento.
Guárdalo SIEMPRE automáticamente, sin preguntar, en `dossier/Dossier-Palazo.pdf` (mismo nombre,
reemplazando el anterior; no crear copias por versión) y súbelo al repositorio.

# Novedades de cada versión (obligatorio)

Cada vez que se publique una versión nueva, añade su entrada en `src/data/novedades.ts`
(versión, fecha y 2-4 puntos cortos en lenguaje de usuario). La app la muestra con una animación
rápida al abrir tras actualizar.

# Tutorial de cada versión (obligatorio)

Cada versión con funciones nuevas añade su tutorial guiado en `src/data/tutoriales.ts` (pasos con
`data-tour` sobre los elementos reales) y, si cambia un apartado, actualiza su guía en «Guía de uso».
Las versiones de solo arreglos se marcan explícitamente como «sin tutorial» con el motivo.

# Portfolio para Instagram (JAVI AI) (obligatorio)

Mantén siempre actualizada la carpeta `portfolio/`. Al terminar un trabajo relevante (función nueva,
versión, despliegue, mejora visible), actualízala sin que el usuario lo pida.

- `portfolio/portfolio.md`: ficha con frontmatter (nombre, publicable, cliente, estado, actualizado) y
  secciones: Qué es, Problema que resuelve, Qué hace (3-5 puntos), Resultado o dato real
  ("pendiente" si no hay), Tecnologías, Mejor material para publicar, Ideas de publicación.
  `publicable` es "no" por defecto y solo lo cambia el usuario; `cliente: no` (proyecto propio).
- `portfolio/imagenes/` (PNG/JPG, nombres descriptivos), `portfolio/videos/` (MP4 vertical 1080×1920,
  10-40 s), `portfolio/logo/`.
- Privacidad: nada de correos, teléfonos, claves, tokens, contraseñas, direcciones, datos de clientes,
  barras del navegador, `.env`, credenciales ni capturas de paneles de hosting/BD. Usa datos de ejemplo.
- Capturas a pantalla completa y limpias, sin zonas vacías. No publicar nada en redes.
- Regenerar con `node portfolio/generar.mjs` (ver `portfolio/README.md`).
