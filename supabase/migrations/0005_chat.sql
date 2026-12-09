-- Palazo · migración 0005: chat del partido abierto y del torneo.
-- Ejecutar DESPUÉS de 0001-0004. Idempotente y aditiva: se puede ejecutar varias veces.
--
-- Modelo:
--   * Una "sala" es un partido abierto (open_matches) O un torneo (tournaments): chat_mensajes tiene dos FK nulables con
--     check de que exactamente una está rellena (se conserva el borrado en cascada).
--   * Participantes de un partido abierto: el creador + los jugadores con estado 'jugador' (los que solo han pedido plaza,
--     'solicitud', NO entran). Participantes de un torneo: el organizador + los inscritos (jugador y compañero de pareja).
--   * Solo se lee y se escribe siendo participante. No se edita. Borrar = borrado lógico (RPC chat_borrar): el autor su
--     mensaje; el creador del partido / organizador del torneo cualquiera. El texto se vacía en el servidor.
--   * Límite anti-spam: 20 mensajes por minuto y usuario (error con código CH429).
--   * Leídos: chat_leidos (usuario, sala, leido_hasta) + RPC chat_marcar_leido / chat_no_leidos.
--   * Avisos push: nueva preferencia "mensajes"; el trigger encola un aviso a los demás participantes con freno de 2 min.

-- ============================================================================
-- 1. Tablas
-- ============================================================================

create table if not exists public.chat_mensajes (
  id         uuid primary key default gen_random_uuid(),
  partido_id uuid references public.open_matches (id) on delete cascade,
  torneo_id  uuid references public.tournaments (id) on delete cascade,
  autor      uuid not null references public.profiles (id) on delete cascade,
  texto      text not null default '' check (char_length(texto) <= 500),
  borrado    boolean not null default false,
  creado_en  timestamptz not null default clock_timestamp(),
  check ((partido_id is not null)::int + (torneo_id is not null)::int = 1),
  check (borrado or char_length(texto) >= 1)
);
create index if not exists chat_mensajes_partido_idx on public.chat_mensajes (partido_id, creado_en) where partido_id is not null;
create index if not exists chat_mensajes_torneo_idx on public.chat_mensajes (torneo_id, creado_en) where torneo_id is not null;
create index if not exists chat_mensajes_autor_idx on public.chat_mensajes (autor, creado_en desc);
alter table public.chat_mensajes enable row level security;

create table if not exists public.chat_leidos (
  usuario     uuid not null references public.profiles (id) on delete cascade,
  partido_id  uuid references public.open_matches (id) on delete cascade,
  torneo_id   uuid references public.tournaments (id) on delete cascade,
  leido_hasta timestamptz not null default clock_timestamp(),
  check ((partido_id is not null)::int + (torneo_id is not null)::int = 1)
);
create unique index if not exists chat_leidos_sala_idx on public.chat_leidos (usuario, (coalesce(partido_id, torneo_id)));
alter table public.chat_leidos enable row level security;

-- Preferencia de avisos "Mensajes del chat" (por defecto activada).
alter table public.push_preferencias add column if not exists mensajes boolean not null default true;

-- ============================================================================
-- 2. Funciones de permisos
-- ============================================================================

create or replace function public.chat_es_participante(p_partido uuid, p_torneo uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_usuario is null then false
    when p_partido is not null then exists (
      select 1 from public.open_matches o
      where o.id = p_partido
        and (o.creador = p_usuario
             or exists (select 1 from public.open_match_players p
                        where p.partido_id = o.id and p.jugador_id = p_usuario and p.estado = 'jugador')))
    when p_torneo is not null then exists (
      select 1 from public.tournaments t
      where t.id = p_torneo
        and (t.creador = p_usuario
             or exists (select 1 from public.tournament_entries e
                        where e.torneo_id = t.id and (e.jugador_id = p_usuario or e.companero_id = p_usuario))))
    else false end;
$$;

create or replace function public.chat_es_moderador(p_partido uuid, p_torneo uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_usuario is null then false
    when p_partido is not null then exists (select 1 from public.open_matches o where o.id = p_partido and o.creador = p_usuario)
    when p_torneo is not null then exists (select 1 from public.tournaments t where t.id = p_torneo and t.creador = p_usuario)
    else false end;
$$;

-- ============================================================================
-- 3. Políticas y privilegios
-- ============================================================================

drop policy if exists chat_mensajes_select on public.chat_mensajes;
create policy chat_mensajes_select on public.chat_mensajes for select to authenticated
  using (public.chat_es_participante(partido_id, torneo_id, auth.uid()));

drop policy if exists chat_mensajes_insert on public.chat_mensajes;
create policy chat_mensajes_insert on public.chat_mensajes for insert to authenticated
  with check (autor = auth.uid() and borrado = false and public.chat_es_participante(partido_id, torneo_id, auth.uid()));
-- Sin políticas de update/delete: no se edita y el borrado va por chat_borrar().

drop policy if exists chat_leidos_select on public.chat_leidos;
create policy chat_leidos_select on public.chat_leidos for select to authenticated using (usuario = auth.uid());
-- Sin políticas de escritura: solo chat_marcar_leido().

revoke all on public.chat_mensajes, public.chat_leidos from anon, authenticated;
grant select, insert on public.chat_mensajes to authenticated;
grant select on public.chat_leidos to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.chat_mensajes, public.chat_leidos to service_role;
  end if;
end;
$$;

-- ============================================================================
-- 4. Validación y límite anti-spam (antes de insertar)
-- ============================================================================

create or replace function public.chat_antes_insertar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.texto := btrim(coalesce(new.texto, ''));
  if char_length(new.texto) = 0 then raise exception 'chat_vacio' using errcode = 'CH422'; end if;
  if char_length(new.texto) > 500 then raise exception 'chat_largo' using errcode = 'CH413'; end if;
  if (select count(*) from public.chat_mensajes where autor = new.autor and creado_en > clock_timestamp() - interval '1 minute') >= 20 then
    raise exception 'chat_limite' using errcode = 'CH429';
  end if;
  return new;
end;
$$;

drop trigger if exists chat_mensajes_antes on public.chat_mensajes;
create trigger chat_mensajes_antes before insert on public.chat_mensajes
  for each row execute function public.chat_antes_insertar();

-- ============================================================================
-- 5. RPC: borrar, marcar leído, no leídos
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
  if m.autor <> v_yo and not public.chat_es_moderador(m.partido_id, m.torneo_id, v_yo) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  if m.autor = v_yo and not public.chat_es_participante(m.partido_id, m.torneo_id, v_yo) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  update public.chat_mensajes set borrado = true, texto = '' where id = p_mensaje;
end;
$$;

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
  on conflict (usuario, (coalesce(partido_id, torneo_id))) do update set leido_hasta = clock_timestamp();
end;
$$;

-- Mensajes sin leer (de otros, no borrados) en cada sala donde participo. Solo devuelve salas con algo sin leer.
create or replace function public.chat_no_leidos()
returns table (partido_id uuid, torneo_id uuid, no_leidos integer)
language sql
stable
security definer
set search_path = public
as $$
  with yo as (select auth.uid() as id),
  salas as (
    select o.id as partido_id, null::uuid as torneo_id from public.open_matches o, yo
      where o.eliminado_en is null and o.fecha > now() - interval '30 days'
        and (o.creador = yo.id or exists (select 1 from public.open_match_players p
              where p.partido_id = o.id and p.jugador_id = yo.id and p.estado = 'jugador'))
    union all
    select null::uuid, t.id from public.tournaments t, yo
      where t.eliminado_en is null and t.fecha > now() - interval '60 days'
        and (t.creador = yo.id or exists (select 1 from public.tournament_entries e
              where e.torneo_id = t.id and (e.jugador_id = yo.id or e.companero_id = yo.id)))
  )
  select s.partido_id, s.torneo_id, count(m.id)::integer
  from salas s
  join public.chat_mensajes m
    on m.partido_id is not distinct from s.partido_id and m.torneo_id is not distinct from s.torneo_id
  cross join yo
  left join public.chat_leidos l
    on l.usuario = yo.id and coalesce(l.partido_id, l.torneo_id) = coalesce(s.partido_id, s.torneo_id)
  where yo.id is not null and m.autor <> yo.id and not m.borrado
    and m.creado_en > coalesce(l.leido_hasta, '-infinity'::timestamptz)
  group by s.partido_id, s.torneo_id;
$$;

revoke all on function public.chat_borrar(uuid) from public, anon;
revoke all on function public.chat_marcar_leido(uuid, uuid) from public, anon;
revoke all on function public.chat_no_leidos() from public, anon;
grant execute on function public.chat_borrar(uuid) to authenticated;
grant execute on function public.chat_marcar_leido(uuid, uuid) to authenticated;
grant execute on function public.chat_no_leidos() to authenticated;

-- Las RLS usan estas funciones: authenticated debe poder ejecutarlas; las de trigger no.
revoke all on function public.chat_es_participante(uuid, uuid, uuid) from public, anon;
revoke all on function public.chat_es_moderador(uuid, uuid, uuid) from public, anon;
grant execute on function public.chat_es_participante(uuid, uuid, uuid) to authenticated;
grant execute on function public.chat_es_moderador(uuid, uuid, uuid) to authenticated;
revoke all on function public.chat_antes_insertar() from public, anon, authenticated;

-- ============================================================================
-- 6. Avisos push
-- ============================================================================

-- push_encolar con el tipo nuevo 'mensajes' (misma firma que en 0004).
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
                     when 'mensajes' then mensajes else true end
    into v_activo from public.push_preferencias where usuario = p_usuario;
  if coalesce(v_activo, true) is not true then return; end if;
  insert into public.notificaciones_cola (usuario, titulo, cuerpo, url, etiqueta)
  values (p_usuario, left(p_titulo, 120), left(coalesce(p_cuerpo, ''), 300), coalesce(p_url, '#/inicio'), left(p_etiqueta, 100));
end;
$$;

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
begin
  if new.borrado then return new; end if;
  if new.partido_id is not null then
    select fecha into v_fecha from public.open_matches where id = new.partido_id;
    v_sala := 'Partido del ' || v_dias[extract(dow from v_fecha at time zone 'Europe/Madrid')::int + 1]
              || ' ' || to_char(v_fecha at time zone 'Europe/Madrid', 'HH24:MI');
    v_url := '#/chat/p/' || new.partido_id;
    v_etiqueta := 'chat-p-' || new.partido_id;
  else
    select nombre into v_sala from public.tournaments where id = new.torneo_id;
    v_url := '#/chat/t/' || new.torneo_id;
    v_etiqueta := 'chat-t-' || new.torneo_id;
  end if;
  select nombre || coalesce(' ' || nullif(left(apellidos, 1), '') || '.', '') into v_autor from public.profiles where id = new.autor;
  v_titulo := coalesce(v_autor, 'Alguien') || ' en ' || coalesce(v_sala, 'el chat');
  v_cuerpo := case when char_length(new.texto) > 140 then left(new.texto, 139) || '…' else new.texto end;

  for v_dest in
    select distinct u from (
      select creador as u from public.open_matches where id = new.partido_id
      union all select jugador_id from public.open_match_players where partido_id = new.partido_id and estado = 'jugador'
      union all select creador from public.tournaments where id = new.torneo_id
      union all select jugador_id from public.tournament_entries where torneo_id = new.torneo_id
      union all select companero_id from public.tournament_entries where torneo_id = new.torneo_id and companero_id is not null) x
    where u is not null and u <> new.autor
  loop
    -- Freno: como mucho un aviso por sala y usuario cada 2 minutos mientras no haya leído la sala.
    select max(creado_en) into v_ultimo from public.notificaciones_cola where usuario = v_dest and etiqueta = v_etiqueta;
    if v_ultimo is not null and v_ultimo > now() - interval '2 minutes' then
      select leido_hasta into v_leido from public.chat_leidos
        where usuario = v_dest and coalesce(partido_id, torneo_id) = coalesce(new.partido_id, new.torneo_id);
      if v_leido is null or v_leido < v_ultimo then continue; end if;
    end if;
    perform public.push_encolar(v_dest, 'mensajes', v_titulo, v_cuerpo, v_url, v_etiqueta);
    v_hay := true;
  end loop;
  if v_hay then perform public.push_disparar(); end if;
  return new;
end;
$$;

drop trigger if exists chat_mensajes_push on public.chat_mensajes;
create trigger chat_mensajes_push after insert on public.chat_mensajes
  for each row execute function public.chat_avisos();

revoke all on function public.push_encolar(uuid, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.chat_avisos() from public, anon, authenticated;

-- ============================================================================
-- 7. Realtime
-- ============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_mensajes') then
      alter publication supabase_realtime add table public.chat_mensajes;
    end if;
  end if;
end;
$$;
