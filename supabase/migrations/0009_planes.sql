-- ============================================================================
-- Palazo · 0009 · Planes Gratis y Pro (límites en el servidor)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0008.
-- No toca ninguna función anterior: los límites se aplican con triggers BEFORE INSERT,
-- así que volver a ejecutar 0004-0008 no los quita.
--
--  1. Perfil: plan (gratis/pro), pro_hasta, plan_origen (prueba/pago/regalo) y prueba_usada_en.
--     El cliente NO puede escribir esas columnas (privilegios por columna); solo las funciones
--     de abajo, el SQL Editor o, más adelante, un webhook de pagos (service_role).
--  2. es_pro(uid), plan_limite(clave, uid) y empezar_prueba() (una sola vez por usuario, 7 días).
--  3. Límites del plan Gratis: torneos activos y jugadores por torneo, peñas creadas y retos activos.
--  3b. Dispositivos por cuenta (Gratis 2, Pro 5): tabla dispositivos + registrar_dispositivo() / revocar_dispositivo().
--  4. clubes.club_plan (null / club / club_pro): solo por SQL; un club verificado con plan Club
--     tiene sus torneos sin límite.
--
-- Errores propios (message = código; el cliente los traduce y ofrece «Hazte Pro»):
--   plan_limite_torneos · plan_limite_parejas · plan_limite_penas · plan_limite_retos  (SQLSTATE PL001-PL004)
--   prueba_ya_usada · ya_es_pro                                                       (SQLSTATE PL010-PL011)
-- ============================================================================

-- ============================================================================
-- 1. Columnas del plan en el perfil
-- ============================================================================

alter table public.profiles add column if not exists plan text not null default 'gratis';
alter table public.profiles add column if not exists pro_hasta timestamptz;
alter table public.profiles add column if not exists plan_origen text;
alter table public.profiles add column if not exists prueba_usada_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_plan_check') then
    alter table public.profiles add constraint profiles_plan_check check (plan in ('gratis', 'pro'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_plan_origen_check') then
    alter table public.profiles add constraint profiles_plan_origen_check
      check (plan_origen is null or plan_origen in ('prueba', 'pago', 'regalo'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_plan_pro_hasta_check') then
    -- Un perfil Pro siempre tiene fecha de fin (para un regalo «de por vida» usa una fecha lejana).
    alter table public.profiles add constraint profiles_plan_pro_hasta_check check (plan = 'gratis' or pro_hasta is not null);
  end if;
end;
$$;

-- El cliente nunca escribe el plan: las columnas nuevas no entran en ningún `grant update`.
revoke update (plan, pro_hasta, plan_origen, prueba_usada_en) on public.profiles from anon, authenticated;

-- ============================================================================
-- 1b. clubes.club_plan (solo SQL, como `verificado`)
-- ============================================================================

alter table public.clubes add column if not exists club_plan text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clubes_club_plan_check') then
    alter table public.clubes add constraint clubes_club_plan_check check (club_plan is null or club_plan in ('club', 'club_pro'));
  end if;
end;
$$;
revoke update (club_plan) on public.clubes from anon, authenticated;

-- ============================================================================
-- 2. Funciones: es_pro, plan_limite y empezar_prueba
-- ============================================================================

-- ¿Tiene Pro en vigor? (plan = 'pro' y pro_hasta en el futuro: al caducar vuelve a Gratis sin tocar nada)
create or replace function public.es_pro(p_usuario uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select plan = 'pro' and pro_hasta is not null and pro_hasta > now() from public.profiles where id = p_usuario), false);
$$;

-- Límites del plan Gratis en un solo sitio (null = sin límite). Misma tabla que src/lib/planes.ts.
create or replace function public.plan_limite(p_clave text, p_usuario uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pro boolean := public.es_pro(p_usuario);
begin
  return case p_clave
    when 'torneos_activos'   then case when v_pro then null else 2 end
    when 'jugadores_torneo'  then case when v_pro then 128 else 32 end   -- 64 parejas / 16 parejas
    when 'penas_creadas'     then case when v_pro then null else 1 end
    when 'retos_activos'     then case when v_pro then null else 3 end
    when 'dispositivos'      then case when v_pro then 5 else 2 end
    else null
  end;
end;
$$;

-- ¿Pertenece el torneo a un club verificado con plan Club? Entonces no tiene límite de torneos ni de jugadores.
create or replace function public.plan_club_exento(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select verificado and club_plan is not null from public.clubes where id = p_club), false);
$$;

-- Prueba gratuita de 7 días: una sola vez por usuario. Devuelve la fecha de fin.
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
  update public.profiles set plan = 'pro', plan_origen = 'prueba', pro_hasta = v_hasta, prueba_usada_en = now() where id = v_yo;
  return v_hasta;
end;
$$;

-- ============================================================================
-- 4. Límites del plan Gratis (triggers BEFORE INSERT)
-- ============================================================================

-- Torneos activos organizados a la vez (inscripción o en curso, fuera de la papelera).
create or replace function public.plan_trg_torneos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lim integer;
begin
  if tg_op = 'INSERT' then
    -- upsert idempotente (reintento de la cola de la app): si ya existe, no cuenta de nuevo
    if exists (select 1 from public.tournaments where id = new.id) then return new; end if;
  elsif not (old.eliminado_en is not null and new.eliminado_en is null) then
    return new; -- solo al restaurar de la papelera
  end if;
  if new.estado = 'finalizado' or new.eliminado_en is not null then return new; end if;
  if public.plan_club_exento(new.club_id) then return new; end if;
  v_lim := public.plan_limite('torneos_activos', new.creador);
  if v_lim is not null and (
    select count(*) from public.tournaments t
    where t.creador = new.creador and t.id <> new.id and t.eliminado_en is null and t.estado in ('inscripcion', 'en_curso')
      and not public.plan_club_exento(t.club_id)
  ) >= v_lim then
    raise exception 'plan_limite_torneos' using errcode = 'PL001', detail = 'El plan Gratis permite ' || v_lim || ' torneos activos a la vez.';
  end if;
  return new;
end;
$$;
drop trigger if exists plan_torneos_ins on public.tournaments;
create trigger plan_torneos_ins before insert on public.tournaments for each row execute function public.plan_trg_torneos();
drop trigger if exists plan_torneos_upd on public.tournaments;
create trigger plan_torneos_upd before update of eliminado_en on public.tournaments for each row execute function public.plan_trg_torneos();

-- Jugadores por torneo (una inscripción en pareja cuenta 2).
create or replace function public.plan_trg_inscripciones()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  t record;
  v_lim integer;
  v_actual integer;
begin
  if exists (select 1 from public.tournament_entries where torneo_id = new.torneo_id and jugador_id = new.jugador_id) then return new; end if;
  select creador, club_id into t from public.tournaments where id = new.torneo_id;
  if not found or public.plan_club_exento(t.club_id) then return new; end if;
  v_lim := public.plan_limite('jugadores_torneo', t.creador);
  if v_lim is null then return new; end if;
  select coalesce(sum(1 + (companero_id is not null)::int), 0) into v_actual from public.tournament_entries where torneo_id = new.torneo_id;
  if v_actual + 1 + (new.companero_id is not null)::int > v_lim then
    raise exception 'plan_limite_parejas' using errcode = 'PL002', detail = 'Este torneo ya tiene el máximo de jugadores del plan del organizador (' || v_lim || ').';
  end if;
  return new;
end;
$$;
drop trigger if exists plan_inscripciones_ins on public.tournament_entries;
create trigger plan_inscripciones_ins before insert on public.tournament_entries for each row execute function public.plan_trg_inscripciones();

-- Peñas creadas.
create or replace function public.plan_trg_penas()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lim integer;
begin
  if new.creador is null then return new; end if;
  v_lim := public.plan_limite('penas_creadas', new.creador);
  if v_lim is not null and (select count(*) from public.penas where creador = new.creador) >= v_lim then
    raise exception 'plan_limite_penas' using errcode = 'PL003', detail = 'El plan Gratis permite crear ' || v_lim || ' peña.';
  end if;
  return new;
end;
$$;
drop trigger if exists plan_penas_ins on public.penas;
create trigger plan_penas_ins before insert on public.penas for each row execute function public.plan_trg_penas();

-- Retos activos enviados (propuestos, con hora propuesta, abiertos o confirmados).
create or replace function public.plan_trg_retos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lim integer;
begin
  v_lim := public.plan_limite('retos_activos', new.retador);
  if v_lim is not null and (
    select count(*) from public.retos
    where retador = new.retador and estado in ('propuesto', 'contrapropuesta', 'abierto', 'confirmado')
  ) >= v_lim then
    raise exception 'plan_limite_retos' using errcode = 'PL004', detail = 'El plan Gratis permite ' || v_lim || ' retos activos a la vez.';
  end if;
  return new;
end;
$$;
drop trigger if exists plan_retos_ins on public.retos;
create trigger plan_retos_ins before insert on public.retos for each row execute function public.plan_trg_retos();

-- ============================================================================
-- 4b. Dispositivos por cuenta (Gratis 2, Pro 5)
-- ============================================================================

create table if not exists public.dispositivos (
  usuario        uuid not null references public.profiles (id) on delete cascade,
  dispositivo_id text not null check (char_length(dispositivo_id) between 8 and 64),
  nombre         text not null default '' check (char_length(nombre) <= 60),
  creado         timestamptz not null default now(),
  ultima_vez     timestamptz not null default now(),
  revocado       boolean not null default false,
  primary key (usuario, dispositivo_id)
);
create index if not exists dispositivos_usuario_idx on public.dispositivos (usuario, ultima_vez desc);
alter table public.dispositivos enable row level security;
drop policy if exists dispositivos_select on public.dispositivos;
create policy dispositivos_select on public.dispositivos for select to authenticated using (usuario = auth.uid());
-- Solo lectura directa de lo propio: registrar y revocar van por funciones.
revoke all on public.dispositivos from anon, authenticated;
grant select on public.dispositivos to authenticated;

-- Lista de dispositivos activos (no revocados y vistos en los últimos 30 días) de un usuario.
create or replace function public.dispositivos_activos_json(p_usuario uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', dispositivo_id, 'nombre', nombre, 'ultima_vez', ultima_vez, 'creado', creado) order by ultima_vez desc), '[]'::jsonb)
  from public.dispositivos
  where usuario = p_usuario and not revocado and ultima_vez > now() - interval '30 days';
$$;

-- Registra o actualiza este dispositivo. Devuelve {estado, limite, dispositivos}:
--   ok        -> registrado / actualizado
--   limite    -> es nuevo y la cuenta ya está abierta en el máximo de dispositivos de su plan (NO se registra)
--   revocado  -> alguien cerró la sesión de este dispositivo desde otro: la app cierra sesión
create or replace function public.registrar_dispositivo(p_id text, p_nombre text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_nombre text := left(btrim(coalesce(p_nombre, '')), 60);
  v_lim integer;
  d public.dispositivos;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_id is null or char_length(p_id) not between 8 and 64 then raise exception 'dispositivo_invalido' using errcode = '22023'; end if;
  perform 1 from public.profiles where id = v_yo for update; -- serializa los registros de un mismo usuario
  if not found then raise exception 'perfil_inexistente' using errcode = 'P0002'; end if;
  v_lim := public.plan_limite('dispositivos', v_yo);
  select * into d from public.dispositivos where usuario = v_yo and dispositivo_id = p_id;
  if found then
    if d.revocado then
      return jsonb_build_object('estado', 'revocado', 'limite', v_lim, 'dispositivos', public.dispositivos_activos_json(v_yo));
    end if;
    update public.dispositivos set ultima_vez = now(), nombre = case when v_nombre <> '' then v_nombre else nombre end where usuario = v_yo and dispositivo_id = p_id;
    return jsonb_build_object('estado', 'ok', 'limite', v_lim, 'dispositivos', public.dispositivos_activos_json(v_yo));
  end if;
  if (select count(*) from public.dispositivos where usuario = v_yo and not revocado and ultima_vez > now() - interval '30 days') >= v_lim then
    return jsonb_build_object('estado', 'limite', 'limite', v_lim, 'dispositivos', public.dispositivos_activos_json(v_yo));
  end if;
  insert into public.dispositivos (usuario, dispositivo_id, nombre) values (v_yo, p_id, v_nombre);
  return jsonb_build_object('estado', 'ok', 'limite', v_lim, 'dispositivos', public.dispositivos_activos_json(v_yo));
end;
$$;

-- Cierra la sesión de un dispositivo propio (también sirve para el actual al cerrar sesión). Idempotente.
create or replace function public.revocar_dispositivo(p_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  update public.dispositivos set revocado = true where usuario = v_yo and dispositivo_id = p_id;
end;
$$;

-- ============================================================================
-- 5. Privilegios de las funciones
-- ============================================================================

revoke all on function public.es_pro(uuid) from public, anon;
revoke all on function public.plan_limite(text, uuid) from public, anon, authenticated;
revoke all on function public.plan_club_exento(uuid) from public, anon, authenticated;
revoke all on function public.empezar_prueba() from public, anon;
revoke all on function public.plan_trg_torneos() from public, anon, authenticated;
revoke all on function public.plan_trg_inscripciones() from public, anon, authenticated;
revoke all on function public.plan_trg_penas() from public, anon, authenticated;
revoke all on function public.plan_trg_retos() from public, anon, authenticated;
grant execute on function public.es_pro(uuid) to authenticated;
grant execute on function public.empezar_prueba() to authenticated;
revoke all on function public.dispositivos_activos_json(uuid) from public, anon, authenticated;
revoke all on function public.registrar_dispositivo(text, text) from public, anon;
revoke all on function public.revocar_dispositivo(text) from public, anon;
grant execute on function public.registrar_dispositivo(text, text) to authenticated;
grant execute on function public.revocar_dispositivo(text) to authenticated;
