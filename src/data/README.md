# Tutoriales de Palazo (`tutoriales.ts`)

Recorridos guiados que oscurecen la pantalla, resaltan el elemento real y lo explican con una tarjeta.
Motor: `src/lib/tutorial.ts` (lógica) y `src/components/Tutorial.tsx` (interfaz). Contenido: `src/data/tutoriales.ts`.

## Qué hay

- **Bienvenida**: recorrido de 12 pasos para usuarios nuevos.
- **Guías por apartado** (`guia-*`): se ven en Perfil → Guía de uso (`/guia`) y con el botón «?» de Inicio.
- **Tutoriales de versión** (`v0.16.0`…): se ofrecen tras actualizar con «Ver cómo funciona» y quedan en la Guía.
- Los pasos viven en un catálogo (`PASOS`) y los tutoriales solo listan ids: las novedades reutilizan los pasos de las guías.

## Añadir el tutorial de una versión nueva (al publicarla)

1. Pon `data-tour="nombre-corto"` en los elementos nuevos (en `Tarjeta`, la prop `tour`; en `Tabs`, `tour` en cada pestaña).
2. En `PASOS` añade los pasos con id `apartado.accion`: `ruta`, `objetivo: sel('nombre-corto')`, `titulo`, `texto` (máx. 2 frases),
   `accion` si hay que abrir una hoja o cambiar de pestaña, `requiere` (servidor, iPhone…) y `opcional` si el elemento puede no estar.
3. Si cambia un apartado, actualiza su paso o guía (`GUIAS`).
4. Añade el tutorial al principio de `VERSIONES`: `version('0.17.0', 'Título', 'Resumen', ['id.paso', …])`.
5. Si la versión solo arregla errores (o no se puede enseñar), no hay tutorial: añádela a `SIN_TUTORIAL` con el motivo.
6. Ejecuta `npm test`: falla si la versión de `package.json` tiene entrada en `novedades.ts` sin tutorial ni motivo,
   o si algún `objetivo` no existe como `data-tour` en `src/`.

## Cómo se decide qué se muestra

- Instalación nueva (sin datos previos): tras entrar, tarjeta «¿Te enseñamos cómo funciona?» → Bienvenida; no se enseñan las novedades antiguas.
- Usuario que actualiza: tarjeta de novedades con «Ver cómo funciona» (encadena los tutoriales de las versiones nuevas); si la cierra,
  queda un aviso en Inicio. La primera vez (0.16) también se ofrece la guía completa.
- Progreso por usuario en `localStorage` (`palazo.tutorial.v1.<id>`): visto / saltado. Un tutorial saltado no vuelve solo.
- Nunca se muestra con la animación de inicio o las novedades encima, en pantallas públicas (espectador, equipo, anotador),
  durante una emisión ni con el teclado abierto.
