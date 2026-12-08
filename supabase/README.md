# Palazo · backend con Supabase (fase 1)

La app funciona en **dos modos**:

- **Local** (sin variables): todo en `localStorage` con datos demo, como siempre.
- **Servidor** (con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` al compilar): cuentas, jugadores, partidos abiertos, partidos, niveles y torneos en Supabase. Los vídeos nunca se suben: se quedan en el móvil.

## 1. Crear el proyecto

1. En <https://supabase.com> crea un proyecto (plan gratuito: 500 MB de BD, auth incluido). Elige una región de la UE (p. ej. Frankfurt).
2. Anota la **Project URL** y la clave **anon public** (Project Settings → API). La clave anon es pública por diseño; la seguridad la dan las políticas RLS. **No uses nunca la `service_role` en la app.**

## 2. Crear las tablas

1. SQL Editor → *New query*.
2. Pega el contenido de `supabase/migrations/0001_inicial.sql` y pulsa **Run**.
3. Es idempotente: puedes volver a ejecutarlo sin romper nada.
4. **Después ejecuta también `supabase/migrations/0002_abierto.sql`** (también idempotente): amplía la lista de formatos de torneo con `abierto`, `grupos` y `consolacion`. Sin ella el servidor rechaza crear esos torneos. No cambia tablas ni políticas: los grupos, el cuadro final, la consolación y las opciones (categoría, reglas de partido, tercer puesto, pistas y horario) se guardan en las columnas `config` y `cuadro` (jsonb) que ya existían.
5. **Y por último `supabase/migrations/0003_confirmacion.sql`** (también idempotente; hay que ejecutarla **después de 0001 y 0002**): añade la confirmación del resultado por la pareja rival (columnas `estado`, `confirmado_por`, `confirmado_en`, `disputa_motivo`, `disputado_por`, `version_resultado`, `pendiente_desde` en `matches`) y las funciones `confirmar_partido`, `disputar_partido`, `corregir_partido`, `anular_partido` y `confirmar_vencidos`. Cambia `registrar_partido`: un partido competitivo queda **pendiente** y no mueve el nivel hasta que se confirma. Los partidos que ya existían quedan como `confirmado`. Sin esta migración la app antigua seguiría aplicando el nivel al registrar, y la nueva no podría confirmar partidos.
6. Comprueba en *Table Editor* que existen `profiles`, `open_matches`, `open_match_players`, `matches`, `tournaments`, `tournament_entries` y `tournament_rounds`, todas con RLS activado.

## 3. Configurar Auth

Authentication → **URL Configuration**:

- **Site URL**: `https://javi0513.github.io/Padel/`
- **Redirect URLs** (añadir): `https://javi0513.github.io/Padel/` y, para probar en local, `http://localhost:5173/`

Authentication → **Providers → Email**: activo. Recomendado dejar *Confirm email* activado (la app muestra «Confirma tu correo»). El correo integrado de Supabase tiene un límite bajo de envíos por hora; para producción configura un SMTP propio (Authentication → SMTP Settings). Para pruebas rápidas puedes desactivar *Confirm email* temporalmente.

Los enlaces de confirmación y de recuperar contraseña usan el flujo PKCE: hay que abrirlos en el mismo navegador donde se pidió la acción (si no, basta con entrar con email y contraseña).

## 4. Realtime

La migración añade `open_matches`, `open_match_players`, `tournaments`, `tournament_entries` y `tournament_rounds` a la publicación `supabase_realtime`. Comprobación: Database → Replication.

## 5. Conectar la app

- **GitHub Pages**: Settings → Secrets and variables → Actions → pestaña **Variables** → crea `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (variables, no secrets). Vuelve a lanzar el workflow «Publicar en GitHub Pages». Si están vacías, la app se publica en modo local.
- **Desarrollo**: copia `.env.example` a `.env.local` y rellénalo; `npm run dev`.

## Modelo de seguridad (resumen)

- Perfiles legibles por usuarios autenticados (sin email). Cada uno solo edita **su** perfil y únicamente columnas no sensibles: `nivel`, `fiabilidad`, `partidos_competitivos` e `historial_nivel` no son editables (privilegios por columna).
- Los niveles solo cambian al **confirmarse** un partido competitivo (security definer, misma fórmula que la app): `registrar_partido()` exige que quien registra sea uno de los 4 jugadores, es idempotente por id y deja el partido `pendiente` sin tocar niveles; `confirmar_partido()` (solo la pareja rival de quien registró) o la confirmación automática por plazo aplican el cambio de los 4 una sola vez, con el nivel que cada uno tenga en ese momento.
- **Confirmación del resultado** (0003): `pendiente` → `confirmado` (confirma la pareja rival) · `disputado` («No es correcto», con motivo opcional de hasta 140 caracteres; quien registró lo corrige con `corregir_partido`, que vuelve a pendiente y sube `version_resultado`, o lo anula con `anular_partido`) · `anulado`. Los amistosos nacen `confirmado`. Si nadie de la pareja rival responde en **72 h** se confirma solo (para que un rival inactivo no bloquee a jugadores honestos): la app llama a `confirmar_vencidos()` al iniciar sesión y al refrescar, y confirma los pendientes vencidos en los que juega quien llama (`confirmado_por` queda a `null` = confirmación automática). Las funciones son idempotentes, solo las ejecuta `authenticated` y `estado`, niveles y demás columnas no son editables directamente. Se mantiene el límite de 20 partidos registrados cada 24 h. Los rankings y estadísticas cuentan solo partidos confirmados. Opcional, para que se confirmen aunque nadie abra la app (pg_cron, ver el comentario de `confirmar_vencidos` en la migración):
  ```sql
  select cron.schedule('palazo-confirmar-vencidos', '*/30 * * * *', $cron$
    select public.confirmar_interno(id, null) from public.matches
    where estado = 'pendiente' and eliminado_en is null and pendiente_desde < now() - interval '72 hours'
    order by pendiente_desde, creado;
  $cron$);
  ```
- `fijar_nivel_inicial()` guarda el cuestionario de nivel (solo con menos de 5 partidos competitivos).
- Partidos abiertos: apuntarse/salir/aceptar por funciones (`apuntarse_partido`, `salir_partido`, `resolver_solicitud`); cualquiera puede pedir plaza solo para sí.
- Torneos: crea y gestiona el organizador; cada jugador se inscribe a sí mismo.
- `borrar_mi_cuenta()` borra el perfil, inscripciones, partidos abiertos y torneos propios y su fila en `auth.users`. Los partidos jugados **se conservan** para el resto con ese jugador a `null` («Jugador eliminado» en la app). Los torneos organizados por el usuario se borran en cascada (también para sus inscritos).
- `purgar_papelera()` borra lo propio con más de 24 h en la papelera; la app la llama tras cargar los datos. Opcional, limpieza global con pg_cron (Database → Extensions → pg_cron):
  ```sql
  select cron.schedule('palazo-papelera', '0 4 * * *', $$
    delete from public.open_matches where eliminado_en < now() - interval '24 hours';
    delete from public.tournaments  where eliminado_en < now() - interval '24 hours';
    delete from public.matches      where eliminado_en < now() - interval '24 hours';
  $$);
  ```
- La ubicación del perfil se redondea a 2 decimales (~1 km) con un trigger.

## Plantillas de correo

Las plantillas en español de Supabase Auth (confirmar registro, restablecer contraseña, enlace mágico, cambio de correo y reautenticación) están en `supabase/correos/`; ver su `README.md` para el asunto de cada una y dónde pegarlas.

## Fuera de la fase 1

Ligas (solo demo/local), invitaciones directas entre jugadores y la gestión de torneos por varios organizadores quedan para fases posteriores.
