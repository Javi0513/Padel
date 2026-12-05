-- Palazo · esquema inicial (fase 1) · PostgreSQL 15 / Supabase
-- Idempotente: se puede ejecutar más de una vez en el SQL Editor.
--
-- Resumen:
--   profiles, open_matches, open_match_players, matches,
--   tournaments, tournament_entries, tournament_rounds
--   + RLS en todas las tablas, funciones security definer y realtime.
-- Los vídeos NO se guardan en la nube (se quedan en el dispositivo).

-- ============================================================================
-- 1. Tablas
-- ============================================================================

-- Perfil público de cada usuario (el email vive solo en auth.users y nunca se expone).
create table if not exists public.profiles (
  id                    uuid primary key references auth.users (id) on delete cascade,
  nombre                text not null check (char_length(nombre) between 1 and 60),
  apellidos             text not null default '' check (char_length(apellidos) <= 80),
  ciudad                text not null default '' check (char_length(ciudad) <= 80),
  -- Ubicación aproximada: se redondea a 2 decimales (~1 km) por privacidad (trigger redondear_ubicacion).
  lat                   numeric(7, 2) not null default 40.42,
  lon                   numeric(7, 2) not null default -3.70,
  nivel                 numeric(4, 2) not null default 3 check (nivel between 1 and 7),
  fiabilidad            integer not null default 0 check (fiabilidad between 0 and 100),
  partidos_competitivos integer not null default 0 check (partidos_competitivos >= 0),
  posicion              text not null default 'indiferente' check (posicion in ('drive', 'revés', 'indiferente')),
  mano                  text not null default 'diestro' check (mano in ('diestro', 'zurdo')),
  -- { "franjas": ["0-man", "2-tar"], "nota": "texto libre" }
  disponibilidad        jsonb not null default '{"franjas": [], "nota": ""}'::jsonb
                          check (octet_length(disponibilidad::text) <= 4000),
  avatar_color          text not null default '#3B7500' check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  -- [{ "fecha": "...", "nivel": 3.2 }] · solo lo escriben las funciones del servidor
  historial_nivel       jsonb not null default '[]'::jsonb,
  creado                timestamptz not null default now()
);
create index if not exists profiles_ciudad_idx on public.profiles (ciudad);
create index if not exists profiles_ubicacion_idx on public.profiles (lat, lon);

-- Partidos abiertos (alguien busca jugadores).
create table if not exists public.open_matches (
  id            uuid primary key default gen_random_uuid(),
  creador       uuid not null references public.profiles (id) on delete cascade,
  fecha         timestamptz not null,
  club          text not null check (char_length(club) between 1 and 120),
  lat           numeric(9, 5) not null,
  lon           numeric(9, 5) not null,
  nivel_min     numeric(4, 2) not null check (nivel_min between 1 and 7),
  nivel_max     numeric(4, 2) not null check (nivel_max between 1 and 7),
  tipo          text not null default 'competitivo' check (tipo in ('amistoso', 'competitivo')),
  precio        numeric(7, 2) check (precio is null or precio >= 0),
  duracion_min  integer check (duracion_min is null or duracion_min between 15 and 480),
  -- Papelera de 24 h: el creador sigue viéndolo y puede restaurarlo.
  eliminado_en  timestamptz,
  creado        timestamptz not null default now(),
  check (nivel_min <= nivel_max)
);
create index if not exists open_matches_fecha_idx on public.open_matches (fecha) where eliminado_en is null;
create index if not exists open_matches_creador_idx on public.open_matches (creador);

-- Jugadores y solicitudes de plaza de un partido abierto.
create table if not exists public.open_match_players (
  partido_id  uuid not null references public.open_matches (id) on delete cascade,
  jugador_id  uuid not null references public.profiles (id) on delete cascade,
  estado      text not null default 'jugador' check (estado in ('jugador', 'solicitud')),
  creado      timestamptz not null default now(),
  primary key (partido_id, jugador_id)
);
create index if not exists open_match_players_jugador_idx on public.open_match_players (jugador_id);

-- Partidos finalizados (historial). Los cambios de nivel los aplica registrar_partido().
create table if not exists public.matches (
  id             uuid primary key default gen_random_uuid(),
  fecha          timestamptz not null,
  -- Si un jugador borra su cuenta el partido se conserva con ese hueco a null («Jugador eliminado»).
  a1             uuid references public.profiles (id) on delete set null,
  a2             uuid references public.profiles (id) on delete set null,
  b1             uuid references public.profiles (id) on delete set null,
  b2             uuid references public.profiles (id) on delete set null,
  -- [[6,4],[3,6],[7,5]]
  sets           jsonb not null default '[]'::jsonb check (jsonb_typeof(sets) = 'array'),
  ganador        text check (ganador in ('A', 'B')),
  tipo           text not null default 'competitivo' check (tipo in ('amistoso', 'competitivo')),
  club           text check (club is null or char_length(club) <= 120),
  pista          text check (pista is null or char_length(pista) <= 60),
  competicion_id text check (competicion_id is null or char_length(competicion_id) <= 80),
  duracion_min   integer check (duracion_min is null or duracion_min between 1 and 600),
  -- { "id jugador": 0.12, ... } (vacío en amistosos)
  cambio_nivel   jsonb not null default '{}'::jsonb,
  -- Registro punto a punto opcional: { puntoOro, puntos: ["A","B"…], detalles: [...] }
  golpes         jsonb check (golpes is null or octet_length(golpes::text) <= 200000),
  -- Votos de MVP { "votante": "votado" } y MVP resultante
  votos_mvp      jsonb not null default '{}'::jsonb,
  mvp            uuid references public.profiles (id) on delete set null,
  registrado_por uuid references public.profiles (id) on delete set null,
  eliminado_en   timestamptz,
  creado         timestamptz not null default now(),
  -- Los nulos (cuentas borradas) no violan el check: a1 <> a2 con null da null, que CHECK acepta.
  check (a1 <> a2 and a1 <> b1 and a1 <> b2 and a2 <> b1 and a2 <> b2 and b1 <> b2)
);

-- Si la tabla ya existía con la versión anterior (FK en cascada y NOT NULL), se adapta.
do $$
declare c text;
begin
  foreach c in array array['a1', 'a2', 'b1', 'b2', 'registrado_por'] loop
    execute format('alter table public.matches alter column %I drop not null', c);
    execute format('alter table public.matches drop constraint if exists %I', 'matches_' || c || '_fkey');
    execute format('alter table public.matches add constraint %I foreign key (%I) references public.profiles (id) on delete set null', 'matches_' || c || '_fkey', c);
  end loop;
end;
$$;
create index if not exists matches_fecha_idx on public.matches (fecha desc);
create index if not exists matches_a1_idx on public.matches (a1);
create index if not exists matches_a2_idx on public.matches (a2);
create index if not exists matches_b1_idx on public.matches (b1);
create index if not exists matches_b2_idx on public.matches (b2);

-- Torneos.
create table if not exists public.tournaments (
  id            uuid primary key default gen_random_uuid(),
  creador       uuid not null references public.profiles (id) on delete cascade,
  nombre        text not null check (char_length(nombre) between 1 and 80),
  formato       text not null check (formato in ('eliminatoria', 'liguilla', 'americano', 'mexicano', 'rey')),
  fecha         timestamptz not null,
  club          text not null default '' check (char_length(club) <= 120),
  nivel_min     numeric(4, 2) not null default 1 check (nivel_min between 1 and 7),
  nivel_max     numeric(4, 2) not null default 7 check (nivel_max between 1 and 7),
  estado        text not null default 'inscripcion' check (estado in ('inscripcion', 'en_curso', 'finalizado')),
  -- { "configSocial": { pistas, puntos, rondas, primeraPorNivel }, "semillaSocial": 123, "participantesSociales": [...] }
  config        jsonb not null default '{}'::jsonb check (octet_length(config::text) <= 20000),
  -- Estado del cuadro una vez empieza: { parejas: [...], sueltos: [...], partidos: [...] }
  cuadro        jsonb not null default '{}'::jsonb check (octet_length(cuadro::text) <= 200000),
  eliminado_en  timestamptz,
  creado        timestamptz not null default now(),
  check (nivel_min <= nivel_max)
);
create index if not exists tournaments_creador_idx on public.tournaments (creador);
create index if not exists tournaments_fecha_idx on public.tournaments (fecha desc) where eliminado_en is null;

-- Inscripciones: companero_id nulo = jugador suelto; con valor = pareja inscrita por jugador_id.
create table if not exists public.tournament_entries (
  torneo_id    uuid not null references public.tournaments (id) on delete cascade,
  jugador_id   uuid not null references public.profiles (id) on delete cascade,
  companero_id uuid references public.profiles (id) on delete cascade,
  creado       timestamptz not null default now(),
  primary key (torneo_id, jugador_id),
  check (companero_id is null or companero_id <> jugador_id)
);
create index if not exists tournament_entries_jugador_idx on public.tournament_entries (jugador_id);

-- Rondas de los formatos sociales (americano, mexicano, rey de la pista).
create table if not exists public.tournament_rounds (
  torneo_id    uuid not null references public.tournaments (id) on delete cascade,
  numero       integer not null check (numero >= 1),
  -- { "partidos": [{ pista, a, b, pa, pb }], "descansan": [...] }
  datos        jsonb not null check (octet_length(datos::text) <= 50000),
  actualizado  timestamptz not null default now(),
  primary key (torneo_id, numero)
);

-- ============================================================================
-- 2. Triggers y funciones auxiliares
-- ============================================================================

-- Redondea la ubicación del perfil a ~1 km.
create or replace function public.redondear_ubicacion()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.lat := round(new.lat, 2);
  new.lon := round(new.lon, 2);
  return new;
end;
$$;

drop trigger if exists profiles_redondear_ubicacion on public.profiles;
create trigger profiles_redondear_ubicacion
  before insert or update of lat, lon on public.profiles
  for each row execute function public.redondear_ubicacion();

-- Crea el perfil al registrarse, con los metadatos del registro (options.data de signUp).
create or replace function public.crear_perfil_nuevo_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_nombre text := left(coalesce(nullif(btrim(m ->> 'nombre'), ''), split_part(new.email, '@', 1), 'Jugador'), 60);
  v_nivel numeric := 3;
  v_lat numeric := 40.42;
  v_lon numeric := -3.70;
  v_pos text := coalesce(m ->> 'posicion', 'indiferente');
  v_mano text := coalesce(m ->> 'mano', 'diestro');
  v_color text := coalesce(m ->> 'avatar_color', '#3B7500');
begin
  begin v_nivel := least(7, greatest(1, (m ->> 'nivel')::numeric)); exception when others then v_nivel := 3; end;
  begin v_lat := least(90, greatest(-90, (m ->> 'lat')::numeric)); exception when others then v_lat := 40.42; end;
  begin v_lon := least(180, greatest(-180, (m ->> 'lon')::numeric)); exception when others then v_lon := -3.70; end;
  if v_pos not in ('drive', 'revés', 'indiferente') then v_pos := 'indiferente'; end if;
  if v_mano not in ('diestro', 'zurdo') then v_mano := 'diestro'; end if;
  if v_color !~ '^#[0-9A-Fa-f]{6}$' then v_color := '#3B7500'; end if;

  insert into public.profiles (id, nombre, apellidos, ciudad, lat, lon, nivel, posicion, mano, avatar_color, historial_nivel)
  values (
    new.id,
    v_nombre,
    left(coalesce(btrim(m ->> 'apellidos'), ''), 80),
    left(coalesce(btrim(m ->> 'ciudad'), ''), 80),
    v_lat, v_lon, round(v_nivel, 2), v_pos, v_mano, v_color,
    jsonb_build_array(jsonb_build_object('fecha', now(), 'nivel', round(v_nivel, 2)))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.crear_perfil_nuevo_usuario();

-- El creador de un partido abierto entra automáticamente como jugador.
create or replace function public.abierto_anadir_creador()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.open_match_players (partido_id, jugador_id, estado)
  values (new.id, new.creador, 'jugador')
  on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists open_matches_creador_jugador on public.open_matches;
create trigger open_matches_creador_jugador
  after insert on public.open_matches
  for each row execute function public.abierto_anadir_creador();

-- Fiabilidad 0-100 a partir de partidos competitivos y rivales distintos (misma fórmula que la app).
create or replace function public.fiabilidad_desde(p_partidos integer, p_rivales integer)
returns integer
language sql
immutable
as $$
  select case
    when p_partidos <= 0 then 0
    else least(100, round(100 * (1 - exp(-p_partidos / 10.0)) * (0.85 + 0.15 * least(1.0, p_rivales / 12.0))))::integer
  end;
$$;

-- Factor K según fiabilidad (misma fórmula que la app).
create or replace function public.factor_k(p_fiabilidad integer)
returns numeric
language sql
immutable
as $$
  select 0.05 + 0.35 * power(1 - least(100, greatest(0, p_fiabilidad)) / 100.0, 1.5);
$$;

-- ============================================================================
-- 3. Funciones de negocio (security definer)
-- ============================================================================

-- Registra un partido finalizado y aplica los cambios de nivel de forma atómica.
-- Solo puede llamarla un participante; es idempotente por id (reintentos seguros).
create or replace function public.registrar_partido(
  p_id uuid,
  p_fecha timestamptz,
  p_a1 uuid, p_a2 uuid, p_b1 uuid, p_b2 uuid,
  p_sets jsonb,
  p_ganador text,
  p_tipo text default 'competitivo',
  p_club text default null,
  p_pista text default null,
  p_golpes jsonb default null,
  p_duracion_min integer default null,
  p_competicion_id text default null
)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_ids uuid[] := array[p_a1, p_a2, p_b1, p_b2];
  v_existente public.matches;
  v_tipo text := coalesce(p_tipo, 'competitivo');
  v_cambio jsonb := '{}'::jsonb;
  v_n_a numeric; v_n_b numeric; v_esp_a numeric; v_res_a numeric;
  v_nuevo numeric;
  v_perfil record;
  v_partidos integer; v_rivales integer;
  v_resultado public.matches;
  v_nuevos jsonb := '{}'::jsonb;
begin
  if v_yo is null then
    raise exception 'no_autenticado' using errcode = '28000';
  end if;
  if not (v_yo = any (v_ids)) then
    raise exception 'no_participante' using errcode = '42501';
  end if;
  if (select count(distinct x) from unnest(v_ids) x) <> 4 then
    raise exception 'jugadores_repetidos' using errcode = '22023';
  end if;
  if (select count(*) from public.profiles where id = any (v_ids)) <> 4 then
    raise exception 'jugador_inexistente' using errcode = '22023';
  end if;
  if v_tipo not in ('amistoso', 'competitivo') then
    raise exception 'tipo_invalido' using errcode = '22023';
  end if;
  if p_ganador is not null and p_ganador not in ('A', 'B') then
    raise exception 'ganador_invalido' using errcode = '22023';
  end if;
  if p_sets is null or jsonb_typeof(p_sets) <> 'array' or jsonb_array_length(p_sets) > 5 then
    raise exception 'sets_invalidos' using errcode = '22023';
  end if;
  if p_fecha > now() + interval '1 day' then
    raise exception 'fecha_futura' using errcode = '22023';
  end if;

  -- Reintento: si ya existe, se devuelve tal cual (sin volver a aplicar niveles).
  select * into v_existente from public.matches where id = p_id;
  if found then
    if not (v_yo = any (array[v_existente.a1, v_existente.a2, v_existente.b1, v_existente.b2])) then
      raise exception 'no_participante' using errcode = '42501';
    end if;
    return v_existente;
  end if;

  -- Freno antifraude básico: máximo 20 partidos registrados por usuario en 24 h.
  if (select count(*) from public.matches where registrado_por = v_yo and creado > now() - interval '24 hours') >= 20 then
    raise exception 'demasiados_partidos' using errcode = '54000';
  end if;

  -- Bloquea los perfiles en orden estable para evitar interbloqueos.
  perform 1 from public.profiles where id = any (v_ids) order by id for update;

  if p_ganador is not null and v_tipo = 'competitivo' then
    select (sum(nivel) filter (where id in (p_a1, p_a2))) / 2, (sum(nivel) filter (where id in (p_b1, p_b2))) / 2
      into v_n_a, v_n_b
      from public.profiles where id = any (v_ids);
    v_esp_a := 1 / (1 + exp(-1.2 * (v_n_a - v_n_b)));
    v_res_a := case when p_ganador = 'A' then 1 else 0 end;
    for v_perfil in select id, nivel, fiabilidad from public.profiles where id = any (v_ids) loop
      if v_perfil.id in (p_a1, p_a2) then
        v_nuevo := round(least(7, greatest(1, v_perfil.nivel + public.factor_k(v_perfil.fiabilidad) * (v_res_a - v_esp_a))), 2);
      else
        v_nuevo := round(least(7, greatest(1, v_perfil.nivel + public.factor_k(v_perfil.fiabilidad) * ((1 - v_res_a) - (1 - v_esp_a)))), 2);
      end if;
      v_cambio := v_cambio || jsonb_build_object(v_perfil.id::text, round(v_nuevo - v_perfil.nivel, 2));
      v_nuevos := v_nuevos || jsonb_build_object(v_perfil.id::text, v_nuevo);
    end loop;
  end if;

  insert into public.matches (
    id, fecha, a1, a2, b1, b2, sets, ganador, tipo, club, pista, competicion_id, duracion_min,
    cambio_nivel, golpes, registrado_por
  ) values (
    p_id, p_fecha, p_a1, p_a2, p_b1, p_b2, p_sets, p_ganador, v_tipo,
    left(p_club, 120), left(p_pista, 60), left(p_competicion_id, 80), p_duracion_min,
    v_cambio, p_golpes, v_yo
  ) returning * into v_resultado;

  if v_nuevos <> '{}'::jsonb then
    for v_perfil in select id from public.profiles where id = any (v_ids) loop
      select count(*) into v_partidos
        from public.matches m
        where m.tipo = 'competitivo' and m.ganador is not null
          and v_perfil.id in (m.a1, m.a2, m.b1, m.b2);
      select count(distinct r) into v_rivales
        from (
          select unnest(case when v_perfil.id in (m.a1, m.a2) then array[m.b1, m.b2] else array[m.a1, m.a2] end) as r
          from public.matches m
          where m.tipo = 'competitivo' and m.ganador is not null
            and v_perfil.id in (m.a1, m.a2, m.b1, m.b2)
        ) rivales;
      update public.profiles
        set nivel = (v_nuevos ->> v_perfil.id::text)::numeric,
            partidos_competitivos = v_partidos,
            fiabilidad = public.fiabilidad_desde(v_partidos, v_rivales),
            historial_nivel = historial_nivel || jsonb_build_array(
              jsonb_build_object('fecha', p_fecha, 'nivel', (v_nuevos ->> v_perfil.id::text)::numeric))
        where id = v_perfil.id;
    end loop;
  end if;

  return v_resultado;
end;
$$;

-- Vota al MVP de un partido (un voto por participante; volver a votar cambia el voto).
create or replace function public.votar_mvp(p_partido uuid, p_jugador uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  m public.matches;
  v_votos jsonb;
  v_mvp uuid;
begin
  select * into m from public.matches where id = p_partido for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if v_yo is null or not (v_yo = any (array[m.a1, m.a2, m.b1, m.b2])) then
    raise exception 'no_participante' using errcode = '42501';
  end if;
  if not (p_jugador = any (array[m.a1, m.a2, m.b1, m.b2])) then
    raise exception 'jugador_inexistente' using errcode = '22023';
  end if;
  v_votos := m.votos_mvp || jsonb_build_object(v_yo::text, p_jugador::text);
  select (value)::uuid into v_mvp
    from (select value, count(*) c from jsonb_each_text(v_votos) group by value order by c desc, value limit 1) t;
  update public.matches set votos_mvp = v_votos, mvp = v_mvp where id = p_partido returning * into m;
  return m;
end;
$$;

-- Cuestionario de nivel: solo mientras el jugador tenga menos de 5 partidos competitivos.
create or replace function public.fijar_nivel_inicial(p_nivel numeric)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  p public.profiles;
  v_nivel numeric := round(least(7, greatest(1, p_nivel)), 2);
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into p from public.profiles where id = v_yo for update;
  if not found then raise exception 'perfil_inexistente' using errcode = 'P0002'; end if;
  if p.partidos_competitivos >= 5 then
    raise exception 'nivel_bloqueado' using errcode = '42501';
  end if;
  update public.profiles
    set nivel = v_nivel,
        historial_nivel = historial_nivel || jsonb_build_array(jsonb_build_object('fecha', now(), 'nivel', v_nivel))
    where id = v_yo returning * into p;
  return p;
end;
$$;

-- Apuntarse a un partido abierto (solo si el nivel encaja y quedan plazas).
create or replace function public.apuntarse_partido(p_partido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  o public.open_matches;
  v_nivel numeric;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into o from public.open_matches where id = p_partido and eliminado_en is null for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  select nivel into v_nivel from public.profiles where id = v_yo;
  if v_nivel < o.nivel_min or v_nivel > o.nivel_max then
    raise exception 'fuera_de_rango' using errcode = '42501';
  end if;
  if exists (select 1 from public.open_match_players where partido_id = p_partido and jugador_id = v_yo and estado = 'jugador') then
    return;
  end if;
  if (select count(*) from public.open_match_players where partido_id = p_partido and estado = 'jugador') >= 4 then
    raise exception 'partido_completo' using errcode = '54000';
  end if;
  insert into public.open_match_players (partido_id, jugador_id, estado)
  values (p_partido, v_yo, 'jugador')
  on conflict (partido_id, jugador_id) do update set estado = 'jugador';
end;
$$;

-- Salir de un partido abierto. Si era el creador y quedan jugadores, el más antiguo pasa a ser el creador;
-- si no queda nadie, el partido se elimina.
create or replace function public.salir_partido(p_partido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  o public.open_matches;
  v_siguiente uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into o from public.open_matches where id = p_partido for update;
  if not found then return; end if;
  delete from public.open_match_players where partido_id = p_partido and jugador_id = v_yo;
  select jugador_id into v_siguiente
    from public.open_match_players
    where partido_id = p_partido and estado = 'jugador'
    order by creado, jugador_id limit 1;
  if v_siguiente is null then
    delete from public.open_matches where id = p_partido;
  elsif o.creador = v_yo then
    update public.open_matches set creador = v_siguiente where id = p_partido;
  end if;
end;
$$;

-- El creador acepta o rechaza una solicitud. Devuelve false si no había plaza.
create or replace function public.resolver_solicitud(p_partido uuid, p_jugador uuid, p_aceptar boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  o public.open_matches;
begin
  select * into o from public.open_matches where id = p_partido for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if v_yo is null or o.creador <> v_yo then raise exception 'no_creador' using errcode = '42501'; end if;
  if not exists (select 1 from public.open_match_players where partido_id = p_partido and jugador_id = p_jugador and estado = 'solicitud') then
    return true;
  end if;
  if not p_aceptar then
    delete from public.open_match_players where partido_id = p_partido and jugador_id = p_jugador;
    return true;
  end if;
  if (select count(*) from public.open_match_players where partido_id = p_partido and estado = 'jugador') >= 4 then
    return false;
  end if;
  update public.open_match_players set estado = 'jugador' where partido_id = p_partido and jugador_id = p_jugador;
  return true;
end;
$$;

-- Borra la cuenta del usuario y todo lo suyo (perfil, partidos abiertos, inscripciones y torneos que organiza).
-- Los partidos jugados se CONSERVAN para los demás jugadores, con su hueco anonimizado (a null).
-- Desde el cliente no se puede usar la API admin de auth: por eso es una función.
create or replace function public.borrar_mi_cuenta()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.tournaments where creador = v_yo;
  delete from public.open_matches where creador = v_yo;
  delete from public.tournament_entries where jugador_id = v_yo or companero_id = v_yo;
  delete from public.open_match_players where jugador_id = v_yo;
  delete from public.profiles where id = v_yo;
  delete from auth.users where id = v_yo;
end;
$$;

-- Borra definitivamente lo que el llamante tiene en la papelera desde hace más de 24 h.
-- La app la llama tras cargar los datos. Opcional: programar la limpieza global con pg_cron (ver README).
create or replace function public.purgar_papelera()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then return; end if;
  delete from public.open_matches where creador = v_yo and eliminado_en < now() - interval '24 hours';
  delete from public.tournaments where creador = v_yo and eliminado_en < now() - interval '24 hours';
  delete from public.matches where registrado_por = v_yo and eliminado_en < now() - interval '24 hours';
end;
$$;

-- ============================================================================
-- 4. Row Level Security
-- ============================================================================

alter table public.profiles            enable row level security;
alter table public.open_matches        enable row level security;
alter table public.open_match_players  enable row level security;
alter table public.matches             enable row level security;
alter table public.tournaments         enable row level security;
alter table public.tournament_entries  enable row level security;
alter table public.tournament_rounds   enable row level security;

-- profiles: lectura para autenticados (sin email: vive en auth.users); cada uno edita solo el suyo.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (true);
drop policy if exists profiles_update_propio on public.profiles;
create policy profiles_update_propio on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- Sin políticas de insert/delete: el perfil lo crea el trigger y lo borra borrar_mi_cuenta().

-- open_matches
drop policy if exists open_matches_select on public.open_matches;
create policy open_matches_select on public.open_matches
  for select to authenticated using (eliminado_en is null or creador = auth.uid());
drop policy if exists open_matches_insert on public.open_matches;
create policy open_matches_insert on public.open_matches
  for insert to authenticated with check (creador = auth.uid() and eliminado_en is null);
drop policy if exists open_matches_update on public.open_matches;
create policy open_matches_update on public.open_matches
  for update to authenticated using (creador = auth.uid()) with check (creador = auth.uid());
drop policy if exists open_matches_delete on public.open_matches;
create policy open_matches_delete on public.open_matches
  for delete to authenticated using (creador = auth.uid());

-- open_match_players: cualquiera puede pedir plaza (solo para sí mismo); apuntarse, salir y aceptar van por funciones.
drop policy if exists omp_select on public.open_match_players;
create policy omp_select on public.open_match_players
  for select to authenticated using (true);
drop policy if exists omp_insert_solicitud on public.open_match_players;
create policy omp_insert_solicitud on public.open_match_players
  for insert to authenticated
  with check (
    jugador_id = auth.uid() and estado = 'solicitud'
    and exists (select 1 from public.open_matches o where o.id = partido_id and o.eliminado_en is null)
  );
drop policy if exists omp_delete on public.open_match_players;
create policy omp_delete on public.open_match_players
  for delete to authenticated
  using (
    jugador_id = auth.uid()
    or exists (select 1 from public.open_matches o where o.id = partido_id and o.creador = auth.uid())
  );

-- matches: lectura para autenticados; los inserta solo registrar_partido(); el registrador puede ocultarlos.
drop policy if exists matches_select on public.matches;
create policy matches_select on public.matches
  for select to authenticated using (eliminado_en is null or registrado_por = auth.uid());
drop policy if exists matches_update_registrador on public.matches;
create policy matches_update_registrador on public.matches
  for update to authenticated using (registrado_por = auth.uid()) with check (registrado_por = auth.uid());

-- tournaments
drop policy if exists tournaments_select on public.tournaments;
create policy tournaments_select on public.tournaments
  for select to authenticated using (eliminado_en is null or creador = auth.uid());
drop policy if exists tournaments_insert on public.tournaments;
create policy tournaments_insert on public.tournaments
  for insert to authenticated with check (creador = auth.uid() and estado = 'inscripcion' and eliminado_en is null);
drop policy if exists tournaments_update on public.tournaments;
create policy tournaments_update on public.tournaments
  for update to authenticated using (creador = auth.uid()) with check (creador = auth.uid());
drop policy if exists tournaments_delete on public.tournaments;
create policy tournaments_delete on public.tournaments
  for delete to authenticated using (creador = auth.uid());

-- tournament_entries: inscripción propia (o la hace el organizador) mientras el torneo está abierto.
drop policy if exists entries_select on public.tournament_entries;
create policy entries_select on public.tournament_entries
  for select to authenticated using (true);
drop policy if exists entries_insert on public.tournament_entries;
create policy entries_insert on public.tournament_entries
  for insert to authenticated
  with check (
    exists (
      select 1 from public.tournaments t
      where t.id = torneo_id and t.estado = 'inscripcion' and t.eliminado_en is null
        and (jugador_id = auth.uid() or t.creador = auth.uid())
    )
  );
drop policy if exists entries_delete on public.tournament_entries;
create policy entries_delete on public.tournament_entries
  for delete to authenticated
  using (
    jugador_id = auth.uid()
    or companero_id = auth.uid()
    or exists (select 1 from public.tournaments t where t.id = torneo_id and t.creador = auth.uid())
  );

-- tournament_rounds: lectura para autenticados; escribe el organizador.
drop policy if exists rounds_select on public.tournament_rounds;
create policy rounds_select on public.tournament_rounds
  for select to authenticated using (true);
drop policy if exists rounds_insert on public.tournament_rounds;
create policy rounds_insert on public.tournament_rounds
  for insert to authenticated
  with check (exists (select 1 from public.tournaments t where t.id = torneo_id and t.creador = auth.uid()));
drop policy if exists rounds_update on public.tournament_rounds;
create policy rounds_update on public.tournament_rounds
  for update to authenticated
  using (exists (select 1 from public.tournaments t where t.id = torneo_id and t.creador = auth.uid()))
  with check (exists (select 1 from public.tournaments t where t.id = torneo_id and t.creador = auth.uid()));
drop policy if exists rounds_delete on public.tournament_rounds;
create policy rounds_delete on public.tournament_rounds
  for delete to authenticated
  using (exists (select 1 from public.tournaments t where t.id = torneo_id and t.creador = auth.uid()));

-- ============================================================================
-- 5. Privilegios (defensa en profundidad sobre RLS)
-- ============================================================================

revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

grant select on public.profiles, public.open_matches, public.open_match_players, public.matches,
  public.tournaments, public.tournament_entries, public.tournament_rounds to authenticated;

-- Privilegios por columna en profiles: nivel, fiabilidad, partidos_competitivos e historial_nivel
-- NO son editables por el usuario; solo las funciones security definer los cambian.
grant update (nombre, apellidos, ciudad, lat, lon, posicion, mano, disponibilidad, avatar_color)
  on public.profiles to authenticated;

grant insert (id, creador, fecha, club, lat, lon, nivel_min, nivel_max, tipo, precio, duracion_min)
  on public.open_matches to authenticated;
grant update (fecha, club, lat, lon, nivel_min, nivel_max, tipo, precio, duracion_min, eliminado_en)
  on public.open_matches to authenticated;
grant delete on public.open_matches to authenticated;

grant insert (partido_id, jugador_id, estado) on public.open_match_players to authenticated;
grant delete on public.open_match_players to authenticated;

-- matches: solo se puede ocultar (papelera); el resto se escribe con registrar_partido()/votar_mvp().
grant update (eliminado_en) on public.matches to authenticated;

grant insert (id, creador, nombre, formato, fecha, club, nivel_min, nivel_max, estado, config, cuadro, eliminado_en)
  on public.tournaments to authenticated;
grant update (nombre, fecha, club, nivel_min, nivel_max, estado, config, cuadro, eliminado_en)
  on public.tournaments to authenticated;
grant delete on public.tournaments to authenticated;

grant insert (torneo_id, jugador_id, companero_id) on public.tournament_entries to authenticated;
grant delete on public.tournament_entries to authenticated;

grant insert (torneo_id, numero, datos, actualizado), update (datos, actualizado), delete
  on public.tournament_rounds to authenticated;

-- Funciones: solo usuarios autenticados.
revoke all on function public.registrar_partido(uuid, timestamptz, uuid, uuid, uuid, uuid, jsonb, text, text, text, text, jsonb, integer, text) from public, anon;
revoke all on function public.votar_mvp(uuid, uuid) from public, anon;
revoke all on function public.fijar_nivel_inicial(numeric) from public, anon;
revoke all on function public.apuntarse_partido(uuid) from public, anon;
revoke all on function public.salir_partido(uuid) from public, anon;
revoke all on function public.resolver_solicitud(uuid, uuid, boolean) from public, anon;
revoke all on function public.borrar_mi_cuenta() from public, anon;
revoke all on function public.purgar_papelera() from public, anon;
grant execute on function public.registrar_partido(uuid, timestamptz, uuid, uuid, uuid, uuid, jsonb, text, text, text, text, jsonb, integer, text) to authenticated;
grant execute on function public.votar_mvp(uuid, uuid) to authenticated;
grant execute on function public.fijar_nivel_inicial(numeric) to authenticated;
grant execute on function public.apuntarse_partido(uuid) to authenticated;
grant execute on function public.salir_partido(uuid) to authenticated;
grant execute on function public.resolver_solicitud(uuid, uuid, boolean) to authenticated;
grant execute on function public.borrar_mi_cuenta() to authenticated;
grant execute on function public.purgar_papelera() to authenticated;

-- Las funciones de trigger no deben ser invocables desde la API.
revoke all on function public.crear_perfil_nuevo_usuario() from public, anon, authenticated;
revoke all on function public.abierto_anadir_creador() from public, anon, authenticated;

-- ============================================================================
-- 6. Realtime
-- ============================================================================

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['open_matches', 'open_match_players', 'tournaments', 'tournament_entries', 'tournament_rounds', 'matches'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
