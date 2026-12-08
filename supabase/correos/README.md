# Plantillas de correo de Palazo (Supabase Auth)

Cinco plantillas en español, con el estilo de la marca (fondo oscuro `#080b08`, verde lima `#A6F800`, logo «PALAZO» en texto). Están hechas con tablas y estilos en línea, sin imágenes externas ni JavaScript, a 560 px de ancho, para que se vean igual en Gmail, Outlook y Apple Mail. Cada una lleva botón grande, enlace de respaldo en texto, el pie «Palazo, by JaviAI» y una línea que explica por qué se recibe el correo.

## Dónde pegarlas

En Supabase: **Authentication → Emails → Templates** (en el panel antiguo, *Authentication → Email Templates*). Para cada plantilla:

1. Abre la pestaña indicada.
2. Escribe el **asunto** (*Subject heading*) de la tabla.
3. Borra el contenido del *Message body* y pega el HTML completo del archivo.
4. Pulsa **Save**.

| Pestaña de Supabase | Asunto | Archivo |
| --- | --- | --- |
| Confirm signup | Confirma tu cuenta de Palazo | `confirmar-registro.html` |
| Reset password | Restablece tu contraseña de Palazo | `restablecer-contrasena.html` |
| Magic link | Tu enlace para entrar en Palazo | `enlace-magico.html` |
| Change email address | Confirma tu nuevo correo en Palazo | `cambio-correo.html` |
| Reauthentication | Tu código de verificación de Palazo | `reautenticacion.html` |

(*Invite user* no se usa: Palazo no invita desde el panel.)

## Variables de Supabase que usan

- `{{ .ConfirmationURL }}`: enlace del botón y del texto de respaldo (confirmar, restablecer, enlace mágico, cambio de correo).
- `{{ .Token }}`: código de 6 dígitos (solo *Reauthentication*; también sale en la vista previa del correo).
- `{{ .SiteURL }}`: enlace a Palazo en la línea del pie (debe ser `https://javi0513.github.io/Padel/`, ver `../README.md`, apartado 3).
- `{{ .Email }}` y `{{ .NewEmail }}`: dirección actual y nueva (esta última, solo en el cambio de correo).

## Notas

- Estas plantillas no contienen ningún correo personal; el remitente se configura en **Authentication → SMTP Settings** (recomendado un SMTP propio en producción, el integrado tiene un límite bajo de envíos por hora).
- Si quieres cambiar los colores, busca `#A6F800` (verde lima) y `#080b08` (fondo) en los cinco archivos.
- Se pueden previsualizar abriendo los `.html` en el navegador (las variables `{{ ... }}` se verán tal cual).
