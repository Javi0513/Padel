-- ============================================================================
-- Palazo · 0015 · Coach (v0.24.0)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0014 (necesita 0014 por club_plan_vigente; 0012 y 0013
-- pueden faltar: lo que dependa de ellas se omite sin romper nada).
--
--  1. profiles.coach_plan_desde / coach_plan_hasta / coach_plan_origen ('prueba' | 'pago' | 'regalo') / prueba_coach_usada_en.
--     Nadie las escribe desde la app: solo las funciones de abajo o el SQL Editor.
--  2. Tablas: coaches (ficha), coaches_club (clubes donde da clase; el gestor puede «incluirlo» en el plan del club),
--     coach_alumnos (solicitud | activo), coach_invitaciones (código/QR), coach_grupos, coach_grupo_miembros, coach_clases,
--     coach_clase_asistentes, coach_notas (privada | alumno), coach_ejercicios, coach_jugadas (vídeos compartidos) y
--     coach_comentarios_jugada.
--  3. coach_plan_vigente(usuario): 'coach' (plan propio en vigor), 'club' (vinculado por el gestor a un club con plan Club/Club Pro
--     vigente, 0014) o null. Gratis = hasta 5 alumnos activos; con plan, sin límite (trigger, errcode PL021).
--  4. Chat: chat_mensajes y chat_leidos ganan grupo_clase_id (sala de un grupo de clase). El check «exactamente una sala» pasa a
--     cinco claves. Los avisos de chat de los grupos de clase los pone chat_grupo_clase_avisos (el trigger chat_avisos de 0005/0006
--     no hace nada con ellos). Si vuelves a ejecutar 0005 o 0006 DESPUÉS de esta migración, ejecuta 0015 otra vez.
--  5. Avisos push: preferencia nueva «coach» (Avisos de mi coach). push_encolar se redefine conservando todo lo de 0004-0008.
--  6. Storage: bucket PRIVADO `jugadas-coach` (≤ 25 MB; mp4, webm o quicktime). Ruta <alumno>/<coach>/<archivo>. Solo el alumno
--     y su coach (con la relación activa) pueden leer; solo el alumno sube y borra.
--  7. Administración (requiere 0013): admin_coaches, admin_plan_coach, admin_quitar_plan_coach y admin_resumen / informe_datos
--     (redefinidas conservando lo de 0014).
--
-- Errores propios (message = código):
--   plan_limite_alumnos (PL021: el coach Gratis ya tiene 5 alumnos) · coach_completo (PL022: el coach no admite más alumnos) ·
--   clase_completa (PL023) · prueba_coach_ya_usada (PL024) · coach_con_plan (PL025) · no_es_coach (PL026) ·
--   no_autenticado (28000) · sin_permiso (42501) · codigo_invalido (P0002) · datos_invalidos (22023)
-- ============================================================================

-- ============================================================================
-- 1. Plan coach en profiles
-- ============================================================================

alter table public.profiles add column if not exists coach_plan_desde timestamptz;
alter table public.profiles add column if not exists coach_plan_hasta timestamptz;
alter table public.profiles add column if not exists coach_plan_origen text;
alter table public.profiles add column if not exists prueba_coach_usada_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_coach_plan_origen_check') then
    alter table public.profiles add constraint profiles_coach_plan_origen_check
      check (coach_plan_origen is null or coach_plan_origen in ('prueba', 'pago', 'regalo'));
  end if;
end;
$$;

revoke update (coach_plan_desde, coach_plan_hasta, coach_plan_origen, prueba_coach_usada_en) on public.profiles from anon, authenticated;

-- ============================================================================
-- 2. Tablas
-- ============================================================================

create table if not exists public.coaches (
  usuario           uuid primary key references public.profiles (id) on delete cascade,
  bio               text not null default '' check (char_length(bio) <= 300),
  nivel_min         numeric(3, 1) not null default 1 check (nivel_min between 1 and 7),
  nivel_max         numeric(3, 1) not null default 7 check (nivel_max between 1 and 7),
  zona              text not null default '' check (char_length(zona) <= 80),
  precio_individual numeric(6, 2) check (precio_individual is null or precio_individual between 0 and 999),
  precio_grupal     numeric(6, 2) check (precio_grupal is null or precio_grupal between 0 and 999),
  -- Contacto opcional dentro de la app: si es true, quien lo ve puede abrir un chat directo (solo entre amigos, como siempre).
  contacto          boolean not null default false,
  activo            boolean not null default true,
  creado            timestamptz not null default now(),
  check (nivel_min <= nivel_max)
);
alter table public.coaches enable row level security;

-- Clubes donde da clase. `declarado`: lo dice el coach. `por_gestor`: el gestor del club lo incluye en su plan Club/Club Pro.
create table if not exists public.coaches_club (
  coach      uuid not null references public.coaches (usuario) on delete cascade,
  club       uuid not null references public.clubes (id) on delete cascade,
  declarado  boolean not null default false,
  por_gestor boolean not null default false,
  creado     timestamptz not null default now(),
  primary key (coach, club)
);
create index if not exists coaches_club_club_idx on public.coaches_club (club);
alter table public.coaches_club enable row level security;

create table if not exists public.coach_alumnos (
  id      uuid primary key default gen_random_uuid(),
  coach   uuid not null references public.coaches (usuario) on delete cascade,
  alumno  uuid not null references public.profiles (id) on delete cascade,
  estado  text not null default 'solicitud' check (estado in ('solicitud', 'activo')),
  origen  text not null default 'solicitud' check (origen in ('solicitud', 'codigo')),
  creado  timestamptz not null default now(),
  desde   timestamptz,
  unique (coach, alumno),
  check (coach <> alumno)
);
create index if not exists coach_alumnos_alumno_idx on public.coach_alumnos (alumno);
alter table public.coach_alumnos enable row level security;

create table if not exists public.coach_invitaciones (
  codigo    text primary key check (codigo ~ '^[A-Z0-9]{6,12}$'),
  coach     uuid not null references public.coaches (usuario) on delete cascade,
  estado    text not null default 'pendiente' check (estado in ('pendiente', 'revocada')),
  creado_en timestamptz not null default now(),
  caduca_en timestamptz not null default now() + interval '30 days'
);
create index if not exists coach_invitaciones_coach_idx on public.coach_invitaciones (coach);
alter table public.coach_invitaciones enable row level security;

create table if not exists public.coach_grupos (
  id          uuid primary key default gen_random_uuid(),
  coach       uuid not null references public.coaches (usuario) on delete cascade,
  nombre      text not null check (char_length(nombre) between 2 and 40),
  descripcion text not null default '' check (char_length(descripcion) <= 160),
  creado      timestamptz not null default now()
);
create index if not exists coach_grupos_coach_idx on public.coach_grupos (coach);
alter table public.coach_grupos enable row level security;

create table if not exists public.coach_grupo_miembros (
  grupo  uuid not null references public.coach_grupos (id) on delete cascade,
  alumno uuid not null references public.profiles (id) on delete cascade,
  creado timestamptz not null default now(),
  primary key (grupo, alumno)
);
create index if not exists coach_grupo_miembros_alumno_idx on public.coach_grupo_miembros (alumno);
alter table public.coach_grupo_miembros enable row level security;

create table if not exists public.coach_clases (
  id           uuid primary key default gen_random_uuid(),
  coach        uuid not null references public.coaches (usuario) on delete cascade,
  tipo         text not null check (tipo in ('individual', 'grupo')),
  grupo        uuid references public.coach_grupos (id) on delete set null,
  alumno       uuid references public.profiles (id) on delete cascade,
  titulo       text not null default '' check (char_length(titulo) <= 60),
  inicio       timestamptz not null,
  duracion_min integer not null default 60 check (duracion_min between 15 and 240),
  club         uuid references public.clubes (id) on delete set null,
  lugar        text not null default '' check (char_length(lugar) <= 80),
  plazas       integer check (plazas is null or plazas between 1 and 40),
  estado       text not null default 'programada' check (estado in ('programada', 'cancelada', 'realizada')),
  serie        uuid,
  creado       timestamptz not null default now(),
  check ((tipo = 'individual' and alumno is not null) or (tipo = 'grupo'))
);
create index if not exists coach_clases_coach_idx on public.coach_clases (coach, inicio);
create index if not exists coach_clases_serie_idx on public.coach_clases (serie) where serie is not null;
alter table public.coach_clases enable row level security;

create table if not exists public.coach_clase_asistentes (
  clase        uuid not null references public.coach_clases (id) on delete cascade,
  alumno       uuid not null references public.profiles (id) on delete cascade,
  confirmacion text not null default 'pendiente' check (confirmacion in ('pendiente', 'voy', 'no_voy')),
  asistencia   text check (asistencia is null or asistencia in ('asistio', 'falto')),
  actualizado  timestamptz not null default now(),
  primary key (clase, alumno)
);
create index if not exists coach_clase_asistentes_alumno_idx on public.coach_clase_asistentes (alumno);
alter table public.coach_clase_asistentes enable row level security;

create table if not exists public.coach_notas (
  id           uuid primary key default gen_random_uuid(),
  coach        uuid not null references public.coaches (usuario) on delete cascade,
  alumno       uuid not null references public.profiles (id) on delete cascade,
  tipo         text not null default 'nota' check (tipo in ('nota', 'mejora')),
  visibilidad  text not null default 'privada' check (visibilidad in ('privada', 'alumno')),
  texto        text not null check (char_length(texto) between 1 and 1000),
  creado       timestamptz not null default now()
);
create index if not exists coach_notas_alumno_idx on public.coach_notas (coach, alumno, creado desc);
alter table public.coach_notas enable row level security;

create table if not exists public.coach_ejercicios (
  id          uuid primary key default gen_random_uuid(),
  coach       uuid not null references public.coaches (usuario) on delete cascade,
  alumno      uuid not null references public.profiles (id) on delete cascade,
  titulo      text not null check (char_length(titulo) between 1 and 80),
  descripcion text not null default '' check (char_length(descripcion) <= 500),
  estado      text not null default 'pendiente' check (estado in ('pendiente', 'hecho')),
  hecho_en    timestamptz,
  creado      timestamptz not null default now()
);
create index if not exists coach_ejercicios_alumno_idx on public.coach_ejercicios (alumno, creado desc);
alter table public.coach_ejercicios enable row level security;

-- Jugada guardada que el alumno comparte con su coach (el vídeo está en Storage: bucket privado jugadas-coach).
create table if not exists public.coach_jugadas (
  id      uuid primary key default gen_random_uuid(),
  alumno  uuid not null references public.profiles (id) on delete cascade,
  coach   uuid not null references public.coaches (usuario) on delete cascade,
  titulo  text not null default '' check (char_length(titulo) <= 80),
  ruta    text not null check (char_length(ruta) <= 300),
  tamano  integer not null check (tamano between 1 and 26214400),
  creado  timestamptz not null default now()
);
create index if not exists coach_jugadas_coach_idx on public.coach_jugadas (coach, creado desc);
create index if not exists coach_jugadas_alumno_idx on public.coach_jugadas (alumno, creado desc);
alter table public.coach_jugadas enable row level security;

create table if not exists public.coach_comentarios_jugada (
  id      uuid primary key default gen_random_uuid(),
  jugada  uuid not null references public.coach_jugadas (id) on delete cascade,
  autor   uuid not null references public.profiles (id) on delete cascade,
  texto   text not null check (char_length(texto) between 1 and 500),
  segundo integer check (segundo is null or segundo between 0 and 3600),
  creado  timestamptz not null default now()
);
create index if not exists coach_comentarios_jugada_idx on public.coach_comentarios_jugada (jugada, creado);
alter table public.coach_comentarios_jugada enable row level security;

-- Chat: quinta sala (grupo de clase).
alter table public.chat_mensajes add column if not exists grupo_clase_id uuid references public.coach_grupos (id) on delete cascade;
alter table public.chat_leidos add column if not exists grupo_clase_id uuid references public.coach_grupos (id) on delete cascade;
create index if not exists chat_mensajes_grupo_clase_idx on public.chat_mensajes (grupo_clase_id, creado_en) where grupo_clase_id is not null;
create unique index if not exists chat_leidos_grupo_clase_idx on public.chat_leidos (usuario, grupo_clase_id) where grupo_clase_id is not null;

do $$
begin
  alter table public.chat_mensajes drop constraint if exists chat_mensajes_una_sala;
  alter table public.chat_mensajes add constraint chat_mensajes_una_sala
    check ((partido_id is not null)::int + (torneo_id is not null)::int + (conversacion_id is not null)::int + (pena_id is not null)::int + (grupo_clase_id is not null)::int = 1);
  alter table public.chat_leidos drop constraint if exists chat_leidos_una_sala;
  alter table public.chat_leidos add constraint chat_leidos_una_sala
    check ((partido_id is not null)::int + (torneo_id is not null)::int + (conversacion_id is not null)::int + (pena_id is not null)::int + (grupo_clase_id is not null)::int = 1);
end;
$$;

-- Preferencia de avisos «Avisos de mi coach» (por defecto activada).
alter table public.push_preferencias add column if not exists coach boolean not null default true;

-- ============================================================================
-- 3. Funciones de permisos y plan (security definer: las usan las políticas)
-- ============================================================================

-- Plan coach que vale AHORA para un usuario: 'coach' (propio, en vigor), 'club' (incluido por el gestor de un club con plan
-- Club/Club Pro vigente) o null.
create or replace function public.coach_plan_vigente(p_usuario uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when exists (select 1 from public.profiles p where p.id = p_usuario and p.coach_plan_hasta is not null and p.coach_plan_hasta > now()) then 'coach'
    when exists (select 1 from public.coaches_club cc where cc.coach = p_usuario and cc.por_gestor and public.club_plan_vigente(cc.club) is not null) then 'club'
    else null
  end;
$$;
revoke all on function public.coach_plan_vigente(uuid) from public, anon;
grant execute on function public.coach_plan_vigente(uuid) to authenticated;

create or replace function public.coach_es_coach_de(p_coach uuid, p_alumno uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_coach is not null and p_alumno is not null
    and exists (select 1 from public.coach_alumnos a where a.coach = p_coach and a.alumno = p_alumno and a.estado = 'activo');
$$;
revoke all on function public.coach_es_coach_de(uuid, uuid) from public, anon;
grant execute on function public.coach_es_coach_de(uuid, uuid) to authenticated;

create or replace function public.coach_grupo_participa(p_grupo uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and (
    exists (select 1 from public.coach_grupos g where g.id = p_grupo and g.coach = p_usuario)
    or exists (select 1 from public.coach_grupo_miembros m where m.grupo = p_grupo and m.alumno = p_usuario));
$$;
revoke all on function public.coach_grupo_participa(uuid, uuid) from public, anon;
grant execute on function public.coach_grupo_participa(uuid, uuid) to authenticated;

create or replace function public.coach_grupo_es_coach(p_grupo uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and exists (select 1 from public.coach_grupos g where g.id = p_grupo and g.coach = p_usuario);
$$;
revoke all on function public.coach_grupo_es_coach(uuid, uuid) from public, anon;
grant execute on function public.coach_grupo_es_coach(uuid, uuid) to authenticated;

-- ¿Participa el usuario en la clase? (coach o asistente)
create or replace function public.coach_clase_participa(p_clase uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and (
    exists (select 1 from public.coach_clases c where c.id = p_clase and c.coach = p_usuario)
    or exists (select 1 from public.coach_clase_asistentes a where a.clase = p_clase and a.alumno = p_usuario));
$$;
revoke all on function public.coach_clase_participa(uuid, uuid) from public, anon;
grant execute on function public.coach_clase_participa(uuid, uuid) to authenticated;

-- ¿Participa en la jugada compartida? (el alumno que la subió o su coach)
create or replace function public.coach_jugada_participa(p_jugada uuid, p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_usuario is not null and exists (select 1 from public.coach_jugadas j where j.id = p_jugada and p_usuario in (j.alumno, j.coach));
$$;
revoke all on function public.coach_jugada_participa(uuid, uuid) from public, anon;
grant execute on function public.coach_jugada_participa(uuid, uuid) to authenticated;

-- Límite del plan Gratis: 5 alumnos activos (el plan coach propio o de club lo quita). Se aplica al pasar a 'activo'.
create or replace function public.coach_trg_limite_alumnos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_activos integer;
begin
  if new.estado <> 'activo' then return new; end if;
  if tg_op = 'UPDATE' and old.estado = 'activo' then return new; end if;
  select count(*) into v_activos from public.coach_alumnos where coach = new.coach and estado = 'activo' and id <> new.id;
  if v_activos >= 5 and public.coach_plan_vigente(new.coach) is null then
    raise exception 'plan_limite_alumnos' using errcode = 'PL021', detail = 'Con el plan Gratis un coach puede tener hasta 5 alumnos. El plan Coach no tiene límite.';
  end if;
  return new;
end;
$$;
revoke all on function public.coach_trg_limite_alumnos() from public, anon, authenticated;
drop trigger if exists coach_alumnos_limite on public.coach_alumnos;
create trigger coach_alumnos_limite before insert or update of estado on public.coach_alumnos
  for each row execute function public.coach_trg_limite_alumnos();

-- ============================================================================
-- 4. Políticas y privilegios
-- ============================================================================

revoke all on public.coaches, public.coaches_club, public.coach_alumnos, public.coach_invitaciones, public.coach_grupos,
  public.coach_grupo_miembros, public.coach_clases, public.coach_clase_asistentes, public.coach_notas, public.coach_ejercicios,
  public.coach_jugadas, public.coach_comentarios_jugada from anon, authenticated;
grant select on public.coaches_club, public.coach_alumnos, public.coach_grupos, public.coach_grupo_miembros, public.coach_clases,
  public.coach_clase_asistentes to authenticated;
grant select, insert, update, delete on public.coaches, public.coach_notas, public.coach_ejercicios to authenticated;
grant select, insert, delete on public.coach_jugadas, public.coach_comentarios_jugada to authenticated;

-- coaches: la ficha es visible para cualquier usuario con sesión (es una página pública dentro de la app); cada uno escribe la suya.
drop policy if exists coaches_select on public.coaches;
create policy coaches_select on public.coaches for select to authenticated using (activo or usuario = auth.uid());
drop policy if exists coaches_insert on public.coaches;
create policy coaches_insert on public.coaches for insert to authenticated with check (usuario = auth.uid());
drop policy if exists coaches_update on public.coaches;
create policy coaches_update on public.coaches for update to authenticated using (usuario = auth.uid()) with check (usuario = auth.uid());
drop policy if exists coaches_delete on public.coaches;
create policy coaches_delete on public.coaches for delete to authenticated using (usuario = auth.uid());

drop policy if exists coaches_club_select on public.coaches_club;
create policy coaches_club_select on public.coaches_club for select to authenticated using (true);

drop policy if exists coach_alumnos_select on public.coach_alumnos;
create policy coach_alumnos_select on public.coach_alumnos for select to authenticated using (coach = auth.uid() or alumno = auth.uid());

drop policy if exists coach_invitaciones_select on public.coach_invitaciones;
create policy coach_invitaciones_select on public.coach_invitaciones for select to authenticated using (coach = auth.uid());
grant select on public.coach_invitaciones to authenticated;

drop policy if exists coach_grupos_select on public.coach_grupos;
create policy coach_grupos_select on public.coach_grupos for select to authenticated using (public.coach_grupo_participa(id, auth.uid()));

drop policy if exists coach_grupo_miembros_select on public.coach_grupo_miembros;
create policy coach_grupo_miembros_select on public.coach_grupo_miembros for select to authenticated using (public.coach_grupo_participa(grupo, auth.uid()));

drop policy if exists coach_clases_select on public.coach_clases;
create policy coach_clases_select on public.coach_clases for select to authenticated using (public.coach_clase_participa(id, auth.uid()));

drop policy if exists coach_clase_asistentes_select on public.coach_clase_asistentes;
create policy coach_clase_asistentes_select on public.coach_clase_asistentes for select to authenticated
  using (alumno = auth.uid() or exists (select 1 from public.coach_clases c where c.id = clase and c.coach = auth.uid()));

-- Notas: las privadas solo las ve el coach; el alumno solo las marcadas «alumno».
drop policy if exists coach_notas_select on public.coach_notas;
create policy coach_notas_select on public.coach_notas for select to authenticated
  using (coach = auth.uid() or (alumno = auth.uid() and visibilidad = 'alumno'));
drop policy if exists coach_notas_insert on public.coach_notas;
create policy coach_notas_insert on public.coach_notas for insert to authenticated
  with check (coach = auth.uid() and public.coach_es_coach_de(auth.uid(), alumno));
drop policy if exists coach_notas_update on public.coach_notas;
create policy coach_notas_update on public.coach_notas for update to authenticated
  using (coach = auth.uid()) with check (coach = auth.uid() and public.coach_es_coach_de(auth.uid(), alumno));
drop policy if exists coach_notas_delete on public.coach_notas;
create policy coach_notas_delete on public.coach_notas for delete to authenticated using (coach = auth.uid());

drop policy if exists coach_ejercicios_select on public.coach_ejercicios;
create policy coach_ejercicios_select on public.coach_ejercicios for select to authenticated using (coach = auth.uid() or alumno = auth.uid());
drop policy if exists coach_ejercicios_insert on public.coach_ejercicios;
create policy coach_ejercicios_insert on public.coach_ejercicios for insert to authenticated
  with check (coach = auth.uid() and estado = 'pendiente' and public.coach_es_coach_de(auth.uid(), alumno));
drop policy if exists coach_ejercicios_update on public.coach_ejercicios;
create policy coach_ejercicios_update on public.coach_ejercicios for update to authenticated
  using (coach = auth.uid()) with check (coach = auth.uid() and public.coach_es_coach_de(auth.uid(), alumno));
drop policy if exists coach_ejercicios_delete on public.coach_ejercicios;
create policy coach_ejercicios_delete on public.coach_ejercicios for delete to authenticated using (coach = auth.uid());

drop policy if exists coach_jugadas_select on public.coach_jugadas;
create policy coach_jugadas_select on public.coach_jugadas for select to authenticated using (alumno = auth.uid() or coach = auth.uid());
drop policy if exists coach_jugadas_insert on public.coach_jugadas;
create policy coach_jugadas_insert on public.coach_jugadas for insert to authenticated
  with check (alumno = auth.uid() and public.coach_es_coach_de(coach, auth.uid()) and ruta like (auth.uid()::text || '/' || coach::text || '/%'));
drop policy if exists coach_jugadas_delete on public.coach_jugadas;
create policy coach_jugadas_delete on public.coach_jugadas for delete to authenticated using (alumno = auth.uid());

drop policy if exists coach_comentarios_select on public.coach_comentarios_jugada;
create policy coach_comentarios_select on public.coach_comentarios_jugada for select to authenticated using (public.coach_jugada_participa(jugada, auth.uid()));
drop policy if exists coach_comentarios_insert on public.coach_comentarios_jugada;
create policy coach_comentarios_insert on public.coach_comentarios_jugada for insert to authenticated
  with check (autor = auth.uid() and public.coach_jugada_participa(jugada, auth.uid()));
drop policy if exists coach_comentarios_delete on public.coach_comentarios_jugada;
create policy coach_comentarios_delete on public.coach_comentarios_jugada for delete to authenticated using (autor = auth.uid());

-- Chat de los grupos de clase: leen y escriben el coach y los alumnos del grupo; el coach modera (borra).
drop policy if exists chat_mensajes_select on public.chat_mensajes;
create policy chat_mensajes_select on public.chat_mensajes for select to authenticated
  using (case when grupo_clase_id is not null then public.coach_grupo_participa(grupo_clase_id, auth.uid())
              else public.chat_sala_participa(partido_id, torneo_id, conversacion_id, pena_id, auth.uid()) end);
drop policy if exists chat_mensajes_insert on public.chat_mensajes;
create policy chat_mensajes_insert on public.chat_mensajes for insert to authenticated
  with check (autor = auth.uid() and borrado = false
              and case when grupo_clase_id is not null then public.coach_grupo_participa(grupo_clase_id, auth.uid())
                       else public.chat_sala_escribe(partido_id, torneo_id, conversacion_id, pena_id, auth.uid()) end);

-- ============================================================================
-- 5. Avisos push: preferencia «coach»
-- ============================================================================

-- push_encolar con el tipo 'coach' (conserva todo lo de 0004-0008 y el freno de 3 avisos de club por día).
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
                     when 'clubes' then clubes when 'coach' then coach else true end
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

-- Aviso de un mensaje nuevo en el chat de un grupo de clase (preferencia «mensajes», freno de 2 minutos por sala y usuario).
create or replace function public.chat_grupo_clase_avisos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_autor text;
  v_dest uuid;
  v_ultimo timestamptz;
  v_leido timestamptz;
  v_etiqueta text := 'chat-c-' || new.grupo_clase_id;
  v_hay boolean := false;
begin
  if new.grupo_clase_id is null or new.borrado then return new; end if;
  select nombre into v_nombre from public.coach_grupos where id = new.grupo_clase_id;
  select nombre || coalesce(' ' || nullif(left(apellidos, 1), '') || '.', '') into v_autor from public.profiles where id = new.autor;
  for v_dest in
    select u from (
      select coach as u from public.coach_grupos where id = new.grupo_clase_id
      union select alumno from public.coach_grupo_miembros where grupo = new.grupo_clase_id) x
    where u is not null and u <> new.autor
  loop
    select max(creado_en) into v_ultimo from public.notificaciones_cola where usuario = v_dest and etiqueta = v_etiqueta;
    if v_ultimo is not null and v_ultimo > now() - interval '2 minutes' then
      select leido_hasta into v_leido from public.chat_leidos where usuario = v_dest and grupo_clase_id = new.grupo_clase_id;
      if v_leido is null or v_leido < v_ultimo then continue; end if;
    end if;
    perform public.push_encolar(v_dest, 'mensajes', coalesce(v_autor, 'Alguien') || ' en ' || coalesce(v_nombre, 'la clase'),
      case when char_length(new.texto) > 140 then left(new.texto, 139) || '…' else new.texto end, '#/chat/c/' || new.grupo_clase_id, v_etiqueta);
    v_hay := true;
  end loop;
  if v_hay then perform public.push_disparar(); end if;
  return new;
end;
$$;
revoke all on function public.chat_grupo_clase_avisos() from public, anon, authenticated;
drop trigger if exists chat_grupo_clase_avisos_trg on public.chat_mensajes;
create trigger chat_grupo_clase_avisos_trg after insert on public.chat_mensajes
  for each row when (new.grupo_clase_id is not null) execute function public.chat_grupo_clase_avisos();

-- Chat: borrar (el autor, o el coach del grupo). Misma firma que en 0006.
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
  if m.grupo_clase_id is not null then
    if not (m.autor = v_yo and public.coach_grupo_participa(m.grupo_clase_id, v_yo)) and not public.coach_grupo_es_coach(m.grupo_clase_id, v_yo) then
      raise exception 'sin_permiso' using errcode = '42501';
    end if;
  else
    if m.autor <> v_yo and not public.chat_sala_moderador(m.partido_id, m.torneo_id, m.conversacion_id, m.pena_id, v_yo) then
      raise exception 'sin_permiso' using errcode = '42501';
    end if;
    if m.autor = v_yo and not public.chat_sala_participa(m.partido_id, m.torneo_id, m.conversacion_id, m.pena_id, v_yo) then
      raise exception 'sin_permiso' using errcode = '42501';
    end if;
  end if;
  update public.chat_mensajes set borrado = true, texto = '' where id = p_mensaje;
end;
$$;
revoke all on function public.chat_borrar(uuid) from public, anon;
grant execute on function public.chat_borrar(uuid) to authenticated;

create or replace function public.chat_marcar_leido_grupo(p_grupo uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.coach_grupo_participa(p_grupo, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  insert into public.chat_leidos (usuario, grupo_clase_id, leido_hasta) values (v_yo, p_grupo, clock_timestamp())
  on conflict (usuario, grupo_clase_id) where grupo_clase_id is not null do update set leido_hasta = clock_timestamp();
end;
$$;
revoke all on function public.chat_marcar_leido_grupo(uuid) from public, anon;
grant execute on function public.chat_marcar_leido_grupo(uuid) to authenticated;

create or replace function public.chat_no_leidos_coach()
returns table (grupo_clase_id uuid, no_leidos integer)
language sql
stable
security definer
set search_path = public
as $$
  select m.grupo_clase_id, count(*)::integer
  from public.chat_mensajes m
  left join public.chat_leidos l on l.usuario = auth.uid() and l.grupo_clase_id = m.grupo_clase_id
  where auth.uid() is not null and m.grupo_clase_id is not null
    and m.autor <> auth.uid() and not m.borrado
    and public.coach_grupo_participa(m.grupo_clase_id, auth.uid())
    and m.creado_en > coalesce(l.leido_hasta, '-infinity'::timestamptz)
  group by m.grupo_clase_id;
$$;
revoke all on function public.chat_no_leidos_coach() from public, anon;
grant execute on function public.chat_no_leidos_coach() to authenticated;

-- ============================================================================
-- 6. RPC del coach y de los alumnos
-- ============================================================================

-- Texto corto «Nombre A.» de un usuario para los avisos.
create or replace function public.coach_nombre_corto(p_usuario uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nombre || coalesce(' ' || nullif(left(apellidos, 1), '') || '.', ''), 'Alguien') from public.profiles where id = p_usuario;
$$;
revoke all on function public.coach_nombre_corto(uuid) from public, anon, authenticated;

-- El alumno pide ser alumno de un coach (el coach tiene que aceptar).
create or replace function public.coach_solicitar(p_coach uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_id uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if v_yo = p_coach then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  if not exists (select 1 from public.coaches where usuario = p_coach and activo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  select id into v_id from public.coach_alumnos where coach = p_coach and alumno = v_yo;
  if found then return v_id; end if;
  insert into public.coach_alumnos (coach, alumno, estado, origen) values (p_coach, v_yo, 'solicitud', 'solicitud') returning id into v_id;
  perform public.push_encolar(p_coach, 'coach', 'Nuevo alumno', public.coach_nombre_corto(v_yo) || ' quiere ser tu alumno', '#/coach', 'coach-solicitud-' || v_yo);
  perform public.push_disparar();
  return v_id;
end;
$$;

-- El coach acepta (o rechaza) una solicitud. Aceptar aplica el límite de 5 alumnos del plan Gratis.
create or replace function public.coach_responder_solicitud(p_alumno uuid, p_aceptar boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.coach_alumnos where coach = v_yo and alumno = p_alumno and estado = 'solicitud') then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  if p_aceptar then
    update public.coach_alumnos set estado = 'activo', desde = now() where coach = v_yo and alumno = p_alumno;
    perform public.push_encolar(p_alumno, 'coach', 'Tu coach te ha aceptado', public.coach_nombre_corto(v_yo) || ' es ahora tu coach', '#/mi-coach', 'coach-acepta-' || v_yo);
    perform public.push_disparar();
  else
    delete from public.coach_alumnos where coach = v_yo and alumno = p_alumno and estado = 'solicitud';
  end if;
end;
$$;

-- Código de invitación del coach (el anterior queda revocado). Devuelve el código.
create or replace function public.coach_codigo_crear()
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
  if not exists (select 1 from public.coaches where usuario = v_yo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  update public.coach_invitaciones set estado = 'revocada' where coach = v_yo and estado = 'pendiente';
  loop
    v_codigo := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    exit when not exists (select 1 from public.coach_invitaciones where codigo = v_codigo);
  end loop;
  insert into public.coach_invitaciones (codigo, coach) values (v_codigo, v_yo);
  return v_codigo;
end;
$$;

create or replace function public.coach_info_codigo(p_codigo text)
returns table (coach uuid, nombre text, ya_alumno boolean)
language sql
stable
security definer
set search_path = public
as $$
  select i.coach, public.coach_nombre_corto(i.coach), public.coach_es_coach_de(i.coach, auth.uid())
  from public.coach_invitaciones i
  where auth.uid() is not null and i.codigo = upper(btrim(p_codigo)) and i.estado = 'pendiente' and i.caduca_en > now();
$$;

-- Unirse como alumno con el código/QR: entra directo (sin esperar). Si el coach ya no admite más alumnos: coach_completo.
create or replace function public.coach_unirse_codigo(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  i public.coach_invitaciones;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into i from public.coach_invitaciones
    where codigo = upper(btrim(coalesce(p_codigo, ''))) and estado = 'pendiente' and caduca_en > now();
  if not found then raise exception 'codigo_invalido' using errcode = 'P0002'; end if;
  if i.coach = v_yo then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  if public.coach_es_coach_de(i.coach, v_yo) then return i.coach; end if;
  begin
    insert into public.coach_alumnos (coach, alumno, estado, origen, desde) values (i.coach, v_yo, 'activo', 'codigo', now())
    on conflict (coach, alumno) do update set estado = 'activo', desde = now();
  exception when sqlstate 'PL021' then
    raise exception 'coach_completo' using errcode = 'PL022';
  end;
  perform public.push_encolar(i.coach, 'coach', 'Nuevo alumno', public.coach_nombre_corto(v_yo) || ' se ha unido con tu enlace', '#/coach', 'coach-nuevo-' || v_yo);
  perform public.push_disparar();
  return i.coach;
end;
$$;

-- Quitar a un alumno (lo hace el coach) o dejar al coach (lo hace el alumno). Limpia grupos y clases futuras.
create or replace function public.coach_quitar_alumno(p_coach uuid, p_alumno uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if v_yo not in (p_coach, p_alumno) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  delete from public.coach_grupo_miembros where alumno = p_alumno and grupo in (select id from public.coach_grupos where coach = p_coach);
  delete from public.coach_clase_asistentes where alumno = p_alumno and clase in (select id from public.coach_clases where coach = p_coach and inicio > now());
  delete from public.coach_alumnos where coach = p_coach and alumno = p_alumno;
end;
$$;

-- Guarda en qué clubes da clase el coach (declarado). Los clubes donde lo incluyó el gestor se conservan.
create or replace function public.coach_clubes_declarar(p_clubes uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_lista uuid[] := coalesce(p_clubes, '{}'::uuid[]);
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.coaches where usuario = v_yo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  if array_length(v_lista, 1) > 5 then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  update public.coaches_club set declarado = false where coach = v_yo and club <> all (v_lista);
  delete from public.coaches_club where coach = v_yo and not declarado and not por_gestor;
  insert into public.coaches_club (coach, club, declarado)
    select v_yo, c.id, true from public.clubes c where c.id = any (v_lista)
  on conflict (coach, club) do update set declarado = true;
end;
$$;

-- El gestor (creador) del club incluye o quita a un coach de su plan Club / Club Pro.
create or replace function public.club_coach_incluir(p_club uuid, p_coach uuid, p_incluir boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.clubes where id = p_club and creado_por = v_yo) then raise exception 'club_no_editable' using errcode = '42501'; end if;
  if not exists (select 1 from public.coaches where usuario = p_coach and activo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  if p_incluir then
    insert into public.coaches_club (coach, club, por_gestor) values (p_coach, p_club, true)
    on conflict (coach, club) do update set por_gestor = true;
    perform public.push_encolar(p_coach, 'coach', 'Coach incluido en un club', 'Un club te ha añadido a su plan: sin límite de alumnos mientras el plan esté en vigor', '#/coach', 'coach-club-' || p_club);
    perform public.push_disparar();
  else
    update public.coaches_club set por_gestor = false where coach = p_coach and club = p_club;
    delete from public.coaches_club where coach = p_coach and club = p_club and not declarado and not por_gestor;
  end if;
end;
$$;

create or replace function public.coach_grupo_crear(p_nombre text, p_descripcion text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_id uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.coaches where usuario = v_yo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  if (select count(*) from public.coach_grupos where coach = v_yo) >= 30 then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  insert into public.coach_grupos (coach, nombre, descripcion) values (v_yo, btrim(coalesce(p_nombre, '')), btrim(coalesce(p_descripcion, ''))) returning id into v_id;
  return v_id;
end;
$$;

-- Añade o quita a un alumno (activo) de un grupo. Al añadirlo se le apunta a las clases futuras del grupo.
create or replace function public.coach_grupo_miembro(p_grupo uuid, p_alumno uuid, p_anadir boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.coach_grupo_es_coach(p_grupo, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  if p_anadir then
    if not public.coach_es_coach_de(v_yo, p_alumno) then raise exception 'sin_permiso' using errcode = '42501'; end if;
    insert into public.coach_grupo_miembros (grupo, alumno) values (p_grupo, p_alumno) on conflict do nothing;
    insert into public.coach_clase_asistentes (clase, alumno)
      select c.id, p_alumno from public.coach_clases c where c.grupo = p_grupo and c.estado = 'programada' and c.inicio > now()
    on conflict do nothing;
  else
    delete from public.coach_grupo_miembros where grupo = p_grupo and alumno = p_alumno;
    delete from public.coach_clase_asistentes where alumno = p_alumno
      and clase in (select id from public.coach_clases where grupo = p_grupo and inicio > now());
  end if;
end;
$$;

create or replace function public.coach_grupo_borrar(p_grupo uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.coach_grupo_es_coach(p_grupo, auth.uid()) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  delete from public.coach_grupos where id = p_grupo;
end;
$$;

-- Crea una clase (individual o de grupo) y, si p_semanas > 1, la repite cada semana a la misma hora (hora de Madrid).
-- Devuelve el id de la primera clase. Aviso push (preferencia coach) a los asistentes.
create or replace function public.coach_clase_crear(
  p_tipo text, p_grupo uuid, p_alumno uuid, p_titulo text, p_inicio timestamptz, p_duracion integer,
  p_club uuid, p_lugar text, p_plazas integer, p_semanas integer default 1)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_n integer := least(greatest(coalesce(p_semanas, 1), 1), 26);
  v_serie uuid := case when coalesce(p_semanas, 1) > 1 then gen_random_uuid() else null end;
  v_id uuid;
  v_primera uuid;
  v_inicio timestamptz;
  i integer;
  v_destinos uuid[];
  v_d uuid;
  v_titulo text := btrim(coalesce(p_titulo, ''));
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not exists (select 1 from public.coaches where usuario = v_yo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  if p_tipo not in ('individual', 'grupo') or p_inicio is null then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  if p_tipo = 'grupo' then
    if p_grupo is null or not public.coach_grupo_es_coach(p_grupo, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
    select array_agg(alumno) into v_destinos from public.coach_grupo_miembros where grupo = p_grupo;
    if v_titulo = '' then select nombre into v_titulo from public.coach_grupos where id = p_grupo; end if;
  else
    if not public.coach_es_coach_de(v_yo, p_alumno) then raise exception 'sin_permiso' using errcode = '42501'; end if;
    v_destinos := array[p_alumno];
    if v_titulo = '' then v_titulo := 'Clase individual'; end if;
  end if;
  for i in 0 .. v_n - 1 loop
    v_inicio := ((p_inicio at time zone 'Europe/Madrid') + make_interval(weeks => i)) at time zone 'Europe/Madrid';
    insert into public.coach_clases (coach, tipo, grupo, alumno, titulo, inicio, duracion_min, club, lugar, plazas, serie)
      values (v_yo, p_tipo, case when p_tipo = 'grupo' then p_grupo end, case when p_tipo = 'individual' then p_alumno end,
              left(v_titulo, 60), v_inicio, coalesce(p_duracion, 60), p_club, left(btrim(coalesce(p_lugar, '')), 80), p_plazas, v_serie)
      returning id into v_id;
    if i = 0 then v_primera := v_id; end if;
    insert into public.coach_clase_asistentes (clase, alumno) select v_id, unnest(coalesce(v_destinos, '{}'::uuid[]));
  end loop;
  foreach v_d in array coalesce(v_destinos, '{}'::uuid[]) loop
    perform public.push_encolar(v_d, 'coach', 'Nueva clase: ' || v_titulo,
      to_char(p_inicio at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || case when v_n > 1 then ' · ' || v_n || ' semanas' else '' end || ' · confirma si vas',
      '#/mi-coach', 'coach-clase-' || coalesce(v_serie, v_primera));
  end loop;
  perform public.push_disparar();
  return v_primera;
end;
$$;

-- Cancela una clase (o ella y las siguientes de su serie) y avisa a los asistentes.
create or replace function public.coach_clase_cancelar(p_clase uuid, p_serie boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  c public.coach_clases;
  v_n integer;
  v_d uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into c from public.coach_clases where id = p_clase;
  if not found or c.coach <> v_yo then raise exception 'sin_permiso' using errcode = '42501'; end if;
  if p_serie and c.serie is not null then
    update public.coach_clases set estado = 'cancelada' where serie = c.serie and coach = v_yo and inicio >= c.inicio and estado = 'programada';
  else
    update public.coach_clases set estado = 'cancelada' where id = p_clase and estado = 'programada';
  end if;
  get diagnostics v_n = row_count;
  for v_d in select alumno from public.coach_clase_asistentes where clase = p_clase loop
    perform public.push_encolar(v_d, 'coach', 'Clase cancelada: ' || c.titulo,
      'Se cancela la clase del ' || to_char(c.inicio at time zone 'Europe/Madrid', 'DD/MM HH24:MI') || case when v_n > 1 then ' y las siguientes' else '' end,
      '#/mi-coach', 'coach-cancela-' || p_clase);
  end loop;
  perform public.push_disparar();
  return v_n;
end;
$$;

-- El alumno confirma «Voy» o «No voy». En clases con plazas, «Voy» respeta el máximo.
create or replace function public.coach_clase_confirmar(p_clase uuid, p_voy boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  c public.coach_clases;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into c from public.coach_clases where id = p_clase for update;
  if not found or not exists (select 1 from public.coach_clase_asistentes where clase = p_clase and alumno = v_yo) then
    raise exception 'sin_permiso' using errcode = '42501';
  end if;
  if c.estado <> 'programada' then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  if p_voy and c.plazas is not null
     and (select count(*) from public.coach_clase_asistentes where clase = p_clase and confirmacion = 'voy' and alumno <> v_yo) >= c.plazas then
    raise exception 'clase_completa' using errcode = 'PL023';
  end if;
  update public.coach_clase_asistentes set confirmacion = case when p_voy then 'voy' else 'no_voy' end, actualizado = now()
    where clase = p_clase and alumno = v_yo;
end;
$$;

-- Pase de lista: p_lista = [{"alumno": "<uuid>", "asistio": true}, ...]. Solo desde 1 hora antes de empezar. Marca la clase como realizada.
create or replace function public.coach_pasar_lista(p_clase uuid, p_lista jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  c public.coach_clases;
  e jsonb;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into c from public.coach_clases where id = p_clase for update;
  if not found or c.coach <> v_yo then raise exception 'sin_permiso' using errcode = '42501'; end if;
  if c.estado = 'cancelada' or c.inicio > now() + interval '1 hour' or jsonb_typeof(p_lista) <> 'array' then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  for e in select x from jsonb_array_elements(p_lista) as x loop
    update public.coach_clase_asistentes
      set asistencia = case when (e ->> 'asistio')::boolean then 'asistio' else 'falto' end, actualizado = now()
      where clase = p_clase and alumno = (e ->> 'alumno')::uuid;
  end loop;
  update public.coach_clases set estado = 'realizada' where id = p_clase;
end;
$$;

-- El alumno marca un ejercicio como hecho (o pendiente).
create or replace function public.coach_ejercicio_estado(p_ejercicio uuid, p_hecho boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  update public.coach_ejercicios
    set estado = case when p_hecho then 'hecho' else 'pendiente' end, hecho_en = case when p_hecho then now() end
    where id = p_ejercicio and alumno = v_yo;
  if not found then raise exception 'sin_permiso' using errcode = '42501'; end if;
end;
$$;

-- Aviso al alumno de un ejercicio nuevo o de un comentario en su jugada (lo llaman los triggers de abajo).
create or replace function public.coach_trg_avisos()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  j public.coach_jugadas;
begin
  if tg_table_name = 'coach_ejercicios' then
    perform public.push_encolar(new.alumno, 'coach', 'Ejercicio nuevo', new.titulo, '#/mi-coach', 'coach-ejercicio-' || new.id);
  elsif tg_table_name = 'coach_comentarios_jugada' then
    select * into j from public.coach_jugadas where id = new.jugada;
    if j.id is not null and new.autor = j.coach then
      perform public.push_encolar(j.alumno, 'coach', 'Tu coach ha comentado tu jugada', left(new.texto, 120), '#/mi-coach', 'coach-comentario-' || new.id);
    end if;
  end if;
  perform public.push_disparar();
  return new;
end;
$$;
revoke all on function public.coach_trg_avisos() from public, anon, authenticated;
drop trigger if exists coach_ejercicios_avisos on public.coach_ejercicios;
create trigger coach_ejercicios_avisos after insert on public.coach_ejercicios for each row execute function public.coach_trg_avisos();
drop trigger if exists coach_comentarios_avisos on public.coach_comentarios_jugada;
create trigger coach_comentarios_avisos after insert on public.coach_comentarios_jugada for each row execute function public.coach_trg_avisos();

-- Aviso del coach a un grupo (un «mensaje fijado» en forma de push, con la preferencia coach). Devuelve a cuántos avisó.
create or replace function public.coach_aviso_grupo(p_grupo uuid, p_texto text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_texto text := btrim(coalesce(p_texto, ''));
  v_nombre text;
  v_d uuid;
  v_n integer := 0;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.coach_grupo_es_coach(p_grupo, v_yo) then raise exception 'sin_permiso' using errcode = '42501'; end if;
  if char_length(v_texto) < 1 or char_length(v_texto) > 200 then raise exception 'datos_invalidos' using errcode = '22023'; end if;
  select nombre into v_nombre from public.coach_grupos where id = p_grupo;
  for v_d in select alumno from public.coach_grupo_miembros where grupo = p_grupo loop
    perform public.push_encolar(v_d, 'coach', 'Aviso de tu coach · ' || v_nombre, v_texto, '#/chat/c/' || p_grupo, 'coach-aviso-' || p_grupo || '-' || extract(epoch from now())::bigint);
    v_n := v_n + 1;
  end loop;
  perform public.push_disparar();
  return v_n;
end;
$$;

-- Prueba gratis de 14 días del plan Coach: solo coaches, una vez por usuario, sin plan propio en curso.
create or replace function public.empezar_prueba_coach()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  p public.profiles;
  v_hasta timestamptz;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into p from public.profiles where id = v_yo for update;
  if not found then raise exception 'perfil_inexistente' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.coaches where usuario = v_yo) then raise exception 'no_es_coach' using errcode = 'PL026'; end if;
  if p.coach_plan_hasta is not null and p.coach_plan_hasta > now() then raise exception 'coach_con_plan' using errcode = 'PL025'; end if;
  if p.prueba_coach_usada_en is not null then raise exception 'prueba_coach_ya_usada' using errcode = 'PL024'; end if;
  v_hasta := now() + interval '14 days';
  update public.profiles
    set coach_plan_desde = now(), coach_plan_hasta = v_hasta, coach_plan_origen = 'prueba', prueba_coach_usada_en = now()
    where id = v_yo;
  return v_hasta;
end;
$$;

revoke all on function public.coach_solicitar(uuid) from public, anon;
revoke all on function public.coach_responder_solicitud(uuid, boolean) from public, anon;
revoke all on function public.coach_codigo_crear() from public, anon;
revoke all on function public.coach_info_codigo(text) from public, anon;
revoke all on function public.coach_unirse_codigo(text) from public, anon;
revoke all on function public.coach_quitar_alumno(uuid, uuid) from public, anon;
revoke all on function public.coach_clubes_declarar(uuid[]) from public, anon;
revoke all on function public.club_coach_incluir(uuid, uuid, boolean) from public, anon;
revoke all on function public.coach_grupo_crear(text, text) from public, anon;
revoke all on function public.coach_grupo_miembro(uuid, uuid, boolean) from public, anon;
revoke all on function public.coach_grupo_borrar(uuid) from public, anon;
revoke all on function public.coach_clase_crear(text, uuid, uuid, text, timestamptz, integer, uuid, text, integer, integer) from public, anon;
revoke all on function public.coach_clase_cancelar(uuid, boolean) from public, anon;
revoke all on function public.coach_clase_confirmar(uuid, boolean) from public, anon;
revoke all on function public.coach_pasar_lista(uuid, jsonb) from public, anon;
revoke all on function public.coach_ejercicio_estado(uuid, boolean) from public, anon;
revoke all on function public.coach_aviso_grupo(uuid, text) from public, anon;
revoke all on function public.empezar_prueba_coach() from public, anon;
grant execute on function public.coach_solicitar(uuid) to authenticated;
grant execute on function public.coach_responder_solicitud(uuid, boolean) to authenticated;
grant execute on function public.coach_codigo_crear() to authenticated;
grant execute on function public.coach_info_codigo(text) to authenticated;
grant execute on function public.coach_unirse_codigo(text) to authenticated;
grant execute on function public.coach_quitar_alumno(uuid, uuid) to authenticated;
grant execute on function public.coach_clubes_declarar(uuid[]) to authenticated;
grant execute on function public.club_coach_incluir(uuid, uuid, boolean) to authenticated;
grant execute on function public.coach_grupo_crear(text, text) to authenticated;
grant execute on function public.coach_grupo_miembro(uuid, uuid, boolean) to authenticated;
grant execute on function public.coach_grupo_borrar(uuid) to authenticated;
grant execute on function public.coach_clase_crear(text, uuid, uuid, text, timestamptz, integer, uuid, text, integer, integer) to authenticated;
grant execute on function public.coach_clase_cancelar(uuid, boolean) to authenticated;
grant execute on function public.coach_clase_confirmar(uuid, boolean) to authenticated;
grant execute on function public.coach_pasar_lista(uuid, jsonb) to authenticated;
grant execute on function public.coach_ejercicio_estado(uuid, boolean) to authenticated;
grant execute on function public.coach_aviso_grupo(uuid, text) to authenticated;
grant execute on function public.empezar_prueba_coach() to authenticated;

-- ============================================================================
-- 7. Storage: bucket privado `jugadas-coach` (solo si este proyecto tiene Storage)
-- ============================================================================

-- ¿Puede este usuario tocar este objeto? Ruta: <alumno>/<coach>/<archivo>. modo 'leer' (alumno o su coach) | 'escribir' (el alumno,
-- con su coach activo) | 'borrar' (el alumno). Los dos primeros tramos se validan como uuid sin lanzar errores.
create or replace function public.coach_storage_permiso(p_nombre text, p_usuario uuid, p_modo text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_partes text[] := string_to_array(p_nombre, '/');
  v_alumno uuid;
  v_coach uuid;
begin
  if p_usuario is null or coalesce(array_length(v_partes, 1), 0) < 3 then return false; end if;
  if v_partes[1] !~ '^[0-9a-fA-F-]{36}$' or v_partes[2] !~ '^[0-9a-fA-F-]{36}$' then return false; end if;
  v_alumno := v_partes[1]::uuid;
  v_coach := v_partes[2]::uuid;
  if p_modo = 'borrar' then return v_alumno = p_usuario; end if;
  if p_modo = 'escribir' then return v_alumno = p_usuario and public.coach_es_coach_de(v_coach, v_alumno); end if;
  return (v_alumno = p_usuario or v_coach = p_usuario) and public.coach_es_coach_de(v_coach, v_alumno);
end;
$$;
revoke all on function public.coach_storage_permiso(text, uuid, text) from public, anon;
grant execute on function public.coach_storage_permiso(text, uuid, text) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'Este proyecto no tiene Storage: se omite el bucket de jugadas-coach.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('jugadas-coach', 'jugadas-coach', false, 26214400, array['video/mp4', 'video/webm', 'video/quicktime'])
  on conflict (id) do update
    set public = false, file_size_limit = 26214400, allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime'];

  drop policy if exists "jugadas_coach_leer" on storage.objects;
  create policy "jugadas_coach_leer" on storage.objects for select to authenticated
    using (bucket_id = 'jugadas-coach' and public.coach_storage_permiso(name, auth.uid(), 'leer'));

  drop policy if exists "jugadas_coach_subir" on storage.objects;
  create policy "jugadas_coach_subir" on storage.objects for insert to authenticated
    with check (bucket_id = 'jugadas-coach' and public.coach_storage_permiso(name, auth.uid(), 'escribir'));

  drop policy if exists "jugadas_coach_borrar" on storage.objects;
  create policy "jugadas_coach_borrar" on storage.objects for delete to authenticated
    using (bucket_id = 'jugadas-coach' and public.coach_storage_permiso(name, auth.uid(), 'borrar'));
end;
$$;

-- ============================================================================
-- 8. Administración (requiere 0013)
-- ============================================================================

do $$
begin
  if to_regprocedure('public.admin_exigir()') is null then
    raise notice 'Sin 0013: se omiten las funciones de administración de coaches. Ejecuta 0013 y vuelve a ejecutar 0015.';
    return;
  end if;

  -- Lista de coaches. p_filtro: todos | con_plan | prueba | pago | regalo | caducan_7_dias | sin_plan
  -- `plan_vigente` = 'coach' (propio), 'club' (incluido por un club con plan) o null.
  create or replace function public.admin_coaches(p_filtro text default 'todos', p_busqueda text default '', p_limite integer default 50, p_offset integer default 0)
  returns table (
    id uuid, correo text, nombre text, plan_vigente text, plan_origen text, plan_desde timestamptz, plan_hasta timestamptz,
    dias_restantes integer, alumnos bigint, prueba_usada boolean, total bigint
  )
  language plpgsql
  stable
  security definer
  set search_path = public
  as $g$
  #variable_conflict use_column
  declare
    v_q text := lower(btrim(coalesce(p_busqueda, '')));
    v_lim integer := least(greatest(coalesce(p_limite, 50), 1), 500);
    v_off integer := greatest(coalesce(p_offset, 0), 0);
  begin
    perform public.admin_exigir();
    if p_filtro is null or p_filtro not in ('todos', 'con_plan', 'prueba', 'pago', 'regalo', 'caducan_7_dias', 'sin_plan') then
      raise exception 'filtro_invalido' using errcode = '22023';
    end if;
    return query
    with base as (
      select c.usuario as cid, u.email::text as ccorreo, trim(concat_ws(' ', p.nombre, p.apellidos)) as cnombre,
             public.coach_plan_vigente(c.usuario) as cvig, p.coach_plan_origen as corigen, p.coach_plan_desde as cdesde, p.coach_plan_hasta as chasta,
             (p.coach_plan_hasta is not null and p.coach_plan_hasta > now()) as cpropio,
             (select count(*) from public.coach_alumnos a where a.coach = c.usuario and a.estado = 'activo') as calumnos,
             (p.prueba_coach_usada_en is not null) as cprueba
      from public.coaches c
      join public.profiles p on p.id = c.usuario
      left join auth.users u on u.id = c.usuario
    ), filtrada as (
      select b.*, count(*) over () as total
      from base b
      where (v_q = '' or position(v_q in lower(b.cnombre)) > 0 or position(v_q in lower(coalesce(b.ccorreo, ''))) > 0)
        and case p_filtro
          when 'todos' then true
          when 'con_plan' then b.cvig is not null
          when 'sin_plan' then b.cvig is null
          when 'prueba' then b.cpropio and b.corigen = 'prueba'
          when 'pago' then b.cpropio and b.corigen = 'pago'
          when 'regalo' then b.cpropio and b.corigen = 'regalo'
          when 'caducan_7_dias' then b.cpropio and b.chasta <= now() + interval '7 days'
        end
      order by (b.cvig is not null) desc, b.chasta nulls last, b.cnombre, b.cid
      limit v_lim offset v_off
    )
    select f.cid, f.ccorreo, f.cnombre, f.cvig, case when f.cpropio then f.corigen end, f.cdesde, f.chasta,
           case when f.cpropio then ceil(extract(epoch from (f.chasta - now())) / 86400)::integer else 0 end,
           f.calumnos, f.cprueba, f.total
    from filtrada f
    order by (f.cvig is not null) desc, f.chasta nulls last, f.cnombre, f.cid;
  end;
  $g$;

  -- Da o alarga el plan Coach (prueba, pago o regalo) p_dias días a un coach.
  create or replace function public.admin_plan_coach(p_usuario uuid, p_dias integer, p_origen text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $h$
  declare
    v_admin uuid := auth.uid();
    p public.profiles;
    v_activo boolean;
    v_hasta timestamptz;
    v_desde timestamptz;
  begin
    perform public.admin_exigir();
    if p_origen is null or p_origen not in ('prueba', 'pago', 'regalo') then raise exception 'origen_invalido' using errcode = '22023'; end if;
    if p_dias is null or p_dias < 1 or p_dias > 36500 then raise exception 'dias_invalidos' using errcode = '22023'; end if;
    select * into p from public.profiles where id = p_usuario for update;
    if not found then raise exception 'usuario_no_existe' using errcode = 'P0002'; end if;
    v_activo := p.coach_plan_hasta is not null and p.coach_plan_hasta > now();
    v_hasta := greatest(case when v_activo then p.coach_plan_hasta else now() end, now()) + make_interval(days => p_dias);
    v_desde := case when v_activo then coalesce(p.coach_plan_desde, now()) else now() end;
    update public.profiles
      set coach_plan_desde = v_desde, coach_plan_hasta = v_hasta, coach_plan_origen = p_origen,
          prueba_coach_usada_en = case when p_origen = 'prueba' then coalesce(p.prueba_coach_usada_en, now()) else p.prueba_coach_usada_en end
      where id = p_usuario;
    insert into public.admin_acciones (admin_id, usuario, accion, detalle)
      values (v_admin, p_usuario, 'plan_coach', jsonb_build_object('origen', p_origen, 'dias', p_dias, 'hasta', v_hasta));
    return jsonb_build_object('plan_origen', p_origen, 'plan_desde', v_desde, 'plan_hasta', v_hasta);
  end;
  $h$;

  create or replace function public.admin_quitar_plan_coach(p_usuario uuid)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $i$
  declare
    v_admin uuid := auth.uid();
    p public.profiles;
  begin
    perform public.admin_exigir();
    select * into p from public.profiles where id = p_usuario for update;
    if not found then raise exception 'usuario_no_existe' using errcode = 'P0002'; end if;
    update public.profiles set coach_plan_desde = null, coach_plan_hasta = null, coach_plan_origen = null where id = p_usuario;
    insert into public.admin_acciones (admin_id, usuario, accion, detalle)
      values (v_admin, p_usuario, 'quitar_plan_coach', jsonb_build_object('origen_antes', p.coach_plan_origen, 'hasta_antes', p.coach_plan_hasta));
    return jsonb_build_object('coach_plan', null);
  end;
  $i$;

  revoke all on function public.admin_coaches(text, text, integer, integer) from public, anon;
  revoke all on function public.admin_plan_coach(uuid, integer, text) from public, anon;
  revoke all on function public.admin_quitar_plan_coach(uuid) from public, anon;
  grant execute on function public.admin_coaches(text, text, integer, integer) to authenticated;
  grant execute on function public.admin_plan_coach(uuid, integer, text) to authenticated;
  grant execute on function public.admin_quitar_plan_coach(uuid) to authenticated;

  -- Resumen del panel: lo de 0014 (usuarios, planes Pro y clubes) más los coaches.
  create or replace function public.admin_resumen()
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = public
  as $f$
  declare
    v_hoy timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
    r jsonb;
    rc jsonb;
    rco jsonb;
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
    select jsonb_build_object(
      'clubes_en_prueba', count(*) filter (where c.club_plan_origen = 'prueba'),
      'clubes_pago', count(*) filter (where c.club_plan_origen = 'pago'),
      'clubes_regalo', count(*) filter (where c.club_plan_origen = 'regalo'),
      'clubes_caducan_7_dias', count(*) filter (where c.club_plan_hasta <= now() + interval '7 days')
    ) into rc
    from public.clubes c
    where c.club_plan is not null and (c.club_plan_hasta is null or c.club_plan_hasta > now());
    select jsonb_build_object(
      'coaches', (select count(*) from public.coaches),
      'coaches_en_prueba', count(*) filter (where p.coach_plan_origen = 'prueba'),
      'coaches_pago', count(*) filter (where p.coach_plan_origen = 'pago'),
      'coaches_regalo', count(*) filter (where p.coach_plan_origen = 'regalo'),
      'coaches_caducan_7_dias', count(*) filter (where p.coach_plan_hasta <= now() + interval '7 days')
    ) into rco
    from public.profiles p
    where p.coach_plan_hasta is not null and p.coach_plan_hasta > now();
    return r || rc || rco;
  end;
  $f$;
  revoke all on function public.admin_resumen() from public, anon;
  grant execute on function public.admin_resumen() to authenticated;

  -- Informe semanal: lo de 0014 más 'coaches_prueba' (pruebas de coach en curso) y 'coaches_caducan' (planes de coach que caducan en 7 días).
  create or replace function public.informe_datos(p_dias integer default 7)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = public
  as $j$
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
                                                  then case when p.plan_periodo = 'anual' then 39.99 / 12 else 4.99 end end), 0), 2),
          'clubes_en_prueba', (select count(*) from public.clubes c where c.club_plan is not null and c.club_plan_origen = 'prueba' and c.club_plan_hasta > now()),
          'clubes_caducan_7_dias', (select count(*) from public.clubes c where c.club_plan is not null and c.club_plan_hasta > now() and c.club_plan_hasta <= now() + interval '7 days'),
          'coaches', (select count(*) from public.coaches),
          'coaches_en_prueba', (select count(*) from public.profiles q where q.coach_plan_origen = 'prueba' and q.coach_plan_hasta > now()),
          'coaches_pago', (select count(*) from public.profiles q where q.coach_plan_origen = 'pago' and q.coach_plan_hasta > now()),
          'coaches_caducan_7_dias', (select count(*) from public.profiles q where q.coach_plan_hasta > now() and q.coach_plan_hasta <= now() + interval '7 days'))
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
      'clubes_prueba', coalesce((
        select jsonb_agg(jsonb_build_object('nombre', c.nombre, 'correo', u.email, 'hasta', c.club_plan_hasta, 'origen', c.club_plan) order by c.club_plan_hasta)
        from public.clubes c left join auth.users u on u.id = c.creado_por
        where c.club_plan is not null and c.club_plan_origen = 'prueba' and c.club_plan_hasta > now()), '[]'::jsonb),
      'clubes_caducan', coalesce((
        select jsonb_agg(jsonb_build_object('nombre', c.nombre, 'correo', u.email, 'hasta', c.club_plan_hasta, 'origen', c.club_plan_origen) order by c.club_plan_hasta)
        from public.clubes c left join auth.users u on u.id = c.creado_por
        where c.club_plan is not null and c.club_plan_hasta > now() and c.club_plan_hasta <= now() + interval '7 days'), '[]'::jsonb),
      'coaches_prueba', coalesce((
        select jsonb_agg(jsonb_build_object('nombre', trim(concat_ws(' ', p.nombre, p.apellidos)), 'correo', u.email, 'hasta', p.coach_plan_hasta) order by p.coach_plan_hasta)
        from public.profiles p join auth.users u on u.id = p.id
        where p.coach_plan_origen = 'prueba' and p.coach_plan_hasta > now()), '[]'::jsonb),
      'coaches_caducan', coalesce((
        select jsonb_agg(jsonb_build_object('nombre', trim(concat_ws(' ', p.nombre, p.apellidos)), 'correo', u.email, 'hasta', p.coach_plan_hasta, 'origen', p.coach_plan_origen) order by p.coach_plan_hasta)
        from public.profiles p join auth.users u on u.id = p.id
        where p.coach_plan_hasta > now() and p.coach_plan_hasta <= now() + interval '7 days'), '[]'::jsonb),
      'semanas', coalesce((
        select jsonb_agg(jsonb_build_object('semana', s::date, 'registros',
          (select count(*) from auth.users u where (u.created_at at time zone 'Europe/Madrid') >= s and (u.created_at at time zone 'Europe/Madrid') < s + interval '1 week')) order by s)
        from generate_series(v_lunes - interval '7 weeks', v_lunes, interval '1 week') as s), '[]'::jsonb),
      'admins', coalesce((select jsonb_agg(u.email order by u.email) from public.admins a join auth.users u on u.id = a.user_id where u.email is not null), '[]'::jsonb)
    ) into r;
    return r;
  end;
  $j$;
  revoke all on function public.informe_datos(integer) from public, anon, authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.informe_datos(integer) to service_role;
  end if;
end;
$$;
