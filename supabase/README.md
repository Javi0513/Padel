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

## Avisos push (0004)

Avisos en el móvil (Web Push con VAPID). No hace falta ninguna clave ni secreto: la función genera las claves VAPID sola y las guarda en una tabla privada. Todo se hace desde el panel web de Supabase.

1. **Extensiones** (solo si el paso 3 avisa de que no pudo activarlas): Database → Extensions → activa `pg_net` y `pg_cron`.
2. **Edge Function**: Edge Functions → *Deploy a new function* → *Via Editor* → nombre **`push`** (exactamente) → borra el código de ejemplo y pega todo `supabase/functions/push/index.ts` → desactiva **Verify JWT** (interruptor del propio editor o, tras crearla, Edge Functions → `push` → Details/Settings → *Verify JWT with legacy secret* en off) → **Deploy**. La función es pública pero inocua: solo vacía la cola de avisos, que solo rellenan los triggers del servidor.
3. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0004_push.sql` (después de 0001, 0002 y 0003) → **Run**. Es idempotente. Crea las tablas `push_suscripciones`, `push_preferencias`, `notificaciones_cola` y `push_config`, los triggers de avisos y los trabajos de pg_cron (cada minuto envía lo pendiente; a diario avisa de los torneos de mañana). Si ves un aviso «No se pudo activar pg_net/pg_cron», haz el paso 1 y vuelve a ejecutarlo. La URL de la función está en `public.push_url()`: si cambias de proyecto, edítala ahí y vuelve a ejecutar el archivo.
4. **Comprobar**: abre `https://yxrnzbdpyhqxfppoqhrw.supabase.co/functions/v1/push?accion=clave`; debe devolver `{"clave":"B..."}` (la clave pública VAPID). Si da 404, la función no se llama `push` o no está desplegada. Después, en la app: Perfil → *Avisos en el móvil* → activar.

Avisos que se envían (cada usuario los puede desactivar por tipo): **Confirmaciones** (te registran un resultado contra ti, lo corrigen, lo disputan o lo confirman), **Partidos abiertos** (alguien se une o pide plaza, te aceptan, falta un jugador, alguien se baja) y **Torneos** (empieza mañana, ya está en marcha). Sin dispositivo suscrito no se encola nada. En iPhone solo funciona con la app añadida a la pantalla de inicio (iOS 16.4 o superior). No hay aviso del «siguiente partido» de un torneo porque los partidos del cuadro no tienen fecha/hora en el modelo.

La cola se limpia sola a los 7 días. Con la app antigua o sin la función desplegada, todo sigue funcionando; solo falta la opción de avisos.

## Chat (0005)

Chat de cada partido abierto y de cada torneo, con avisos de mensajes nuevos. Solo hay que ejecutar un SQL (después de 0001-0004; los avisos usan la cola y el cron de 0004):

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0005_chat.sql` → **Run**. Es idempotente (se puede repetir). Crea `chat_mensajes` y `chat_leidos`, sus políticas RLS, el límite anti-spam, las funciones `chat_borrar`, `chat_marcar_leido` y `chat_no_leidos`, la preferencia de avisos `mensajes` (en `push_preferencias`), el trigger que encola los avisos y añade `chat_mensajes` a la publicación `supabase_realtime`.
2. **Comprobar**: Table Editor → deben aparecer `chat_mensajes` y `chat_leidos`; Database → Replication → `supabase_realtime` incluye `chat_mensajes`. En la app (con dos cuentas): abre un partido abierto en el que estén ambos apuntados (o un torneo con ambos inscritos) → botón **Chat** → escribe; el otro debe verlo al instante y recibir el aviso en el móvil si tiene los avisos activados. Si la tabla no existe, la app simplemente no muestra el botón Chat.

Quién participa: en un partido abierto, el creador y los jugadores **apuntados o aceptados** (quien solo ha pedido plaza no lee ni escribe hasta que lo aceptan); en un torneo, el organizador y los inscritos (jugador y compañero). No se editan mensajes; el autor borra los suyos y el creador/organizador cualquiera (borrado lógico: el texto se vacía). Límite: 20 mensajes por minuto y usuario. Avisos: como mucho uno por sala y usuario cada 2 minutos mientras no haya leído la sala, con interruptor «Mensajes del chat» en Perfil → Avisos en el móvil.

## Amigos y peñas (0006)

Amigos (solicitudes, bloqueo, QR), invitaciones reales a partidos abiertos, mensajes directos 1 a 1 y peñas (grupos con roles, partidos «solo peña», código/QR de invitación y chat de grupo). Solo hay que ejecutar un SQL, **después** de 0001-0005 (usa la cola de avisos de 0004 y el chat de 0005):

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0006_social.sql` → **Run**. Es idempotente (se puede repetir) y solo añade cosas: tablas `amistades`, `solicitudes_amistad`, `bloqueos`, `invitaciones_partido`, `conversaciones`, `penas`, `pena_miembros` y `pena_invitaciones`; la columna `open_matches.pena_id`; salas de chat nuevas (`conversacion_id` y `pena_id` en `chat_mensajes` y `chat_leidos`); las funciones de las acciones con reglas (`amistad_solicitar`, `invitacion_partido_responder`, `pena_crear`, `pena_unirse_codigo`, etc.), el trigger que avisa a los miembros de un partido de peña, la preferencia de avisos `amigos` («Amigos y peñas») y la publicación Realtime de las tablas nuevas.
2. **Comprobar**: Table Editor → deben aparecer las tablas nuevas. En la app, con dos cuentas: abre la ficha de la otra (Perfil → *Mi QR* o buscándola en Amigos) → **Añadir como amigo**; la otra lo ve en Inicio y acepta; desde su ficha, **Mensaje** abre el chat directo. Crea una peña en Perfil → *Mis peñas*, invita desde *Enlace y QR* y comprueba que un partido creado con «Solo la peña X» solo lo ve un miembro. Si 0006 no está aplicada, la app oculta todo lo social sin errores.
3. **Aviso**: no vuelvas a ejecutar 0005 después de 0006 (restauraría las reglas antiguas del chat); si ocurre, ejecuta 0006 otra vez.

Reglas: no se escribe ni se invita a quien no es amigo o ha bloqueado; solo ven un partido «solo peña» sus miembros; un código de peña caduca a los 7 días y uno nuevo anula el anterior; siempre queda al menos un admin y la peña se borra al quedarse vacía. Las ligas siguen siendo solo locales (no hay tablas de ligas en el servidor): sus invitaciones se ven únicamente en el modo de demostración.

## Retos y logros (0007)

Retos entre jugadores (pareja contra pareja, con aceptación de cada plaza y partido abierto con chat al confirmarse) y logros con medallas. Solo hay que ejecutar un SQL, **después** de 0001-0006:

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0007_retos_logros.sql` → **Run**. Es idempotente y solo añade cosas: tablas `retos`, `reto_plazas` y `logros_usuario`; la preferencia de avisos `retos_logros` («Retos y logros»); las funciones de las acciones (`reto_crear`, `reto_responder`, `reto_proponer_hora`, `reto_invitar`, `reto_responder_plaza`, `reto_cancelar`, `logros_sincronizar`...), los triggers que enlazan el partido jugado con su reto y la publicación Realtime de las tablas nuevas.
2. **Caducidad**: el SQL programa con `pg_cron` el trabajo `palazo-retos-caducidad` (cada hora). Si no tienes `pg_cron`, actívalo en Database → Extensions → `pg_cron` y vuelve a ejecutar 0007. Sin él la app sigue mostrando como caducados los retos vencidos, pero el servidor no los marca ni avisa.
3. **Comprobar**: con dos cuentas amigas, desde la ficha de la otra pulsa **Retar**; la otra lo ve en Inicio y lo acepta, elige compañero, y cuando las cuatro plazas están aceptadas y hay fecha aparece el partido abierto. Perfil → *Ver logros* muestra las medallas. Si 0007 no está aplicada, la app oculta retos y guarda los logros solo en el dispositivo.
4. **Aviso**: no vuelvas a ejecutar 0004, 0005 ni 0006 después de 0007 (redefinen funciones de avisos); si ocurre, ejecuta 0007 otra vez.

Qué valida el servidor: los clientes solo leen; todo se hace con funciones que comprueban quién es cada uno (solo se puede retar a amigos o miembros de una misma peña, sin bloqueos; solo el retado responde; cada compañero acepta su plaza; caducan a los 7 días sin respuesta o con la fecha pasada). Los logros **no se pueden falsificar**: `logros_sincronizar()` no recibe datos del cliente y recalcula en el servidor, a partir de partidos confirmados, torneos, peñas, amistades y retos, los logros que puede comprobar (partidos, rachas, remontadas, roscos, tres sets, MVP, madrugador/noctámbulo, fidelidad semanal, torneos jugados y organizados, nivel, compañeros y rivales, amigos, peñas, retos y revanchas). Tres logros solo se calculan en el dispositivo y **no se publican**: *Campeón* (depende del cuadro de cada formato), *En directo* y *Para la posteridad* (emitir y grabar ocurren en el móvil). Madrugador y noctámbulo se basan en la hora del partido, que en algunos flujos es la del registro.

## Clubes (0008)

Catálogo de clubes con mapa, avisos de partidos y torneos nuevos en los clubes que sigues, ranking por club y dos logros nuevos. Solo hay que ejecutar un SQL, **después** de 0001-0007:

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0008_clubes.sql` → **Run**. Es idempotente y solo añade cosas: las tablas `clubes` y `clubes_seguidos`; la columna `club_id` (opcional, FK `on delete set null`) en `open_matches`, `tournaments` y `matches`; la preferencia de avisos `clubes` («Mis clubes»); las funciones `crear_club`, `editar_club`, `club_seguir`, `club_dejar`, `clubes_cerca`, `club_ranking`, `club_resumen` y `clubes_vincular_antiguos`; los triggers de avisos y el vínculo automático de partidos jugados; y los logros «Trotamundos» y «De la casa» en `logros_catalogo`, `logro_valor` y `logros_sincronizar`. **No siembra ningún club**: los propone la gente desde la app (Jugar → Clubes → Proponer).
2. **Comprobar**: Table Editor → deben aparecer `clubes` y `clubes_seguidos`. En la app, Jugar → **Clubes**; propón uno con «Usar mi ubicación», tocando el mapa o buscando la dirección. Si 0008 no está aplicada, la app oculta Clubes y los selectores de club pasan a texto libre, sin errores.
3. **Aviso**: no vuelvas a ejecutar 0004-0007 después de 0008 (redefinen `push_encolar` y `logros_*` a su versión anterior); si ocurre, ejecuta 0008 otra vez.

**Marcar un club como verificado** (solo el dueño de la app, en el SQL Editor; la app nunca puede hacerlo). Los clubes sin verificar se muestran con la etiqueta «Añadido por la comunidad» y su creador puede editarlos; al verificarlos dejan de ser editables:

```sql
update public.clubes set verificado = true where id = '<id del club>';
-- o por nombre: update public.clubes set verificado = true where nombre_norm = public.club_normalizar('Nombre del club');
```

**Vincular partidos y torneos antiguos** (los creados antes con el club en texto libre). Pega esto en el SQL Editor; enlaza los partidos abiertos, torneos y partidos jugados sin `club_id` cuyo texto de club coincide (sin mayúsculas ni acentos) con **un único** club del catálogo. Si dos clubes tienen el mismo nombre, no vincula ese nombre. Se puede repetir:

```sql
select * from public.clubes_vincular_antiguos();                    -- todos los clubes
select * from public.clubes_vincular_antiguos('<id del club>');     -- solo uno
```

Los partidos jugados que llegan con el nombre exacto de un club del catálogo se vinculan solos (para el ranking y los logros).

Qué valida el servidor: lectura de clubes para cualquier usuario con sesión; escritura **solo** por funciones. `crear_club` comprueba nombre (2-80), dirección, municipio, lat/lon, pistas (1-60), tipo (indoor/outdoor/mixto), servicios conocidos, web http(s) y teléfono; máximo **5 clubes por usuario y día** y rechaza el mismo nombre a menos de 300 m. `editar_club` solo deja al creador y mientras no esté verificado. Se pueden seguir hasta 50 clubes. `club_ranking` cuenta solo partidos **confirmados** de los últimos 90 días y devuelve únicamente jugador, partidos, victorias y nivel (nunca partidos abiertos ni «solo peña»). Los avisos de club (partido abierto compatible con tu nivel en un club que sigues, y torneo nuevo) **nunca** se envían para partidos «solo peña», respetan los bloqueos y el interruptor «Mis clubes», y el servidor corta en **3 avisos de club por usuario y día** (hora de Madrid).

Mapa y búsqueda de direcciones (sin configurar nada): el mapa son teselas de OpenStreetMap con Leaflet (se cargan solo en las pantallas con mapa) y las direcciones se buscan con Nominatim solo al pulsar «Buscar» (máx. 1 petición por segundo; solo se envía el texto de la dirección). Si usas la app con mucho tráfico, cambia a un proveedor de teselas propio: la política de OpenStreetMap no admite uso intensivo.

## Categorías en un mismo torneo (0010)

Solo hace falta para torneos con **varias categorías** (Masculino 3ª, Femenino 3ª, Mixto A…). Los torneos de una sola categoría funcionan igual con o sin ella.

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0010_categorias.sql` → **Run** (después de 0009). Es idempotente: añade `tournament_entries.categoria` (la clave primaria pasa a `torneo_id, jugador_id, categoria` para que un jugador pueda estar en varias categorías), recalcula el límite de jugadores del plan sobre los jugadores **distintos de todo el torneo** (PL002; los clubes verificados con plan siguen exentos), aplica las plazas por categoría (`categoria_completa`, PL005) y amplía los límites de tamaño de `config` (40 kB) y `cuadro` (500 kB).
2. Las categorías, su formato y sus cuadros se guardan en el JSON de `tournaments.config` / `tournaments.cuadro` (`categorias`); los torneos antiguos se siguen leyendo igual.
3. Si vuelves a ejecutar 0001-0009, ejecuta de nuevo 0010 (0001 reinicia los privilegios y 0009 redefine el trigger de inscripciones).

## Planes (0009)

Planes Gratis y Pro con límites aplicados en el servidor. Solo hay que ejecutar un SQL, **después** de 0001-0008:

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0009_planes.sql` → **Run**. Es idempotente y solo añade cosas: las columnas `plan` (`gratis`/`pro`), `pro_hasta`, `plan_origen` (`prueba`/`pago`/`regalo`) y `prueba_usada_en` en `profiles`; `clubes.club_plan` (`null`/`club`/`club_pro`); la tabla `dispositivos`; las funciones `es_pro(uid)`, `plan_limite(clave, uid)`, `plan_club_exento(club)`, `empezar_prueba()`, `registrar_dispositivo(id, nombre)` y `revocar_dispositivo(id)`; y los triggers `BEFORE INSERT` que aplican los límites. No redefine ninguna función anterior, así que volver a ejecutar 0001-0008 no los quita.
2. **Comprobar**: Table Editor → `profiles` tiene las columnas nuevas. En la app, Perfil → *Mi plan* → **Ver planes** → *Empezar 7 días gratis*. Si 0009 no está aplicada, la app trata a todos como Gratis y aplica los límites en el dispositivo.

**El cliente no puede escribir el plan** (ni `plan`, `pro_hasta`, `plan_origen`, `prueba_usada_en` ni `club_plan`): no están en ningún `grant update`. Solo cambian `empezar_prueba()`, el SQL Editor o, más adelante, un webhook con `service_role`.

**Dar Pro a mano a un usuario** (por ejemplo, al dueño de la app; sustituye el correo y la fecha):

```sql
update public.profiles set plan = 'pro', plan_origen = 'regalo', pro_hasta = '2099-12-31'
where id = (select id from auth.users where email = 'tu@correo.com');
```

Para quitarlo: `update public.profiles set plan = 'gratis', plan_origen = null, pro_hasta = null where id = ...;`. Al caducar `pro_hasta` el usuario vuelve a Gratis solo (`es_pro` comprueba la fecha); no hace falta ningún trabajo programado.

**Ver quién es Pro**:

```sql
select p.nombre, u.email, p.plan_origen, p.pro_hasta, p.prueba_usada_en
from public.profiles p join auth.users u on u.id = p.id
where public.es_pro(p.id) order by p.pro_hasta;
```

**Club con plan Club / Club Pro** (se contratan por contacto, no desde la app). Un club **verificado** con `club_plan` no tiene límite de torneos activos ni de jugadores por torneo para los torneos vinculados a él:

```sql
update public.clubes set verificado = true, club_plan = 'club' where id = '<id del club>';   -- o 'club_pro'; null para quitarlo
```

Ojo: la exención se basa en el vínculo `club_id` del torneo (como en 0008, lo fija el organizador); no hay una lista de organizadores autorizados por club.

**Límites del plan Gratis** (la tabla única del servidor es `plan_limite()`; la del cliente, `src/lib/planes.ts`; Pro entre paréntesis):

| Límite | Gratis | Pro | Error del servidor |
|---|---|---|---|
| Torneos activos organizados (inscripción o en curso, fuera de la papelera; restaurar de la papelera también cuenta) | 2 | ilimitados | `plan_limite_torneos` (PL001) |
| Jugadores por torneo (una pareja cuenta 2) | 32 (16 parejas) | 128 (64 parejas) | `plan_limite_parejas` (PL002) |
| Peñas creadas | 1 | ilimitadas | `plan_limite_penas` (PL003) |
| Retos activos enviados (propuesto, contrapropuesta, abierto o confirmado) | 3 | ilimitados (siguen los 20 pendientes de 0007) | `plan_limite_retos` (PL004) |
| Dispositivos con la cuenta abierta a la vez | 2 | 5 | `registrar_dispositivo` devuelve `estado: 'limite'` |

La app traduce esos códigos a un mensaje con el botón «Ver planes». Se comprueba al insertar: bajar de Pro a Gratis nunca borra nada, solo impide crear más por encima del límite. `empezar_prueba()` devuelve la fecha de fin (7 días), solo se puede usar una vez por usuario (`prueba_ya_usada`, PL010) y no se gasta si ya eres Pro (`ya_es_pro`, PL011).

**Dispositivos por cuenta**: cada dispositivo genera un id aleatorio (guardado en el navegador) y llama a `registrar_dispositivo(id, nombre)` al iniciar sesión, al abrir la app, al volver a primer plano y cada pocos minutos. Si es nuevo y ya hay el máximo de dispositivos **activos** (no revocados y vistos en los últimos 30 días), la función **no lo registra** y devuelve `{estado:'limite', limite, dispositivos:[…]}`: la app muestra la pantalla «Tu cuenta Gratis ya está abierta en 2 dispositivos» con la lista y «Cerrar sesión en ese dispositivo» (`revocar_dispositivo(id)`). Un dispositivo revocado recibe `estado:'revocado'` en su siguiente comprobación y cierra sesión. Cada usuario solo ve (RLS) y revoca los suyos; no hay escritura directa en la tabla. Al cerrar sesión normalmente la app revoca su propio dispositivo para liberar plaza. Las pantallas sin cuenta (anotador, espectador, enlace de equipo) no cuentan como dispositivo. Al bajar de Pro a Gratis no se expulsa a nadie: solo se impiden altas nuevas por encima del límite. Ver los dispositivos de alguien: `select * from public.dispositivos where usuario = '<id>' order by ultima_vez desc;` (y para liberar plazas a mano: `update public.dispositivos set revocado = true where usuario = '<id>';`).

**Qué NO se puede garantizar en el servidor**: las jugadas guardadas (5 por partido en Gratis) se cuentan en el dispositivo, y el directo es WebRTC entre móviles (no pasa por Supabase): el límite de espectadores (8) es técnico y el mismo para todos los planes mientras sea P2P; solo los clubes Club Pro emiten por Cloudflare, con sus cupos de servidor (ver «Directo Club Pro (0011)»). El límite de dispositivos solo vale mientras la sesión sea legítima: un token de sesión copiado seguiría siendo válido hasta que caduque, aunque ese dispositivo no esté registrado (la comprobación la hace la app, no la API). Un cliente modificado puede saltarse todo lo que se aplica solo en el móvil.

**Cobro real (más adelante)**: se conectará Stripe. El flujo previsto: Stripe Checkout/Portal desde una Edge Function y un **webhook** (`checkout.session.completed`, `invoice.paid`, `customer.subscription.deleted`) que, con la `service_role`, actualiza `plan = 'pro'`, `plan_origen = 'pago'` y `pro_hasta` (fin del periodo pagado) del usuario. Como `es_pro` solo mira `pro_hasta`, renovar es alargar esa fecha y cancelar es dejar que caduque. La app no guarda datos de pago.

## Directo Club Pro (0011)

Solo hace falta si quieres que un club con plan **Club Pro** pueda emitir un directo para muchos espectadores (hasta **300 a la vez** y **600 horas de espectador al mes** por club). El resto de usuarios sigue con el directo normal entre móviles (hasta 8 espectadores) y no necesita nada de esto. Si no haces estos pasos, la app sigue funcionando: el directo cae al modo normal con un aviso.

Cómo funciona (para que sepas qué estás montando): el vídeo del emisor sube a **Cloudflare Realtime (SFU)** y los espectadores lo reciben de ahí. Palazo nunca guarda la clave de Cloudflare en la app: la guarda **una función de Supabase** (`directo`) que hace de intermediaria. El marcador viaja por el Realtime de Supabase (ya incluido).

**Paso 1 · Cuenta de Cloudflare.** Entra en <https://dash.cloudflare.com/sign-up>, crea una cuenta gratuita y confirma el correo.

**Paso 2 · Crear la app de Realtime.** En el panel de Cloudflare, menú lateral → **Realtime** → **SFU** → **Create Application** (ponle de nombre «palazo»). Al crearla verás dos datos: **App ID** y **App Token** (el token puede llamarse «Secret»). Cópialos en un bloc de notas **sin pegarlos en ningún chat ni correo**.

**Paso 3 · Guardarlos en Supabase como secretos.** Supabase → **Edge Functions** → **Secrets** → *Add new secret*, dos veces:

| Nombre (tal cual) | Valor |
|---|---|
| `CF_REALTIME_APP_ID` | el App ID de Cloudflare |
| `CF_REALTIME_APP_TOKEN` | el App Token de Cloudflare |

**Paso 4 · Ejecutar el SQL.** SQL Editor → *New query* → pega `supabase/migrations/0011_directo_cf.sql` → **Run** (después de 0009 y 0010). Es idempotente: crea `directos_cf` (un registro por directo) y `directos_cf_espectadores` (latidos y segundos vistos), las funciones `directo_cf_elegible()`, `directo_cf_unirse()`, `directo_cf_latido()`, `directo_cf_uso_mes()` y `directo_cf_resumen()`, y activa la seguridad por filas (nadie puede escribir desde la app: solo la función).

**Paso 5 · Crear la función `directo`.** Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor** → nombre exacto `directo` → borra el código de ejemplo y pega **todo** el contenido de `supabase/functions/directo/index.ts` → **Deploy**. Después, en la función → **Settings** (Details) → desactiva **Verify JWT**. Es necesario porque los espectadores pueden ser anónimos (solo tienen el enlace); para **emitir**, la propia función comprueba tu sesión y que seas el gestor de un club Club Pro verificado.

**Paso 6 · Marcar un club como Club Pro.** El «gestor» de un club es **quien lo creó** en la app (`clubes.creado_por`; no hay otra tabla de gestores). Para verlo: `select id, nombre, creado_por, verificado, club_plan from public.clubes order by creado desc;`. Cuando el club haya contratado el plan:

```sql
update public.clubes set verificado = true, club_plan = 'club_pro' where id = '<id del club>';
```

Para quitarlo: `update public.clubes set club_plan = null where id = '<id del club>';`.

**Paso 7 · Probar.** Entra en la app con la cuenta que creó ese club → Directo → Emitir partido → *Empezar a emitir*. Si todo va bien, arriba verás **«Directo Club Pro · N espectadores»** y el uso del mes del club, y el enlace/QR de compartir llevará `?cf=…`. Si ves «No se pudo conectar con el directo Club Pro…», el directo ha caído al modo normal: revisa los secretos (paso 3), que la función se llama exactamente `directo` y que **Verify JWT** está desactivado.

**Cupos y qué pasa al superarlos** (los aplica el servidor, no el móvil): máximo **300 espectadores simultáneos por directo** (cuenta quien ha dado señales en los últimos 60 s) y **600 horas de espectador al mes por club** (mes natural, hora de Madrid; cada espectador manda un latido cada 30 s). Si un directo está lleno, el espectador ve «Este directo está lleno»; si el club agotó el mes, «Cupo mensual del club agotado». Uso del mes de un club:

```sql
select public.directo_cf_uso_mes('<id del club>') / 3600.0 as horas_mes;   -- solo se puede ejecutar con rol de servicio / SQL Editor
```

**Coste de Cloudflare.** Cloudflare Realtime SFU cobra por el vídeo que **sale** hacia los espectadores: **1.000 GB al mes gratis** y después **0,05 $ por GB** (lo que **sube** el emisor no se cobra). Palazo limita al emisor a 720p y ~1,2 Mbps. Cuentas: 600 horas de espectador a 1,2 Mbps ≈ 600 × 3.600 s × 1,2 Mbps ÷ 8 ≈ **324 GB**, así que un club que agote su cupo mensual **no sale del mes gratuito**; hacen falta unos 3 clubes al tope para pasar de 1.000 GB (a partir de ahí, ≈ 16 $ por cada 324 GB extra). Revisa el consumo en Cloudflare → Realtime. La clave de Cloudflare solo existe en los secretos de Supabase: si sospechas que se ha filtrado, créala de nuevo en Cloudflare y actualiza el secreto.

Límites conocidos: el directo Club Pro no admite (todavía) los mandos remotos de un partido programado (anotador y equipo van por el modo normal); si el emisor se cae más de 3 minutos, el directo se da por terminado para los espectadores nuevos.

## Patrocinadores (0012)

Solo hace falta si quieres que los logos de patrocinadores salgan en el directo (función de **Pro** y de los **clubes con plan Club o Club Pro**). Sin esto la app sigue funcionando: el apartado «Patrocinadores» avisa de que aún no está activo en el servidor.

**Paso 1 · Ejecutar el SQL.** SQL Editor → *New query* → pega `supabase/migrations/0012_patrocinadores.sql` → **Run** (después de 0008, 0009 y 0010). Es idempotente. Hace cuatro cosas:

- Crea el **bucket público `patrocinadores`** en Storage (máx. 150 KB por archivo; webp, png o jpeg) y sus políticas en `storage.objects`: cualquiera puede **ver** los logos; solo puedes **subir, cambiar o borrar** dentro de tu carpeta `<tu id de usuario>/`.
- Añade `clubes.patrocinadores` (lista de hasta 8 logos `{ id, url, nombre? }`; la url debe ser `https` y apuntar a ese bucket). Solo la cambia el **gestor del club** (`clubes.creado_por`, aunque el club esté verificado) con la función `club_fijar_patrocinadores()`, que exige Pro o un club **verificado con plan Club/Club Pro** (error `plan_patrocinadores`). `editar_club` no cambia.
- Los logos de un **torneo** van dentro de su configuración (`tournaments.config -> 'patrocinadores'`; si no existe, hereda los del club). Mismo formato validado y un trigger que exige Pro del organizador o torneo de un club verificado con plan. El límite de 40 kB de la configuración no cambia (8 logos son unos cientos de bytes).
- Si tu proyecto no tuviera Storage, el SQL lo avisa y se salta el bucket.

**Paso 2 · Comprobar el bucket.** Supabase → **Storage**: debe aparecer `patrocinadores` marcado como **Public**. No hay que crear nada más ni activar claves.

**Paso 3 · Probar.** Con la cuenta que creó un club con plan (o con una cuenta Pro): Clubes → tu club → **Patrocinadores** → *Añadir logo*. Se redimensiona en el móvil (máx. 400 px y 150 KB) antes de subirlo. Para dar el plan a un club: `update public.clubes set verificado = true, club_plan = 'club' where id = '<id del club>';`.

**Cómo viajan los logos al público.** Por el mismo canal que el marcador: en el directo entre móviles (PeerJS) por el canal de datos; en el directo Club Pro, por el broadcast de Supabase Realtime. Solo se mandan al entrar un espectador y cuando cambian (no con cada punto). En el directo Club Pro solo viajan URLs del servidor (una imagen incrustada no cabe en un mensaje de Realtime).

**Notas.** Al quitar un logo de la lista **no se borra** el archivo del bucket (puede estar copiado en un torneo o en otro directo); los archivos ocupan como mucho 150 KB. Los logos de un club deben estar en la carpeta de su gestor. Los ajustes de «qué logos salen en este directo» se guardan en el dispositivo del emisor.

## Cuenta (0.20)

Perfil → **Cuenta** permite cambiar la contraseña y el correo. No hay migración SQL: todo va por Supabase Auth. Plan Pro, nivel, partidos, amigos, dispositivos, avisos push e invitaciones están ligados al **id de usuario** (`auth.users.id`), nunca al correo (el correo vive solo en `auth.users` y nada de `public` ni de las funciones lo usa), así que al cambiarlo se conserva todo.

Ajustes en Supabase (Authentication → **Sign In / Providers → Email**):

- **Secure email change**: si está **activo**, Supabase exige confirmar el cambio también desde el correo **antiguo**; quien ya no tiene acceso a él no podría cambiarlo. **Desactívalo** para que baste con el enlace enviado al correo nuevo.
- **Secure password change**: si está **activo**, para cambiar la contraseña hace falta haber iniciado sesión hace poco o confirmar con un código enviado al correo. La app ya lo soporta: al recibir «reauthentication needed» llama a `auth.reauthenticate()` (plantilla **Reauthentication**, código de 6 dígitos) y completa con `updateUser({ password, nonce })`. Puedes dejarlo activo o no.
- El enlace de confirmación del correo nuevo usa la plantilla **Change Email Address** (`supabase/correos/cambio-correo.html`) y redirige a la URL de la app, que debe estar en Authentication → **URL Configuration → Redirect URLs** (la misma de la sección 3).
- Un cambio de correo pendiente se puede **reenviar** desde la app; Supabase no permite cancelarlo: si te equivocas, ignora el enlace (caduca) o pide otro cambio con el correo correcto.

**Usuario que perdió el acceso a su correo y no recuerda la contraseña** (no puede entrar ni usar «Olvidé mi contraseña»): lo resuelve el administrador conservando la cuenta. Lo más seguro: Authentication → **Users** → el usuario → menú ⋯ → *Update email* (o *Send password recovery* al correo nuevo). Alternativa en SQL Editor, solo si el panel no basta, y sabiendo que se salta la confirmación:

```sql
update auth.users
   set email = 'nuevo@correo.com', email_confirmed_at = now(), updated_at = now()
 where id = '<uuid del usuario>';
update auth.identities
   set identity_data = jsonb_set(identity_data, '{email}', to_jsonb('nuevo@correo.com'::text)), updated_at = now()
 where user_id = '<uuid del usuario>' and provider = 'email';
```

Después el usuario usa «Olvidé mi contraseña» con el correo nuevo. Comprueba antes la identidad de quien lo pide: quien controla el correo controla la cuenta.

## Administración (0013)

Panel `/admin` (solo para administradores), plan con fechas para los usuarios e informe semanal por correo. Necesita haber ejecutado 0001-0011 (0012 no hace falta).

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0013_admin.sql` → **Run**. Es idempotente. Crea `admins`, `admin_acciones`, las columnas `profiles.pro_desde` y `profiles.plan_periodo` (los usuarios no pueden escribirlas), las funciones del panel (`admin_usuarios`, `admin_resumen`, `admin_registros_semanales`, `admin_dar_plan`, `admin_quitar_plan`; todas fallan con `no_admin` si quien llama no es administrador) y el trabajo `palazo-informe-semanal` de pg_cron. Si dice que no pudo activar `pg_net` o `pg_cron`, actívalas en Database → Extensions y vuelve a ejecutarlo.
2. **Hacerte administrador** (SQL Editor; sustituye `TU_CORREO` por el correo con el que entras en la app):
   ```sql
   insert into public.admins(user_id) select id from auth.users where email = 'TU_CORREO' on conflict do nothing;
   ```
   Es la única forma de añadir administradores (la tabla no se puede escribir desde la app). Para quitar a uno: `delete from public.admins where user_id = (select id from auth.users where email = 'CORREO');`. Después, en la app, Perfil → «Administración».
3. **Clave de Resend**: en resend.com → API Keys → *Create API Key* con permiso **Sending access** y el dominio `mail.monetizaplus.com`. Cópiala y pégala en Supabase → Edge Functions → **Secrets** → *Add new secret* con nombre `RESEND_API_KEY`. Nunca la escribas en el chat ni en el código.
4. **Crear la función `informe`**: Supabase → Edge Functions → *Deploy a new function* → *Via Editor* → nombre `informe` → borra el ejemplo y pega todo `supabase/functions/informe/index.ts` → **Deploy**. En sus ajustes desactiva **Verify JWT** (la llama el cron sin sesión); la función se protege por dentro: solo actúa con el secreto compartido que generó 0013 (lo guarda la tabla privada `admin_config` y lo usa el cron solo) o con la sesión de un administrador (botón «Enviarme el informe ahora» de `/admin`). Si cambias de proyecto de Supabase, edita `public.informe_url()` en 0013 y vuelve a ejecutarlo.
5. **Probar**: en `/admin` pulsa «Enviarme el informe ahora» (llega a tu correo). Sin `RESEND_API_KEY` la función responde `sin_clave_resend` y la app lo explica. Para probar el envío a todos los administradores: `select public.informe_disparar(true);` en el SQL Editor.

**Cuándo se envía**: los lunes a las 08:00 hora de Madrid. pg_cron trabaja en UTC y Madrid cambia de hora, así que el trabajo se programa los lunes a las **06:00 y a las 07:00 UTC** (`0 6,7 * * 1`) y `informe_disparar()` solo envía cuando en Madrid son las 08:xx; así llega a las 08:00 en invierno (07:00 UTC) y en verano (06:00 UTC).

**Cambiar el día o la hora**: en el SQL Editor,
```sql
select cron.unschedule('palazo-informe-semanal');
select cron.schedule('palazo-informe-semanal', '0 6,7 * * 5', 'select public.informe_disparar()');  -- viernes
```
Los dos números de la hora son la hora de Madrid menos 2 y menos 1 (UTC en verano e invierno), el último número es el día (0 domingo, 1 lunes… 5 viernes). Si cambias la hora de Madrid (por defecto las 8), edita también `<> 8` en `public.informe_disparar` (en 0013) y vuelve a ejecutar el archivo, que además reprograma el trabajo del lunes. Para dejar de recibirlo: `select cron.unschedule('palazo-informe-semanal');`.

**Ingresos estimados**: Pro de pago mensual × 4,99 € + anual × 39,99 € / 12, usando `profiles.plan_periodo` ('mensual' o 'anual'; sin dato cuenta como mensual). Es una estimación. Un futuro webhook de pagos (o tú por SQL) debe rellenar `plan_origen = 'pago'` y `plan_periodo`; `pro_desde` se fija solo cuando alguien pasa a Pro.

**Privacidad**: el panel, el CSV y el informe contienen correos de usuarios. Solo los ven los administradores (las funciones lo comprueban en el servidor, no solo la app) y el informe va únicamente al correo de cada administrador. No compartas el CSV ni reenvíes el informe. Cada «Dar prueba / Regalar / Quitar Pro» queda registrado en `admin_acciones`.

## Prueba de clubes (0014)

Desde la v0.23 el gestor de un club puede probar **Club o Club Pro 14 días gratis** desde la pantalla Planes. Necesita haber ejecutado 0001-0013 (0012 y 0013 son opcionales: lo que dependa de ellas se omite y, si las ejecutas después, vuelve a ejecutar 0014).

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0014_prueba_club.sql` → **Run**. Es idempotente. Añade a `clubes` las columnas `club_plan_desde`, `club_plan_hasta`, `club_plan_origen` (`prueba`/`pago`/`regalo`) y `club_prueba_usada_en`, y a `profiles` la columna `prueba_club_usada_en` (los usuarios no pueden escribir ninguna). Crea `club_plan_vigente(club)`, `empezar_prueba_club(club, plan)` y las funciones del panel (`admin_clubes`, `admin_plan_club`, `admin_quitar_plan_club`), y amplía `admin_resumen` e `informe_datos`.
2. **Qué cambia para los clubes**: la prueba **funciona aunque el club no esté verificado** (sus torneos no tienen límite, puede poner patrocinadores y, con Club Pro, emitir el directo para muchos espectadores). Los planes **de pago o regalados siguen exigiendo club verificado**. Al caducar la fecha (`club_plan_hasta`) el club vuelve al plan gratuito solo, sin ningún trabajo programado; lo que ya se creó no se borra.
3. **Reglas de la prueba**: solo el gestor (quien creó el club); **una por club y una por usuario**, sea cual sea el plan de club; no se puede empezar si el club ya tiene un plan en curso. Si ya la usó, la app muestra «Contratar», que abre un resumen y prepara un correo a la dirección de contacto de la app.
4. **Probar**: con una cuenta que haya creado un club, Perfil → Planes → *Probar 14 días gratis* en Club o Club Pro → elige el club → *Activar prueba*. Debe verse «Club Pro de prueba desde… hasta… · quedan 14 días» en la página del club y en Perfil → Cuenta.

**Desde el panel `/admin` → Clubes** (o por SQL) el administrador puede activar Club o Club Pro 1, 3, 6 o 12 meses, regalarlo, dar una prueba o quitar el plan. Cada cambio queda en `admin_acciones`. Un plan de pago o regalo en un club sin verificar no vale hasta que lo verifiques (el panel lo avisa); para verificarlo: `update public.clubes set verificado = true where id = '...';`.

**Poner un plan a mano por SQL como hasta ahora** sigue funcionando: `update public.clubes set verificado = true, club_plan = 'club_pro' where id = '...';` lo deja de pago y sin fecha de fin. Para ponerle fecha de fin: `update public.clubes set club_plan_hasta = now() + interval '1 year' where id = '...';`.

**Si vuelves a ejecutar 0009, 0011, 0012 o 0013 después de 0014**, esas funciones vuelven a su versión anterior (sin caducidad ni datos de clubes en el panel y el informe): **ejecuta 0014 otra vez** y queda todo como antes. 0010 se puede repetir sin problema. Funciones de 0009-0013 que 0014 redefine (mismas firmas): `plan_club_exento` (la usan los triggers de torneos y patrocinadores), `directo_cf_club_de` (quién puede emitir en Club Pro), `club_fijar_patrocinadores`, `admin_resumen` e `informe_datos`.

**Privacidad**: la lista de clubes del panel incluye el correo del gestor; solo la ven los administradores.

## Coach (0015)

Desde la v0.24 cualquier jugador puede activar **«Soy coach»** en Perfil: ficha pública, alumnos, grupos de clase con chat, agenda de clases con pase de lista, notas privadas, ejercicios y comentarios sobre jugadas. Necesita haber ejecutado 0001-0014 (si falta alguna opcional, lo que dependa de ella se omite; si la ejecutas después, vuelve a ejecutar 0015).

1. **SQL**: SQL Editor → *New query* → pega `supabase/migrations/0015_coach.sql` → **Run**. Es idempotente (puedes repetirla). Crea las tablas de coach (ficha, alumnos, invitaciones, grupos, clases, asistencia, notas, ejercicios, jugadas y comentarios), todas con permisos estrictos: un coach solo ve lo suyo, un alumno solo ve lo que le toca y las notas privadas no las ve nunca el alumno. Añade a `profiles` las columnas del plan (`coach_plan_desde`, `coach_plan_hasta`, `coach_plan_origen` con `prueba`/`pago`/`regalo`, y `prueba_coach_usada_en`), que los usuarios no pueden escribir, y la preferencia de avisos `coach` en `push_preferencias`.
2. **Almacenamiento de las jugadas**: la misma migración crea el bucket **privado** `jugadas-coach` (solo en 0.24-0.25; desde 0.26 la app ya no sube vídeos, ver «Jugadas por enlace (0016)») y sus políticas: solo pueden verlo y subirlo la persona que lo comparte (el alumno) y su coach. Si el panel de Storage no estuviera activo en tu proyecto, la migración se salta este paso sin dar error: actívalo (Storage) y vuelve a ejecutar 0015. Comprueba que existe en *Storage → Buckets* y que aparece como **Private**.
3. **Plan Coach**: Gratis hasta **5 alumnos** (el límite lo aplica el servidor: al aceptar al sexto, o si alguien se une con el enlace y el coach ya está en 5, la app avisa con «Hazte Coach»); con plan Coach, sin límite. **Prueba de 14 días, una por usuario**, sin tarjeta (Planes → Coach → *Probar 14 días gratis*, hace falta tener activada la ficha de coach). Precios: 9,99 €/mes o 99 €/año (ahorras 20,88 €). La contratación va por correo, como la de los clubes: Planes → *Contratar* prepara la solicitud y tú activas el plan desde `/admin` → Coaches (o por SQL, más abajo).
4. **Coaches de un club**: el gestor de un club (quien lo creó) puede añadir coaches en la página del club («Coaches del club»). Un coach añadido por el gestor de un club con plan **Club o Club Pro en vigor** tiene el plan Coach **incluido** (sin límite de alumnos) mientras dure el plan del club; si el plan del club caduca, vuelve solo a Gratis.
5. **Avisos al móvil**: los avisos de clases nuevas o canceladas, ejercicios, comentarios, solicitudes y avisos de grupo usan la cola de avisos de 0004 con una preferencia propia, **«Avisos de mi coach»** (Perfil → Avisos en el móvil). Cada persona puede apagarla.
6. **Panel `/admin` → Coaches**: lista con filtros (con plan, en prueba, de pago, regalo, caducan en 7 días, sin plan), ficha con plan, origen, desde/hasta y número de alumnos, y botones para dar prueba, regalar, activar de pago o quitar el plan. El resumen del panel y el informe semanal incluyen los coaches en prueba, de pago y los que caducan en 7 días: **vuelve a desplegar la función `informe`** (`supabase/functions/informe/index.ts`) para que el correo los muestre.
7. **Probar**: con dos cuentas. La A: Perfil → *Soy coach* → completa la ficha → *Invitar alumnos* (enlace y QR). La B abre el enlace y pulsa *Unirme como alumno*. La A crea un grupo, añade a B y crea una clase; B ve en *Mi coach* (y en Inicio) «Mis próximas clases» y responde «Voy». Para las jugadas: B → Mi coach → *Compartir una jugada* → pega un enlace https de un vídeo; A lo ve en la ficha del alumno (botón «Abrir vídeo») y lo comenta.

**Dar el plan Coach a mano por SQL** (alternativa al panel): `update public.profiles set coach_plan_origen = 'pago', coach_plan_desde = now(), coach_plan_hasta = now() + interval '1 year' where id = '...';`. Para quitarlo: `update public.profiles set coach_plan_origen = null, coach_plan_desde = null, coach_plan_hasta = null where id = '...';`.

**Si vuelves a ejecutar 0004, 0005, 0006, 0007 u 0008, o 0013 / 0014, después de 0015**, algunas funciones vuelven a su versión anterior (el chat sin grupos de clase, `push_encolar` sin la preferencia `coach`, y `admin_resumen`/`informe_datos` sin coaches): **ejecuta 0015 otra vez** y queda todo como antes. Funciones que 0015 redefine (mismas firmas): `push_encolar`, las políticas de `chat_mensajes` y `chat_leidos`, `chat_borrar`, `admin_resumen` e `informe_datos`.

**Privacidad**: las jugadas antiguas (0.24-0.25) están en un bucket privado y se ven con enlaces temporales de una hora; solo el alumno y su coach pueden pedirlos. Las nuevas son enlaces a vídeos que el alumno aloja donde quiera. La lista de coaches del panel incluye correos; solo la ven los administradores. Los precios de la ficha son orientativos: Palazo no cobra clases ni gestiona pagos entre coach y alumno.

## Jugadas por enlace (0016)

Desde la v0.26 el alumno comparte una jugada pegando el **enlace** a su propio vídeo (YouTube oculto, Google Drive, iCloud, Dropbox, Instagram...). Palazo solo guarda el enlace, el título o nota y los comentarios del coach: **ningún vídeo se sube a Supabase** (el plan gratuito tiene poco almacenamiento).

1. **SQL**: SQL Editor → pega `supabase/migrations/0016_jugadas_enlace.sql` → **Run**. Necesita 0015 y es idempotente. Añade `coach_jugadas.enlace` (https, ≤ 500 caracteres, sin espacios), hace opcionales `ruta` y `tamano`, obliga a que haya exactamente uno de `ruta` o `enlace` (las filas antiguas siguen válidas), cambia la política de insert para que las jugadas nuevas solo se creen con enlace y quita la política de subida `jugadas_coach_subir` del bucket.
2. **El bucket `jugadas-coach` se queda** (no lo borres): las jugadas antiguas con `ruta` siguen viéndose con enlace firmado y se pueden quitar. Si quieres liberar espacio, borra los archivos desde *Storage → jugadas-coach* y las filas con `delete from public.coach_jugadas where ruta is not null;`.
3. No hay que volver a desplegar ninguna función ni cambiar secretos.

**Si vuelves a ejecutar 0015 después de 0016**, se recrean la política de insert con `ruta` y la de subida a Storage: **ejecuta 0016 otra vez**.

## Descargar mis datos (0017)

Desde la v0.28 cada usuario puede descargar sus datos (portabilidad RGPD) en **Perfil → Descargar mis datos**: un archivo `palazo-mis-datos-AAAA-MM-DD.json` y, aparte, un CSV de sus partidos.

1. **SQL**: SQL Editor → pega `supabase/migrations/0017_exportar_datos.sql` → **Run**. Es idempotente y solo añade funciones (no toca tablas ni datos). Funciona con cualquier subconjunto de 0001-0016: si falta una tabla o columna, esa sección sale vacía.
2. **RPC `exportar_mis_datos()`**: `security definer`, solo `authenticated` (revoke de `public` y `anon`), sin parámetros: siempre exporta a `auth.uid()`. Devuelve un `jsonb` con `exportado_en`, `version_esquema` (1), `usuario_id` y las secciones: `cuenta` (tu correo), `perfil`, `plan`, `historial_nivel`, `dispositivos`, `avisos`, `partidos`, `confirmaciones_disputas`, `partidos_abiertos`, `invitaciones_partido`, `torneos`, `torneos_rondas`, `torneos_de_mis_clubes`, `mensajes_chat` (solo los que has escrito), `conversaciones_directas` (solo con quién), `amigos`, `solicitudes_amistad`, `bloqueados`, `penas`, `invitaciones_penas`, `retos`, `logros`, `clubes_propuestos` (con patrocinadores), `clubes_seguidos`, `directos_emitidos` y, si eres coach o alumno, `coach_ficha`, `coach_clubes`, `coach_alumnos`, `mis_coaches`, `coach_grupos`, `coach_clases`, `coach_asistencia`, `coach_notas` (las tuyas y las visibles para ti), `coach_ejercicios`, `coach_jugadas` (enlaces) y `coach_comentarios`.
3. **Privacidad**: de los demás solo sale su nombre visible; nunca correos, apellidos, ubicación, plan ni ids (los uuid de jugadores dentro de cuadros de torneo se sustituyen por su nombre). No salen tokens push, códigos de invitación, sesiones de directo, ni nada del panel admin. Las funciones auxiliares `exportar_nombre`, `exportar_sin_ids` y `exportar_seccion` no son ejecutables por usuarios.
4. **Sin ejecutar 0017**: la app muestra «La descarga de datos aún no está en el servidor» (PostgREST responde `PGRST202`) y no se rompe nada más.
5. Los partidos del JSON vienen en `partidos` con `pareja_a`, `pareja_b`, `sets`, `ganador` y `tu_lado`: de ahí sale el CSV. Para un archivo grande el límite es el de PostgREST (respuesta de la RPC); un usuario normal queda muy por debajo.

## Reservas de pista (0018)

Desde la v0.29 los clubes con plan **Club o Club Pro** (o su prueba de 14 días) pueden recibir reservas de pista desde la app. **El dinero no pasa por Palazo**: cada club configura cómo se le paga (en el club, Bizum, transferencia o su enlace de pago) y marca las reservas como pagadas.

1. **SQL**: SQL Editor → pega `supabase/migrations/0018_reservas.sql` → **Run**. Necesita 0001-0017 y es idempotente. Activa la extensión `btree_gist` (para impedir solapes).
2. **Qué crea**: tablas `club_reservas_config`, `club_pistas` y `reservas`; funciones `reservas_info`, `disponibilidad`, `reservar`, `cancelar_reserva`, `mis_reservas`, `club_reservas_config_ver`, `club_guardar_reservas`, `club_marcar_pagada`, `club_desmarcar_pagada`, `club_bloquear`, `club_desbloquear` y `club_reservas_dia`; preferencia de avisos `reservas`; y redefine `push_encolar` y `exportar_mis_datos` conservando todo lo anterior. No hay que desplegar funciones Edge ni cambiar secretos.
3. **Quién ve qué**: cada jugador, sus reservas; el gestor (quien creó el club), las de su club. Los datos de cobro solo los ve el gestor y quien tiene una reserva pendiente con esa forma de pago. Las tablas no se escriben directamente.
4. **Probar**: con dos cuentas. La A (gestora de un club con plan o prueba) → página del club → *Gestionar reservas* → Configuración → activa y guarda. La B → página del club → *Reservar pista*. La A la ve en el cuadrante y la marca pagada.
5. **Verificación**: activar las reservas y reservar exige que el club esté **verificado** (desde `/admin`), también durante la prueba gratis; así un club sin comprobar no puede publicar datos de cobro. Sin verificar, el gestor puede preparar la configuración pero no activarla.

**Si vuelves a ejecutar 0004-0008 o 0015 después de 0018**, `push_encolar` pierde la preferencia `reservas`; **si repites 0017**, la exportación pierde la sección `reservas`: en ambos casos **ejecuta 0018 otra vez**.

## Precio por pista en las reservas (0019)

Desde la v0.30, Club y Club Pro incluyen reservas en **hasta 4 pistas**; cada pista extra cuesta **+5 €/mes o +50 €/año**. Durante la prueba de 14 días, todas.

1. **SQL**: SQL Editor → pega `supabase/migrations/0019_pistas_extra.sql` → **Run**. Necesita 0001-0018 y es idempotente.
2. **Función Edge `informe`**: vuelve a desplegarla con el `index.ts` actual para que el informe semanal muestre los ingresos de clubes (sin redesplegar, sigue funcionando como antes).
3. **Pistas extra**: al contratar, fíjalas en `/admin` → Clubes → ficha del club. Si un club tiene más pistas activas que las que le corresponden, solo admiten reservas nuevas las primeras según su orden; las reservas ya hechas se mantienen.

**Si repites 0018 después de 0019**, las reservas pierden el límite, y **si repites 0015**, el informe pierde los datos de clubes: ejecuta 0019 otra vez. **Antes de repetir 0014** ejecuta `drop function public.admin_clubes(text, text, integer, integer);` (si no, falla con «cannot change return type») y después 0015 y 0019.

## Plantillas de correo

Las plantillas en español de Supabase Auth (confirmar registro, restablecer contraseña, enlace mágico, cambio de correo y reautenticación) están en `supabase/correos/`; ver su `README.md` para el asunto de cada una y dónde pegarlas.

## Fuera de la fase 1

Ligas (solo demo/local), invitaciones directas entre jugadores y la gestión de torneos por varios organizadores quedan para fases posteriores.
