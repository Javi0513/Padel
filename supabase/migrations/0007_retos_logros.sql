-- Palazo · migración 0007: retos entre jugadores y logros (medallas).
-- Ejecutar DESPUÉS de 0001-0006. Idempotente y aditiva: se puede ejecutar varias veces.
-- (No vuelvas a ejecutar 0004, 0005 ni 0006 después de 0007: devolverían push_encolar / pena_avisos_partido a su versión anterior;
--  si ocurre, ejecuta 0007 otra vez.)
--
-- Modelo:
--   * Quién puede retar a quién: amigos, o miembros de una misma peña (sin bloqueos). Lo mismo para elegir compañero.
--   * Retos: retos (retador, retado, fecha opcional, club opcional, tipo, mensaje, peña opcional) y reto_plazas (las cuatro plazas:
--     retador y retado son las principales; cada uno invita a su compañero, que debe aceptar su plaza). Estados:
--       propuesto -> (contrapropuesta) -> abierto -> confirmado -> jugado   |   rechazado / cancelado / caducado
--     Al quedar las cuatro plazas aceptadas y con fecha futura, el reto pasa a «confirmado» y se crea un partido abierto COMPLETO
--     (open_matches + open_match_players), con el chat de partido de 0005. Tras jugar, el resultado se registra con el flujo normal
--     (registrar_partido -> confirmación de la pareja rival, 0003) y el reto queda enlazado al partido (match_id): un disparador lo
--     hace solo cuando coinciden las dos parejas, o la propia app con reto_enlazar_partido. Quién ganó el reto sale de ese partido.
--     Todo se escribe con funciones security definer; los clientes solo leen los retos en los que participan.
--     Un reto sin respuesta caduca a los 7 días; si tenía fecha y pasó sin completarse, también (pg_cron, retos_caducar).
--   * Logros: logros_usuario (usuario, logro, nivel, fecha). Solo se escribe con logros_sincronizar(), que NO recibe datos del
--     cliente: recalcula en el servidor cada logro validable (partidos confirmados, torneos, peñas, amistades y retos) y guarda lo
--     que cumple. Los logros que el servidor no puede comprobar (campeón de torneo, emitir en directo, grabar un partido) no se
--     guardan aquí: solo se muestran en el dispositivo del propio jugador. Lectura: cualquier usuario autenticado (perfiles ajenos).
--   * Avisos push: preferencia nueva «retos_logros» (por defecto activada) para retos (recibido, aceptado, rechazado, confirmado,
--     caducado...) y logros desbloqueados.

-- ============================================================================
-- 1. Tablas
-- ============================================================================

create table if not exists public.retos (
  id              uuid primary key default gen_random_uuid(),
  retador         uuid not null references public.profiles (id) on delete cascade,
  retado          uuid not null references public.profiles (id) on delete cascade,
  fecha           timestamptz,
  fecha_propuesta timestamptz,
  club            text check (club is null or char_length(club) between 1 and 120),
  tipo            text not null default 'competitivo' check (tipo in ('amistoso', 'competitivo')),
  mensaje         text not null default '' check (char_length(mensaje) <= 140),
  pena_id         uuid references public.penas (id) on delete set null,
  revancha_de     uuid references public.retos (id) on delete set null,
  estado          text not null default 'propuesto'
                  check (estado in ('propuesto', 'contrapropuesta', 'abierto', 'confirmado', 'jugado', 'rechazado', 'cancelado', 'caducado')),
  partido_id      uuid references public.open_matches (id) on delete set null,
  match_id        uuid references public.matches (id) on delete set null,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  check (retador <> retado)
);
create index if not exists retos_retador_idx on public.retos (retador);
create index if not exists retos_retado_idx on public.retos (retado);
create index if not exists retos_estado_idx on public.retos (estado) where estado in ('propuesto', 'contrapropuesta', 'abierto', 'confirmado');
alter table public.retos enable row level security;

create table if not exists public.reto_plazas (
  reto_id    uuid not null references public.retos (id) on delete cascade,
  usuario    uuid not null references public.profiles (id) on delete cascade,
  lado       text not null check (lado in ('A', 'B')),
  principal  boolean not null default false,
  estado     text not null default 'pendiente' check (estado in ('pendiente', 'aceptado', 'rechazado')),
  creado_en  timestamptz not null default now(),
  primary key (reto_id, usuario)
);
create index if not exists reto_plazas_usuario_idx on public.reto_plazas (usuario);
-- Una plaza principal por lado y un solo compañero vigente (no rechazado) por lado.
create unique index if not exists reto_plazas_principal_idx on public.reto_plazas (reto_id, lado) where principal;
create unique index if not exists reto_plazas_companero_idx on public.reto_plazas (reto_id, lado) where not principal and estado <> 'rechazado';
alter table public.reto_plazas enable row level security;

create table if not exists public.logros_usuario (
  usuario          uuid not null references public.profiles (id) on delete cascade,
  logro            text not null check (char_length(logro) between 1 and 40),
  nivel            text not null check (nivel in ('unico', 'bronce', 'plata', 'oro')),
  desbloqueado_en  timestamptz not null default now(),
  primary key (usuario, logro, nivel)
);
alter table public.logros_usuario enable row level security;

-- Preferencia de avisos nueva
alter table public.push_preferencias add column if not exists retos_logros boolean not null default true;

-- ============================================================================
-- 2. Permisos y RLS (los clientes solo leen)
-- ============================================================================

create or replace function public.es_implicado_reto(p_reto uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and exists (select 1 from public.reto_plazas where reto_id = p_reto and usuario = p_usuario);
$$;

drop policy if exists retos_select on public.retos;
create policy retos_select on public.retos for select to authenticated using (public.es_implicado_reto(id, auth.uid()));
drop policy if exists reto_plazas_select on public.reto_plazas;
create policy reto_plazas_select on public.reto_plazas for select to authenticated using (public.es_implicado_reto(reto_id, auth.uid()));
drop policy if exists logros_usuario_select on public.logros_usuario;
create policy logros_usuario_select on public.logros_usuario for select to authenticated using (true);

revoke insert, update, delete, truncate on public.retos from public, anon, authenticated;
revoke insert, update, delete, truncate on public.reto_plazas from public, anon, authenticated;
revoke insert, update, delete, truncate on public.logros_usuario from public, anon, authenticated;
revoke all on public.retos, public.reto_plazas, public.logros_usuario from anon;
grant select on public.retos, public.reto_plazas, public.logros_usuario to authenticated;

-- ============================================================================
-- 3. Avisos push: preferencia «retos_logros» (tipos 'retos' y 'logros')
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
                     when 'mensajes' then mensajes when 'amigos' then amigos when 'retos' then retos_logros when 'logros' then retos_logros else true end
    into v_activo from public.push_preferencias where usuario = p_usuario;
  if coalesce(v_activo, true) is not true then return; end if;
  insert into public.notificaciones_cola (usuario, titulo, cuerpo, url, etiqueta)
  values (p_usuario, left(p_titulo, 120), left(coalesce(p_cuerpo, ''), 300), coalesce(p_url, '#/inicio'), left(p_etiqueta, 100));
end;
$$;
revoke all on function public.push_encolar(uuid, text, text, text, text, text) from public, anon, authenticated;

-- ¿Se pueden retar? Amigos, o miembros de una misma peña (y sin bloqueo entre ellos).
create or replace function public.reto_pueden(p_x uuid, p_y uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_x is not null and p_y is not null and p_x <> p_y and not public.hay_bloqueo(p_x, p_y)
     and (public.son_amigos(p_x, p_y)
          or exists (select 1 from public.pena_miembros a join public.pena_miembros b on a.pena_id = b.pena_id where a.usuario = p_x and b.usuario = p_y));
$$;
revoke all on function public.reto_pueden(uuid, uuid) from public, anon, authenticated;

-- Aviso de un reto (etiqueta: agrupa por reto y motivo)
create or replace function public.reto_aviso(p_reto uuid, p_usuario uuid, p_titulo text, p_cuerpo text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.push_encolar(p_usuario, 'retos', p_titulo, p_cuerpo, '#/reto/' || p_reto, 'reto-' || p_reto || '-' || p_motivo);
end;
$$;
revoke all on function public.reto_aviso(uuid, uuid, text, text, text) from public, anon, authenticated;

-- Los partidos creados por un reto no avisan a toda la peña (ya lo saben los cuatro).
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
  if coalesce(current_setting('palazo.reto', true), '') = '1' then return new; end if;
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
revoke all on function public.pena_avisos_partido() from public, anon, authenticated;

-- ============================================================================
-- 4. Funciones internas de los retos
-- ============================================================================

-- Lado ('A' o 'B' del reto) que ganó el partido enlazado, solo si el resultado está confirmado.
create or replace function public.reto_lado_ganador(p_reto uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r public.retos;
  m public.matches;
  v_lado_a1 text;
begin
  select * into r from public.retos where id = p_reto;
  if not found or r.match_id is null then return null; end if;
  select * into m from public.matches where id = r.match_id and estado = 'confirmado' and ganador is not null and eliminado_en is null;
  if not found then return null; end if;
  select lado into v_lado_a1 from public.reto_plazas where reto_id = p_reto and usuario = m.a1;
  if v_lado_a1 is null then return null; end if;
  if m.ganador = 'A' then return v_lado_a1; end if;
  return case v_lado_a1 when 'A' then 'B' else 'A' end;
end;
$$;
revoke all on function public.reto_lado_ganador(uuid) from public, anon, authenticated;

-- ¿Coinciden las dos parejas del partido con las del reto? (cuatro plazas aceptadas, cada lado = una pareja del partido)
create or replace function public.reto_coincide_partido(p_reto uuid, p_a1 uuid, p_a2 uuid, p_b1 uuid, p_b2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (select count(*) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado') = 4
     and (select count(distinct lado) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado' and usuario in (p_a1, p_a2)) = 1
     and (select count(distinct lado) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado' and usuario in (p_b1, p_b2)) = 1
     and (select count(*) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado' and usuario in (p_a1, p_a2, p_b1, p_b2)) = 4
     and (select max(lado) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado' and usuario in (p_a1, p_a2))
         <> (select max(lado) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado' and usuario in (p_b1, p_b2));
$$;
revoke all on function public.reto_coincide_partido(uuid, uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- Si están las cuatro plazas y hay fecha futura: el reto queda confirmado y se crea el partido (abierto y completo).
create or replace function public.reto_evaluar(p_reto uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.retos;
  v_partido uuid;
  v_lat numeric;
  v_lon numeric;
  v_u uuid;
begin
  select * into r from public.retos where id = p_reto for update;
  if not found or r.estado <> 'abierto' or r.fecha is null or r.fecha <= now() then return; end if;
  if (select count(*) from public.reto_plazas where reto_id = p_reto and estado = 'aceptado') <> 4 then return; end if;
  select coalesce(lat, 40.4), coalesce(lon, -3.7) into v_lat, v_lon from public.profiles where id = r.retador;
  perform set_config('palazo.reto', '1', true);
  insert into public.open_matches (creador, fecha, club, lat, lon, nivel_min, nivel_max, tipo, pena_id)
  values (r.retador, r.fecha, coalesce(r.club, 'Club por decidir'), coalesce(v_lat, 40.4), coalesce(v_lon, -3.7), 1, 7, r.tipo, r.pena_id)
  returning id into v_partido;
  perform set_config('palazo.reto', '', true);
  insert into public.open_match_players (partido_id, jugador_id, estado)
  select v_partido, usuario, 'jugador' from public.reto_plazas where reto_id = p_reto and estado = 'aceptado'
  on conflict (partido_id, jugador_id) do update set estado = 'jugador';
  update public.retos set estado = 'confirmado', partido_id = v_partido, actualizado_en = now() where id = p_reto;
  for v_u in select usuario from public.reto_plazas where reto_id = p_reto and estado = 'aceptado' loop
    perform public.reto_aviso(p_reto, v_u, 'Reto confirmado',
      to_char(r.fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || ' · ' || coalesce(r.club, 'club por decidir') || '. Ya tenéis chat del partido.', 'confirmado');
  end loop;
  perform public.push_disparar();
end;
$$;
revoke all on function public.reto_evaluar(uuid) from public, anon, authenticated;

-- ============================================================================
-- 5. Funciones de los retos (las llama la app)
-- ============================================================================

create or replace function public.reto_crear(
  p_retado uuid, p_companero uuid default null, p_fecha timestamptz default null, p_club text default null,
  p_tipo text default 'competitivo', p_mensaje text default '', p_pena uuid default null, p_revancha_de uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_id uuid;
  v_club text := nullif(btrim(coalesce(p_club, '')), '');
  v_msg text := btrim(coalesce(p_mensaje, ''));
  v_rev public.retos;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_retado is null or p_retado = v_yo then raise exception 'no_permitido' using errcode = '42501'; end if;
  if not public.reto_pueden(v_yo, p_retado) then raise exception 'no_permitido' using errcode = '42501'; end if;
  if p_companero is not null then
    if p_companero in (v_yo, p_retado) or not public.reto_pueden(v_yo, p_companero) or public.hay_bloqueo(p_retado, p_companero) then
      raise exception 'no_permitido' using errcode = '42501';
    end if;
  end if;
  if p_tipo not in ('amistoso', 'competitivo') then raise exception 'tipo_invalido' using errcode = '22023'; end if;
  if char_length(v_msg) > 140 then raise exception 'mensaje_largo' using errcode = '22023'; end if;
  if v_club is not null and char_length(v_club) > 120 then raise exception 'club_invalido' using errcode = '22023'; end if;
  if p_fecha is not null and p_fecha <= now() then raise exception 'fecha_pasada' using errcode = '22023'; end if;
  if p_pena is not null then
    if not public.es_miembro_pena(p_pena, v_yo) or not public.es_miembro_pena(p_pena, p_retado)
       or (p_companero is not null and not public.es_miembro_pena(p_pena, p_companero)) then
      raise exception 'no_miembro' using errcode = '42501';
    end if;
  end if;
  if exists (select 1 from public.retos where retador = v_yo and retado = p_retado and estado in ('propuesto', 'contrapropuesta')) then
    raise exception 'reto_duplicado' using errcode = '23505';
  end if;
  if (select count(*) from public.retos where retador = v_yo and estado in ('propuesto', 'contrapropuesta')) >= 20 then
    raise exception 'demasiados_retos' using errcode = '54000';
  end if;
  if p_revancha_de is not null then
    select * into v_rev from public.retos where id = p_revancha_de;
    if not found or v_rev.estado <> 'jugado' or not public.es_implicado_reto(v_rev.id, v_yo)
       or public.reto_lado_ganador(v_rev.id) is distinct from (select case lado when 'A' then 'B' else 'A' end from public.reto_plazas where reto_id = v_rev.id and usuario = v_yo)
       or exists (select 1 from public.retos x where x.revancha_de = p_revancha_de and x.estado not in ('rechazado', 'cancelado', 'caducado')) then
      raise exception 'revancha_invalida' using errcode = '22023';
    end if;
  end if;

  insert into public.retos (retador, retado, fecha, club, tipo, mensaje, pena_id, revancha_de)
  values (v_yo, p_retado, p_fecha, v_club, p_tipo, v_msg, p_pena, p_revancha_de) returning id into v_id;
  insert into public.reto_plazas (reto_id, usuario, lado, principal, estado) values (v_id, v_yo, 'A', true, 'aceptado');
  insert into public.reto_plazas (reto_id, usuario, lado, principal, estado) values (v_id, p_retado, 'B', true, 'pendiente');
  if p_companero is not null then
    insert into public.reto_plazas (reto_id, usuario, lado, principal, estado) values (v_id, p_companero, 'A', false, 'pendiente');
    perform public.reto_aviso(v_id, p_companero, 'Te invitan a un reto', public.push_nombre(v_yo) || ' te quiere de compañero en un reto.', 'plaza');
  end if;
  perform public.reto_aviso(v_id, p_retado, 'Te han retado',
    public.push_nombre(v_yo) || ' te reta' || case when p_fecha is not null then ' para el ' || to_char(p_fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') else ' (fecha a convenir)' end || '.', 'recibido');
  perform public.push_disparar();
  return v_id;
end;
$$;

-- El retado acepta o rechaza.
create or replace function public.reto_responder(p_reto uuid, p_aceptar boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or r.retado <> v_yo or r.estado <> 'propuesto' then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  if r.fecha is not null and r.fecha <= now() then
    update public.retos set estado = 'caducado', actualizado_en = now() where id = r.id;
    raise exception 'reto_caducado' using errcode = '22023';
  end if;
  if not p_aceptar then
    update public.reto_plazas set estado = 'rechazado' where reto_id = r.id and usuario = v_yo;
    update public.retos set estado = 'rechazado', actualizado_en = now() where id = r.id;
    perform public.reto_aviso(r.id, r.retador, 'Reto rechazado', public.push_nombre(v_yo) || ' ha rechazado tu reto.', 'rechazado');
    perform public.push_disparar();
    return 'rechazado';
  end if;
  update public.reto_plazas set estado = 'aceptado' where reto_id = r.id and usuario = v_yo;
  update public.retos set estado = 'abierto', actualizado_en = now() where id = r.id;
  perform public.reto_aviso(r.id, r.retador, 'Reto aceptado', public.push_nombre(v_yo) || ' ha aceptado tu reto.', 'aceptado');
  perform public.reto_evaluar(r.id);
  perform public.push_disparar();
  return (select estado from public.retos where id = r.id);
end;
$$;

-- El retado propone otra hora.
create or replace function public.reto_proponer_hora(p_reto uuid, p_fecha timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or r.retado <> v_yo or r.estado <> 'propuesto' then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  if p_fecha is null or p_fecha <= now() then raise exception 'fecha_pasada' using errcode = '22023'; end if;
  update public.retos set estado = 'contrapropuesta', fecha_propuesta = p_fecha, actualizado_en = now() where id = r.id;
  perform public.reto_aviso(r.id, r.retador, 'Te proponen otra hora',
    public.push_nombre(v_yo) || ' propone el ' || to_char(p_fecha at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || '.', 'hora');
  perform public.push_disparar();
end;
$$;

-- El retador acepta o rechaza la hora propuesta.
create or replace function public.reto_responder_hora(p_reto uuid, p_aceptar boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or r.retador <> v_yo or r.estado <> 'contrapropuesta' or r.fecha_propuesta is null then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  if not p_aceptar or r.fecha_propuesta <= now() then
    update public.retos set estado = 'cancelado', fecha_propuesta = null, actualizado_en = now() where id = r.id;
    perform public.reto_aviso(r.id, r.retado, 'Reto cancelado', public.push_nombre(v_yo) || ' no puede en esa hora y ha cancelado el reto.', 'cancelado');
    perform public.push_disparar();
    return 'cancelado';
  end if;
  update public.reto_plazas set estado = 'aceptado' where reto_id = r.id and usuario = r.retado;
  update public.retos set estado = 'abierto', fecha = r.fecha_propuesta, fecha_propuesta = null, actualizado_en = now() where id = r.id;
  perform public.reto_aviso(r.id, r.retado, 'Hora aceptada', public.push_nombre(v_yo) || ' ha aceptado tu hora.', 'aceptado');
  perform public.reto_evaluar(r.id);
  perform public.push_disparar();
  return (select estado from public.retos where id = r.id);
end;
$$;

-- Fija la fecha (y el club) de un reto aceptado «a convenir».
create or replace function public.reto_fijar_fecha(p_reto uuid, p_fecha timestamptz, p_club text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
  v_club text := nullif(btrim(coalesce(p_club, '')), '');
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or v_yo not in (r.retador, r.retado) or r.estado <> 'abierto' or r.fecha is not null then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  if p_fecha is null or p_fecha <= now() then raise exception 'fecha_pasada' using errcode = '22023'; end if;
  if v_club is not null and char_length(v_club) > 120 then raise exception 'club_invalido' using errcode = '22023'; end if;
  update public.retos set fecha = p_fecha, club = coalesce(v_club, club), actualizado_en = now() where id = r.id;
  perform public.reto_evaluar(r.id);
  perform public.push_disparar();
end;
$$;

-- Invita a un compañero: el retador a su pareja (A) y el retado, una vez aceptado, a la suya (B).
create or replace function public.reto_invitar(p_reto uuid, p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
  v_lado text;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or r.estado not in ('propuesto', 'contrapropuesta', 'abierto') then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  if v_yo = r.retador then v_lado := 'A';
  elsif v_yo = r.retado and r.estado = 'abierto' then v_lado := 'B';
  else raise exception 'sin_permiso' using errcode = '42501'; end if;
  if p_usuario is null or p_usuario in (r.retador, r.retado) or not public.reto_pueden(v_yo, p_usuario)
     or public.hay_bloqueo(case when v_lado = 'A' then r.retado else r.retador end, p_usuario) then
    raise exception 'no_permitido' using errcode = '42501';
  end if;
  if r.pena_id is not null and not public.es_miembro_pena(r.pena_id, p_usuario) then raise exception 'no_miembro' using errcode = '42501'; end if;
  if exists (select 1 from public.reto_plazas where reto_id = r.id and lado = v_lado and not principal and estado <> 'rechazado') then
    raise exception 'plaza_ocupada' using errcode = '23505';
  end if;
  if exists (select 1 from public.reto_plazas where reto_id = r.id and usuario = p_usuario and (principal or estado <> 'rechazado')) then
    raise exception 'plaza_ocupada' using errcode = '23505';
  end if;
  insert into public.reto_plazas (reto_id, usuario, lado, principal, estado) values (r.id, p_usuario, v_lado, false, 'pendiente')
  on conflict (reto_id, usuario) do update set estado = 'pendiente', lado = excluded.lado;
  update public.retos set actualizado_en = now() where id = r.id;
  perform public.reto_aviso(r.id, p_usuario, 'Te invitan a un reto', public.push_nombre(v_yo) || ' te quiere de compañero en un reto.', 'plaza');
  perform public.push_disparar();
end;
$$;

-- El compañero invitado acepta o rechaza su plaza.
create or replace function public.reto_responder_plaza(p_reto uuid, p_aceptar boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
  pl public.reto_plazas;
  v_principal uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or r.estado not in ('propuesto', 'contrapropuesta', 'abierto') then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  select * into pl from public.reto_plazas where reto_id = r.id and usuario = v_yo and not principal and estado = 'pendiente';
  if not found then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  update public.reto_plazas set estado = case when p_aceptar then 'aceptado' else 'rechazado' end where reto_id = r.id and usuario = v_yo;
  update public.retos set actualizado_en = now() where id = r.id;
  select usuario into v_principal from public.reto_plazas where reto_id = r.id and lado = pl.lado and principal;
  perform public.reto_aviso(r.id, v_principal, case when p_aceptar then 'Compañero confirmado' else 'Compañero rechazado' end,
    public.push_nombre(v_yo) || case when p_aceptar then ' acepta jugar el reto contigo.' else ' no puede jugar el reto.' end, 'plaza-resp');
  perform public.reto_evaluar(r.id);
  perform public.push_disparar();
  return case when p_aceptar then 'aceptado' else 'rechazado' end;
end;
$$;

create or replace function public.reto_cancelar(p_reto uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
  v_u uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or r.estado not in ('propuesto', 'contrapropuesta', 'abierto', 'confirmado') then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  if not (v_yo = r.retador or (v_yo = r.retado and r.estado in ('abierto', 'confirmado'))) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  update public.retos set estado = 'cancelado', actualizado_en = now() where id = r.id;
  if r.partido_id is not null then
    update public.open_matches set eliminado_en = now() where id = r.partido_id and eliminado_en is null;
  end if;
  for v_u in select usuario from public.reto_plazas where reto_id = r.id and usuario <> v_yo and estado <> 'rechazado' loop
    perform public.reto_aviso(r.id, v_u, 'Reto cancelado', public.push_nombre(v_yo) || ' ha cancelado el reto.', 'cancelado');
  end loop;
  perform public.push_disparar();
end;
$$;

-- Enlaza el reto con el partido registrado (mismas dos parejas, registrado después de crearse el reto).
create or replace function public.reto_enlazar_partido(p_reto uuid, p_match uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  r public.retos;
  m public.matches;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into r from public.retos where id = p_reto for update;
  if not found or not public.es_implicado_reto(r.id, v_yo) or r.estado not in ('confirmado', 'jugado') then raise exception 'reto_inexistente' using errcode = 'P0002'; end if;
  select * into m from public.matches where id = p_match and eliminado_en is null and estado <> 'anulado';
  if not found or not public.reto_coincide_partido(r.id, m.a1, m.a2, m.b1, m.b2) or m.creado < r.creado_en then
    raise exception 'partido_no_coincide' using errcode = '22023';
  end if;
  if r.match_id = m.id then return; end if;
  if r.match_id is not null and exists (select 1 from public.matches x where x.id = r.match_id and x.estado <> 'anulado' and x.eliminado_en is null) then
    raise exception 'reto_ya_enlazado' using errcode = '23505';
  end if;
  update public.retos set match_id = m.id, estado = 'jugado', actualizado_en = now() where id = r.id;
end;
$$;

-- Enlace automático al registrarse un partido con las mismas dos parejas que un reto confirmado.
create or replace function public.reto_enlace_automatico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reto uuid;
begin
  select r.id into v_reto from public.retos r
   where r.estado = 'confirmado' and r.creado_en <= new.creado
     and public.reto_coincide_partido(r.id, new.a1, new.a2, new.b1, new.b2)
   order by r.fecha limit 1;
  if v_reto is not null then
    update public.retos set match_id = new.id, estado = 'jugado', actualizado_en = now() where id = v_reto;
  end if;
  return new;
end;
$$;
revoke all on function public.reto_enlace_automatico() from public, anon, authenticated;
drop trigger if exists matches_enlazar_reto on public.matches;
create trigger matches_enlazar_reto after insert on public.matches
  for each row execute function public.reto_enlace_automatico();

-- Si el partido enlazado se anula, el reto vuelve a «confirmado» (se podrá registrar otro resultado).
create or replace function public.reto_desenlace_anulado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.estado = 'anulado' and old.estado is distinct from 'anulado' then
    update public.retos set match_id = null, estado = 'confirmado', actualizado_en = now() where match_id = new.id and estado = 'jugado';
  end if;
  return new;
end;
$$;
revoke all on function public.reto_desenlace_anulado() from public, anon, authenticated;
drop trigger if exists matches_desenlazar_reto on public.matches;
create trigger matches_desenlazar_reto after update of estado on public.matches
  for each row execute function public.reto_desenlace_anulado();

-- Caducidad: sin respuesta en 7 días, o con fecha ya pasada sin completarse. La llama pg_cron cada hora.
create or replace function public.retos_caducar()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer := 0;
  x record;
begin
  for x in
    update public.retos set estado = 'caducado', actualizado_en = now()
     where (estado in ('propuesto', 'contrapropuesta') and actualizado_en < now() - interval '7 days')
        or (estado in ('propuesto', 'contrapropuesta', 'abierto') and fecha is not null and fecha < now())
    returning id, retador, retado
  loop
    v_n := v_n + 1;
    perform public.reto_aviso(x.id, x.retador, 'Reto caducado', 'Tu reto ha caducado sin completarse.', 'caducado');
    perform public.reto_aviso(x.id, x.retado, 'Reto caducado', 'Un reto que te hicieron ha caducado.', 'caducado');
  end loop;
  if v_n > 0 then perform public.push_disparar(); end if;
  return v_n;
end;
$$;
revoke all on function public.retos_caducar() from public, anon, authenticated;

-- ============================================================================
-- 6. Logros: cálculo en el servidor (el cliente no aporta datos)
-- ============================================================================

-- Partidos confirmados de un jugador, vistos desde su lado.
create or replace function public.logros_partidos(p_usuario uuid)
returns table (fecha timestamptz, gana boolean, companero uuid, rival1 uuid, rival2 uuid, sets_mios jsonb, cambio numeric, es_mvp boolean)
language sql
stable
security definer
set search_path = public
as $$
  select m.fecha,
         m.ganador = case when p_usuario in (m.a1, m.a2) then 'A' else 'B' end,
         case when p_usuario = m.a1 then m.a2 when p_usuario = m.a2 then m.a1 when p_usuario = m.b1 then m.b2 else m.b1 end,
         case when p_usuario in (m.a1, m.a2) then m.b1 else m.a1 end,
         case when p_usuario in (m.a1, m.a2) then m.b2 else m.a2 end,
         (select coalesce(jsonb_agg(case when p_usuario in (m.a1, m.a2) then s.v else jsonb_build_array(s.v -> 1, s.v -> 0) end order by s.o), '[]'::jsonb)
            from jsonb_array_elements(m.sets) with ordinality as s(v, o)),
         coalesce((m.cambio_nivel ->> p_usuario::text)::numeric, 0),
         m.mvp = p_usuario
    from public.matches m
   where m.eliminado_en is null and m.estado = 'confirmado' and m.ganador is not null and p_usuario in (m.a1, m.a2, m.b1, m.b2);
$$;
revoke all on function public.logros_partidos(uuid) from public, anon, authenticated;

-- Catálogo validable en el servidor (mismos ids y metas que src/data/logros.ts). Los que no están aquí (campeon, directo, grabacion)
-- solo existen en el dispositivo del jugador.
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
    ('revancha', 'bronce', 1, 'Revancha'), ('revancha', 'plata', 3, 'Revancha'), ('revancha', 'oro', 10, 'Revancha')
  ) as t(logro, nivel, meta, nombre);
$$;

-- Valor actual de un logro para un jugador (mismas reglas que el cliente).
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
    else v := 0;
  end case;
  return coalesce(v, 0);
end;
$$;
revoke all on function public.logro_valor(uuid, text) from public, anon, authenticated;

-- Recalcula y guarda los logros del usuario que llama. No recibe datos del cliente: no se puede falsificar nada.
-- Devuelve los desbloqueos nuevos y avisa (push «logros») si hay alguno.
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

grant execute on function public.logros_catalogo() to authenticated;

-- ============================================================================
-- 7. Privilegios
-- ============================================================================

revoke all on function public.es_implicado_reto(uuid, uuid) from public, anon;
grant execute on function public.es_implicado_reto(uuid, uuid) to authenticated;
revoke all on function public.reto_crear(uuid, uuid, timestamptz, text, text, text, uuid, uuid) from public, anon;
revoke all on function public.reto_responder(uuid, boolean) from public, anon;
revoke all on function public.reto_proponer_hora(uuid, timestamptz) from public, anon;
revoke all on function public.reto_responder_hora(uuid, boolean) from public, anon;
revoke all on function public.reto_fijar_fecha(uuid, timestamptz, text) from public, anon;
revoke all on function public.reto_invitar(uuid, uuid) from public, anon;
revoke all on function public.reto_responder_plaza(uuid, boolean) from public, anon;
revoke all on function public.reto_cancelar(uuid) from public, anon;
revoke all on function public.reto_enlazar_partido(uuid, uuid) from public, anon;
revoke all on function public.logros_sincronizar() from public, anon;
grant execute on function public.reto_crear(uuid, uuid, timestamptz, text, text, text, uuid, uuid) to authenticated;
grant execute on function public.reto_responder(uuid, boolean) to authenticated;
grant execute on function public.reto_proponer_hora(uuid, timestamptz) to authenticated;
grant execute on function public.reto_responder_hora(uuid, boolean) to authenticated;
grant execute on function public.reto_fijar_fecha(uuid, timestamptz, text) to authenticated;
grant execute on function public.reto_invitar(uuid, uuid) to authenticated;
grant execute on function public.reto_responder_plaza(uuid, boolean) to authenticated;
grant execute on function public.reto_cancelar(uuid) to authenticated;
grant execute on function public.reto_enlazar_partido(uuid, uuid) to authenticated;
grant execute on function public.logros_sincronizar() to authenticated;

-- ============================================================================
-- 8. Caducidad con pg_cron (cada hora; el trabajo se reemplaza si ya existía)
-- ============================================================================

do $$
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron no está activa: los retos solo caducarán en la app. Actívala en Database > Extensions y vuelve a ejecutar este archivo.';
    return;
  end if;
  if exists (select 1 from cron.job where jobname = 'palazo-retos-caducidad') then
    perform cron.unschedule('palazo-retos-caducidad');
  end if;
  perform cron.schedule('palazo-retos-caducidad', '5 * * * *', 'select public.retos_caducar()');
end;
$$;

-- ============================================================================
-- 9. Realtime
-- ============================================================================

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['retos', 'reto_plazas', 'logros_usuario'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;
