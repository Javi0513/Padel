# Plantillas de correo de Palazo (Supabase Auth)

Seis plantillas en español, con el estilo de la marca (fondo oscuro `#080b08`, verde lima `#A6F800`). Cada una lleva el logo de Palazo en la cabecera, un icono propio según el tipo de correo, título, texto y botón adaptados, enlace de respaldo, una línea que explica por qué se recibe y el pie con el logo de JaviAI y «Palazo, by JaviAI». Están hechas con tablas y estilos en línea, a 600 px de ancho máximo, para que se vean igual en Gmail, Outlook y Apple Mail y bien en móvil.

Las imágenes son PNG alojadas en GitHub Pages (`public/correo/`, URL `https://javi0513.github.io/Padel/correo/<archivo>.png`), porque los clientes de correo no admiten SVG ni WebP. Si cambias un logo o icono, súbelo a `main` y espera a que se publique Pages.

## Dónde pegarlas

En Supabase: **Authentication → Emails → Templates** (en el panel antiguo, *Authentication → Email Templates*). Para cada plantilla:

1. Abre la pestaña indicada.
2. Escribe el **asunto** (*Subject heading*) de la tabla.
3. Borra el contenido del *Message body* y pega el HTML completo del archivo.
4. Pulsa **Save**.

| Archivo | Sección de Supabase | Asunto |
| --- | --- | --- |
| `confirmar-registro.html` | Confirm signup | Confirma tu cuenta de Palazo |
| `invitacion.html` | Invite user | Te han invitado a Palazo |
| `enlace-magico.html` | Magic Link | Tu enlace para entrar en Palazo |
| `cambio-correo.html` | Change Email Address | Confirma tu nuevo correo en Palazo |
| `restablecer-contrasena.html` | Reset Password | Restablece tu contraseña de Palazo |
| `reautenticacion.html` | Reauthentication | Tu código de verificación de Palazo |

## Variables de Supabase que usan

- `{{ .ConfirmationURL }}`: enlace del botón y del texto de respaldo (confirmar, invitación, restablecer, enlace mágico, cambio de correo).
- `{{ .Token }}`: código de 6 dígitos (solo *Reauthentication*; también sale en la vista previa del correo).
- `{{ .SiteURL }}`: enlace a Palazo en la línea del pie (debe ser `https://javi0513.github.io/Padel/`, ver `../README.md`, apartado 3).
- `{{ .Email }}` y `{{ .NewEmail }}`: dirección actual y nueva (esta última, solo en el cambio de correo).

## Notas

- Estas plantillas no contienen ningún correo personal; el remitente se configura en **Authentication → SMTP Settings** (recomendado un SMTP propio en producción, el integrado tiene un límite bajo de envíos por hora).
- Si quieres cambiar los colores, busca `#A6F800` (verde lima) y `#080b08` (fondo) en los seis archivos.
- Se pueden previsualizar abriendo los `.html` en el navegador (las variables `{{ ... }}` se verán tal cual; las imágenes se cargan desde GitHub Pages).
