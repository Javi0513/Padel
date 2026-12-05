# Dossier de producto de Palazo

Genera `Dossier-Palazo.pdf` (A4, 9 páginas) con el mismo formato que el dossier de JAVI AI.

## Archivos
- `plantilla.html` + `estilos.css`: el documento. Los textos se editan directamente en el HTML (una `<section class="pagina">` por página).
  Variables: `{{FECHA}}`, `{{MES}}`, `{{VERSION}}`; `{{CAB}}` y `{{PIE}}` insertan cabecera y pie con numeración.
- `capturas.mjs`: saca las capturas de la app con Playwright (móvil 390x844 @2x, tema oscuro, usuario demo) en `capturas/`.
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
`--url=http://localhost:4180/` (usar una app que ya esté sirviéndose).

La fecha es la del día de generación y la versión sale del `package.json`.
El vídeo P2P real necesita red, así que las capturas muestran el marcador del anotador sin emitir.
