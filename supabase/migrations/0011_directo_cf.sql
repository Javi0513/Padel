-- Palazo · migración 0011: Directo Club Pro (Cloudflare Realtime SFU).
-- Idempotente: se puede ejecutar varias veces. Requiere 0008 (clubes) y 0009 (clubes.club_plan).
--
--   * directos_cf: un registro por directo emitido por Cloudflare (emisor, club, sesión de Cloudflare, pistas, estado).
--   * directos_cf_espectadores: un registro por espectador (sesión anónima) con su último latido y los segundos vistos.
--   * Escritura SOLO desde la Edge Function `directo` (service_role). Los usuarios solo pueden leer sus propios directos
--     (sin la sesión de Cloudflare ni las pistas) y preguntar si son elegibles (directo_cf_elegible()).
--   * Elegibilidad del emisor: es el creador (clubes.creado_por) de un club con verificado = true y club_plan = 'club_pro'.
--     No existe una tabla de gestores: el «gestor» de un club es quien lo creó en la app.
--   * Cupos del servidor (repetidos en src/lib/planes.ts, CUPOS_DIRECTO_CF): 300 espectadores simultáneos por directo
--     (latido en los últimos 60 s) y 600 horas de espectador al mes por club (mes natural, hora de Madrid).

-- ============================================================================
-- 1. Tablas
-- ============================================================================

create table if not exists public.directos_cf (
  id            uuid primary key default gen_random_uuid(),
  emisor_id     uuid not null references public.profiles (id) on delete cascade,
  club_id       uuid not null references public.clubes (id) on delete cascade,
  cf_session_id text not null,
  pistas        jsonb not null default '[]'::jsonb check (jsonb_typeof(pistas) = 'array' and jsonb_array_length(pistas) <= 8),
  estado        text not null default 'activo' check (estado in ('activo', 'terminado')),
  empezado_en   timestamptz not null default now(),
  terminado_en  timestamptz,
  ultimo_latido timestamptz not null default now()
);
create index if not exists directos_cf_club_idx on public.directos_cf (club_id, empezado_en desc);
create index if not exists directos_cf_emisor_idx on public.directos_cf (emisor_id, estado);
alter table public.directos_cf enable row level security;

create table if not exists public.directos_cf_espectadores (
  directo_id         uuid not null references public.directos_cf (id) on delete cascade,
  espectador_sesion  uuid not null,
  cf_session_id      text,
  creado             timestamptz not null default now(),
  ultimo_latido      timestamptz not null default now(),
  segundos           integer not null default 0 check (segundos >= 0),
  primary key (directo_id, espectador_sesion)
);
create index if not exists directos_cf_esp_latido_idx on public.directos_cf_espectadores (directo_id, ultimo_latido desc);
create index if not exists directos_cf_esp_creado_idx on public.directos_cf_espectadores (creado);
alter table public.directos_cf_espectadores enable row level security;

-- ============================================================================
-- 2. Permisos y RLS (estricta: nadie escribe desde el cliente)
-- ============================================================================

revoke all on public.directos_cf, public.directos_cf_espectadores from public, anon, authenticated;
-- El emisor lee los suyos, sin la sesión de Cloudflare ni las pistas.
grant select (id, emisor_id, club_id, estado, empezado_en, terminado_en) on public.directos_cf to authenticated;
drop policy if exists directos_cf_select on public.directos_cf;
create policy directos_cf_select on public.directos_cf for select to authenticated using (emisor_id = auth.uid());
-- directos_cf_espectadores: RLS activada y sin ninguna política ni permiso: solo service_role.

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.directos_cf, public.directos_cf_espectadores to service_role;
  end if;
end;
$$;

-- ============================================================================
-- 3. Funciones
-- ============================================================================

-- Club Pro del que es gestor (creador) el usuario: verificado y con club_plan = 'club_pro'. null si no tiene ninguno.
create or replace function public.directo_cf_club_de(p_uid uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.id from public.clubes c
  where c.creado_por = p_uid and c.verificado = true and c.club_plan = 'club_pro'
  order by c.creado
  limit 1;
$$;

-- Para el cliente: ¿puedo emitir por Cloudflare? Devuelve {club_id, club} o null.
create or replace function public.directo_cf_elegible()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('club_id', c.id, 'club', c.nombre)
  from public.clubes c
  where c.id = public.directo_cf_club_de(auth.uid());
$$;

-- Segundos de espectador consumidos por un club en el mes en curso (hora de Madrid).
create or replace function public.directo_cf_uso_mes(p_club uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(e.segundos), 0)::bigint
  from public.directos_cf_espectadores e
  join public.directos_cf d on d.id = e.directo_id
  where d.club_id = p_club
    and e.creado >= date_trunc('month', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
$$;

-- Espectadores simultáneos (latido en los últimos 60 s) y uso del mes del club de un directo.
create or replace function public.directo_cf_resumen(p_directo uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'espectadores', (select count(*) from public.directos_cf_espectadores e where e.directo_id = d.id and e.ultimo_latido > now() - interval '60 seconds'),
    'uso_segundos', public.directo_cf_uso_mes(d.club_id),
    'cupo_segundos', 600 * 3600,
    'max_espectadores', 300
  )
  from public.directos_cf d where d.id = p_directo;
$$;

-- Un espectador entra (o se refresca). Devuelve: ok | lleno | cupo_mes | no_activo.
-- Un directo se considera activo si no está terminado y su emisor dio señales en los últimos 3 minutos.
create or replace function public.directo_cf_unirse(p_directo uuid, p_sesion uuid, p_cf_session text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.directos_cf;
  v_activos integer;
  v_existe boolean;
begin
  perform pg_advisory_xact_lock(hashtext(p_directo::text));
  select * into d from public.directos_cf where id = p_directo;
  if not found or d.estado <> 'activo' or d.ultimo_latido < now() - interval '3 minutes' then return 'no_activo'; end if;

  select exists (select 1 from public.directos_cf_espectadores where directo_id = p_directo and espectador_sesion = p_sesion) into v_existe;
  if public.directo_cf_uso_mes(d.club_id) >= 600 * 3600 then return 'cupo_mes'; end if;
  select count(*) into v_activos from public.directos_cf_espectadores
    where directo_id = p_directo and ultimo_latido > now() - interval '60 seconds' and espectador_sesion <> p_sesion;
  if v_activos >= 300 then return 'lleno'; end if;

  if v_existe then
    update public.directos_cf_espectadores set ultimo_latido = now(), cf_session_id = coalesce(p_cf_session, cf_session_id)
      where directo_id = p_directo and espectador_sesion = p_sesion;
  else
    insert into public.directos_cf_espectadores (directo_id, espectador_sesion, cf_session_id) values (p_directo, p_sesion, p_cf_session);
  end if;
  return 'ok';
end;
$$;

-- Latido de un espectador (cada ~30 s): suma el tiempo transcurrido (máx. 60 s por latido).
-- Devuelve: ok | cupo_mes | no_activo | desconocido.
create or replace function public.directo_cf_latido(p_directo uuid, p_sesion uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d public.directos_cf;
  e public.directos_cf_espectadores;
begin
  select * into d from public.directos_cf where id = p_directo;
  if not found or d.estado <> 'activo' or d.ultimo_latido < now() - interval '3 minutes' then return 'no_activo'; end if;
  select * into e from public.directos_cf_espectadores where directo_id = p_directo and espectador_sesion = p_sesion for update;
  if not found then return 'desconocido'; end if;
  update public.directos_cf_espectadores
    set segundos = segundos + least(60, greatest(0, extract(epoch from (now() - ultimo_latido))::integer)), ultimo_latido = now()
    where directo_id = p_directo and espectador_sesion = p_sesion;
  if public.directo_cf_uso_mes(d.club_id) >= 600 * 3600 then return 'cupo_mes'; end if;
  return 'ok';
end;
$$;

-- Solo la Edge Function (service_role) usa estas funciones; el cliente solo directo_cf_elegible().
revoke execute on function public.directo_cf_club_de(uuid) from public, anon, authenticated;
revoke execute on function public.directo_cf_uso_mes(uuid) from public, anon, authenticated;
revoke execute on function public.directo_cf_resumen(uuid) from public, anon, authenticated;
revoke execute on function public.directo_cf_unirse(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.directo_cf_latido(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.directo_cf_elegible() from public, anon;
grant execute on function public.directo_cf_elegible() to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.directo_cf_club_de(uuid), public.directo_cf_uso_mes(uuid), public.directo_cf_resumen(uuid),
      public.directo_cf_unirse(uuid, uuid, text), public.directo_cf_latido(uuid, uuid) to service_role;
  end if;
end;
$$;
