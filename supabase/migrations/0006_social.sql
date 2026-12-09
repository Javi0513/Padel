-- Palazo · migración 0006: amigos, mensajes directos y peñas.
-- Ejecutar DESPUÉS de 0001-0005. Idempotente y aditiva: se puede ejecutar varias veces.
-- (No vuelvas a ejecutar 0005 después de 0006: devolvería el chat a su estado anterior; si ocurre, ejecuta 0006 otra vez.)
--
-- Modelo:
--   * Amigos: amistades (pareja ordenada usuario_a < usuario_b), solicitudes_amistad y bloqueos. Todo se escribe con funciones
--     security definer (amistad_solicitar, amistad_responder, bloquear...); los clientes solo leen lo suyo.
--   * Invitaciones a partidos abiertos: invitaciones_partido (el invitado acepta con invitacion_partido_responder, que respeta
--     las plazas y el rango de nivel: fuera de rango la aceptación queda como solicitud de plaza, como en la app).
--   * Mensajes directos: conversaciones (pareja ordenada, solo entre amigos). El chat de 0005 gana dos tipos de sala más
--     (conversacion_id y pena_id): chat_mensajes y chat_leidos pasan a tener exactamente UNA de cuatro claves foráneas.
--   * Peñas: penas, pena_miembros (admin / miembro), pena_invitaciones (a un amigo, o un código reutilizable de 7 días).
--     open_matches gana pena_id: un partido «solo peña» solo lo ven (y se apuntan a él) los miembros.
--   * Avisos push: preferencia nueva «amigos» (solicitudes, invitaciones, partidos de peña); los mensajes directos y de peña
--     usan la preferencia «mensajes» de 0005, con el mismo freno de 2 minutos.

-- ============================================================================
-- 1. Tablas
-- ============================================================================

create table if not exists public.amistades (
  usuario_a uuid not null references public.profiles (id) on delete cascade,
  usuario_b uuid not null references public.profiles (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (usuario_a, usuario_b),
  check (usuario_a < usuario_b)
);
create index if not exists amistades_b_idx on public.amistades (usuario_b);
alter table public.amistades enable row level security;

create table if not exists public.solicitudes_amistad (
  id        uuid primary key default gen_random_uuid(),
  de        uuid not null references public.profiles (id) on delete cascade,
  para      uuid not null references public.profiles (id) on delete cascade,
  creado_en timestamptz not null default now(),
  unique (de, para),
  check (de <> para)
);
create index if not exists solicitudes_amistad_para_idx on public.solicitudes_amistad (para);
alter table public.solicitudes_amistad enable row level security;

create table if not exists public.bloqueos (
  bloqueador uuid not null references public.profiles (id) on delete cascade,
  bloqueado  uuid not null references public.profiles (id) on delete cascade,
  creado_en  timestamptz not null default now(),
  primary key (bloqueador, bloqueado),
  check (bloqueador <> bloqueado)
);
create index if not exists bloqueos_bloqueado_idx on public.bloqueos (bloqueado);
alter table public.bloqueos enable row level security;

create table if not exists public.invitaciones_partido (
  id            uuid primary key default gen_random_uuid(),
  partido_id    uuid not null references public.open_matches (id) on delete cascade,
  de            uuid not null references public.profiles (id) on delete cascade,
  para          uuid not null references public.profiles (id) on delete cascade,
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada')),
  creado_en     timestamptz not null default now(),
  respondido_en timestamptz,
  unique (partido_id, para),
  check (de <> para)
);
create index if not exists invitaciones_partido_para_idx on public.invitaciones_partido (para) where estado = 'pendiente';
alter table public.invitaciones_partido enable row level security;

create table if not exists public.conversaciones (
  id        uuid primary key default gen_random_uuid(),
  usuario_a uuid not null references public.profiles (id) on delete cascade,
  usuario_b uuid not null references public.profiles (id) on delete cascade,
  creado_en timestamptz not null default now(),
  unique (usuario_a, usuario_b),
  check (usuario_a < usuario_b)
);
create index if not exists conversaciones_b_idx on public.conversaciones (usuario_b);
alter table public.conversaciones enable row level security;

create table if not exists public.penas (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(nombre) between 2 and 40),
  emoji       text not null default '🎾' check (char_length(emoji) between 1 and 8),
  color       text not null default '#3B7500' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  ciudad      text not null default '' check (char_length(ciudad) <= 80),
  descripcion text not null default '' check (char_length(descripcion) <= 160),
  -- Si el creador borra su cuenta la peña sigue (el trigger de abajo garantiza siempre un admin).
  creador     uuid references public.profiles (id) on delete set null,
  creado_en   timestamptz not null default now()
);
alter table public.penas enable row level security;

create table if not exists public.pena_miembros (
  pena_id   uuid not null references public.penas (id) on delete cascade,
  usuario   uuid not null references public.profiles (id) on delete cascade,
  rol       text not null default 'miembro' check (rol in ('admin', 'miembro')),
  creado_en timestamptz not null default now(),
  primary key (pena_id, usuario)
);
create index if not exists pena_miembros_usuario_idx on public.pena_miembros (usuario);
alter table public.pena_miembros enable row level security;

-- Invitación a un amigo (para) O código reutilizable (codigo, para null): exactamente uno de los dos.
create table if not exists public.pena_invitaciones (
  id        uuid primary key default gen_random_uuid(),
  pena_id   uuid not null references public.penas (id) on delete cascade,
  de        uuid not null references public.profiles (id) on delete cascade,
  para      uuid references public.profiles (id) on delete cascade,
  codigo    text check (codigo is null or codigo ~ '^[A-Z0-9]{6,12}$'),
  estado    text not null default 'pendiente' check (estado in ('pendiente', 'aceptada', 'rechazada', 'revocada')),
  creado_en timestamptz not null default now(),
  caduca_en timestamptz,
  check ((para is not null)::int + (codigo is not null)::int = 1)
);
create unique index if not exists pena_invitaciones_codigo_idx on public.pena_invitaciones (codigo) where codigo is not null;
create unique index if not exists pena_invitaciones_para_idx on public.pena_invitaciones (pena_id, para) where para is not null and estado = 'pendiente';
create index if not exists pena_invitaciones_dest_idx on public.pena_invitaciones (para) where para is not null and estado = 'pendiente';
alter table public.pena_invitaciones enable row level security;

-- Partido abierto «solo para la peña».
alter table public.open_matches add column if not exists pena_id uuid references public.penas (id) on delete cascade;
create index if not exists open_matches_pena_idx on public.open_matches (pena_id) where pena_id is not null;

-- Preferencia de avisos «Amigos y peñas» (por defecto activada).
alter table public.push_preferencias add column if not exists amigos boolean not null default true;

-- Chat: dos tipos de sala más (conversación directa y peña).
alter table public.chat_mensajes add column if not exists conversacion_id uuid references public.conversaciones (id) on delete cascade;
alter table public.chat_mensajes add column if not exists pena_id uuid references public.penas (id) on delete cascade;
alter table public.chat_leidos add column if not exists conversacion_id uuid references public.conversaciones (id) on delete cascade;
alter table public.chat_leidos add column if not exists pena_id uuid references public.penas (id) on delete cascade;
create index if not exists chat_mensajes_conv_idx on public.chat_mensajes (conversacion_id, creado_en) where conversacion_id is not null;
create index if not exists chat_mensajes_pena_idx on public.chat_mensajes (pena_id, creado_en) where pena_id is not null;

-- El check «exactamente una sala» de 0005 (solo dos claves) se cambia por uno de cuatro.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass::text as tabla, conname
    from pg_constraint
    where conrelid in ('public.chat_mensajes'::regclass, 'public.chat_leidos'::regclass)
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%partido_id IS NOT NULL%'
      and pg_get_constraintdef(oid) not ilike '%conversacion_id%'
  loop
    execute format('alter table %s drop constraint %I', c.tabla, c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.chat_mensajes'::regclass and conname = 'chat_mensajes_una_sala') then
    alter table public.chat_mensajes add constraint chat_mensajes_una_sala
      check ((partido_id is not null)::int + (torneo_id is not null)::int + (conversacion_id is not null)::int + (pena_id is not null)::int = 1);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.chat_leidos'::regclass and conname = 'chat_leidos_una_sala') then
    alter table public.chat_leidos add constraint chat_leidos_una_sala
      check ((partido_id is not null)::int + (torneo_id is not null)::int + (conversacion_id is not null)::int + (pena_id is not null)::int = 1);
  end if;
end;
$$;

drop index if exists public.chat_leidos_sala_idx;
create unique index chat_leidos_sala_idx on public.chat_leidos (usuario, (coalesce(partido_id, torneo_id, conversacion_id, pena_id)));

-- ============================================================================
-- 2. Funciones de permisos (security definer: las usan las políticas)
-- ============================================================================

create or replace function public.son_amigos(p_x uuid, p_y uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.amistades
                 where usuario_a = case when p_x < p_y then p_x else p_y end
                   and usuario_b = case when p_x < p_y then p_y else p_x end);
$$;

create or replace function public.hay_bloqueo(p_x uuid, p_y uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.bloqueos
                 where (bloqueador = p_x and bloqueado = p_y) or (bloqueador = p_y and bloqueado = p_x));
$$;

create or replace function public.es_miembro_pena(p_pena uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and exists (select 1 from public.pena_miembros where pena_id = p_pena and usuario = p_usuario);
$$;

create or replace function public.es_admin_pena(p_pena uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and exists (select 1 from public.pena_miembros where pena_id = p_pena and usuario = p_usuario and rol = 'admin');
$$;

-- ¿Participa el usuario en la sala? (lectura). Partido / torneo: reglas de 0005. Directo: uno de los dos. Peña: miembro.
create or replace function public.chat_sala_participa(p_partido uuid, p_torneo uuid, p_conv uuid, p_pena uuid, p_usuario uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_usuario is null then return false; end if;
  if p_partido is not null or p_torneo is not null then return public.chat_es_participante(p_partido, p_torneo, p_usuario); end if;
  if p_conv is not null then
    return exists (select 1 from public.conversaciones c where c.id = p_conv and p_usuario in (c.usuario_a, c.usuario_b));
  end if;
  if p_pena is not null then return public.es_miembro_pena(p_pena, p_usuario); end if;
  return false;
end;
$$;

-- ¿Puede escribir? Igual, y en un directo además deben seguir siendo amigos y sin bloqueo.
create or replace function public.chat_sala_escribe(p_partido uuid, p_torneo uuid, p_conv uuid, p_pena uuid, p_usuario uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.chat_sala_participa(p_partido, p_torneo, p_conv, p_pena, p_usuario) then return false; end if;
  if p_conv is not null then
    return exists (select 1 from public.conversaciones c
                   where c.id = p_conv and public.son_amigos(c.usuario_a, c.usuario_b) and not public.hay_bloqueo(c.usuario_a, c.usuario_b));
  end if;
  return true;
end;
$$;

-- Moderador: creador del partido / organizador del torneo / admin de la peña. En un directo nadie modera.
create or replace function public.chat_sala_moderador(p_partido uuid, p_torneo uuid, p_conv uuid, p_pena uuid, p_usuario uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_usuario is null then return false; end if;
  if p_partido is not null or p_torneo is not null then return public.chat_es_moderador(p_partido, p_torneo, p_usuario); end if;
  if p_pena is not null then return public.es_admin_pena(p_pena, p_usuario); end if;
  return false;
end;
$$;

-- ============================================================================
-- 3. Políticas y privilegios
-- ============================================================================

-- Tablas nuevas: solo lectura de lo propio; todo lo demás va por funciones.
drop policy if exists amistades_select on public.amistades;
create policy amistades_select on public.amistades for select to authenticated using (usuario_a = auth.uid() or usuario_b = auth.uid());
drop policy if exists solicitudes_amistad_select on public.solicitudes_amistad;
create policy solicitudes_amistad_select on public.solicitudes_amistad for select to authenticated using (de = auth.uid() or para = auth.uid());
drop policy if exists bloqueos_select on public.bloqueos;
create policy bloqueos_select on public.bloqueos for select to authenticated using (bloqueador = auth.uid());
drop policy if exists invitaciones_partido_select on public.invitaciones_partido;
create policy invitaciones_partido_select on public.invitaciones_partido for select to authenticated using (de = auth.uid() or para = auth.uid());
drop policy if exists conversaciones_select on public.conversaciones;
create policy conversaciones_select on public.conversaciones for select to authenticated using (usuario_a = auth.uid() or usuario_b = auth.uid());
drop policy if exists penas_select on public.penas;
create policy penas_select on public.penas for select to authenticated using (public.es_miembro_pena(id, auth.uid()));
drop policy if exists pena_miembros_select on public.pena_miembros;
create policy pena_miembros_select on public.pena_miembros for select to authenticated using (public.es_miembro_pena(pena_id, auth.uid()));
drop policy if exists pena_invitaciones_select on public.pena_invitaciones;
create policy pena_invitaciones_select on public.pena_invitaciones for select to authenticated
  using (para = auth.uid() or public.es_admin_pena(pena_id, auth.uid()));

revoke all on public.amistades, public.solicitudes_amistad, public.bloqueos, public.invitaciones_partido, public.conversaciones,
  public.penas, public.pena_miembros, public.pena_invitaciones from anon, authenticated;
grant select on public.amistades, public.solicitudes_amistad, public.bloqueos, public.invitaciones_partido, public.conversaciones,
  public.penas, public.pena_miembros, public.pena_invitaciones to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.amistades, public.solicitudes_amistad, public.bloqueos, public.invitaciones_partido, public.conversaciones,
      public.penas, public.pena_miembros, public.pena_invitaciones to service_role;
  end if;
end;
$$;

-- Chat: lectura y escritura según el tipo de sala.
drop policy if exists chat_mensajes_select on public.chat_mensajes;
create policy chat_mensajes_select on public.chat_mensajes for select to authenticated
  using (public.chat_sala_participa(partido_id, torneo_id, conversacion_id, pena_id, auth.uid()));
drop policy if exists chat_mensajes_insert on public.chat_mensajes;
create policy chat_mensajes_insert on public.chat_mensajes for insert to authenticated
  with check (autor = auth.uid() and borrado = false and public.chat_sala_escribe(partido_id, torneo_id, conversacion_id, pena_id, auth.uid()));

-- Partidos abiertos: los «solo peña» solo los ven (y crean) los miembros. Lo demás queda como en 0001.
drop policy if exists open_matches_select on public.open_matches;
create policy open_matches_select on public.open_matches
  for select to authenticated
  using ((eliminado_en is null or creador = auth.uid()) and (pena_id is null or public.es_miembro_pena(pena_id, auth.uid())));
drop policy if exists open_matches_insert on public.open_matches;
create policy open_matches_insert on public.open_matches
  for insert to authenticated
  with check (creador = auth.uid() and eliminado_en is null and (pena_id is null or public.es_miembro_pena(pena_id, auth.uid())));
drop policy if exists open_matches_update on public.open_matches;
create policy open_matches_update on public.open_matches
  for update to authenticated
  using (creador = auth.uid())
  with check (creador = auth.uid() and (pena_id is null or public.es_miembro_pena(pena_id, auth.uid())));
-- Los jugadores de un partido solo se ven si se ve el partido (RLS de open_matches aplicada en el exists).
drop policy if exists omp_select on public.open_match_players;
create policy omp_select on public.open_match_players
  for select to authenticated
  using (exists (select 1 from public.open_matches o where o.id = partido_id));

-- La columna pena_id solo se puede fijar al crear el partido (no se mueve después: 0001 da permisos por columna).
grant insert (pena_id) on public.open_matches to authenticated;

revoke all on function public.son_amigos(uuid, uuid) from public, anon;
revoke all on function public.hay_bloqueo(uuid, uuid) from public, anon;
revoke all on function public.es_miembro_pena(uuid, uuid) from public, anon;
revoke all on function public.es_admin_pena(uuid, uuid) from public, anon;
revoke all on function public.chat_sala_participa(uuid, uuid, uuid, uuid, uuid) from public, anon;
revoke all on function public.chat_sala_escribe(uuid, uuid, uuid, uuid, uuid) from public, anon;
revoke all on function public.chat_sala_moderador(uuid, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.son_amigos(uuid, uuid) to authenticated;
grant execute on function public.hay_bloqueo(uuid, uuid) to authenticated;
grant execute on function public.es_miembro_pena(uuid, uuid) to authenticated;
grant execute on function public.es_admin_pena(uuid, uuid) to authenticated;
grant execute on function public.chat_sala_participa(uuid, uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.chat_sala_escribe(uuid, uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.chat_sala_moderador(uuid, uuid, uuid, uuid, uuid) to authenticated;

-- ============================================================================
-- 4. Avisos push: preferencia «amigos» y chat con cuatro tipos de sala
-- ============================================================================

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
                     when 'mensajes' then mensajes when 'amigos' then amigos else true end
    into v_activo from public.push_preferencias where usuario = p_usuario;
  if coalesce(v_activo, true) is not true then return; end if;
  insert into public.notificaciones_cola (usuario, titulo, cuerpo, url, etiqueta)
  values (p_usuario, left(p_titulo, 120), left(coalesce(p_cuerpo, ''), 300), coalesce(p_url, '#/inicio'), left(p_etiqueta, 100));
end;
$$;
revoke all on function public.push_encolar(uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.chat_avisos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sala text;
  v_titulo text;
  v_url text;
  v_etiqueta text;
  v_autor text;
  v_cuerpo text;
  v_dias text[] := array['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  v_fecha timestamptz;
  v_dest uuid;
  v_ultimo timestamptz;
  v_leido timestamptz;
  v_hay boolean := false;
  v_clave uuid := coalesce(new.partido_id, new.torneo_id, new.conversacion_id, new.pena_id);
begin
  if new.borrado then return new; end if;
  select nombre || coalesce(' ' || nullif(left(apellidos, 1), '') || '.', '') into v_autor from public.profiles where id = new.autor;
  if new.partido_id is not null then
    select fecha into v_fecha from public.open_matches where id = new.partido_id;
    v_sala := 'Partido del ' || v_dias[extract(dow from v_fecha at time zone 'Europe/Madrid')::int + 1]
              || ' ' || to_char(v_fecha at time zone 'Europe/Madrid', 'HH24:MI');
    v_url := '#/chat/p/' || new.partido_id;
    v_etiqueta := 'chat-p-' || new.partido_id;
    v_titulo := coalesce(v_autor, 'Alguien') || ' en ' || v_sala;
  elsif new.torneo_id is not null then
    select nombre into v_sala from public.tournaments where id = new.torneo_id;
    v_url := '#/chat/t/' || new.torneo_id;
    v_etiqueta := 'chat-t-' || new.torneo_id;
    v_titulo := coalesce(v_autor, 'Alguien') || ' en ' || coalesce(v_sala, 'el chat');
  elsif new.conversacion_id is not null then
    v_url := '#/chat/d/' || new.conversacion_id;
    v_etiqueta := 'chat-d-' || new.conversacion_id;
    v_titulo := coalesce(v_autor, 'Alguien');
  else
    select nombre into v_sala from public.penas where id = new.pena_id;
    v_url := '#/chat/g/' || new.pena_id;
    v_etiqueta := 'chat-g-' || new.pena_id;
    v_titulo := coalesce(v_autor, 'Alguien') || ' en ' || coalesce(v_sala, 'la peña');
  end if;
  v_cuerpo := case when char_length(new.texto) > 140 then left(new.texto, 139) || '…' else new.texto end;

  for v_dest in
    select distinct u from (
      select creador as u from public.open_matches where id = new.partido_id
      union all select jugador_id from public.open_match_players where partido_id = new.partido_id and estado = 'jugador'
      union all select creador from public.tournaments where id = new.torneo_id
      union all select jugador_id from public.tournament_entries where torneo_id = new.torneo_id
      union all select companero_id from public.tournament_entries where torneo_id = new.torneo_id and companero_id is not null
      union all select usuario_a from public.conversaciones where id = new.conversacion_id
      union all select usuario_b from public.conversaciones where id = new.conversacion_id
      union all select usuario from public.pena_miembros where pena_id = new.pena_id) x
    where u is not null and u <> new.autor
  loop
    -- Freno: como mucho un aviso por sala y usuario cada 2 minutos mientras no haya leído la sala.
    select max(creado_en) into v_ultimo from public.notificaciones_cola where usuario = v_dest and etiqueta = v_etiqueta;
    if v_ultimo is not null and v_ultimo > now() - interval '2 minutes' then
      select leido_hasta into v_leido from public.chat_leidos
        where usuario = v_dest and coalesce(partido_id, torneo_id, conversacion_id, pena_id) = v_clave;
      if v_leido is null or v_leido < v_ultimo then continue; end if;
    end if;
    perform public.push_encolar(v_dest, 'mensajes', v_titulo, v_cuerpo, v_url, v_etiqueta);
    v_hay := true;
  end loop;
  if v_hay then perform public.push_disparar(); end if;
  return new;
end;
$$;
revoke all on function public.chat_avisos() from public, anon, authenticated;

-- ============================================================================
-- 5. Chat: borrar, marcar leído y no leídos de los tipos nuevos
-- ============================================================================

create or replace function public.chat_borrar(p_mensaje uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.chat_mensajes;
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into m from public.chat_mensajes where id = p_mensaje;
  if not found then return; end if;
  if m.autor <> v_yo and not public.chat_sala_moderador(m.partido_id, m.torneo_id, m.conversacion_id, m.pena_id, v_yo) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  if m.autor = v_yo and not public.chat_sala_participa(m.partido_id, m.torneo_id, m.conversacion_id, m.pena_id, v_yo) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  update public.chat_mensajes set borrado = true, texto = '' where id = p_mensaje;
end;
$$;

-- Misma firma que en 0005 (los clientes antiguos la siguen usando para partidos y torneos), con el índice nuevo.
create or replace function public.chat_marcar_leido(p_partido uuid default null, p_torneo uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if (p_partido is not null)::int + (p_torneo is not null)::int <> 1 then raise exception 'sala_invalida' using errcode = '22023'; end if;
  if not public.chat_es_participante(p_partido, p_torneo, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  insert into public.chat_leidos (usuario, partido_id, torneo_id, leido_hasta)
  values (v_yo, p_partido, p_torneo, clock_timestamp())
  on conflict (usuario, (coalesce(partido_id, torneo_id, conversacion_id, pena_id))) do update set leido_hasta = clock_timestamp();
end;
$$;

create or replace function public.chat_marcar_leido_sala(p_conversacion uuid default null, p_pena uuid default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if (p_conversacion is not null)::int + (p_pena is not null)::int <> 1 then raise exception 'sala_invalida' using errcode = '22023'; end if;
  if not public.chat_sala_participa(null, null, p_conversacion, p_pena, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  insert into public.chat_leidos (usuario, conversacion_id, pena_id, leido_hasta)
  values (v_yo, p_conversacion, p_pena, clock_timestamp())
  on conflict (usuario, (coalesce(partido_id, torneo_id, conversacion_id, pena_id))) do update set leido_hasta = clock_timestamp();
end;
$$;

-- Mensajes sin leer (de otros, no borrados) en mis conversaciones directas y peñas. Solo devuelve salas con algo sin leer.
create or replace function public.chat_no_leidos_social()
returns table (conversacion_id uuid, pena_id uuid, no_leidos integer)
language sql
stable
security definer
set search_path = public
as $$
  select m.conversacion_id, m.pena_id, count(*)::integer
  from public.chat_mensajes m
  left join public.chat_leidos l
    on l.usuario = auth.uid() and coalesce(l.conversacion_id, l.pena_id) = coalesce(m.conversacion_id, m.pena_id)
  where auth.uid() is not null
    and (m.conversacion_id is not null or m.pena_id is not null)
    and m.autor <> auth.uid() and not m.borrado
    and public.chat_sala_participa(null, null, m.conversacion_id, m.pena_id, auth.uid())
    and m.creado_en > coalesce(l.leido_hasta, '-infinity'::timestamptz)
  group by m.conversacion_id, m.pena_id;
$$;

revoke all on function public.chat_borrar(uuid) from public, anon;
revoke all on function public.chat_marcar_leido(uuid, uuid) from public, anon;
revoke all on function public.chat_marcar_leido_sala(uuid, uuid) from public, anon;
revoke all on function public.chat_no_leidos_social() from public, anon;
grant execute on function public.chat_borrar(uuid) to authenticated;
grant execute on function public.chat_marcar_leido(uuid, uuid) to authenticated;
grant execute on function public.chat_marcar_leido_sala(uuid, uuid) to authenticated;
grant execute on function public.chat_no_leidos_social() to authenticated;

-- ============================================================================
-- 6. Amigos: solicitudes, respuestas, bloqueos
-- ============================================================================

-- Interna: crea la amistad (pareja ordenada) y limpia las solicitudes entre ambos.
create or replace function public.amistad_crear(p_x uuid, p_y uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.amistades (usuario_a, usuario_b)
  values (case when p_x < p_y then p_x else p_y end, case when p_x < p_y then p_y else p_x end)
  on conflict do nothing;
  delete from public.solicitudes_amistad where (de = p_x and para = p_y) or (de = p_y and para = p_x);
end;
$$;
revoke all on function public.amistad_crear(uuid, uuid) from public, anon, authenticated;

-- Devuelve 'solicitada' o 'amigos' (si el otro ya te la había enviado, o ya erais amigos).
create or replace function public.amistad_solicitar(p_para uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_n integer;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_para is null or p_para = v_yo or not exists (select 1 from public.profiles where id = p_para) then
    raise exception 'jugador_invalido' using errcode = '22023';
  end if;
  if public.hay_bloqueo(v_yo, p_para) then raise exception 'no_permitido' using errcode = '42501'; end if;
  if public.son_amigos(v_yo, p_para) then return 'amigos'; end if;
  if exists (select 1 from public.solicitudes_amistad where de = p_para and para = v_yo) then
    perform public.amistad_crear(v_yo, p_para);
    perform public.push_encolar(p_para, 'amigos', 'Ya sois amigos', public.push_nombre(v_yo) || ' ha aceptado tu solicitud.', '#/amigos', 'amistad-' || v_yo);
    perform public.push_disparar();
    return 'amigos';
  end if;
  if (select count(*) from public.solicitudes_amistad where de = v_yo) >= 50 then raise exception 'demasiadas_solicitudes' using errcode = '54000'; end if;
  insert into public.solicitudes_amistad (de, para) values (v_yo, p_para) on conflict (de, para) do nothing;
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform public.push_encolar(p_para, 'amigos', 'Solicitud de amistad', public.push_nombre(v_yo) || ' quiere ser tu amigo en Palazo.', '#/amigos', 'amistad-' || v_yo);
    perform public.push_disparar();
  end if;
  return 'solicitada';
end;
$$;

create or replace function public.amistad_responder(p_solicitud uuid, p_aceptar boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  s public.solicitudes_amistad;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into s from public.solicitudes_amistad where id = p_solicitud and para = v_yo;
  if not found then return; end if;
  if not p_aceptar then
    delete from public.solicitudes_amistad where id = s.id;
    return;
  end if;
  if public.hay_bloqueo(v_yo, s.de) then
    delete from public.solicitudes_amistad where id = s.id;
    raise exception 'no_permitido' using errcode = '42501';
  end if;
  perform public.amistad_crear(v_yo, s.de);
  perform public.push_encolar(s.de, 'amigos', 'Amistad aceptada', public.push_nombre(v_yo) || ' ha aceptado tu solicitud.', '#/amigos', 'amistad-' || v_yo);
  perform public.push_disparar();
end;
$$;

create or replace function public.amistad_cancelar(p_para uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.solicitudes_amistad where de = auth.uid() and para = p_para;
end;
$$;

create or replace function public.amistad_eliminar(p_amigo uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.amistades
    where usuario_a = case when v_yo < p_amigo then v_yo else p_amigo end and usuario_b = case when v_yo < p_amigo then p_amigo else v_yo end;
  delete from public.invitaciones_partido where estado = 'pendiente' and ((de = v_yo and para = p_amigo) or (de = p_amigo and para = v_yo));
end;
$$;

-- Bloquear: deshace la amistad, las solicitudes y las invitaciones pendientes entre ambos. El bloqueado no puede enviarte
-- solicitudes, invitaciones ni mensajes (y no se entera de que está bloqueado: no puede leer la tabla).
create or replace function public.bloquear(p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_usuario is null or p_usuario = v_yo or not exists (select 1 from public.profiles where id = p_usuario) then
    raise exception 'jugador_invalido' using errcode = '22023';
  end if;
  insert into public.bloqueos (bloqueador, bloqueado) values (v_yo, p_usuario) on conflict do nothing;
  perform public.amistad_eliminar(p_usuario);
  delete from public.solicitudes_amistad where (de = v_yo and para = p_usuario) or (de = p_usuario and para = v_yo);
  delete from public.pena_invitaciones where estado = 'pendiente' and ((de = v_yo and para = p_usuario) or (de = p_usuario and para = v_yo));
end;
$$;

create or replace function public.desbloquear(p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.bloqueos where bloqueador = auth.uid() and bloqueado = p_usuario;
end;
$$;

-- Abre (o devuelve) la conversación directa con un amigo.
create or replace function public.conversacion_abrir(p_amigo uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_amigo is null or p_amigo = v_yo then raise exception 'jugador_invalido' using errcode = '22023'; end if;
  v_a := case when v_yo < p_amigo then v_yo else p_amigo end;
  v_b := case when v_yo < p_amigo then p_amigo else v_yo end;
  select id into v_id from public.conversaciones where usuario_a = v_a and usuario_b = v_b;
  if v_id is not null then return v_id; end if;
  if not public.son_amigos(v_yo, p_amigo) or public.hay_bloqueo(v_yo, p_amigo) then raise exception 'no_permitido' using errcode = '42501'; end if;
  insert into public.conversaciones (usuario_a, usuario_b) values (v_a, v_b)
  on conflict (usuario_a, usuario_b) do nothing;
  select id into v_id from public.conversaciones where usuario_a = v_a and usuario_b = v_b;
  return v_id;
end;
$$;

-- ============================================================================
-- 7. Invitaciones a partidos abiertos
-- ============================================================================

create or replace function public.invitacion_partido_enviar(p_partido uuid, p_para uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  o public.open_matches;
  v_n integer;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into o from public.open_matches where id = p_partido and eliminado_en is null;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if o.fecha < now() then raise exception 'partido_pasado' using errcode = '22023'; end if;
  if o.creador <> v_yo and not exists (select 1 from public.open_match_players where partido_id = p_partido and jugador_id = v_yo and estado = 'jugador') then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  if p_para is null or p_para = v_yo or not public.son_amigos(v_yo, p_para) or public.hay_bloqueo(v_yo, p_para) then
    raise exception 'no_permitido' using errcode = '42501';
  end if;
  if o.pena_id is not null and not public.es_miembro_pena(o.pena_id, p_para) then raise exception 'no_miembro' using errcode = '42501'; end if;
  if exists (select 1 from public.open_match_players where partido_id = p_partido and jugador_id = p_para and estado = 'jugador') then return; end if;
  if (select count(*) from public.open_match_players where partido_id = p_partido and estado = 'jugador') >= 4 then
    raise exception 'partido_completo' using errcode = '54000';
  end if;
  insert into public.invitaciones_partido (partido_id, de, para) values (p_partido, v_yo, p_para)
  on conflict (partido_id, para) do update set estado = 'pendiente', de = excluded.de, creado_en = now(), respondido_en = null
    where public.invitaciones_partido.estado <> 'pendiente';
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform public.push_encolar(p_para, 'amigos', 'Te han invitado a un partido',
      public.push_nombre(v_yo) || ' te invita el ' || to_char(o.fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · ' || o.club || '.',
      '#/inicio', 'inv-partido-' || p_partido);
    perform public.push_disparar();
  end if;
end;
$$;

-- Devuelve 'jugador' (entra), 'solicitud' (su nivel está fuera de rango: queda como solicitud de plaza) o 'rechazada'.
create or replace function public.invitacion_partido_responder(p_invitacion uuid, p_aceptar boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  i public.invitaciones_partido;
  o public.open_matches;
  v_nivel numeric;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into i from public.invitaciones_partido where id = p_invitacion and para = v_yo and estado = 'pendiente';
  if not found then raise exception 'invitacion_inexistente' using errcode = 'P0002'; end if;
  if not p_aceptar then
    update public.invitaciones_partido set estado = 'rechazada', respondido_en = now() where id = i.id;
    return 'rechazada';
  end if;
  select * into o from public.open_matches where id = i.partido_id and eliminado_en is null for update;
  if not found or o.fecha < now() then
    update public.invitaciones_partido set estado = 'rechazada', respondido_en = now() where id = i.id;
    raise exception 'partido_inexistente' using errcode = 'P0002';
  end if;
  if o.pena_id is not null and not public.es_miembro_pena(o.pena_id, v_yo) then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  select nivel into v_nivel from public.profiles where id = v_yo;
  if exists (select 1 from public.open_match_players where partido_id = o.id and jugador_id = v_yo and estado = 'jugador') then
    update public.invitaciones_partido set estado = 'aceptada', respondido_en = now() where id = i.id;
    return 'jugador';
  end if;
  if v_nivel < o.nivel_min or v_nivel > o.nivel_max then
    insert into public.open_match_players (partido_id, jugador_id, estado) values (o.id, v_yo, 'solicitud')
    on conflict (partido_id, jugador_id) do nothing;
    update public.invitaciones_partido set estado = 'aceptada', respondido_en = now() where id = i.id;
    return 'solicitud';
  end if;
  if (select count(*) from public.open_match_players where partido_id = o.id and estado = 'jugador') >= 4 then
    raise exception 'partido_completo' using errcode = '54000';
  end if;
  insert into public.open_match_players (partido_id, jugador_id, estado) values (o.id, v_yo, 'jugador')
  on conflict (partido_id, jugador_id) do update set estado = 'jugador';
  update public.invitaciones_partido set estado = 'aceptada', respondido_en = now() where id = i.id;
  return 'jugador';
end;
$$;

-- Apuntarse a un partido abierto (0001) con una comprobación más: los partidos «solo peña» son solo para miembros.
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
  if o.pena_id is not null and not public.es_miembro_pena(o.pena_id, v_yo) then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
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

-- ============================================================================
-- 8. Peñas
-- ============================================================================

create or replace function public.pena_crear(p_nombre text, p_emoji text default '🎾', p_color text default '#3B7500', p_ciudad text default '', p_descripcion text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_id uuid;
  v_nombre text := btrim(coalesce(p_nombre, ''));
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if char_length(v_nombre) < 2 or char_length(v_nombre) > 40 then raise exception 'pena_nombre_invalido' using errcode = '22023'; end if;
  if (select count(*) from public.pena_miembros where usuario = v_yo) >= 20 then raise exception 'demasiadas_penas' using errcode = '54000'; end if;
  insert into public.penas (nombre, emoji, color, ciudad, descripcion, creador)
  values (v_nombre, coalesce(nullif(btrim(p_emoji), ''), '🎾'), coalesce(nullif(p_color, ''), '#3B7500'), btrim(coalesce(p_ciudad, '')), btrim(coalesce(p_descripcion, '')), v_yo)
  returning id into v_id;
  insert into public.pena_miembros (pena_id, usuario, rol) values (v_id, v_yo, 'admin');
  return v_id;
end;
$$;

-- Cualquier miembro puede invitar a un amigo suyo.
create or replace function public.pena_invitar(p_pena uuid, p_para uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_nombre text;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.es_miembro_pena(p_pena, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  if p_para is null or p_para = v_yo or not public.son_amigos(v_yo, p_para) or public.hay_bloqueo(v_yo, p_para) then
    raise exception 'no_permitido' using errcode = '42501';
  end if;
  if public.es_miembro_pena(p_pena, p_para) then return; end if;
  if (select count(*) from public.pena_miembros where pena_id = p_pena) >= 50 then raise exception 'pena_llena' using errcode = '54000'; end if;
  if exists (select 1 from public.pena_invitaciones where pena_id = p_pena and para = p_para and estado = 'pendiente') then return; end if;
  insert into public.pena_invitaciones (pena_id, de, para) values (p_pena, v_yo, p_para);
  select nombre into v_nombre from public.penas where id = p_pena;
  perform public.push_encolar(p_para, 'amigos', 'Te han invitado a una peña', public.push_nombre(v_yo) || ' te invita a «' || coalesce(v_nombre, 'una peña') || '».', '#/inicio', 'inv-pena-' || p_pena);
  perform public.push_disparar();
end;
$$;

-- Invitaciones a peñas que tengo pendientes (el invitado aún no ve la peña por RLS: se devuelven sus datos básicos).
create or replace function public.pena_invitaciones_mias()
returns table (id uuid, pena_id uuid, de uuid, nombre text, emoji text, color text, ciudad text, miembros integer, creado_en timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select i.id, i.pena_id, i.de, p.nombre, p.emoji, p.color, p.ciudad,
         (select count(*)::integer from public.pena_miembros m where m.pena_id = p.id), i.creado_en
  from public.pena_invitaciones i
  join public.penas p on p.id = i.pena_id
  where i.para = auth.uid() and i.estado = 'pendiente'
  order by i.creado_en desc;
$$;

-- Devuelve el id de la peña si acepta, null si rechaza.
create or replace function public.pena_invitacion_responder(p_invitacion uuid, p_aceptar boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  i public.pena_invitaciones;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into i from public.pena_invitaciones where id = p_invitacion and para = v_yo and estado = 'pendiente';
  if not found then raise exception 'invitacion_inexistente' using errcode = 'P0002'; end if;
  if not p_aceptar then
    update public.pena_invitaciones set estado = 'rechazada' where id = i.id;
    return null;
  end if;
  if (select count(*) from public.pena_miembros where pena_id = i.pena_id) >= 50 then raise exception 'pena_llena' using errcode = '54000'; end if;
  insert into public.pena_miembros (pena_id, usuario, rol) values (i.pena_id, v_yo, 'miembro') on conflict do nothing;
  update public.pena_invitaciones set estado = 'aceptada' where id = i.id;
  return i.pena_id;
end;
$$;

-- Código de invitación (solo admin): 8 caracteres, 7 días; el anterior queda revocado.
create or replace function public.pena_codigo_crear(p_pena uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_codigo text;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.es_admin_pena(p_pena, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  update public.pena_invitaciones set estado = 'revocada' where pena_id = p_pena and codigo is not null and estado = 'pendiente';
  loop
    v_codigo := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    exit when not exists (select 1 from public.pena_invitaciones where codigo = v_codigo);
  end loop;
  insert into public.pena_invitaciones (pena_id, de, codigo, caduca_en) values (p_pena, v_yo, v_codigo, now() + interval '7 days');
  return v_codigo;
end;
$$;

-- Vista previa de una peña a partir de su código (para la pantalla «Unirte a una peña»).
create or replace function public.pena_info_codigo(p_codigo text)
returns table (pena_id uuid, nombre text, emoji text, color text, ciudad text, miembros integer, ya_miembro boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.nombre, p.emoji, p.color, p.ciudad,
         (select count(*)::integer from public.pena_miembros m where m.pena_id = p.id),
         public.es_miembro_pena(p.id, auth.uid())
  from public.pena_invitaciones i
  join public.penas p on p.id = i.pena_id
  where auth.uid() is not null and i.codigo = upper(btrim(p_codigo)) and i.estado = 'pendiente' and i.caduca_en > now();
$$;

create or replace function public.pena_unirse_codigo(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  i public.pena_invitaciones;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into i from public.pena_invitaciones
    where codigo = upper(btrim(coalesce(p_codigo, ''))) and estado = 'pendiente' and caduca_en > now();
  if not found then raise exception 'codigo_invalido' using errcode = 'P0002'; end if;
  if public.es_miembro_pena(i.pena_id, v_yo) then return i.pena_id; end if;
  if (select count(*) from public.pena_miembros where pena_id = i.pena_id) >= 50 then raise exception 'pena_llena' using errcode = '54000'; end if;
  if (select count(*) from public.pena_miembros where usuario = v_yo) >= 20 then raise exception 'demasiadas_penas' using errcode = '54000'; end if;
  insert into public.pena_miembros (pena_id, usuario, rol) values (i.pena_id, v_yo, 'miembro') on conflict do nothing;
  return i.pena_id;
end;
$$;

create or replace function public.pena_salir(p_pena uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  delete from public.pena_miembros where pena_id = p_pena and usuario = auth.uid();
end;
$$;

create or replace function public.pena_expulsar(p_pena uuid, p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.es_admin_pena(p_pena, v_yo) or p_usuario = v_yo then raise exception 'sin_permiso' using errcode = '42501'; end if;
  delete from public.pena_miembros where pena_id = p_pena and usuario = p_usuario;
end;
$$;

-- El admin cede el cargo a otro miembro (y pasa a ser miembro).
create or replace function public.pena_ceder_admin(p_pena uuid, p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.es_admin_pena(p_pena, v_yo) or p_usuario = v_yo or not public.es_miembro_pena(p_pena, p_usuario) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  update public.pena_miembros set rol = 'admin' where pena_id = p_pena and usuario = p_usuario;
  update public.pena_miembros set rol = 'miembro' where pena_id = p_pena and usuario = v_yo;
end;
$$;

-- Una peña siempre tiene al menos un admin: si se va el último (o borra su cuenta), el miembro más antiguo pasa a admin;
-- si no queda nadie, la peña se elimina.
create or replace function public.pena_tras_baja()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sig uuid;
begin
  if not exists (select 1 from public.penas where id = old.pena_id) then return old; end if;
  if not exists (select 1 from public.pena_miembros where pena_id = old.pena_id) then
    delete from public.penas where id = old.pena_id;
    return old;
  end if;
  if not exists (select 1 from public.pena_miembros where pena_id = old.pena_id and rol = 'admin') then
    select usuario into v_sig from public.pena_miembros where pena_id = old.pena_id order by creado_en, usuario limit 1;
    update public.pena_miembros set rol = 'admin' where pena_id = old.pena_id and usuario = v_sig;
  end if;
  return old;
end;
$$;

drop trigger if exists pena_miembros_baja on public.pena_miembros;
create trigger pena_miembros_baja after delete on public.pena_miembros
  for each row execute function public.pena_tras_baja();

-- Aviso a los miembros cuando se publica un partido «solo peña».
create or replace function public.pena_avisos_partido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_m uuid;
begin
  if new.pena_id is null then return new; end if;
  select nombre into v_nombre from public.penas where id = new.pena_id;
  for v_m in select usuario from public.pena_miembros where pena_id = new.pena_id and usuario <> new.creador loop
    perform public.push_encolar(v_m, 'amigos', 'Nuevo partido en ' || coalesce(v_nombre, 'tu peña'),
      public.push_nombre(new.creador) || ' propone jugar el ' || to_char(new.fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · ' || new.club || '.',
      '#/pena/' || new.pena_id, 'pena-partido-' || new.id);
  end loop;
  perform public.push_disparar();
  return new;
end;
$$;

drop trigger if exists open_matches_pena_aviso on public.open_matches;
create trigger open_matches_pena_aviso after insert on public.open_matches
  for each row execute function public.pena_avisos_partido();

-- Privilegios: funciones para la app (solo authenticated) y de trigger (nadie).
revoke all on function public.amistad_solicitar(uuid) from public, anon;
revoke all on function public.amistad_responder(uuid, boolean) from public, anon;
revoke all on function public.amistad_cancelar(uuid) from public, anon;
revoke all on function public.amistad_eliminar(uuid) from public, anon;
revoke all on function public.bloquear(uuid) from public, anon;
revoke all on function public.desbloquear(uuid) from public, anon;
revoke all on function public.conversacion_abrir(uuid) from public, anon;
revoke all on function public.invitacion_partido_enviar(uuid, uuid) from public, anon;
revoke all on function public.invitacion_partido_responder(uuid, boolean) from public, anon;
revoke all on function public.apuntarse_partido(uuid) from public, anon;
revoke all on function public.pena_crear(text, text, text, text, text) from public, anon;
revoke all on function public.pena_invitar(uuid, uuid) from public, anon;
revoke all on function public.pena_invitaciones_mias() from public, anon;
revoke all on function public.pena_invitacion_responder(uuid, boolean) from public, anon;
revoke all on function public.pena_codigo_crear(uuid) from public, anon;
revoke all on function public.pena_info_codigo(text) from public, anon;
revoke all on function public.pena_unirse_codigo(text) from public, anon;
revoke all on function public.pena_salir(uuid) from public, anon;
revoke all on function public.pena_expulsar(uuid, uuid) from public, anon;
revoke all on function public.pena_ceder_admin(uuid, uuid) from public, anon;
grant execute on function public.amistad_solicitar(uuid) to authenticated;
grant execute on function public.amistad_responder(uuid, boolean) to authenticated;
grant execute on function public.amistad_cancelar(uuid) to authenticated;
grant execute on function public.amistad_eliminar(uuid) to authenticated;
grant execute on function public.bloquear(uuid) to authenticated;
grant execute on function public.desbloquear(uuid) to authenticated;
grant execute on function public.conversacion_abrir(uuid) to authenticated;
grant execute on function public.invitacion_partido_enviar(uuid, uuid) to authenticated;
grant execute on function public.invitacion_partido_responder(uuid, boolean) to authenticated;
grant execute on function public.apuntarse_partido(uuid) to authenticated;
grant execute on function public.pena_crear(text, text, text, text, text) to authenticated;
grant execute on function public.pena_invitar(uuid, uuid) to authenticated;
grant execute on function public.pena_invitaciones_mias() to authenticated;
grant execute on function public.pena_invitacion_responder(uuid, boolean) to authenticated;
grant execute on function public.pena_codigo_crear(uuid) to authenticated;
grant execute on function public.pena_info_codigo(text) to authenticated;
grant execute on function public.pena_unirse_codigo(text) to authenticated;
grant execute on function public.pena_salir(uuid) to authenticated;
grant execute on function public.pena_expulsar(uuid, uuid) to authenticated;
grant execute on function public.pena_ceder_admin(uuid, uuid) to authenticated;
revoke all on function public.pena_tras_baja() from public, anon, authenticated;
revoke all on function public.pena_avisos_partido() from public, anon, authenticated;

-- ============================================================================
-- 9. Realtime
-- ============================================================================

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['amistades', 'solicitudes_amistad', 'invitaciones_partido', 'conversaciones', 'penas', 'pena_miembros', 'pena_invitaciones'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
