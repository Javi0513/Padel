-- ============================================================================
-- Palazo · 0013 · Administración (panel del administrador, plan visible para el usuario e informe semanal)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0011 (0012 puede estar o no; no depende de ella).
--
--  1. admins (quién es administrador), es_admin() y admin_acciones (registro de lo que hace cada admin).
--     Los administradores se añaden SOLO con SQL desde el panel de Supabase (la tabla no tiene políticas de escritura).
--  2. profiles.pro_desde (inicio del periodo de Pro actual) y profiles.plan_periodo ('mensual' | 'anual').
--     El cliente NO puede escribirlas: igual que plan/pro_hasta/plan_origen, 0001 solo concede `update` por columna a
--     las columnas editables del perfil (las nuevas quedan fuera) y 0009 revoca explícitamente las del plan. No hay
--     triggers de 0009 que lo impidan: el bloqueo son esos privilegios. Las funciones `security definer` de abajo
--     (que se ejecutan con los privilegios del propietario) sí pueden cambiarlas.
--  3. RPCs de administración (todas exigen es_admin(); si no, error `no_admin`, SQLSTATE 42501):
--       admin_usuarios · admin_resumen · admin_registros_semanales · admin_dar_plan · admin_quitar_plan
--  4. Informe semanal por correo: tabla privada admin_config con un secreto compartido que genera esta migración,
--     informe_datos() (solo service_role, la usa la Edge Function `informe`) e informe_disparar() + pg_cron.
-- ============================================================================

-- ============================================================================
-- 1. Administradores y registro de acciones
-- ============================================================================

create table if not exists public.admins (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  creado_en timestamptz not null default now()
);
alter table public.admins enable row level security;
drop policy if exists admins_select_propio on public.admins;
create policy admins_select_propio on public.admins for select to authenticated using (user_id = auth.uid());
-- Sin políticas de insert/update/delete: solo se rellena con SQL desde el panel de Supabase.
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

create table if not exists public.admin_acciones (
  id        bigint generated always as identity primary key,
  admin_id  uuid not null,
  usuario   uuid,
  accion    text not null,
  detalle   jsonb not null default '{}'::jsonb,
  creado_en timestamptz not null default now()
);
create index if not exists admin_acciones_creado_idx on public.admin_acciones (creado_en desc);
alter table public.admin_acciones enable row level security;
revoke all on public.admin_acciones from anon, authenticated;

-- ¿Quien llama es administrador? (sin argumentos a propósito: no sirve para averiguar quién más lo es)
create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Interna: corta con `no_admin` si quien llama no es administrador.
create or replace function public.admin_exigir()
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.es_admin() then
    raise exception 'no_admin' using errcode = '42501';
  end if;
end;
$$;

-- ============================================================================
-- 2. Columnas nuevas del perfil
-- ============================================================================

alter table public.profiles add column if not exists pro_desde timestamptz;
alter table public.profiles add column if not exists plan_periodo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_plan_periodo_check') then
    alter table public.profiles add constraint profiles_plan_periodo_check check (plan_periodo is null or plan_periodo in ('mensual', 'anual'));
  end if;
end;
$$;

revoke update (pro_desde, plan_periodo) on public.profiles from anon, authenticated;

-- Relleno de lo que se puede saber: las pruebas empezaron cuando se gastó la prueba.
update public.profiles set pro_desde = prueba_usada_en
  where pro_desde is null and plan = 'pro' and plan_origen = 'prueba' and prueba_usada_en is not null;

-- Red de seguridad: cuando alguien pasa a Pro (por la función que sea: prueba, regalo, un futuro webhook de pagos...)
-- y quien escribe no ha fijado pro_desde, se fija ahora. Si ya era Pro (renovación) se conserva.
create or replace function public.profiles_trg_pro_desde()
returns trigger
language plpgsql
as $$
begin
  if new.plan = 'pro' and new.pro_hasta is not null
     and not (old.plan = 'pro' and old.pro_hasta is not null and old.pro_hasta > now())
     and new.pro_desde is not distinct from old.pro_desde then
    new.pro_desde := now();
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_pro_desde on public.profiles;
create trigger profiles_pro_desde before update of plan, pro_hasta on public.profiles
  for each row execute function public.profiles_trg_pro_desde();

-- La prueba de 7 días (0009) ahora fija también pro_desde.
create or replace function public.empezar_prueba()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_hasta timestamptz;
  p public.profiles;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into p from public.profiles where id = v_yo for update;
  if not found then raise exception 'perfil_inexistente' using errcode = 'P0002'; end if;
  if p.prueba_usada_en is not null then raise exception 'prueba_ya_usada' using errcode = 'PL010'; end if;
  if public.es_pro(v_yo) then raise exception 'ya_es_pro' using errcode = 'PL011'; end if;
  v_hasta := now() + interval '7 days';
  update public.profiles
    set plan = 'pro', plan_origen = 'prueba', plan_periodo = null, pro_hasta = v_hasta, pro_desde = now(), prueba_usada_en = now()
    where id = v_yo;
  return v_hasta;
end;
$$;
revoke all on function public.empezar_prueba() from public, anon;
grant execute on function public.empezar_prueba() to authenticated;

-- ============================================================================
-- 3. RPCs de administración
-- ============================================================================

-- Lista de usuarios con búsqueda, filtro y paginación. `total` = filas que cumplen el filtro (para paginar).
-- p_filtro: todos | gratis | pro_pago | prueba | regalo | caducan_7_dias | nuevos_7_dias
create or replace function public.admin_usuarios(p_busqueda text default '', p_filtro text default 'todos', p_limite integer default 50, p_offset integer default 0)
returns table (
  id uuid, correo text, nombre text, alta timestamptz, ultimo_acceso timestamptz, correo_confirmado boolean,
  plan text, plan_origen text, plan_periodo text, pro_desde timestamptz, pro_hasta timestamptz,
  dias_restantes integer, dispositivos integer, total bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_q text := lower(btrim(coalesce(p_busqueda, '')));
  v_lim integer := least(greatest(coalesce(p_limite, 50), 1), 500);
  v_off integer := greatest(coalesce(p_offset, 0), 0);
begin
  perform public.admin_exigir();
  if p_filtro is null or p_filtro not in ('todos', 'gratis', 'pro_pago', 'prueba', 'regalo', 'caducan_7_dias', 'nuevos_7_dias') then
    raise exception 'filtro_invalido' using errcode = '22023';
  end if;
  return query
  with base as (
    select u.id as uid, u.email::text as correo, trim(concat_ws(' ', p.nombre, p.apellidos)) as nombre,
           u.created_at as alta, u.last_sign_in_at as ultimo_acceso, (u.email_confirmed_at is not null) as confirmado,
           (p.plan = 'pro' and p.pro_hasta is not null and p.pro_hasta > now()) as es_pro,
           p.plan_origen as origen, p.plan_periodo as periodo, p.pro_desde as desde, p.pro_hasta as hasta
    from auth.users u
    left join public.profiles p on p.id = u.id
  ), filtrada as (
    select b.*, count(*) over () as total
    from base b
    where (v_q = '' or position(v_q in lower(coalesce(b.correo, ''))) > 0 or position(v_q in lower(coalesce(b.nombre, ''))) > 0)
      and case p_filtro
        when 'todos' then true
        when 'gratis' then not b.es_pro
        when 'pro_pago' then b.es_pro and b.origen = 'pago'
        when 'prueba' then b.es_pro and b.origen = 'prueba'
        when 'regalo' then b.es_pro and b.origen = 'regalo'
        when 'caducan_7_dias' then b.es_pro and b.hasta <= now() + interval '7 days'
        when 'nuevos_7_dias' then b.alta >= now() - interval '7 days'
      end
    order by b.alta desc, b.uid
    limit v_lim offset v_off
  )
  select f.uid, f.correo, f.nombre, f.alta, f.ultimo_acceso, f.confirmado,
         case when f.es_pro then 'pro' else 'gratis' end, f.origen, f.periodo, f.desde, f.hasta,
         case when f.es_pro then ceil(extract(epoch from (f.hasta - now())) / 86400)::integer else 0 end,
         (select count(*)::integer from public.dispositivos d where d.usuario = f.uid and not d.revocado and d.ultima_vez > now() - interval '30 days'),
         f.total
  from filtrada f
  order by f.alta desc, f.uid;
end;
$$;

-- Totales para las tarjetas del panel. Ingresos estimados al mes: Pro de pago mensual × 4,99 + anual × 39,99 / 12
-- (sin plan_periodo se cuenta como mensual). Es una estimación, no contabilidad.
create or replace function public.admin_resumen()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
  r jsonb;
begin
  perform public.admin_exigir();
  select jsonb_build_object(
    'usuarios', count(*),
    'confirmados', count(*) filter (where u.email_confirmed_at is not null),
    'nuevos_hoy', count(*) filter (where u.created_at >= v_hoy),
    'nuevos_7_dias', count(*) filter (where u.created_at >= now() - interval '7 days'),
    'nuevos_30_dias', count(*) filter (where u.created_at >= now() - interval '30 days'),
    'gratis', count(*) filter (where not (p.plan = 'pro' and p.pro_hasta > now())),
    'pro_pago', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'pago'),
    'pro_pago_mensual', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'pago' and coalesce(p.plan_periodo, 'mensual') = 'mensual'),
    'pro_pago_anual', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'pago' and p.plan_periodo = 'anual'),
    'en_prueba', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'prueba'),
    'regalo', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'regalo'),
    'caducan_7_dias', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.pro_hasta <= now() + interval '7 days'),
    'ingresos_mes', round(coalesce(sum(case when p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'pago'
                                            then case when p.plan_periodo = 'anual' then 39.99 / 12 else 4.99 end end), 0), 2)
  ) into r
  from auth.users u
  left join public.profiles p on p.id = u.id;
  return r;
end;
$$;

-- Registros por semana (semanas naturales, lunes en hora de Madrid), de la más antigua a la actual.
create or replace function public.admin_registros_semanales(p_semanas integer default 12)
returns table (semana date, registros integer, confirmados integer, pasan_a_pro integer)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_n integer := least(greatest(coalesce(p_semanas, 12), 1), 104);
  v_lunes timestamp := date_trunc('week', now() at time zone 'Europe/Madrid');
begin
  perform public.admin_exigir();
  return query
  select s::date,
         (select count(*)::integer from auth.users u where (u.created_at at time zone 'Europe/Madrid') >= s and (u.created_at at time zone 'Europe/Madrid') < s + interval '1 week'),
         (select count(*)::integer from auth.users u where u.email_confirmed_at is not null and (u.created_at at time zone 'Europe/Madrid') >= s and (u.created_at at time zone 'Europe/Madrid') < s + interval '1 week'),
         (select count(*)::integer from public.profiles p where p.pro_desde is not null and (p.pro_desde at time zone 'Europe/Madrid') >= s and (p.pro_desde at time zone 'Europe/Madrid') < s + interval '1 week')
  from generate_series(v_lunes - (v_n - 1) * interval '1 week', v_lunes, interval '1 week') as s
  order by s;
end;
$$;

-- Da Pro a un usuario (prueba o regalo) durante p_dias, o lo alarga: pro_hasta = max(pro_hasta, ahora) + días.
-- Si ya tenía Pro de pago se alarga sin cambiar su origen (para no perder el dato de que paga).
create or replace function public.admin_dar_plan(p_usuario uuid, p_dias integer, p_origen text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  p public.profiles;
  v_era_pro boolean;
  v_hasta timestamptz;
  v_desde timestamptz;
  v_origen text;
begin
  perform public.admin_exigir();
  if p_origen is null or p_origen not in ('prueba', 'regalo') then raise exception 'origen_invalido' using errcode = '22023'; end if;
  if p_dias is null or p_dias < 1 or p_dias > 36500 then raise exception 'dias_invalidos' using errcode = '22023'; end if;
  select * into p from public.profiles where id = p_usuario for update;
  if not found then raise exception 'usuario_inexistente' using errcode = 'P0002'; end if;
  v_era_pro := p.plan = 'pro' and p.pro_hasta is not null and p.pro_hasta > now();
  v_hasta := greatest(coalesce(p.pro_hasta, now()), now()) + make_interval(days => p_dias);
  v_desde := case when v_era_pro then coalesce(p.pro_desde, now()) else now() end;
  v_origen := case when v_era_pro and p.plan_origen = 'pago' then 'pago' else p_origen end;
  update public.profiles
    set plan = 'pro', plan_origen = v_origen, pro_hasta = v_hasta, pro_desde = v_desde,
        plan_periodo = case when v_origen = 'pago' then p.plan_periodo else null end,
        prueba_usada_en = case when p_origen = 'prueba' then coalesce(p.prueba_usada_en, now()) else p.prueba_usada_en end
    where id = p_usuario;
  insert into public.admin_acciones (admin_id, usuario, accion, detalle)
    values (v_admin, p_usuario, 'dar_plan', jsonb_build_object('origen', p_origen, 'dias', p_dias, 'pro_hasta', v_hasta, 'era_pro', v_era_pro));
  return jsonb_build_object('plan_origen', v_origen, 'pro_desde', v_desde, 'pro_hasta', v_hasta);
end;
$$;

-- Quita el Pro ahora mismo (vuelve a Gratis). Se conserva pro_desde y pro_hasta pasa a ser «ahora»: el usuario verá «Tu Pro terminó el …».
create or replace function public.admin_quitar_plan(p_usuario uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  p public.profiles;
begin
  perform public.admin_exigir();
  select * into p from public.profiles where id = p_usuario for update;
  if not found then raise exception 'usuario_inexistente' using errcode = 'P0002'; end if;
  update public.profiles set plan = 'gratis', pro_hasta = now() where id = p_usuario;
  insert into public.admin_acciones (admin_id, usuario, accion, detalle)
    values (v_admin, p_usuario, 'quitar_plan', jsonb_build_object('plan_origen', p.plan_origen, 'pro_hasta_antes', p.pro_hasta));
  return jsonb_build_object('plan', 'gratis');
end;
$$;

revoke all on function public.es_admin() from public, anon;
revoke all on function public.admin_exigir() from public, anon, authenticated;
revoke all on function public.admin_usuarios(text, text, integer, integer) from public, anon;
revoke all on function public.admin_resumen() from public, anon;
revoke all on function public.admin_registros_semanales(integer) from public, anon;
revoke all on function public.admin_dar_plan(uuid, integer, text) from public, anon;
revoke all on function public.admin_quitar_plan(uuid) from public, anon;
grant execute on function public.es_admin() to authenticated;
grant execute on function public.admin_usuarios(text, text, integer, integer) to authenticated;
grant execute on function public.admin_resumen() to authenticated;
grant execute on function public.admin_registros_semanales(integer) to authenticated;
grant execute on function public.admin_dar_plan(uuid, integer, text) to authenticated;
grant execute on function public.admin_quitar_plan(uuid) to authenticated;

-- ============================================================================
-- 4. Informe semanal por correo
-- ============================================================================

-- Configuración privada (como push_config): RLS sin políticas y sin privilegios para anon/authenticated.
create table if not exists public.admin_config (
  clave     text primary key,
  valor     text not null,
  creado_en timestamptz not null default now()
);
alter table public.admin_config enable row level security;
revoke all on public.admin_config from anon, authenticated;

-- Secreto compartido entre el cron y la Edge Function `informe` (se genera una sola vez; no se vuelve a cambiar al re-ejecutar).
insert into public.admin_config (clave, valor)
  values ('informe_secreto', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
  on conflict (clave) do nothing;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.admin_config, public.admin_acciones to service_role;
    grant select on public.admins to service_role;
  end if;
end;
$$;

-- Datos del informe (solo la Edge Function, con service_role). p_dias = días que cubre (7).
create or replace function public.informe_datos(p_dias integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dias integer := least(greatest(coalesce(p_dias, 7), 1), 90);
  v_desde timestamptz := now() - make_interval(days => least(greatest(coalesce(p_dias, 7), 1), 90));
  v_lunes timestamp := date_trunc('week', now() at time zone 'Europe/Madrid');
  r jsonb;
begin
  select jsonb_build_object(
    'generado', now(),
    'desde', v_desde,
    'dias', v_dias,
    'totales', (
      select jsonb_build_object(
        'usuarios', count(*),
        'confirmados', count(*) filter (where u.email_confirmed_at is not null),
        'nuevos', count(*) filter (where u.created_at >= v_desde),
        'pro_pago', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'pago'),
        'en_prueba', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'prueba'),
        'regalo', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'regalo'),
        'caducan_7_dias', count(*) filter (where p.plan = 'pro' and p.pro_hasta > now() and p.pro_hasta <= now() + interval '7 days'),
        'ingresos_mes', round(coalesce(sum(case when p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'pago'
                                                then case when p.plan_periodo = 'anual' then 39.99 / 12 else 4.99 end end), 0), 2))
      from auth.users u left join public.profiles p on p.id = u.id),
    'nuevos', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', trim(concat_ws(' ', p.nombre, p.apellidos)), 'correo', u.email, 'alta', u.created_at, 'confirmado', u.email_confirmed_at is not null) order by u.created_at desc)
      from (select * from auth.users where created_at >= v_desde order by created_at desc limit 200) u left join public.profiles p on p.id = u.id), '[]'::jsonb),
    'pruebas', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', trim(concat_ws(' ', p.nombre, p.apellidos)), 'correo', u.email, 'hasta', p.pro_hasta) order by p.pro_hasta)
      from public.profiles p join auth.users u on u.id = p.id
      where p.plan = 'pro' and p.pro_hasta > now() and p.plan_origen = 'prueba'), '[]'::jsonb),
    'caducan', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', trim(concat_ws(' ', p.nombre, p.apellidos)), 'correo', u.email, 'hasta', p.pro_hasta, 'origen', p.plan_origen) order by p.pro_hasta)
      from public.profiles p join auth.users u on u.id = p.id
      where p.plan = 'pro' and p.pro_hasta > now() and p.pro_hasta <= now() + interval '7 days'), '[]'::jsonb),
    'semanas', coalesce((
      select jsonb_agg(jsonb_build_object('semana', s::date, 'registros',
        (select count(*) from auth.users u where (u.created_at at time zone 'Europe/Madrid') >= s and (u.created_at at time zone 'Europe/Madrid') < s + interval '1 week')) order by s)
      from generate_series(v_lunes - interval '7 weeks', v_lunes, interval '1 week') as s), '[]'::jsonb),
    'admins', coalesce((select jsonb_agg(u.email order by u.email) from public.admins a join auth.users u on u.id = a.user_id where u.email is not null), '[]'::jsonb)
  ) into r;
  return r;
end;
$$;
revoke all on function public.informe_datos(integer) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.informe_datos(integer) to service_role;
  end if;
end;
$$;

-- URL de la Edge Function `informe`. Si cambias de proyecto de Supabase, cambia SOLO esta función y vuelve a ejecutarla.
create or replace function public.informe_url()
returns text
language sql
immutable
as $$ select 'https://yxrnzbdpyhqxfppoqhrw.supabase.co/functions/v1/informe'::text $$;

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

-- Llama a la Edge Function `informe` con el secreto compartido. pg_cron la ejecuta los lunes a las 06:00 y a las 07:00 UTC y
-- aquí solo se envía cuando en Madrid son las 08:xx (así sale a las 08:00 tanto en horario de invierno como de verano).
-- p_forzar = true (para probar a mano: `select public.informe_disparar(true);`) se salta esa comprobación.
create or replace function public.informe_disparar(p_forzar boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secreto text;
begin
  if not p_forzar and extract(hour from now() at time zone 'Europe/Madrid') <> 8 then return; end if;
  if to_regnamespace('net') is null then raise notice 'informe_disparar: pg_net no está activa'; return; end if;
  select valor into v_secreto from public.admin_config where clave = 'informe_secreto';
  if v_secreto is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using public.informe_url(),
          jsonb_build_object('Content-Type', 'application/json', 'x-informe-secreto', v_secreto),
          '{"accion": "enviar"}'::jsonb;
exception when others then
  raise notice 'informe_disparar: %', sqlerrm;
end;
$$;
revoke all on function public.informe_disparar(boolean) from public, anon, authenticated;

-- Trabajo programado (con nombre: se reemplaza si ya existía). Para cambiar el día o la hora: ver supabase/README.md.
do $$
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron no está activa: el informe semanal no se enviará solo. Actívala en Database > Extensions y vuelve a ejecutar este archivo.';
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'palazo-informe-semanal') then
    perform cron.unschedule('palazo-informe-semanal');
  end if;
  -- Lunes 06:00 y 07:00 UTC; solo uno de los dos coincide con las 08:00 de Madrid.
  perform cron.schedule('palazo-informe-semanal', '0 6,7 * * 1', 'select public.informe_disparar()');
end;
$$;
