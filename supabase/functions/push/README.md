# Edge Function `push`

Envía los avisos push de Palazo (Web Push con VAPID). Un solo archivo: `index.ts`.

- `GET ?accion=clave` devuelve la clave pública VAPID (`{ "clave": "..." }`). La primera vez la función genera el par de claves y lo guarda en la tabla privada `push_config`; la clave privada no sale nunca de ahí.
- `POST` (sin cuerpo o `{"accion":"enviar"}`) procesa `notificaciones_cola`: reserva hasta 200 avisos (`push_reclamar`), los envía a todos los dispositivos del usuario, los marca con `enviado_en` y borra las suscripciones que devuelvan 404/410.
- Es pública (**Verify JWT desactivado**) pero inocua: solo vacía la cola, que únicamente rellenan los triggers del servidor. Es idempotente.
- CORS: `https://javi0513.github.io` y `localhost`.
- Usa `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, que Supabase inyecta solo; no hay que configurar secretos.
- Requiere haber ejecutado `supabase/migrations/0004_push.sql`.

Despliegue desde el panel: ver «Avisos push (0004)» en `supabase/README.md`.
