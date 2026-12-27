-- ============================================================================
-- Palazo · 0018 · Reservas de pista (v0.29.0). Fase 1: el dinero NO pasa por Palazo.
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0017 (necesita 0008 y 0014 por clubes y
-- club_plan_vigente; 0004 y 0015 por los avisos).
--
--  1. Tablas: club_reservas_config (horario, duraciones, tarifas, formas de pago y normas), club_pistas y reservas
--     (con bloqueos del club). Sin solapes por pista entre reservas no canceladas: restricción de exclusión (btree_gist).
--  2. Funciones (security definer, solo authenticated): reservas_info, disponibilidad, reservar, cancelar_reserva,
--     mis_reservas, club_reservas_config_ver, club_guardar_reservas, club_marcar_pagada, club_desmarcar_pagada,
--     club_bloquear, club_desbloquear y club_reservas_dia. El precio lo calcula SIEMPRE el servidor.
--  3. RLS: cada jugador ve sus reservas y el gestor (clubes.creado_por) las de su club. La configuración (con los datos de
--     cobro) solo la lee el gestor; el jugador solo recibe esos datos al reservar y en su reserva pendiente.
--     Nadie escribe las tablas directamente: solo las funciones.
--  4. Avisos push: preferencia nueva «reservas». push_encolar se redefine conservando todo lo de 0004-0015.
--  5. exportar_mis_datos() (0017) se redefine conservando todo y añade la sección `reservas`.
--
-- Si vuelves a ejecutar 0004-0008 o 0015 DESPUÉS de esta migración, push_encolar vuelve a su versión anterior (sin la
-- preferencia «reservas»), y si repites 0017 la exportación pierde la sección `reservas`: en ambos casos ejecuta 0018 otra vez.
--
-- Errores propios (message = código; el cliente los traduce):
--   reservas_no_activas (PL030) · reserva_fuera_horario (PL031) · reserva_antelacion (PL032) · reserva_pasada (PL033)
--   reserva_duracion (PL034) · reserva_maximo (PL035) · reserva_solapada (PL036) · reserva_forma_pago (PL037)
--   reserva_fuera_plazo (PL038) · reserva_sin_tarifa (PL039) · reserva_no_existe (PL040) · reservas_config_invalida (PL041)
--   reserva_estado (PL042) · club_sin_verificar (PL043) · club_no_editable (42501)
-- ============================================================================

create extension if not exists btree_gist;

-- ============================================================================
-- 1. Validadores (usados en los check y en las funciones; mismas reglas que src/lib/reservas.ts)
-- ============================================================================

-- "HH:MM" entre 00:00 y 24:00.
create or replace function public.reservas_hora_valida(p text)
returns boolean language sql immutable as $$
  select coalesce(p ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$', false);
$$;

-- {"1": {"abre": "09:00", "cierra": "22:00"}, ..., "7": null}  (1 = lunes; sin clave o null = cerrado)
create or replace function public.reservas_horario_valido(p jsonb)
returns boolean language plpgsql immutable as $$
declare
  k text;
  v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  for k, v in select * from jsonb_each(p) loop
    if k !~ '^[1-7]$' then return false; end if;
    if jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'object' then return false; end if;
    if not (public.reservas_hora_valida(v ->> 'abre') and public.reservas_hora_valida(v ->> 'cierra')) then return false; end if;
    if (v ->> 'abre') >= (v ->> 'cierra') then return false; end if;
  end loop;
  return true;
end;
$$;

-- [{"dias":[1,2], "desde":"09:00", "hasta":"17:00", "precios":{"60":12,"90":18}}]  Vale la primera que encaje.
create or replace function public.reservas_tarifas_validas(p jsonb)
returns boolean language plpgsql immutable as $$
declare
  t jsonb;
  k text;
  v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 40 then return false; end if;
  for t in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(t) <> 'object' or jsonb_typeof(t -> 'dias') is distinct from 'array' or jsonb_array_length(t -> 'dias') = 0
       or jsonb_typeof(t -> 'precios') is distinct from 'object' or t -> 'precios' = '{}'::jsonb then return false; end if;
    if exists (select 1 from jsonb_array_elements(t -> 'dias') d where d::text !~ '^[1-7]$') then return false; end if;
    if not (public.reservas_hora_valida(t ->> 'desde') and public.reservas_hora_valida(t ->> 'hasta')) then return false; end if;
    if (t ->> 'desde') >= (t ->> 'hasta') then return false; end if;
    for k, v in select * from jsonb_each(t -> 'precios') loop
      if k !~ '^[0-9]{2,3}$' or jsonb_typeof(v) <> 'number' then return false; end if;
      if (v::text)::numeric not between 0 and 1000 then return false; end if;
    end loop;
  end loop;
  return true;
end;
$$;

-- IBAN sin espacios y en mayúsculas, con dígitos de control correctos (mod 97).
create or replace function public.reservas_iban_valido(p text)
returns boolean language plpgsql immutable as $$
declare
  s text;
  c text;
  r integer := 0;
begin
  if p is null or p !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  s := substr(p, 5) || substr(p, 1, 4);
  foreach c in array string_to_array(s, null) loop
    if c ~ '[0-9]' then r := (r * 10 + c::integer) % 97;
    else r := (r * 100 + ascii(c) - 55) % 97;
    end if;
  end loop;
  return r = 1;
end;
$$;

-- ============================================================================
-- 2. Tablas
-- ============================================================================

create table if not exists public.club_reservas_config (
  club_id           uuid primary key references public.clubes (id) on delete cascade,
  activo            boolean not null default false,
  horario           jsonb not null default '{}',
  duraciones        integer[] not null default '{60,90}',
  paso_min          integer not null default 30,
  antelacion_dias   integer not null default 14,
  horas_cancelacion integer not null default 24,
  max_futuras       integer not null default 3,
  tarifas           jsonb not null default '[]',
  pago_club         boolean not null default true,
  pago_bizum        text,
  pago_iban         text,
  pago_titular      text,
  pago_enlace       text,
  instrucciones     text,
  actualizado       timestamptz not null default now(),
  constraint reservas_horario_check check (public.reservas_horario_valido(horario)),
  constraint reservas_duraciones_check check (cardinality(duraciones) between 1 and 6 and duraciones <@ array[30, 45, 60, 75, 90, 105, 120, 150, 180]),
  constraint reservas_paso_check check (paso_min in (15, 30, 60)),
  constraint reservas_antelacion_check check (antelacion_dias between 1 and 90),
  constraint reservas_cancelacion_check check (horas_cancelacion between 0 and 168),
  constraint reservas_maximo_check check (max_futuras between 1 and 20),
  constraint reservas_tarifas_check check (public.reservas_tarifas_validas(tarifas)),
  constraint reservas_bizum_check check (pago_bizum is null or pago_bizum ~ '^(\+34)?[67][0-9]{8}$'),
  constraint reservas_iban_check check (pago_iban is null or (public.reservas_iban_valido(pago_iban) and pago_titular is not null)),
  constraint reservas_titular_check check (pago_titular is null or char_length(pago_titular) between 2 and 80),
  constraint reservas_enlace_check check (pago_enlace is null or (char_length(pago_enlace) <= 300 and pago_enlace ~ '^https://[^ /]+\.[^ ]+$')),
  constraint reservas_instrucciones_check check (instrucciones is null or char_length(instrucciones) <= 500),
  constraint reservas_activo_check check (not activo or ((pago_club or pago_bizum is not null or pago_iban is not null or pago_enlace is not null)
                                                         and tarifas <> '[]'::jsonb and horario <> '{}'::jsonb))
);

create table if not exists public.club_pistas (
  id       uuid primary key default gen_random_uuid(),
  club_id  uuid not null references public.clubes (id) on delete cascade,
  nombre   text not null check (char_length(nombre) between 1 and 40),
  cubierta boolean not null default false,
  activa   boolean not null default true,
  orden    integer not null default 0 check (orden between 0 and 999)
);
create index if not exists club_pistas_club_idx on public.club_pistas (club_id, orden);

create table if not exists public.reservas (
  id                uuid primary key default gen_random_uuid(),
  club_id           uuid not null references public.clubes (id) on delete cascade,
  pista_id          uuid not null references public.club_pistas (id) on delete cascade,
  jugador           uuid references public.profiles (id) on delete set null,
  inicio            timestamptz not null,
  fin               timestamptz not null,
  precio            numeric(8, 2) not null default 0 check (precio >= 0),
  estado            text not null default 'pendiente_pago' check (estado in ('pendiente_pago', 'pagada', 'cancelada')),
  forma_pago        text check (forma_pago is null or forma_pago in ('club', 'bizum', 'transferencia', 'enlace')),
  codigo            text not null unique check (codigo ~ '^[A-Z0-9]{6}$'),
  tipo              text not null default 'reserva' check (tipo in ('reserva', 'bloqueo')),
  motivo            text check (motivo is null or motivo in ('clase', 'torneo', 'mantenimiento')),
  nota              text check (nota is null or char_length(nota) <= 100),
  creada            timestamptz not null default now(),
  creada_por        uuid references public.profiles (id) on delete set null,
  cancelada_en      timestamptz,
  cancelada_por     uuid references public.profiles (id) on delete set null,
  pagada_marcada_en  timestamptz,
  pagada_marcada_por uuid references public.profiles (id) on delete set null,
  constraint reservas_horas_check check (fin > inicio and fin - inicio <= interval '24 hours'),
  constraint reservas_bloqueo_motivo_check check ((tipo = 'bloqueo') = (motivo is not null))
);
create index if not exists reservas_club_inicio_idx on public.reservas (club_id, inicio);
create index if not exists reservas_jugador_idx on public.reservas (jugador, inicio) where jugador is not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'reservas_sin_solape') then
    alter table public.reservas add constraint reservas_sin_solape
      exclude using gist (pista_id with =, tstzrange(inicio, fin) with &&) where (estado <> 'cancelada');
  end if;
end;
$$;

alter table public.club_reservas_config enable row level security;
alter table public.club_pistas enable row level security;
alter table public.reservas enable row level security;

drop policy if exists reservas_config_select on public.club_reservas_config;
create policy reservas_config_select on public.club_reservas_config for select to authenticated
  using (exists (select 1 from public.clubes c where c.id = club_id and c.creado_por = auth.uid()));
drop policy if exists club_pistas_select on public.club_pistas;
create policy club_pistas_select on public.club_pistas for select to authenticated using (true);
drop policy if exists reservas_select on public.reservas;
create policy reservas_select on public.reservas for select to authenticated
  using (jugador = auth.uid() or exists (select 1 from public.clubes c where c.id = club_id and c.creado_por = auth.uid()));

revoke all on public.club_reservas_config, public.club_pistas, public.reservas from anon, authenticated;
grant select on public.club_reservas_config, public.club_pistas, public.reservas to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.club_reservas_config, public.club_pistas, public.reservas to service_role;
  end if;
end;
$$;

-- Si se borra una cuenta, sus reservas futuras se cancelan (liberan la pista).
create or replace function public.reservas_trg_baja()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.reservas set estado = 'cancelada', cancelada_en = now()
   where jugador = old.id and estado <> 'cancelada' and inicio > now();
  return old;
end;
$$;
drop trigger if exists reservas_baja on public.profiles;
create trigger reservas_baja before delete on public.profiles for each row execute function public.reservas_trg_baja();

-- ============================================================================
-- 3. Funciones internas
-- ============================================================================

-- ¿Acepta reservas AHORA? Activadas, con gestor, club verificado (también durante la prueba) y plan Club / Club Pro / prueba en vigor.
create or replace function public.reservas_activas(p_club uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.club_reservas_config r join public.clubes c on c.id = r.club_id
                  where r.club_id = p_club and r.activo and c.creado_por is not null and c.verificado and public.club_plan_vigente(c.id) is not null);
$$;

-- Lanza si no hay sesión o no eres el gestor del club.
create or replace function public.reservas_exigir_gestor(p_club uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.clubes where id = p_club and creado_por = auth.uid()) then
    raise exception 'club_no_editable' using errcode = '42501';
  end if;
end;
$$;

-- Precio según el día (1 = lunes) y la hora local de inicio: la primera tarifa que encaje y tenga esa duración. null = sin tarifa.
create or replace function public.reservas_precio(p_tarifas jsonb, p_dia integer, p_hora text, p_duracion integer)
returns numeric language sql immutable as $$
  select ((t -> 'precios') ->> p_duracion::text)::numeric
    from jsonb_array_elements(p_tarifas) with ordinality as x(t, n)
   where (t -> 'dias') @> to_jsonb(p_dia) and p_hora >= (t ->> 'desde') and p_hora < (t ->> 'hasta')
     and (t -> 'precios') ? p_duracion::text
   order by n limit 1;
$$;

-- Apertura y cierre (instantes reales) de un día local de Madrid. null = cerrado. El cambio de hora sale solo.
create or replace function public.reservas_apertura(p_horario jsonb, p_fecha date)
returns table (abre timestamptz, cierra timestamptz) language sql stable as $$
  select (p_fecha + (h ->> 'abre')::time) at time zone 'Europe/Madrid', (p_fecha + (h ->> 'cierra')::time) at time zone 'Europe/Madrid'
    from (select p_horario -> extract(isodow from p_fecha)::int::text as h) q
   where jsonb_typeof(h) = 'object';
$$;

create or replace function public.reservas_codigo()
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v text;
begin
  loop
    select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') into v from generate_series(1, 6);
    exit when not exists (select 1 from public.reservas where codigo = v);
  end loop;
  return v;
end;
$$;

-- Una reserva como la ve su jugador. Los datos de cobro del club solo van si está pendiente de pago y aún no ha terminado.
create or replace function public.reservas_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
      'id', r.id, 'codigo', r.codigo, 'club_id', r.club_id, 'club', c.nombre, 'pista', p.nombre,
      'inicio', r.inicio, 'fin', r.fin, 'precio', r.precio, 'estado', r.estado, 'forma_pago', r.forma_pago,
      'horas_cancelacion', coalesce(k.horas_cancelacion, 24), 'cancelada_por_club', r.cancelada_por is not null and r.cancelada_por is distinct from r.jugador,
      'pago', case when r.estado = 'pendiente_pago' and r.fin > now() and k.club_id is not null then jsonb_strip_nulls(jsonb_build_object(
          'bizum', case when r.forma_pago = 'bizum' then k.pago_bizum end,
          'iban', case when r.forma_pago = 'transferencia' then k.pago_iban end,
          'titular', case when r.forma_pago = 'transferencia' then k.pago_titular end,
          'enlace', case when r.forma_pago = 'enlace' then k.pago_enlace end,
          'instrucciones', k.instrucciones)) end)
    from public.reservas r
    join public.clubes c on c.id = r.club_id
    join public.club_pistas p on p.id = r.pista_id
    left join public.club_reservas_config k on k.club_id = r.club_id
   where r.id = p_id;
$$;

-- ============================================================================
-- 4. Funciones para el jugador
-- ============================================================================

-- Lo público de las reservas de un club (sin datos de cobro).
create or replace function public.reservas_info(p_club uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k public.club_reservas_config;
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.reservas_activas(p_club) then return jsonb_build_object('activo', false); end if;
  select * into k from public.club_reservas_config where club_id = p_club;
  return jsonb_build_object('activo', true, 'duraciones', k.duraciones, 'antelacion_dias', k.antelacion_dias,
    'horas_cancelacion', k.horas_cancelacion, 'max_futuras', k.max_futuras,
    'formas', to_jsonb(array_remove(array[case when k.pago_club then 'club' end, case when k.pago_bizum is not null then 'bizum' end,
                                          case when k.pago_iban is not null then 'transferencia' end, case when k.pago_enlace is not null then 'enlace' end], null)));
end;
$$;

-- Huecos de un día por pista: cada inicio futuro con el precio de las duraciones libres ({} = ocupado). No dice quién reservó.
create or replace function public.disponibilidad(p_club uuid, p_fecha date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k public.club_reservas_config;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_abre timestamptz;
  v_cierra timestamptz;
  v_dia integer;
  v_pistas jsonb;
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.reservas_activas(p_club) then raise exception 'reservas_no_activas' using errcode = 'PL030'; end if;
  select * into k from public.club_reservas_config where club_id = p_club;
  if p_fecha is null or p_fecha < v_hoy or p_fecha > v_hoy + k.antelacion_dias then
    return jsonb_build_object('fecha', p_fecha, 'abierto', false, 'motivo', 'antelacion', 'pistas', '[]'::jsonb);
  end if;
  select a.abre, a.cierra into v_abre, v_cierra from public.reservas_apertura(k.horario, p_fecha) a;
  if v_abre is null then
    return jsonb_build_object('fecha', p_fecha, 'abierto', false, 'motivo', 'cerrado', 'pistas', '[]'::jsonb);
  end if;
  v_dia := extract(isodow from p_fecha)::int;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'cubierta', p.cubierta, 'huecos', coalesce((
      select jsonb_agg(jsonb_build_object('inicio', g.ini, 'hora', to_char(g.ini at time zone 'Europe/Madrid', 'HH24:MI'), 'precios', coalesce((
               select jsonb_object_agg(d::text, public.reservas_precio(k.tarifas, v_dia, to_char(g.ini at time zone 'Europe/Madrid', 'HH24:MI'), d))
                 from unnest(k.duraciones) d
                where g.ini + make_interval(mins => d) <= v_cierra
                  and public.reservas_precio(k.tarifas, v_dia, to_char(g.ini at time zone 'Europe/Madrid', 'HH24:MI'), d) is not null
                  and not exists (select 1 from public.reservas r where r.pista_id = p.id and r.estado <> 'cancelada'
                                     and r.inicio < g.ini + make_interval(mins => d) and r.fin > g.ini)), '{}'::jsonb)) order by g.ini)
        from generate_series(v_abre, v_cierra - interval '1 minute', make_interval(mins => k.paso_min)) as g(ini)
       where g.ini > now()), '[]'::jsonb)) order by p.orden, p.nombre), '[]'::jsonb)
    into v_pistas
    from public.club_pistas p where p.club_id = p_club and p.activa;
  return jsonb_build_object('fecha', p_fecha, 'abierto', true, 'pistas', v_pistas);
end;
$$;

create or replace function public.reservar(p_pista uuid, p_inicio timestamptz, p_duracion integer, p_forma_pago text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid();
  p public.club_pistas;
  k public.club_reservas_config;
  c public.clubes;
  v_fecha date;
  v_abre timestamptz;
  v_cierra timestamptz;
  v_fin timestamptz;
  v_precio numeric;
  v_id uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into p from public.club_pistas where id = p_pista and activa;
  if not found then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  if not public.reservas_activas(p.club_id) then raise exception 'reservas_no_activas' using errcode = 'PL030'; end if;
  select * into k from public.club_reservas_config where club_id = p.club_id;
  select * into c from public.clubes where id = p.club_id;
  if p_duracion is null or not (p_duracion = any (k.duraciones)) then raise exception 'reserva_duracion' using errcode = 'PL034'; end if;
  if p_inicio is null or p_inicio <= now() then raise exception 'reserva_pasada' using errcode = 'PL033'; end if;
  v_fecha := (p_inicio at time zone 'Europe/Madrid')::date;
  if v_fecha > (now() at time zone 'Europe/Madrid')::date + k.antelacion_dias then raise exception 'reserva_antelacion' using errcode = 'PL032'; end if;
  select a.abre, a.cierra into v_abre, v_cierra from public.reservas_apertura(k.horario, v_fecha) a;
  v_fin := p_inicio + make_interval(mins => p_duracion);
  if v_abre is null or p_inicio < v_abre or v_fin > v_cierra
     or mod(extract(epoch from (p_inicio - v_abre))::numeric, k.paso_min * 60) <> 0 then
    raise exception 'reserva_fuera_horario' using errcode = 'PL031';
  end if;
  if not coalesce(case p_forma_pago when 'club' then k.pago_club when 'bizum' then k.pago_bizum is not null
                    when 'transferencia' then k.pago_iban is not null when 'enlace' then k.pago_enlace is not null end, false) then
    raise exception 'reserva_forma_pago' using errcode = 'PL037';
  end if;
  v_precio := public.reservas_precio(k.tarifas, extract(isodow from v_fecha)::int, to_char(p_inicio at time zone 'Europe/Madrid', 'HH24:MI'), p_duracion);
  if v_precio is null then raise exception 'reserva_sin_tarifa' using errcode = 'PL039'; end if;
  -- serializa las reservas de un mismo jugador en el club para que el máximo no se salte con peticiones a la vez
  perform pg_advisory_xact_lock(hashtextextended('reservas:' || v_yo || ':' || p.club_id, 0));
  if (select count(*) from public.reservas where jugador = v_yo and club_id = p.club_id and tipo = 'reserva' and estado <> 'cancelada' and inicio > now()) >= k.max_futuras then
    raise exception 'reserva_maximo' using errcode = 'PL035';
  end if;
  begin
    insert into public.reservas (club_id, pista_id, jugador, inicio, fin, precio, forma_pago, codigo, creada_por)
    values (p.club_id, p.id, v_yo, p_inicio, v_fin, v_precio, p_forma_pago, public.reservas_codigo(), v_yo)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'reserva_solapada' using errcode = 'PL036';
  end;
  if c.creado_por is distinct from v_yo then
    perform public.push_encolar(c.creado_por, 'reservas', 'Reserva nueva en ' || c.nombre,
      p.nombre || ' · ' || to_char(p_inicio at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), '#/clubes/' || c.id || '/reservas', 'reserva-' || v_id);
  end if;
  return public.reservas_json(v_id);
end;
$$;

-- El jugador cancela dentro del plazo; el gestor del club, siempre (y el jugador recibe un aviso).
create or replace function public.cancelar_reserva(p_reserva uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid();
  r public.reservas;
  c public.clubes;
  v_horas integer;
  v_gestor boolean;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.reservas where id = p_reserva for update;
  if not found then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  select * into c from public.clubes where id = r.club_id;
  v_gestor := coalesce(c.creado_por = v_yo, false);
  if not v_gestor and r.jugador is distinct from v_yo then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  if r.estado = 'cancelada' then raise exception 'reserva_estado' using errcode = 'PL042'; end if;
  if not v_gestor then
    select coalesce((select horas_cancelacion from public.club_reservas_config where club_id = r.club_id), 24) into v_horas;
    if now() > r.inicio - make_interval(hours => v_horas) then raise exception 'reserva_fuera_plazo' using errcode = 'PL038'; end if;
  end if;
  update public.reservas set estado = 'cancelada', cancelada_en = now(), cancelada_por = v_yo where id = r.id;
  if v_gestor and r.tipo = 'reserva' and r.jugador is distinct from v_yo then
    perform public.push_encolar(r.jugador, 'reservas', c.nombre || ' ha cancelado tu reserva',
      to_char(r.inicio at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · código ' || r.codigo, '#/reservas', 'reserva-' || r.id);
  end if;
end;
$$;

-- Mis reservas: las futuras y las de los últimos 60 días.
create or replace function public.mis_reservas()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(public.reservas_json(r.id) order by r.inicio) from public.reservas r
                    where r.jugador = auth.uid() and r.tipo = 'reserva' and r.inicio > now() - interval '60 days'), '[]'::jsonb);
end;
$$;

-- ============================================================================
-- 5. Funciones para el gestor del club
-- ============================================================================

create or replace function public.club_reservas_config_ver(p_club uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.reservas_exigir_gestor(p_club);
  return jsonb_build_object(
    'config', (select to_jsonb(k) - 'club_id' - 'actualizado' from public.club_reservas_config k where k.club_id = p_club),
    'pistas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'cubierta', p.cubierta, 'activa', p.activa) order by p.orden, p.nombre)
                          from public.club_pistas p where p.club_id = p_club), '[]'::jsonb),
    'plan_vigente', public.club_plan_vigente(p_club));
end;
$$;

-- Guarda la configuración y la lista de pistas (en orden). Una pista que ya no viene se borra si nunca tuvo reservas;
-- si tuvo, se desactiva. Sin id = pista nueva.
create or replace function public.club_guardar_reservas(p_club uuid, p_config jsonb, p_pistas jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jsonb;
  n bigint;
  v_ids uuid[] := '{}';
  v_id uuid;
begin
  perform public.reservas_exigir_gestor(p_club);
  if p_config is null or jsonb_typeof(p_config) <> 'object' or p_pistas is null or jsonb_typeof(p_pistas) <> 'array'
     or jsonb_array_length(p_pistas) > 60 then
    raise exception 'reservas_config_invalida' using errcode = 'PL041';
  end if;
  -- Para activar (publicar datos de cobro y recibir reservas) el club tiene que estar verificado.
  if p_config ->> 'activo' = 'true' and not exists (select 1 from public.clubes where id = p_club and verificado) then
    raise exception 'club_sin_verificar' using errcode = 'PL043';
  end if;
  begin
    for j, n in select x, o from jsonb_array_elements(p_pistas) with ordinality as q(x, o) loop
      v_id := nullif(j ->> 'id', '')::uuid;
      if v_id is not null then
        update public.club_pistas set nombre = btrim(j ->> 'nombre'), cubierta = coalesce((j ->> 'cubierta')::boolean, false),
               activa = coalesce((j ->> 'activa')::boolean, true), orden = n
         where id = v_id and club_id = p_club;
        if not found then raise exception 'reservas_config_invalida' using errcode = 'PL041'; end if;
      else
        insert into public.club_pistas (club_id, nombre, cubierta, activa, orden)
        values (p_club, btrim(j ->> 'nombre'), coalesce((j ->> 'cubierta')::boolean, false), coalesce((j ->> 'activa')::boolean, true), n)
        returning id into v_id;
      end if;
      v_ids := v_ids || v_id;
    end loop;
    delete from public.club_pistas p where p.club_id = p_club and not (p.id = any (v_ids))
       and not exists (select 1 from public.reservas r where r.pista_id = p.id);
    update public.club_pistas set activa = false where club_id = p_club and not (id = any (v_ids));
    if coalesce((p_config ->> 'activo')::boolean, false)
       and not exists (select 1 from public.club_pistas where club_id = p_club and activa) then
      raise exception 'reservas_config_invalida' using errcode = 'PL041';
    end if;
    insert into public.club_reservas_config (club_id, activo, horario, duraciones, paso_min, antelacion_dias, horas_cancelacion, max_futuras,
                                             tarifas, pago_club, pago_bizum, pago_iban, pago_titular, pago_enlace, instrucciones, actualizado)
    values (p_club, coalesce((p_config ->> 'activo')::boolean, false), coalesce(p_config -> 'horario', '{}'::jsonb),
            coalesce((select array_agg(distinct x::int order by x::int) from jsonb_array_elements_text(p_config -> 'duraciones') x), '{}'),
            (p_config ->> 'paso_min')::int, (p_config ->> 'antelacion_dias')::int, (p_config ->> 'horas_cancelacion')::int, (p_config ->> 'max_futuras')::int,
            coalesce(p_config -> 'tarifas', '[]'::jsonb), coalesce((p_config ->> 'pago_club')::boolean, false),
            nullif(replace(p_config ->> 'pago_bizum', ' ', ''), ''), nullif(upper(replace(p_config ->> 'pago_iban', ' ', '')), ''),
            nullif(btrim(p_config ->> 'pago_titular'), ''), nullif(btrim(p_config ->> 'pago_enlace'), ''), nullif(btrim(p_config ->> 'instrucciones'), ''), now())
    on conflict (club_id) do update set
      activo = excluded.activo, horario = excluded.horario, duraciones = excluded.duraciones, paso_min = excluded.paso_min,
      antelacion_dias = excluded.antelacion_dias, horas_cancelacion = excluded.horas_cancelacion, max_futuras = excluded.max_futuras,
      tarifas = excluded.tarifas, pago_club = excluded.pago_club, pago_bizum = excluded.pago_bizum, pago_iban = excluded.pago_iban,
      pago_titular = excluded.pago_titular, pago_enlace = excluded.pago_enlace, instrucciones = excluded.instrucciones, actualizado = now();
  exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'reservas_config_invalida' using errcode = 'PL041';
  end;
end;
$$;

create or replace function public.club_marcar_pagada(p_reserva uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.reservas;
  v_club text;
begin
  select * into r from public.reservas where id = p_reserva for update;
  if not found then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  perform public.reservas_exigir_gestor(r.club_id);
  if r.tipo <> 'reserva' or r.estado <> 'pendiente_pago' then raise exception 'reserva_estado' using errcode = 'PL042'; end if;
  update public.reservas set estado = 'pagada', pagada_marcada_en = now(), pagada_marcada_por = auth.uid() where id = r.id;
  if r.jugador is distinct from auth.uid() then
    select nombre into v_club from public.clubes where id = r.club_id;
    perform public.push_encolar(r.jugador, 'reservas', v_club || ' ha marcado tu reserva como pagada',
      to_char(r.inicio at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · código ' || r.codigo, '#/reservas', 'reserva-' || r.id);
  end if;
end;
$$;

create or replace function public.club_desmarcar_pagada(p_reserva uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.reservas;
begin
  select * into r from public.reservas where id = p_reserva for update;
  if not found then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  perform public.reservas_exigir_gestor(r.club_id);
  if r.estado <> 'pagada' then raise exception 'reserva_estado' using errcode = 'PL042'; end if;
  update public.reservas set estado = 'pendiente_pago', pagada_marcada_en = null, pagada_marcada_por = null where id = r.id;
end;
$$;

create or replace function public.club_bloquear(p_pista uuid, p_inicio timestamptz, p_fin timestamptz, p_motivo text, p_nota text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p public.club_pistas;
  v_id uuid;
begin
  select * into p from public.club_pistas where id = p_pista;
  if not found then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  perform public.reservas_exigir_gestor(p.club_id);
  if p_inicio is null or p_fin is null or p_fin <= p_inicio or p_fin - p_inicio > interval '24 hours'
     or p_motivo is null or p_motivo not in ('clase', 'torneo', 'mantenimiento') then
    raise exception 'reservas_config_invalida' using errcode = 'PL041';
  end if;
  begin
    insert into public.reservas (club_id, pista_id, inicio, fin, codigo, tipo, motivo, nota, creada_por)
    values (p.club_id, p.id, p_inicio, p_fin, public.reservas_codigo(), 'bloqueo', p_motivo, nullif(left(btrim(p_nota), 100), ''), auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'reserva_solapada' using errcode = 'PL036';
  end;
  return v_id;
end;
$$;

create or replace function public.club_desbloquear(p_reserva uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.reservas;
begin
  select * into r from public.reservas where id = p_reserva for update;
  if not found or r.tipo <> 'bloqueo' then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  perform public.reservas_exigir_gestor(r.club_id);
  update public.reservas set estado = 'cancelada', cancelada_en = now(), cancelada_por = auth.uid() where id = r.id and estado <> 'cancelada';
end;
$$;

-- Cuadrante de un día (hora de Madrid): reservas y bloqueos no cancelados, con el nombre visible de quien reservó.
create or replace function public.club_reservas_dia(p_club uuid, p_fecha date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.reservas_exigir_gestor(p_club);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'pista_id', r.pista_id, 'inicio', r.inicio, 'fin', r.fin, 'precio', r.precio,
             'estado', r.estado, 'forma_pago', r.forma_pago, 'codigo', r.codigo, 'tipo', r.tipo, 'motivo', r.motivo, 'nota', r.nota,
             'creada', r.creada, 'pagada_en', r.pagada_marcada_en,
             'nombre', case when r.tipo = 'reserva' then coalesce(p.nombre, 'Jugador eliminado') end) order by r.inicio)
      from public.reservas r left join public.profiles p on p.id = r.jugador
     where r.club_id = p_club and r.estado <> 'cancelada'
       and r.inicio < ((p_fecha + 1)::timestamp at time zone 'Europe/Madrid') and r.fin > (p_fecha::timestamp at time zone 'Europe/Madrid')), '[]'::jsonb);
end;
$$;

-- ============================================================================
-- 6. Privilegios
-- ============================================================================

revoke all on function public.reservas_trg_baja() from public, anon, authenticated;
revoke all on function public.reservas_activas(uuid) from public, anon, authenticated;
revoke all on function public.reservas_exigir_gestor(uuid) from public, anon, authenticated;
revoke all on function public.reservas_codigo() from public, anon, authenticated;
revoke all on function public.reservas_json(uuid) from public, anon, authenticated;
revoke all on function public.reservas_info(uuid) from public, anon;
revoke all on function public.disponibilidad(uuid, date) from public, anon;
revoke all on function public.reservar(uuid, timestamptz, integer, text) from public, anon;
revoke all on function public.cancelar_reserva(uuid) from public, anon;
revoke all on function public.mis_reservas() from public, anon;
revoke all on function public.club_reservas_config_ver(uuid) from public, anon;
revoke all on function public.club_guardar_reservas(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.club_marcar_pagada(uuid) from public, anon;
revoke all on function public.club_desmarcar_pagada(uuid) from public, anon;
revoke all on function public.club_bloquear(uuid, timestamptz, timestamptz, text, text) from public, anon;
revoke all on function public.club_desbloquear(uuid) from public, anon;
revoke all on function public.club_reservas_dia(uuid, date) from public, anon;
grant execute on function public.reservas_info(uuid) to authenticated;
grant execute on function public.disponibilidad(uuid, date) to authenticated;
grant execute on function public.reservar(uuid, timestamptz, integer, text) to authenticated;
grant execute on function public.cancelar_reserva(uuid) to authenticated;
grant execute on function public.mis_reservas() to authenticated;
grant execute on function public.club_reservas_config_ver(uuid) to authenticated;
grant execute on function public.club_guardar_reservas(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.club_marcar_pagada(uuid) to authenticated;
grant execute on function public.club_desmarcar_pagada(uuid) to authenticated;
grant execute on function public.club_bloquear(uuid, timestamptz, timestamptz, text, text) to authenticated;
grant execute on function public.club_desbloquear(uuid) to authenticated;
grant execute on function public.club_reservas_dia(uuid, date) to authenticated;

-- ============================================================================
-- 7. Avisos push: preferencia «reservas»
-- ============================================================================

alter table public.push_preferencias add column if not exists reservas boolean not null default true;

-- push_encolar con el tipo 'reservas' (conserva todo lo de 0004-0015 y el freno de 3 avisos de club por día).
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
  select case p_tipo when 'confirmaciones' then confirmaciones when 'partidos' then partidos when 'torneos' then torneos
                     when 'mensajes' then mensajes when 'amigos' then amigos when 'retos' then retos_logros when 'logros' then retos_logros
                     when 'clubes' then clubes when 'coach' then coach when 'reservas' then reservas else true end
    into v_activo from public.push_preferencias where usuario = p_usuario;
  if coalesce(v_activo, true) is not true then return; end if;
  if p_tipo = 'clubes' and (
       select count(*) from public.notificaciones_cola
        where usuario = p_usuario and etiqueta like 'club-%'
          and creado_en >= date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid') >= 3 then
    return;
  end if;
  insert into public.notificaciones_cola (usuario, titulo, cuerpo, url, etiqueta)
  values (p_usuario, left(p_titulo, 120), left(coalesce(p_cuerpo, ''), 300), coalesce(p_url, '#/inicio'), left(p_etiqueta, 100));
end;
$$;
revoke all on function public.push_encolar(uuid, text, text, text, text, text) from public, anon, authenticated;

-- ============================================================================
-- 8. exportar_mis_datos() de 0017, con la sección `reservas`
-- ============================================================================

create or replace function public.exportar_mis_datos()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid := auth.uid();
  campos_plan text[] := array['plan', 'pro_desde', 'pro_hasta', 'plan_origen', 'plan_periodo', 'prueba_usada_en',
                              'prueba_club_usada_en', 'coach_plan_desde', 'coach_plan_hasta', 'coach_plan_origen', 'prueba_coach_usada_en'];
  r jsonb := '{}'::jsonb;
  perfil jsonb;
begin
  if u is null then
    raise exception 'no_autenticado' using errcode = '28000';
  end if;

  -- Cuenta (tu propio correo, nunca el de otros)
  r := r || jsonb_build_object('exportado_en', now(), 'version_esquema', 1, 'usuario_id', u);
  r := r || jsonb_build_object('cuenta', public.exportar_seccion('auth.users',
    $q$select jsonb_build_object('email', a.email, 'creada', a.created_at) from auth.users a where a.id = $1$q$, u) -> 0);

  -- Perfil, plan e historial de nivel
  perfil := (public.exportar_seccion('public.profiles', $q$select to_jsonb(p) from public.profiles p where p.id = $1$q$, u)) -> 0;
  perfil := coalesce(perfil, '{}'::jsonb);
  r := r || jsonb_build_object(
    'perfil', perfil - campos_plan - 'historial_nivel',
    'plan', (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(perfil) e(k, v) where k = any (campos_plan)),
    'historial_nivel', coalesce(perfil -> 'historial_nivel', '[]'::jsonb));

  r := r || jsonb_build_object(
    'dispositivos', public.exportar_seccion('public.dispositivos',
      $q$select to_jsonb(d) - 'usuario' - 'dispositivo_id' from public.dispositivos d where d.usuario = $1 order by d.creado$q$, u),
    'avisos', coalesce(public.exportar_seccion('public.push_preferencias',
      $q$select to_jsonb(a) - 'usuario' from public.push_preferencias a where a.usuario = $1$q$, u) -> 0, '{}'::jsonb));

  -- Partidos y resultados en los que juegas (con quién y contra quién: solo nombre visible)
  r := r || jsonb_build_object(
    'partidos', public.exportar_seccion('public.matches', $q$
      select (to_jsonb(m) - array['a1','a2','b1','b2','registrado_por','confirmado_por','disputado_por','disputa_motivo','mvp','votos_mvp',
                                  'cambio_nivel','golpes','estado','confirmado_en','version_resultado','pendiente_desde'])
             || jsonb_build_object(
                  'pareja_a', jsonb_build_array(public.exportar_nombre(m.a1), public.exportar_nombre(m.a2)),
                  'pareja_b', jsonb_build_array(public.exportar_nombre(m.b1), public.exportar_nombre(m.b2)),
                  'tu_lado', case when $1 in (m.a1, m.a2) then 'A' else 'B' end,
                  'estado_confirmacion', to_jsonb(m) -> 'estado',
                  'tu_cambio_nivel', to_jsonb(m) -> 'cambio_nivel' -> ($1::text),
                  'eres_mvp', m.mvp = $1,
                  'registrado_por_ti', m.registrado_por = $1)
      from public.matches m
      where $1 in (m.a1, m.a2, m.b1, m.b2)
      order by m.fecha$q$, u),
    'confirmaciones_disputas', public.exportar_seccion('public.matches', $q$
      select jsonb_build_object(
               'partido_id', m.id, 'fecha', m.fecha,
               'estado', to_jsonb(m) -> 'estado',
               'confirmado_en', to_jsonb(m) -> 'confirmado_en',
               'disputa_motivo', to_jsonb(m) -> 'disputa_motivo',
               'version_resultado', to_jsonb(m) -> 'version_resultado',
               'registrado_por_ti', m.registrado_por = $1,
               'confirmado_por_ti', (to_jsonb(m) ->> 'confirmado_por') = $1::text,
               'disputado_por_ti', (to_jsonb(m) ->> 'disputado_por') = $1::text)
      from public.matches m
      where $1 in (m.a1, m.a2, m.b1, m.b2)
        and (m.registrado_por = $1
             or (to_jsonb(m) ->> 'confirmado_por') = $1::text
             or (to_jsonb(m) ->> 'disputado_por') = $1::text
             or coalesce(to_jsonb(m) ->> 'estado', 'confirmado') <> 'confirmado')
      order by m.fecha$q$, u));

  -- Partidos abiertos que creas o en los que estás apuntado
  r := r || jsonb_build_object(
    'partidos_abiertos', public.exportar_seccion('public.open_matches', $q$
      select (to_jsonb(o) - 'creador')
             || jsonb_build_object(
                  'eres_creador', o.creador = $1,
                  'creador', public.exportar_nombre(o.creador),
                  'tu_estado', (select p.estado from public.open_match_players p where p.partido_id = o.id and p.jugador_id = $1),
                  'jugadores', coalesce((select jsonb_agg(jsonb_build_object('nombre', public.exportar_nombre(p.jugador_id), 'estado', p.estado) order by p.creado)
                                         from public.open_match_players p where p.partido_id = o.id), '[]'::jsonb))
      from public.open_matches o
      where o.creador = $1 or exists (select 1 from public.open_match_players p where p.partido_id = o.id and p.jugador_id = $1)
      order by o.fecha$q$, u),
    'invitaciones_partido', public.exportar_seccion('public.invitaciones_partido', $q$
      select (to_jsonb(i) - 'de' - 'para')
             || jsonb_build_object('de', public.exportar_nombre(i.de), 'para', public.exportar_nombre(i.para), 'enviada_por_ti', i.de = $1)
      from public.invitaciones_partido i where i.de = $1 or i.para = $1 order by i.creado_en$q$, u));

  -- Torneos y ligas en los que estás inscrito (o que organizas), con sus rondas
  r := r || jsonb_build_object(
    'torneos', public.exportar_seccion('public.tournaments', $q$
      select public.exportar_sin_ids(
               (to_jsonb(t) - 'creador')
               || jsonb_build_object(
                    'eres_organizador', t.creador = $1,
                    'organizador', public.exportar_nombre(t.creador),
                    'tu_inscripcion', (select to_jsonb(e) - 'torneo_id' - 'jugador_id' - 'companero_id'
                                              || jsonb_build_object('companero', public.exportar_nombre(e.companero_id))
                                       from public.tournament_entries e where e.torneo_id = t.id and e.jugador_id = $1),
                    'inscritos', coalesce((select jsonb_agg(public.exportar_nombre(e.jugador_id) order by e.creado)
                                           from public.tournament_entries e where e.torneo_id = t.id), '[]'::jsonb)),
               $1)
      from public.tournaments t
      where t.creador = $1
         or exists (select 1 from public.tournament_entries e where e.torneo_id = t.id and (e.jugador_id = $1 or e.companero_id = $1))
      order by t.fecha$q$, u),
    'torneos_rondas', public.exportar_seccion('public.tournament_rounds', $q$
      select public.exportar_sin_ids(to_jsonb(g), $1)
      from public.tournament_rounds g
      join public.tournaments t on t.id = g.torneo_id
      where t.creador = $1
         or exists (select 1 from public.tournament_entries e where e.torneo_id = t.id and (e.jugador_id = $1 or e.companero_id = $1))
      order by g.torneo_id, g.numero$q$, u));

  -- Chat: solo los mensajes que has escrito; de las conversaciones directas, solo con quién
  r := r || jsonb_build_object(
    'mensajes_chat', public.exportar_seccion('public.chat_mensajes',
      $q$select to_jsonb(c) - 'autor' from public.chat_mensajes c where c.autor = $1 order by c.creado_en$q$, u),
    'conversaciones_directas', public.exportar_seccion('public.conversaciones', $q$
      select jsonb_build_object('id', c.id, 'con', public.exportar_nombre(case when c.usuario_a = $1 then c.usuario_b else c.usuario_a end), 'creada', c.creado_en)
      from public.conversaciones c where $1 in (c.usuario_a, c.usuario_b) order by c.creado_en$q$, u));

  -- Amigos, solicitudes y bloqueos
  r := r || jsonb_build_object(
    'amigos', public.exportar_seccion('public.amistades', $q$
      select jsonb_build_object('amigo', public.exportar_nombre(case when a.usuario_a = $1 then a.usuario_b else a.usuario_a end), 'desde', a.creado_en)
      from public.amistades a where $1 in (a.usuario_a, a.usuario_b) order by a.creado_en$q$, u),
    'solicitudes_amistad', public.exportar_seccion('public.solicitudes_amistad', $q$
      select jsonb_build_object('direccion', case when s.de = $1 then 'enviada' else 'recibida' end,
                                'persona', public.exportar_nombre(case when s.de = $1 then s.para else s.de end), 'fecha', s.creado_en)
      from public.solicitudes_amistad s where $1 in (s.de, s.para) order by s.creado_en$q$, u),
    'bloqueados', public.exportar_seccion('public.bloqueos', $q$
      select jsonb_build_object('persona', public.exportar_nombre(b.bloqueado), 'desde', b.creado_en)
      from public.bloqueos b where b.bloqueador = $1 order by b.creado_en$q$, u));

  -- Peñas, retos y logros
  r := r || jsonb_build_object(
    'penas', public.exportar_seccion('public.pena_miembros', $q$
      select (to_jsonb(p) - 'creador')
             || jsonb_build_object('tu_rol', m.rol, 'miembro_desde', m.creado_en, 'creada_por_ti', p.creador = $1,
                                   'miembros', coalesce((select jsonb_agg(public.exportar_nombre(x.usuario) order by x.creado_en)
                                                         from public.pena_miembros x where x.pena_id = p.id), '[]'::jsonb))
      from public.pena_miembros m join public.penas p on p.id = m.pena_id
      where m.usuario = $1 order by m.creado_en$q$, u),
    'invitaciones_penas', public.exportar_seccion('public.pena_invitaciones', $q$
      select jsonb_build_object('pena', (select p.nombre from public.penas p where p.id = i.pena_id),
                                'direccion', case when i.de = $1 then 'enviada' else 'recibida' end,
                                'persona', public.exportar_nombre(case when i.de = $1 then i.para else i.de end),
                                'estado', i.estado, 'fecha', i.creado_en)
      from public.pena_invitaciones i where i.de = $1 or i.para = $1 order by i.creado_en$q$, u),
    'retos', public.exportar_seccion('public.retos', $q$
      select (to_jsonb(t) - 'retador' - 'retado' - 'pena_id' - 'revancha_de' - 'partido_id' - 'match_id')
             || jsonb_build_object(
                  'retador', public.exportar_nombre(t.retador), 'retado', public.exportar_nombre(t.retado),
                  'pena', (select p.nombre from public.penas p where p.id = t.pena_id),
                  'plazas', coalesce((select jsonb_agg(jsonb_build_object('jugador', public.exportar_nombre(z.usuario), 'lado', z.lado,
                                                                           'principal', z.principal, 'estado', z.estado))
                                      from public.reto_plazas z where z.reto_id = t.id), '[]'::jsonb))
      from public.retos t
      where t.retador = $1 or t.retado = $1
         or exists (select 1 from public.reto_plazas z where z.reto_id = t.id and z.usuario = $1)
      order by t.creado_en$q$, u),
    'logros', public.exportar_seccion('public.logros_usuario',
      $q$select to_jsonb(l) - 'usuario' from public.logros_usuario l where l.usuario = $1 order by l.desbloqueado_en$q$, u));

  -- Clubes: los que has propuesto o creado (con sus patrocinadores: rutas de logos), los que sigues y los torneos de tus clubes
  r := r || jsonb_build_object(
    'clubes_propuestos', public.exportar_seccion('public.clubes',
      $q$select to_jsonb(c) - 'creado_por' - 'nombre_norm' from public.clubes c where c.creado_por = $1 order by c.creado$q$, u),
    'clubes_seguidos', public.exportar_seccion('public.clubes_seguidos', $q$
      select jsonb_build_object('club', (select c.nombre from public.clubes c where c.id = s.club_id), 'desde', s.creado)
      from public.clubes_seguidos s where s.usuario = $1 order by s.creado$q$, u),
    'torneos_de_mis_clubes', public.exportar_seccion('public.tournaments', $q$
      select jsonb_build_object('nombre', t.nombre, 'formato', t.formato, 'fecha', t.fecha, 'estado', t.estado,
                                'club', (select c.nombre from public.clubes c where c.id = (to_jsonb(t) ->> 'club_id')::uuid),
                                'patrocinadores', coalesce(t.config -> 'patrocinadores', '[]'::jsonb))
      from public.tournaments t
      where t.creador <> $1
        and (to_jsonb(t) ->> 'club_id')::uuid in (select c.id from public.clubes c where c.creado_por = $1)
      order by t.fecha$q$, u),
    'directos_emitidos', public.exportar_seccion('public.directos_cf', $q$
      select jsonb_build_object('estado', d.estado, 'club', (select c.nombre from public.clubes c where c.id = d.club_id),
                                'pistas', d.pistas, 'empezado_en', d.empezado_en, 'terminado_en', d.terminado_en)
      from public.directos_cf d where d.emisor_id = $1 order by d.empezado_en$q$, u));

  -- Coach y alumno
  r := r || jsonb_build_object(
    'coach_ficha', coalesce(public.exportar_seccion('public.coaches',
      $q$select to_jsonb(c) - 'usuario' from public.coaches c where c.usuario = $1$q$, u) -> 0, 'null'::jsonb),
    'coach_clubes', public.exportar_seccion('public.coaches_club', $q$
      select jsonb_build_object('club', (select c.nombre from public.clubes c where c.id = k.club), 'declarado', k.declarado, 'desde', k.creado)
      from public.coaches_club k where k.coach = $1$q$, u),
    'coach_alumnos', public.exportar_seccion('public.coach_alumnos', $q$
      select jsonb_build_object('alumno', public.exportar_nombre(a.alumno), 'estado', a.estado, 'origen', a.origen, 'creado', a.creado, 'desde', a.desde)
      from public.coach_alumnos a where a.coach = $1 order by a.creado$q$, u),
    'mis_coaches', public.exportar_seccion('public.coach_alumnos', $q$
      select jsonb_build_object('coach', public.exportar_nombre(a.coach), 'estado', a.estado, 'origen', a.origen, 'creado', a.creado, 'desde', a.desde)
      from public.coach_alumnos a where a.alumno = $1 order by a.creado$q$, u),
    'coach_grupos', public.exportar_seccion('public.coach_grupos', $q$
      select jsonb_build_object('nombre', g.nombre, 'descripcion', g.descripcion, 'creado', g.creado,
                                'eres_coach', g.coach = $1,
                                'miembros', case when g.coach = $1
                                                 then coalesce((select jsonb_agg(public.exportar_nombre(m.alumno)) from public.coach_grupo_miembros m where m.grupo = g.id), '[]'::jsonb)
                                                 else '[]'::jsonb end)
      from public.coach_grupos g
      where g.coach = $1 or exists (select 1 from public.coach_grupo_miembros m where m.grupo = g.id and m.alumno = $1)
      order by g.creado$q$, u));

  r := r || jsonb_build_object(
    'coach_clases', public.exportar_seccion('public.coach_clases', $q$
      select (to_jsonb(c) - 'coach' - 'alumno' - 'grupo' - 'club' - 'serie')
             || jsonb_build_object('coach', public.exportar_nombre(c.coach), 'alumno', public.exportar_nombre(c.alumno),
                                   'grupo', (select g.nombre from public.coach_grupos g where g.id = c.grupo),
                                   'club', (select k.nombre from public.clubes k where k.id = c.club))
      from public.coach_clases c
      where c.coach = $1 or c.alumno = $1
         or exists (select 1 from public.coach_clase_asistentes a where a.clase = c.id and a.alumno = $1)
      order by c.inicio$q$, u),
    'coach_asistencia', public.exportar_seccion('public.coach_clase_asistentes', $q$
      select jsonb_build_object('clase', (select coalesce(nullif(c.titulo, ''), c.tipo) from public.coach_clases c where c.id = a.clase),
                                'inicio', (select c.inicio from public.coach_clases c where c.id = a.clase),
                                'alumno', public.exportar_nombre(a.alumno), 'confirmacion', a.confirmacion, 'asistencia', a.asistencia)
      from public.coach_clase_asistentes a
      where a.alumno = $1 or a.clase in (select c.id from public.coach_clases c where c.coach = $1)$q$, u),
    'coach_notas', public.exportar_seccion('public.coach_notas', $q$
      select (to_jsonb(n) - 'coach' - 'alumno')
             || jsonb_build_object('coach', public.exportar_nombre(n.coach), 'alumno', public.exportar_nombre(n.alumno), 'escrita_por_ti', n.coach = $1)
      from public.coach_notas n
      where n.coach = $1 or (n.alumno = $1 and n.visibilidad = 'alumno')
      order by n.creado$q$, u),
    'coach_ejercicios', public.exportar_seccion('public.coach_ejercicios', $q$
      select (to_jsonb(e) - 'coach' - 'alumno')
             || jsonb_build_object('coach', public.exportar_nombre(e.coach), 'alumno', public.exportar_nombre(e.alumno))
      from public.coach_ejercicios e where e.coach = $1 or e.alumno = $1 order by e.creado$q$, u),
    'coach_jugadas', public.exportar_seccion('public.coach_jugadas', $q$
      select (to_jsonb(j) - 'coach' - 'alumno')
             || jsonb_build_object('coach', public.exportar_nombre(j.coach), 'alumno', public.exportar_nombre(j.alumno))
      from public.coach_jugadas j where j.coach = $1 or j.alumno = $1 order by j.creado$q$, u),
    'coach_comentarios', public.exportar_seccion('public.coach_comentarios_jugada', $q$
      select (to_jsonb(c) - 'autor')
             || jsonb_build_object('autor', public.exportar_nombre(c.autor), 'escrito_por_ti', c.autor = $1)
      from public.coach_comentarios_jugada c
      join public.coach_jugadas j on j.id = c.jugada
      where j.coach = $1 or j.alumno = $1 or c.autor = $1
      order by c.creado$q$, u));

  -- Reservas de pista (0018): solo las tuyas; del club, nombre, pista y la forma de pago elegida (nunca sus datos de cobro)
  r := r || jsonb_build_object(
    'reservas', public.exportar_seccion('public.reservas', $q$
      select jsonb_build_object('codigo', v.codigo, 'club', (select c.nombre from public.clubes c where c.id = v.club_id),
                                'pista', (select p.nombre from public.club_pistas p where p.id = v.pista_id),
                                'inicio', v.inicio, 'fin', v.fin, 'precio', v.precio, 'estado', v.estado, 'forma_pago', v.forma_pago,
                                'creada', v.creada, 'cancelada_en', v.cancelada_en, 'cancelada_por_ti', v.cancelada_por = $1,
                                'pagada_en', v.pagada_marcada_en)
      from public.reservas v where v.jugador = $1 and v.tipo = 'reserva' order by v.inicio$q$, u));

  return r;
end;
$$;

revoke all on function public.exportar_mis_datos() from public, anon;
grant execute on function public.exportar_mis_datos() to authenticated;
