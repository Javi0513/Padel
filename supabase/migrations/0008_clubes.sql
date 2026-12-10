-- Palazo · migración 0008: catálogo de clubes.
-- Ejecutar DESPUÉS de 0001-0007. Idempotente y aditiva: se puede repetir y solo añade tablas, columnas, funciones y triggers.
-- (No vuelvas a ejecutar 0004-0007 después de 0008: redefinen push_encolar y logros_* a su versión anterior; si ocurre, ejecuta 0008 otra vez.)
--
--   * clubes: nombre, dirección, municipio, lat/lon, pistas, tipo (indoor/outdoor/mixto), superficie, servicios, web y teléfono
--     (datos públicos del club), creado_por y verificado. «verificado» solo lo cambia el dueño de la app por SQL (ver supabase/README.md);
--     los demás se muestran como «Añadido por la comunidad». NO se siembra ningún club: los crea la gente con crear_club().
--   * clubes_seguidos: qué clubes sigue cada usuario (avisos de partidos y torneos nuevos).
--   * club_id (nullable, FK on delete set null) en open_matches, tournaments y matches. El texto libre de club se conserva.
--   * RLS: lectura para autenticados; la escritura solo por funciones security definer (crear_club, editar_club, club_seguir...).
--   * Cercanía sin PostGIS: bounding box con índice (lat, lon) y haversine exacta (clubes_cerca).
--   * Avisos push: preferencia «clubes» (por defecto activada), máximo 3 avisos de club por usuario y día (hora de Madrid).
--   * Logros nuevos «Trotamundos» (5 clubes distintos) y «De la casa» (20 partidos en el mismo club), validados en logros_sincronizar().

-- ============================================================================
-- 1. Utilidades
-- ============================================================================

-- Minúsculas, sin acentos y solo letras/números separados por un espacio (para comparar nombres de club).
create or replace function public.club_normalizar(p_texto text)
returns text
language sql
immutable
as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p_texto, '')), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc'),
    '[^a-z0-9]+', ' ', 'g'));
$$;

-- Distancia en km entre dos puntos (haversine).
create or replace function public.club_distancia_km(p_lat1 numeric, p_lon1 numeric, p_lat2 numeric, p_lon2 numeric)
returns numeric
language sql
immutable
as $$
  select (2 * 6371 * asin(least(1, sqrt(
    power(sin(radians(p_lat2 - p_lat1) / 2), 2)
    + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lon2 - p_lon1) / 2), 2)))))::numeric;
$$;

-- ============================================================================
-- 2. Tablas
-- ============================================================================

create table if not exists public.clubes (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(nombre) between 2 and 80),
  direccion   text not null check (char_length(direccion) between 3 and 200),
  municipio   text not null check (char_length(municipio) between 2 and 80),
  lat         numeric(9, 6) not null check (lat between -90 and 90),
  lon         numeric(9, 6) not null check (lon between -180 and 180),
  pistas      integer not null check (pistas between 1 and 60),
  tipo        text not null check (tipo in ('indoor', 'outdoor', 'mixto')),
  superficie  text check (superficie is null or char_length(superficie) between 2 and 30),
  servicios   text[] not null default '{}' check (cardinality(servicios) <= 12),
  web         text check (web is null or (char_length(web) <= 200 and web ~* '^https?://[^ ]+$')),
  telefono    text check (telefono is null or telefono ~ '^[0-9 +().-]{6,30}$'),
  creado_por  uuid references public.profiles (id) on delete set null,
  verificado  boolean not null default false,
  nombre_norm text generated always as (public.club_normalizar(nombre)) stored,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
create index if not exists clubes_ubicacion_idx on public.clubes (lat, lon);
create index if not exists clubes_nombre_norm_idx on public.clubes (nombre_norm);
create index if not exists clubes_creado_por_idx on public.clubes (creado_por, creado desc);
alter table public.clubes enable row level security;

create table if not exists public.clubes_seguidos (
  usuario uuid not null references public.profiles (id) on delete cascade,
  club_id uuid not null references public.clubes (id) on delete cascade,
  creado  timestamptz not null default now(),
  primary key (usuario, club_id)
);
create index if not exists clubes_seguidos_club_idx on public.clubes_seguidos (club_id);
alter table public.clubes_seguidos enable row level security;

-- Vínculo opcional con el catálogo (el texto libre del club se conserva siempre).
alter table public.open_matches add column if not exists club_id uuid references public.clubes (id) on delete set null;
alter table public.tournaments  add column if not exists club_id uuid references public.clubes (id) on delete set null;
alter table public.matches      add column if not exists club_id uuid references public.clubes (id) on delete set null;
create index if not exists open_matches_club_idx on public.open_matches (club_id) where club_id is not null;
create index if not exists tournaments_club_idx on public.tournaments (club_id) where club_id is not null;
create index if not exists matches_club_idx on public.matches (club_id, fecha desc) where club_id is not null;

-- ============================================================================
-- 3. Políticas y privilegios
-- ============================================================================

drop policy if exists clubes_select on public.clubes;
create policy clubes_select on public.clubes for select to authenticated using (true);
drop policy if exists clubes_seguidos_select on public.clubes_seguidos;
create policy clubes_seguidos_select on public.clubes_seguidos for select to authenticated using (usuario = auth.uid());

revoke all on public.clubes, public.clubes_seguidos from anon, authenticated;
grant select on public.clubes, public.clubes_seguidos to authenticated;
-- club_id se puede fijar al crear un partido abierto o un torneo, y cambiar por su creador (las políticas de 0001/0006 ya limitan quién).
grant insert (club_id) on public.open_matches to authenticated;
grant update (club_id) on public.open_matches to authenticated;
grant insert (club_id) on public.tournaments to authenticated;
grant update (club_id) on public.tournaments to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.clubes, public.clubes_seguidos to service_role;
  end if;
end;
$$;

-- ============================================================================
-- 4. Funciones para la app
-- ============================================================================

-- Valida y normaliza los datos de un club. Devuelve los servicios depurados (solo los conocidos, sin repetir).
create or replace function public.club_validar(
  p_nombre text, p_direccion text, p_municipio text, p_lat numeric, p_lon numeric, p_pistas integer, p_tipo text,
  p_superficie text, p_servicios text[], p_web text, p_telefono text
) returns text[]
language plpgsql
immutable
as $$
declare
  v_serv text[];
begin
  if p_nombre is null or char_length(btrim(p_nombre)) not between 2 and 80 then raise exception 'club_nombre_invalido' using errcode = '22023'; end if;
  if p_direccion is null or char_length(btrim(p_direccion)) not between 3 and 200 then raise exception 'club_direccion_invalida' using errcode = '22023'; end if;
  if p_municipio is null or char_length(btrim(p_municipio)) not between 2 and 80 then raise exception 'club_municipio_invalido' using errcode = '22023'; end if;
  if p_lat is null or p_lon is null or p_lat not between -90 and 90 or p_lon not between -180 and 180 then raise exception 'club_ubicacion_invalida' using errcode = '22023'; end if;
  if p_pistas is null or p_pistas not between 1 and 60 then raise exception 'club_pistas_invalidas' using errcode = '22023'; end if;
  if p_tipo is null or p_tipo not in ('indoor', 'outdoor', 'mixto') then raise exception 'club_tipo_invalido' using errcode = '22023'; end if;
  if p_superficie is not null and char_length(btrim(p_superficie)) not between 2 and 30 then raise exception 'club_superficie_invalida' using errcode = '22023'; end if;
  if p_web is not null and (char_length(p_web) > 200 or p_web !~* '^https?://[^ ]+$') then raise exception 'club_web_invalida' using errcode = '22023'; end if;
  if p_telefono is not null and p_telefono !~ '^[0-9 +().-]{6,30}$' then raise exception 'club_telefono_invalido' using errcode = '22023'; end if;
  select coalesce(array_agg(s order by s), '{}') into v_serv
    from (select distinct s from unnest(coalesce(p_servicios, '{}')) s
           where s in ('vestuarios', 'duchas', 'parking', 'cafeteria', 'tienda', 'alquiler_palas', 'iluminacion', 'accesible', 'wifi')) q;
  return v_serv;
end;
$$;

-- Propone un club nuevo. Máximo 5 por usuario y día; no se admite otro club con el mismo nombre a menos de 300 m.
create or replace function public.crear_club(
  p_nombre text, p_direccion text, p_municipio text, p_lat numeric, p_lon numeric, p_pistas integer, p_tipo text,
  p_superficie text default null, p_servicios text[] default '{}', p_web text default null, p_telefono text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_serv text[];
  v_id uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  v_serv := public.club_validar(p_nombre, p_direccion, p_municipio, p_lat, p_lon, p_pistas, p_tipo, p_superficie, p_servicios, p_web, p_telefono);
  if (select count(*) from public.clubes where creado_por = v_yo and creado > now() - interval '24 hours') >= 5 then
    raise exception 'club_limite' using errcode = 'CL429';
  end if;
  if exists (select 1 from public.clubes c
              where c.nombre_norm = public.club_normalizar(p_nombre)
                and c.lat between p_lat - 0.01 and p_lat + 0.01 and c.lon between p_lon - 0.02 and p_lon + 0.02
                and public.club_distancia_km(c.lat, c.lon, p_lat, p_lon) < 0.3) then
    raise exception 'club_duplicado' using errcode = '23505';
  end if;
  insert into public.clubes (nombre, direccion, municipio, lat, lon, pistas, tipo, superficie, servicios, web, telefono, creado_por)
  values (btrim(p_nombre), btrim(p_direccion), btrim(p_municipio), p_lat, p_lon, p_pistas, p_tipo, nullif(btrim(p_superficie), ''), v_serv,
          nullif(btrim(p_web), ''), nullif(btrim(p_telefono), ''), v_yo)
  returning id into v_id;
  insert into public.clubes_seguidos (usuario, club_id) values (v_yo, v_id) on conflict do nothing;
  return v_id;
end;
$$;

-- Edita un club: solo quien lo creó y mientras no esté verificado.
create or replace function public.editar_club(
  p_id uuid, p_nombre text, p_direccion text, p_municipio text, p_lat numeric, p_lon numeric, p_pistas integer, p_tipo text,
  p_superficie text default null, p_servicios text[] default '{}', p_web text default null, p_telefono text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  c public.clubes;
  v_serv text[];
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into c from public.clubes where id = p_id for update;
  if not found then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
  if c.creado_por is distinct from v_yo or c.verificado then raise exception 'club_no_editable' using errcode = '42501'; end if;
  v_serv := public.club_validar(p_nombre, p_direccion, p_municipio, p_lat, p_lon, p_pistas, p_tipo, p_superficie, p_servicios, p_web, p_telefono);
  if exists (select 1 from public.clubes x
              where x.id <> p_id and x.nombre_norm = public.club_normalizar(p_nombre)
                and x.lat between p_lat - 0.01 and p_lat + 0.01 and x.lon between p_lon - 0.02 and p_lon + 0.02
                and public.club_distancia_km(x.lat, x.lon, p_lat, p_lon) < 0.3) then
    raise exception 'club_duplicado' using errcode = '23505';
  end if;
  update public.clubes
     set nombre = btrim(p_nombre), direccion = btrim(p_direccion), municipio = btrim(p_municipio), lat = p_lat, lon = p_lon, pistas = p_pistas,
         tipo = p_tipo, superficie = nullif(btrim(p_superficie), ''), servicios = v_serv, web = nullif(btrim(p_web), ''),
         telefono = nullif(btrim(p_telefono), ''), actualizado = now()
   where id = p_id;
end;
$$;

-- Seguir / dejar de seguir (máximo 50 clubes seguidos).
create or replace function public.club_seguir(p_club uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.clubes where id = p_club) then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
  if (select count(*) from public.clubes_seguidos where usuario = v_yo) >= 50
     and not exists (select 1 from public.clubes_seguidos where usuario = v_yo and club_id = p_club) then
    raise exception 'club_seguidos_limite' using errcode = '54000';
  end if;
  insert into public.clubes_seguidos (usuario, club_id) values (v_yo, p_club) on conflict do nothing;
end;
$$;

create or replace function public.club_dejar(p_club uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.clubes_seguidos where usuario = auth.uid() and club_id = p_club;
end;
$$;

-- Clubes en un radio (km, máx. 300), del más cercano al más lejano. `abiertos` cuenta los partidos abiertos futuros y PÚBLICOS
-- (nunca los «solo peña»).
create or replace function public.clubes_cerca(p_lat numeric, p_lon numeric, p_km numeric default 25)
returns table (id uuid, nombre text, direccion text, municipio text, lat numeric, lon numeric, pistas integer, tipo text, superficie text,
               servicios text[], web text, telefono text, creado_por uuid, verificado boolean, distancia_km numeric, abiertos integer, seguidores integer)
language sql
stable
security definer
set search_path = public
as $$
  with p as (select least(greatest(coalesce(p_km, 25), 0.1), 300) as km),
  caja as (
    select c.*, public.club_distancia_km(p_lat, p_lon, c.lat, c.lon) as d
      from public.clubes c, p
     where auth.uid() is not null
       and c.lat between p_lat - p.km / 111.32 and p_lat + p.km / 111.32
       and c.lon between p_lon - p.km / (111.32 * greatest(cos(radians(p_lat)), 0.01)) and p_lon + p.km / (111.32 * greatest(cos(radians(p_lat)), 0.01))
  )
  select c.id, c.nombre, c.direccion, c.municipio, c.lat, c.lon, c.pistas, c.tipo, c.superficie, c.servicios, c.web, c.telefono, c.creado_por,
         c.verificado, round(c.d, 2),
         (select count(*)::int from public.open_matches o where o.club_id = c.id and o.pena_id is null and o.eliminado_en is null and o.fecha > now()),
         (select count(*)::int from public.clubes_seguidos s where s.club_id = c.id)
    from caja c, p
   where c.d <= p.km
   order by c.d
   limit 300;
$$;

-- Ranking del club: partidos CONFIRMADOS jugados allí en los últimos 90 días (más partidos primero). Solo datos de partidos
-- ya públicos entre autenticados; no mira partidos abiertos, por lo que nunca expone partidos privados ni «solo peña».
create or replace function public.club_ranking(p_club uuid)
returns table (jugador uuid, partidos integer, victorias integer, nivel numeric)
language sql
stable
security definer
set search_path = public
as $$
  with j as (
    select u.jugador, (m.ganador = u.lado) as gana
      from public.matches m
      cross join lateral (values (m.a1, 'A'), (m.a2, 'A'), (m.b1, 'B'), (m.b2, 'B')) as u(jugador, lado)
     where auth.uid() is not null and m.club_id = p_club and m.estado = 'confirmado' and m.eliminado_en is null
       and m.fecha > now() - interval '90 days' and u.jugador is not null
  )
  select j.jugador, count(*)::int, count(*) filter (where j.gana)::int, p.nivel
    from j join public.profiles p on p.id = j.jugador
   group by j.jugador, p.nivel
   order by 2 desc, 3 desc, p.nivel desc
   limit 20;
$$;

-- Resumen del club: partidos confirmados este mes (mes natural, hora de Madrid) y jugadores distintos en 90 días.
create or replace function public.club_resumen(p_club uuid)
returns table (partidos_mes integer, jugadores_90 integer)
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*)::int from public.matches m where auth.uid() is not null and m.club_id = p_club and m.estado = 'confirmado' and m.eliminado_en is null
            and m.fecha >= date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid'),
         (select count(distinct u.j)::int from public.matches m cross join lateral unnest(array[m.a1, m.a2, m.b1, m.b2]) as u(j)
           where auth.uid() is not null and m.club_id = p_club and m.estado = 'confirmado' and m.eliminado_en is null
             and m.fecha > now() - interval '90 days' and u.j is not null);
$$;

-- Vincula a mano partidos abiertos, torneos y partidos jugados ANTIGUOS (sin club_id) cuyo texto de club coincide (sin mayúsculas
-- ni acentos) con UN ÚNICO club del catálogo. Solo para el dueño de la app (SQL Editor): no se concede a la app.
--   select * from public.clubes_vincular_antiguos();            -- todos los clubes
--   select * from public.clubes_vincular_antiguos('<id del club>');  -- solo uno
create or replace function public.clubes_vincular_antiguos(p_club uuid default null)
returns table (abiertos integer, torneos integer, partidos integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  a integer; t integer; m integer;
begin
  with unico as (
    select min(id::text)::uuid as id, nombre_norm from public.clubes where p_club is null or id = p_club group by nombre_norm having count(*) = 1
  )
  update public.open_matches o set club_id = u.id from unico u where o.club_id is null and public.club_normalizar(o.club) = u.nombre_norm;
  get diagnostics a = row_count;
  with unico as (
    select min(id::text)::uuid as id, nombre_norm from public.clubes where p_club is null or id = p_club group by nombre_norm having count(*) = 1
  )
  update public.tournaments o set club_id = u.id from unico u where o.club_id is null and public.club_normalizar(o.club) = u.nombre_norm;
  get diagnostics t = row_count;
  with unico as (
    select min(id::text)::uuid as id, nombre_norm from public.clubes where p_club is null or id = p_club group by nombre_norm having count(*) = 1
  )
  update public.matches o set club_id = u.id from unico u where o.club_id is null and public.club_normalizar(o.club) = u.nombre_norm;
  get diagnostics m = row_count;
  return query select a, t, m;
end;
$$;

-- Un partido jugado que llega con el nombre de un club del catálogo (único) se vincula solo: así cuentan para el ranking y los logros.
create or replace function public.matches_vincular_club()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if new.club_id is null and new.club is not null then
    select min(id::text)::uuid into v_id from public.clubes where nombre_norm = public.club_normalizar(new.club) having count(*) = 1;
    new.club_id := v_id;
  end if;
  return new;
end;
$$;
drop trigger if exists matches_vincular_club_antes on public.matches;
create trigger matches_vincular_club_antes before insert on public.matches
  for each row execute function public.matches_vincular_club();

-- ============================================================================
-- 5. Avisos push de clubes (preferencia «clubes», máx. 3 al día por usuario)
-- ============================================================================

alter table public.push_preferencias add column if not exists clubes boolean not null default true;

-- push_encolar con el tipo 'clubes' (conserva los de 0004-0007) y el freno de 3 avisos de club por usuario y día (hora de Madrid).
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
                     when 'clubes' then clubes else true end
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

-- Partido abierto PÚBLICO nuevo en un club que sigues y compatible con tu nivel (nunca «solo peña»).
create or replace function public.push_avisos_club_partido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club text;
  v_u uuid;
begin
  if new.club_id is null or new.pena_id is not null or new.eliminado_en is not null or new.fecha < now() then return new; end if;
  select nombre into v_club from public.clubes where id = new.club_id;
  if v_club is null then return new; end if;
  for v_u in
    select s.usuario from public.clubes_seguidos s join public.profiles p on p.id = s.usuario
     where s.club_id = new.club_id and s.usuario <> new.creador and p.nivel between new.nivel_min and new.nivel_max
       and not public.hay_bloqueo(s.usuario, new.creador)
     limit 500
  loop
    perform public.push_encolar(v_u, 'clubes', 'Nuevo partido en ' || v_club,
      to_char(new.fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · nivel ' || new.nivel_min || '-' || new.nivel_max || '. Hay sitio para ti.',
      '#/clubes/' || new.club_id, 'club-p-' || new.id);
  end loop;
  return new;
end;
$$;
revoke all on function public.push_avisos_club_partido() from public, anon, authenticated;
drop trigger if exists open_matches_push_club on public.open_matches;
create trigger open_matches_push_club after insert on public.open_matches
  for each row when (new.club_id is not null) execute function public.push_avisos_club_partido();

-- Torneo nuevo en un club que sigues.
create or replace function public.push_avisos_club_torneo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_club text;
  v_u uuid;
begin
  if new.club_id is null or new.eliminado_en is not null then return new; end if;
  select nombre into v_club from public.clubes where id = new.club_id;
  if v_club is null then return new; end if;
  for v_u in
    select s.usuario from public.clubes_seguidos s
     where s.club_id = new.club_id and s.usuario <> new.creador and not public.hay_bloqueo(s.usuario, new.creador)
     limit 500
  loop
    perform public.push_encolar(v_u, 'clubes', 'Nuevo torneo en ' || v_club, new.nombre || ' · ' || to_char(new.fecha at time zone 'Europe/Madrid', 'DD/MM') || '. Ya puedes inscribirte.',
      '#/torneos/' || new.id, 'club-t-' || new.id);
  end loop;
  return new;
end;
$$;
revoke all on function public.push_avisos_club_torneo() from public, anon, authenticated;
drop trigger if exists tournaments_push_club on public.tournaments;
create trigger tournaments_push_club after insert on public.tournaments
  for each row when (new.club_id is not null) execute function public.push_avisos_club_torneo();

-- ============================================================================
-- 6. Logros nuevos: Trotamundos y De la casa (catálogo, valor y sincronización)
-- ============================================================================


-- Catálogo con las dos medallas nuevas (resto igual que en 0007).
create or replace function public.logros_catalogo()
returns table (logro text, nivel text, meta numeric, nombre text)
language sql
immutable
as $$
  select * from (values
    ('primer_partido', 'unico', 1::numeric, 'Primer partido'),
    ('partidos', 'bronce', 10, 'Currante de pista'), ('partidos', 'plata', 50, 'Currante de pista'), ('partidos', 'oro', 100, 'Currante de pista'),
    ('racha', 'bronce', 3, 'Imparable'), ('racha', 'plata', 5, 'Imparable'), ('racha', 'oro', 10, 'Imparable'),
    ('remontada', 'bronce', 1, 'Remontada'), ('remontada', 'plata', 5, 'Remontada'), ('remontada', 'oro', 20, 'Remontada'),
    ('rosco', 'bronce', 1, 'Rosco'), ('rosco', 'plata', 5, 'Rosco'), ('rosco', 'oro', 20, 'Rosco'),
    ('tres_sets', 'bronce', 1, 'Maratón'), ('tres_sets', 'plata', 5, 'Maratón'), ('tres_sets', 'oro', 20, 'Maratón'),
    ('mvp', 'bronce', 1, 'MVP'), ('mvp', 'plata', 5, 'MVP'), ('mvp', 'oro', 15, 'MVP'),
    ('madrugador', 'bronce', 1, 'Madrugador'), ('madrugador', 'plata', 5, 'Madrugador'), ('madrugador', 'oro', 15, 'Madrugador'),
    ('noctambulo', 'bronce', 1, 'Noctámbulo'), ('noctambulo', 'plata', 5, 'Noctámbulo'), ('noctambulo', 'oro', 15, 'Noctámbulo'),
    ('fiel', 'bronce', 4, 'Fiel a la pista'), ('fiel', 'plata', 8, 'Fiel a la pista'), ('fiel', 'oro', 12, 'Fiel a la pista'),
    ('primer_torneo', 'bronce', 1, 'A competir'), ('primer_torneo', 'plata', 5, 'A competir'), ('primer_torneo', 'oro', 15, 'A competir'),
    ('organizador', 'bronce', 1, 'Organizador'), ('organizador', 'plata', 3, 'Organizador'), ('organizador', 'oro', 10, 'Organizador'),
    ('sube_nivel', 'bronce', 0.5, 'En ascenso'), ('sube_nivel', 'plata', 1, 'En ascenso'), ('sube_nivel', 'oro', 2, 'En ascenso'),
    ('nivel', 'bronce', 4, 'Nivel alcanzado'), ('nivel', 'plata', 5, 'Nivel alcanzado'), ('nivel', 'oro', 6, 'Nivel alcanzado'),
    ('companeros', 'bronce', 5, 'Siempre acompañado'), ('companeros', 'plata', 10, 'Siempre acompañado'), ('companeros', 'oro', 20, 'Siempre acompañado'),
    ('rivales', 'bronce', 10, 'Mundo pádel'), ('rivales', 'plata', 20, 'Mundo pádel'), ('rivales', 'oro', 40, 'Mundo pádel'),
    ('amigos', 'bronce', 1, 'Gente de pista'), ('amigos', 'plata', 5, 'Gente de pista'), ('amigos', 'oro', 15, 'Gente de pista'),
    ('crear_pena', 'unico', 1, 'Fundador'),
    ('pena_grande', 'unico', 1, 'Peña con peso'),
    ('retos_ganados', 'bronce', 1, 'Retador'), ('retos_ganados', 'plata', 5, 'Retador'), ('retos_ganados', 'oro', 15, 'Retador'),
    ('revancha', 'bronce', 1, 'Revancha'), ('revancha', 'plata', 3, 'Revancha'), ('revancha', 'oro', 10, 'Revancha'),
    ('trotamundos', 'unico', 5, 'Trotamundos'),
    ('de_la_casa', 'unico', 20, 'De la casa')
  ) as t(logro, nivel, meta, nombre);
$$;
revoke all on function public.logros_catalogo() from public, anon;
grant execute on function public.logros_catalogo() to authenticated;

-- Valor de cada logro (resto igual que en 0007): trotamundos = clubes distintos con partidos confirmados; de_la_casa = más partidos en un mismo club.
create or replace function public.logro_valor(p_usuario uuid, p_logro text)
returns numeric
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v numeric;
begin
  case p_logro
    when 'primer_partido' then select least(1, count(*)) into v from public.logros_partidos(p_usuario);
    when 'partidos' then select count(*) into v from public.logros_partidos(p_usuario);
    when 'racha' then
      select coalesce(max(n), 0) into v from (
        select count(*) n from (
          select gana, sum(case when gana then 0 else 1 end) over (order by fecha, rn) grp
            from (select *, row_number() over (order by fecha) rn from public.logros_partidos(p_usuario)) q
        ) w where gana group by grp
      ) z;
    when 'remontada' then
      select count(*) into v from public.logros_partidos(p_usuario)
       where gana and jsonb_array_length(sets_mios) >= 3 and (sets_mios -> 0 ->> 0)::int < (sets_mios -> 0 ->> 1)::int;
    when 'rosco' then
      select count(*) into v from public.logros_partidos(p_usuario) p
       where exists (select 1 from jsonb_array_elements(p.sets_mios) s where (s ->> 0)::int = 6 and (s ->> 1)::int = 0);
    when 'tres_sets' then select count(*) into v from public.logros_partidos(p_usuario) where gana and jsonb_array_length(sets_mios) >= 3;
    when 'mvp' then select count(*) into v from public.logros_partidos(p_usuario) where es_mvp;
    when 'madrugador' then select count(*) into v from public.logros_partidos(p_usuario) where extract(hour from fecha at time zone 'Europe/Madrid') < 9;
    when 'noctambulo' then select count(*) into v from public.logros_partidos(p_usuario) where extract(hour from fecha at time zone 'Europe/Madrid') >= 22;
    when 'fiel' then
      select coalesce(max(n), 0) into v from (
        select count(*) n from (
          select w, w - (row_number() over (order by w))::int as grp
            from (select distinct ((date_trunc('week', fecha at time zone 'Europe/Madrid')::date - date '1970-01-05') / 7) as w from public.logros_partidos(p_usuario)) s
        ) g group by grp
      ) z;
    when 'primer_torneo' then
      select count(distinct t.id) into v from public.tournaments t join public.tournament_entries e on e.torneo_id = t.id
       where t.estado = 'finalizado' and t.eliminado_en is null and (e.jugador_id = p_usuario or e.companero_id = p_usuario);
    when 'organizador' then select count(*) into v from public.tournaments where creador = p_usuario and eliminado_en is null;
    when 'sube_nivel' then select greatest(0, round(coalesce(sum(cambio), 0), 2)) into v from public.logros_partidos(p_usuario);
    when 'nivel' then select coalesce(nivel, 0) into v from public.profiles where id = p_usuario;
    when 'companeros' then select count(distinct companero) into v from public.logros_partidos(p_usuario);
    when 'rivales' then
      select count(distinct r) into v from (select rival1 r from public.logros_partidos(p_usuario) union all select rival2 from public.logros_partidos(p_usuario)) q;
    when 'amigos' then select count(*) into v from public.amistades where p_usuario in (usuario_a, usuario_b);
    when 'crear_pena' then select least(1, count(*)) into v from public.penas where creador = p_usuario;
    when 'pena_grande' then
      select coalesce(max(n), 0)::numeric / 8 into v from (
        select count(*) n from public.pena_miembros pm where pm.pena_id in (select pena_id from public.pena_miembros where usuario = p_usuario) group by pm.pena_id
      ) q;
    when 'retos_ganados' then
      select count(*) into v from public.retos r join public.reto_plazas pl on pl.reto_id = r.id and pl.usuario = p_usuario and pl.estado = 'aceptado'
       where r.estado = 'jugado' and public.reto_lado_ganador(r.id) = pl.lado;
    when 'revancha' then
      select count(*) into v from public.retos r join public.reto_plazas pl on pl.reto_id = r.id and pl.usuario = p_usuario and pl.estado = 'aceptado'
       where r.estado = 'jugado' and r.revancha_de is not null and public.reto_lado_ganador(r.id) = pl.lado;
    when 'trotamundos' then
      select count(distinct m.club_id) into v from public.matches m
       where m.club_id is not null and m.eliminado_en is null and m.estado = 'confirmado' and m.ganador is not null and p_usuario in (m.a1, m.a2, m.b1, m.b2);
    when 'de_la_casa' then
      select coalesce(max(n), 0) into v from (
        select count(*) n from public.matches m
         where m.club_id is not null and m.eliminado_en is null and m.estado = 'confirmado' and m.ganador is not null and p_usuario in (m.a1, m.a2, m.b1, m.b2)
         group by m.club_id) q;
    else v := 0;
  end case;
  return coalesce(v, 0);
end;
$$;
revoke all on function public.logro_valor(uuid, text) from public, anon, authenticated;

-- Misma función que en 0007 (recorre el catálogo, por lo que ya incluye las medallas nuevas); se redefine aquí para dejarla explícita.
create or replace function public.logros_sincronizar()
returns table (logro text, nivel text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_yo uuid := auth.uid();
  c record;
  x record;
  v_valor numeric;
  v_nuevos integer := 0;
  v_ultimo text;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  for c in select distinct k.logro from public.logros_catalogo() k loop
    v_valor := public.logro_valor(v_yo, c.logro);
    for x in
      insert into public.logros_usuario (usuario, logro, nivel)
      select v_yo, k.logro, k.nivel from public.logros_catalogo() k where k.logro = c.logro and k.meta <= v_valor
      on conflict (usuario, logro, nivel) do nothing
      returning logros_usuario.logro as l, logros_usuario.nivel as n
    loop
      v_nuevos := v_nuevos + 1;
      v_ultimo := (select k.nombre from public.logros_catalogo() k where k.logro = x.l limit 1);
      logro := x.l; nivel := x.n;
      return next;
    end loop;
  end loop;
  if v_nuevos > 0 then
    perform public.push_encolar(v_yo, 'logros', case when v_nuevos = 1 then 'Logro desbloqueado' else 'Logros desbloqueados' end,
      case when v_nuevos = 1 then 'Has conseguido «' || v_ultimo || '».' else 'Has conseguido ' || v_nuevos || ' medallas nuevas.' end, '#/logros', 'logros-' || v_yo);
    perform public.push_disparar();
  end if;
end;
$$;
revoke all on function public.logros_sincronizar() from public, anon;
grant execute on function public.logros_sincronizar() to authenticated;

-- ============================================================================
-- 7. Privilegios de las funciones
-- ============================================================================

revoke all on function public.club_validar(text, text, text, numeric, numeric, integer, text, text, text[], text, text) from public, anon, authenticated;
revoke all on function public.crear_club(text, text, text, numeric, numeric, integer, text, text, text[], text, text) from public, anon;
revoke all on function public.editar_club(uuid, text, text, text, numeric, numeric, integer, text, text, text[], text, text) from public, anon;
revoke all on function public.club_seguir(uuid) from public, anon;
revoke all on function public.club_dejar(uuid) from public, anon;
revoke all on function public.clubes_cerca(numeric, numeric, numeric) from public, anon;
revoke all on function public.club_ranking(uuid) from public, anon;
revoke all on function public.club_resumen(uuid) from public, anon;
revoke all on function public.clubes_vincular_antiguos(uuid) from public, anon, authenticated;
revoke all on function public.matches_vincular_club() from public, anon, authenticated;
grant execute on function public.crear_club(text, text, text, numeric, numeric, integer, text, text, text[], text, text) to authenticated;
grant execute on function public.editar_club(uuid, text, text, text, numeric, numeric, integer, text, text, text[], text, text) to authenticated;
grant execute on function public.club_seguir(uuid) to authenticated;
grant execute on function public.club_dejar(uuid) to authenticated;
grant execute on function public.clubes_cerca(numeric, numeric, numeric) to authenticated;
grant execute on function public.club_ranking(uuid) to authenticated;
grant execute on function public.club_resumen(uuid) to authenticated;

-- ============================================================================
-- 8. Realtime
-- ============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'clubes') then
    alter publication supabase_realtime add table public.clubes;
  end if;
end;
$$;
