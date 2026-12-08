-- Palazo · migración 0004: avisos push (Web Push con VAPID).
-- Ejecutar DESPUÉS de 0001, 0002 y 0003. Idempotente y aditiva: se puede ejecutar varias veces y no cambia nada existente
-- salvo añadir tablas, funciones y triggers nuevos.
--
-- Flujo:
--   * Los triggers de abajo APUNTAN avisos en notificaciones_cola (respetando las preferencias de cada usuario y solo si
--     tiene algún dispositivo suscrito).
--   * La Edge Function `push` (supabase/functions/push/index.ts) lee la cola, envía los avisos con Web Push y los marca.
--     La llama la app justo después de la acción (aviso al instante) y pg_cron cada minuto (red de seguridad).
--   * La función es pública pero inocua: solo procesa la cola; nadie puede escribir en ella desde fuera.
--   * Las claves VAPID las genera la propia función la primera vez y las guarda en push_config (privada).

-- ============================================================================
-- 1. Tablas
-- ============================================================================

-- Configuración privada (claves VAPID). RLS activada SIN políticas y sin privilegios para anon/authenticated:
-- solo la lee la Edge Function con la service_role.
create table if not exists public.push_config (
  clave text primary key,
  valor text not null,
  creado_en timestamptz not null default now()
);
alter table public.push_config enable row level security;

-- Dispositivos suscritos a avisos. Un endpoint pertenece a un solo usuario (si se cambia de cuenta en el mismo
-- dispositivo, push_suscribir() lo reasigna).
create table if not exists public.push_suscripciones (
  id         uuid primary key default gen_random_uuid(),
  usuario    uuid not null references auth.users (id) on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) <= 1000),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  user_agent text check (user_agent is null or char_length(user_agent) <= 120),
  creado_en  timestamptz not null default now()
);
create index if not exists push_suscripciones_usuario_idx on public.push_suscripciones (usuario);
alter table public.push_suscripciones enable row level security;

-- Preferencias de avisos (sin fila = todo activado).
create table if not exists public.push_preferencias (
  usuario        uuid primary key references auth.users (id) on delete cascade,
  confirmaciones boolean not null default true,
  partidos       boolean not null default true,
  torneos        boolean not null default true,
  actualizado_en timestamptz not null default now()
);
alter table public.push_preferencias enable row level security;

-- Cola de avisos. La rellenan los triggers (security definer) y la vacía la Edge Function; los clientes no tocan nada.
create table if not exists public.notificaciones_cola (
  id          bigint generated always as identity primary key,
  usuario     uuid not null references auth.users (id) on delete cascade,
  titulo      text not null check (char_length(titulo) <= 120),
  cuerpo      text not null default '' check (char_length(cuerpo) <= 300),
  -- Ruta de la app con hash, p. ej. '#/inicio' (el service worker la abre relativa a la app).
  url         text not null default '#/inicio' check (char_length(url) <= 200),
  -- Agrupa/sustituye avisos del mismo asunto en el dispositivo.
  etiqueta    text check (etiqueta is null or char_length(etiqueta) <= 100),
  creado_en   timestamptz not null default now(),
  -- Marca de reserva (evita dobles envíos si dos ejecuciones coinciden) y de envío.
  reservado_en timestamptz,
  enviado_en  timestamptz
);
create index if not exists notificaciones_cola_pendientes_idx on public.notificaciones_cola (id) where enviado_en is null;
create index if not exists notificaciones_cola_etiqueta_idx on public.notificaciones_cola (usuario, etiqueta);
alter table public.notificaciones_cola enable row level security;

-- ============================================================================
-- 2. Políticas y privilegios
-- ============================================================================

drop policy if exists push_susc_select on public.push_suscripciones;
create policy push_susc_select on public.push_suscripciones for select to authenticated using (usuario = auth.uid());
drop policy if exists push_susc_delete on public.push_suscripciones;
create policy push_susc_delete on public.push_suscripciones for delete to authenticated using (usuario = auth.uid());
drop policy if exists push_susc_insert on public.push_suscripciones;
create policy push_susc_insert on public.push_suscripciones for insert to authenticated with check (usuario = auth.uid());

drop policy if exists push_pref_select on public.push_preferencias;
create policy push_pref_select on public.push_preferencias for select to authenticated using (usuario = auth.uid());
drop policy if exists push_pref_insert on public.push_preferencias;
create policy push_pref_insert on public.push_preferencias for insert to authenticated with check (usuario = auth.uid());
drop policy if exists push_pref_update on public.push_preferencias;
create policy push_pref_update on public.push_preferencias for update to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());

revoke all on public.push_config, public.push_suscripciones, public.push_preferencias, public.notificaciones_cola from anon, authenticated;
grant select, insert, delete on public.push_suscripciones to authenticated;
grant select, insert, update on public.push_preferencias to authenticated;

-- La service_role (Edge Function) lo tiene todo; se concede explícitamente por si faltan los privilegios por defecto.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.push_config, public.push_suscripciones, public.push_preferencias, public.notificaciones_cola to service_role;
    grant usage, select on all sequences in schema public to service_role;
  end if;
end;
$$;

-- ============================================================================
-- 3. Funciones para la app (suscribir / desuscribir)
-- ============================================================================

-- Guarda (o reasigna al usuario actual) la suscripción de este dispositivo. Idempotente.
create or replace function public.push_suscribir(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or p_p256dh is null or p_auth is null then
    raise exception 'suscripcion_invalida' using errcode = '22023';
  end if;
  insert into public.push_suscripciones (usuario, endpoint, p256dh, auth, user_agent)
  values (v_yo, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 120))
  on conflict (endpoint) do update
    set usuario = excluded.usuario, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end;
$$;

create or replace function public.push_desuscribir(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.push_suscripciones where endpoint = p_endpoint and usuario = auth.uid();
end;
$$;

revoke all on function public.push_suscribir(text, text, text, text) from public, anon;
revoke all on function public.push_desuscribir(text) from public, anon;
grant execute on function public.push_suscribir(text, text, text, text) to authenticated;
grant execute on function public.push_desuscribir(text) to authenticated;

-- ============================================================================
-- 4. Funciones internas (cola)
-- ============================================================================

create or replace function public.push_nombre(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select nombre from public.profiles where id = p_id), 'Alguien');
$$;

-- Resultado en texto («6-4 3-6») desde un lado: si p_invertir, se dan la vuelta los marcadores.
create or replace function public.push_texto_sets(p_sets jsonb, p_invertir boolean)
returns text
language sql
immutable
as $$
  select coalesce(string_agg(
    case when p_invertir then (s ->> 1) || '-' || (s ->> 0) else (s ->> 0) || '-' || (s ->> 1) end, ' ' order by o), '')
  from jsonb_array_elements(case when jsonb_typeof(p_sets) = 'array' then p_sets else '[]'::jsonb end) with ordinality as t(s, o);
$$;

-- Encola un aviso si el usuario tiene algún dispositivo suscrito y ese tipo de aviso activado.
-- p_tipo: 'confirmaciones' | 'partidos' | 'torneos'.
create or replace function public.push_encolar(p_usuario uuid, p_tipo text, p_titulo text, p_cuerpo text, p_url text, p_etiqueta text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_activo boolean;
begin
  if p_usuario is null then return; end if;
  if not exists (select 1 from public.push_suscripciones where usuario = p_usuario) then return; end if;
  select case p_tipo when 'confirmaciones' then confirmaciones when 'partidos' then partidos when 'torneos' then torneos else true end
    into v_activo from public.push_preferencias where usuario = p_usuario;
  if coalesce(v_activo, true) is not true then return; end if;
  insert into public.notificaciones_cola (usuario, titulo, cuerpo, url, etiqueta)
  values (p_usuario, left(p_titulo, 120), left(coalesce(p_cuerpo, ''), 300), coalesce(p_url, '#/inicio'), left(p_etiqueta, 100));
end;
$$;

-- Reserva un lote de avisos pendientes (solo la Edge Function, con service_role). El bloqueo skip locked + la marca
-- reservado_en evitan que dos ejecuciones simultáneas envíen lo mismo; una reserva que no se completó se reintenta a los 5 min.
create or replace function public.push_reclamar(p_limite integer default 200)
returns setof public.notificaciones_cola
language sql
security definer
set search_path = public
as $$
  update public.notificaciones_cola c
    set reservado_en = now()
    where c.id in (
      select id from public.notificaciones_cola
      where enviado_en is null
        and (reservado_en is null or reservado_en < now() - interval '5 minutes')
        and creado_en > now() - interval '2 days'
      order by id
      limit greatest(1, least(coalesce(p_limite, 200), 500))
      for update skip locked)
    returning c.*;
$$;

-- ============================================================================
-- 5. Triggers de avisos
-- ============================================================================

-- 5.1 Partidos: resultado pendiente / corregido -> rivales; disputado -> quien registró; confirmado -> quien registró.
create or replace function public.push_avisos_partido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reg uuid := new.registrado_por;
  v_en_a boolean;
  v_rivales uuid[];
  v_sets text;
  v_nombre text;
  v_r uuid;
begin
  if v_reg is null then return new; end if;
  v_en_a := v_reg in (new.a1, new.a2);
  if not v_en_a and v_reg not in (new.b1, new.b2) then return new; end if;
  v_rivales := case when v_en_a then array[new.b1, new.b2] else array[new.a1, new.a2] end;
  v_sets := public.push_texto_sets(new.sets, not v_en_a);

  -- Resultado pendiente de confirmar (nuevo, o vuelto a enviar tras corregirlo)
  if new.estado = 'pendiente' and (tg_op = 'INSERT' or old.estado is distinct from 'pendiente') then
    v_nombre := public.push_nombre(v_reg);
    foreach v_r in array v_rivales loop
      perform public.push_encolar(v_r, 'confirmaciones',
        case when tg_op = 'INSERT' then 'Confirma el resultado' else 'Resultado corregido' end,
        v_nombre || case when tg_op = 'INSERT' then ' registró ' else ' corrigió el resultado: ' end || v_sets || ' contra ti. ¿Lo confirmas?',
        '#/inicio', 'confirmar-' || new.id);
    end loop;
  end if;

  if tg_op = 'UPDATE' then
    -- Resultado disputado -> quien registró
    if new.estado = 'disputado' and old.estado is distinct from 'disputado' then
      perform public.push_encolar(v_reg, 'confirmaciones',
        'Resultado en disputa',
        public.push_nombre(new.disputado_por) || ' dice que ' || v_sets || ' no es correcto.'
          || coalesce(' «' || nullif(new.disputa_motivo, '') || '»', ' Corrígelo o anúlalo.'),
        '#/partido/' || new.id, 'resultado-' || new.id);
    end if;
    -- Resultado confirmado -> quien registró (si no lo confirmó él mismo)
    if new.estado = 'confirmado' and old.estado in ('pendiente', 'disputado') and new.confirmado_por is distinct from v_reg then
      perform public.push_encolar(v_reg, 'confirmaciones',
        'Resultado confirmado',
        case when new.confirmado_por is null then 'Se confirmó automáticamente tu resultado ' || v_sets || '.'
             else public.push_nombre(new.confirmado_por) || ' confirmó ' || v_sets || '.' end,
        '#/partido/' || new.id, 'resultado-' || new.id);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists matches_push_avisos on public.matches;
create trigger matches_push_avisos
  after insert or update of estado on public.matches
  for each row execute function public.push_avisos_partido();

-- 5.2 Partidos abiertos: alguien se une / pide plaza / es aceptado / se baja; falta uno.
create or replace function public.push_avisos_abierto_alta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.open_matches;
  v_cuando text;
  v_n integer;
  v_j uuid;
begin
  select * into o from public.open_matches where id = new.partido_id and eliminado_en is null;
  if not found or o.fecha < now() then return new; end if;
  v_cuando := to_char(o.fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · ' || o.club;

  if new.estado = 'solicitud' then
    -- Pide plaza -> creador
    if tg_op = 'INSERT' and new.jugador_id <> o.creador then
      perform public.push_encolar(o.creador, 'partidos', 'Piden plaza en tu partido',
        public.push_nombre(new.jugador_id) || ' quiere jugar el ' || v_cuando || '.', '#/jugar', 'abierto-' || o.id);
    end if;
    return new;
  end if;

  -- estado = 'jugador': se une (insert) o es aceptado (update desde 'solicitud')
  if tg_op = 'UPDATE' and old.estado = 'jugador' then return new; end if;
  if new.jugador_id = o.creador then return new; end if;
  if tg_op = 'UPDATE' then
    perform public.push_encolar(new.jugador_id, 'partidos', 'Te han aceptado en el partido',
      'Juegas el ' || v_cuando || '.', '#/jugar', 'abierto-' || o.id);
  else
    perform public.push_encolar(o.creador, 'partidos', 'Se ha unido un jugador',
      public.push_nombre(new.jugador_id) || ' se ha apuntado a tu partido del ' || v_cuando || '.', '#/jugar', 'abierto-' || o.id);
  end if;

  -- Quedan 3: falta uno -> los apuntados (menos quien acaba de unirse y, si se unió directamente, el creador, que ya recibió el aviso de arriba)
  select count(*) into v_n from public.open_match_players where partido_id = o.id and estado = 'jugador';
  if v_n = 3 then
    for v_j in select jugador_id from public.open_match_players where partido_id = o.id and estado = 'jugador' and jugador_id <> new.jugador_id
        and not (tg_op = 'INSERT' and jugador_id = o.creador) loop
      perform public.push_encolar(v_j, 'partidos', 'Solo falta un jugador',
        'Tu partido del ' || v_cuando || ' tiene 3 jugadores.', '#/jugar', 'abierto-falta-' || o.id);
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists open_match_players_push_alta on public.open_match_players;
create trigger open_match_players_push_alta
  after insert or update of estado on public.open_match_players
  for each row execute function public.push_avisos_abierto_alta();

create or replace function public.push_avisos_abierto_baja()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.open_matches;
  v_n integer;
  v_j uuid;
begin
  if old.estado <> 'jugador' then return old; end if;
  select * into o from public.open_matches where id = old.partido_id and eliminado_en is null;
  if not found or o.fecha < now() then return old; end if;
  select count(*) into v_n from public.open_match_players where partido_id = o.id and estado = 'jugador';
  if v_n = 3 then
    for v_j in select jugador_id from public.open_match_players where partido_id = o.id and estado = 'jugador' loop
      perform public.push_encolar(v_j, 'partidos', 'Se ha bajado un jugador',
        public.push_nombre(old.jugador_id) || ' ya no juega el ' || to_char(o.fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI')
          || ' · ' || o.club || '. Falta uno.', '#/jugar', 'abierto-falta-' || o.id);
    end loop;
  end if;
  return old;
end;
$$;

drop trigger if exists open_match_players_push_baja on public.open_match_players;
create trigger open_match_players_push_baja
  after delete on public.open_match_players
  for each row execute function public.push_avisos_abierto_baja();

-- 5.3 Torneos: el torneo arranca (inscripcion -> en_curso) -> inscritos (menos el organizador)
create or replace function public.push_avisos_torneo_estado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_j uuid;
begin
  if new.estado = 'en_curso' and old.estado is distinct from 'en_curso' then
    for v_j in
      select distinct j from (
        select jugador_id as j from public.tournament_entries where torneo_id = new.id
        union all
        select companero_id from public.tournament_entries where torneo_id = new.id and companero_id is not null) x
      where j is not null and j <> new.creador
    loop
      perform public.push_encolar(v_j, 'torneos', 'Empieza el torneo', new.nombre || ' ya está en marcha. Mira tus partidos.',
        '#/torneos/' || new.id, 'torneo-inicio-' || new.id);
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists tournaments_push_estado on public.tournaments;
create trigger tournaments_push_estado
  after update of estado on public.tournaments
  for each row execute function public.push_avisos_torneo_estado();

-- 5.4 Torneos que empiezan MAÑANA (se llama a diario con pg_cron). No repite si ya se avisó (misma etiqueta).
create or replace function public.push_avisos_torneo_manana()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  v_j uuid;
  v_n integer := 0;
begin
  for t in
    select id, nombre, club, fecha from public.tournaments
    where estado = 'inscripcion' and eliminado_en is null
      and (fecha at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date + 1
  loop
    for v_j in
      select distinct j from (
        select jugador_id as j from public.tournament_entries where torneo_id = t.id
        union all
        select companero_id from public.tournament_entries where torneo_id = t.id and companero_id is not null) x
      where j is not null
    loop
      if not exists (select 1 from public.notificaciones_cola where usuario = v_j and etiqueta = 'torneo-manana-' || t.id) then
        perform public.push_encolar(v_j, 'torneos', 'Mañana empieza ' || t.nombre,
          'A las ' || to_char(t.fecha at time zone 'Europe/Madrid', 'HH24:MI') || case when t.club <> '' then ' en ' || t.club else '' end || '.',
          '#/torneos/' || t.id, 'torneo-manana-' || t.id);
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;
  perform public.push_disparar();
  return v_n;
end;
$$;

-- ============================================================================
-- 6. Privilegios de las funciones internas (ni anon ni authenticated)
-- ============================================================================

revoke all on function public.push_nombre(uuid) from public, anon, authenticated;
revoke all on function public.push_texto_sets(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.push_encolar(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.push_reclamar(integer) from public, anon, authenticated;
revoke all on function public.push_avisos_partido() from public, anon, authenticated;
revoke all on function public.push_avisos_abierto_alta() from public, anon, authenticated;
revoke all on function public.push_avisos_abierto_baja() from public, anon, authenticated;
revoke all on function public.push_avisos_torneo_estado() from public, anon, authenticated;
revoke all on function public.push_avisos_torneo_manana() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.push_reclamar(integer) to service_role;
  end if;
end;
$$;

-- ============================================================================
-- 7. Envío periódico: pg_net + pg_cron (sin secretos: la función `push` es pública e idempotente)
-- ============================================================================

-- URL de la Edge Function. Si cambias de proyecto de Supabase, cambia SOLO esta función y vuelve a ejecutarla.
create or replace function public.push_url()
returns text
language sql
immutable
as $$ select 'https://yxrnzbdpyhqxfppoqhrw.supabase.co/functions/v1/push'::text $$;

-- Extensiones (si el SQL Editor no deja crearlas, actívalas en Database -> Extensions y vuelve a ejecutar este archivo).
do $$
begin
  begin
    create extension if not exists pg_net;
  exception when others then
    raise notice 'No se pudo activar pg_net (%). Actívala en Database > Extensions.', sqlerrm;
  end;
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'No se pudo activar pg_cron (%). Actívala en Database > Extensions.', sqlerrm;
  end;
end;
$$;

-- Llama a la función `push` si hay avisos pendientes. No hace nada (y no falla) si pg_net no está disponible.
create or replace function public.push_disparar()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.notificaciones_cola where enviado_en is null) then return; end if;
  if to_regnamespace('net') is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using public.push_url(), '{"Content-Type": "application/json"}'::jsonb, '{"accion": "enviar"}'::jsonb;
exception when others then
  raise notice 'push_disparar: %', sqlerrm;
end;
$$;

-- Limpieza: avisos enviados o caducados con más de 7 días.
create or replace function public.push_limpiar()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.notificaciones_cola where creado_en < now() - interval '7 days';
$$;

revoke all on function public.push_disparar() from public, anon, authenticated;
revoke all on function public.push_limpiar() from public, anon, authenticated;

-- Trabajos programados (con nombre: se reemplazan si ya existían).
do $$
declare
  v_job record;
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron no está activa: los avisos solo saldrán al instante (desde la app). Actívala en Database > Extensions y vuelve a ejecutar este archivo.';
    return;
  end if;
  for v_job in select unnest(array['palazo-push-cola', 'palazo-push-torneos', 'palazo-push-limpieza']) as nombre loop
    if exists (select 1 from cron.job where jobname = v_job.nombre) then
      perform cron.unschedule(v_job.nombre);
    end if;
  end loop;
  -- Cada minuto: envía lo pendiente
  perform cron.schedule('palazo-push-cola', '* * * * *', 'select public.push_disparar()');
  -- Cada día (16:00 UTC = 17:00/18:00 en España): torneos que empiezan mañana
  perform cron.schedule('palazo-push-torneos', '0 16 * * *', 'select public.push_avisos_torneo_manana()');
  -- Cada día: limpia la cola vieja
  perform cron.schedule('palazo-push-limpieza', '30 3 * * *', 'select public.push_limpiar()');
end;
$$;
