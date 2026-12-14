-- ============================================================================
-- Palazo · 0010 · Categorías en un mismo torneo (v0.18)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0009.
-- Los torneos de una sola categoría siguen funcionando igual con o sin esta migración.
-- Solo hace falta para torneos con VARIAS categorías (la app muestra un aviso si falta).
--
--  1. tournament_entries.categoria: categoría de cada inscripción ('' = torneo sin categorías).
--     La clave primaria pasa a (torneo_id, jugador_id, categoria): un jugador puede estar en varias categorías.
--  2. Límite de jugadores del plan (PL002) revisado: cuenta los jugadores DISTINTOS de todo el torneo,
--     no las filas, así que apuntarse a dos categorías no suma dos veces. Clubes verificados con plan siguen exentos.
--  3. Plazas por categoría: tournaments.config.categorias[].plazas (trigger BEFORE INSERT, error categoria_completa, PL005).
--  4. Los límites de tamaño de config/cuadro de 0001 se amplían para guardar varias categorías.
--
-- Qué se guarda dónde (JSON, sin más columnas):
--   tournaments.config  -> { categorias: [{ id, nombre, plazas?, formato, estado, opciones?, configSocial?, ... }], horario? }
--   tournaments.cuadro  -> { categorias: { <id>: { parejas, sueltos, partidos, rondasSociales?, grupos?, cuadroFinal?, ... } } }
-- Los torneos antiguos (sin `categorias`) se siguen leyendo igual.
-- ============================================================================

-- 1. Categoría de la inscripción y nueva clave primaria
alter table public.tournament_entries add column if not exists categoria text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournament_entries'::regclass and conname = 'tournament_entries_categoria_largo') then
    alter table public.tournament_entries add constraint tournament_entries_categoria_largo check (char_length(categoria) <= 40);
  end if;
end $$;

do $$
declare
  v_pk text;
begin
  select c.conname into v_pk from pg_constraint c
   where c.conrelid = 'public.tournament_entries'::regclass and c.contype = 'p'
     and not exists (select 1 from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (c.conkey) and a.attname = 'categoria');
  if v_pk is not null then
    execute format('alter table public.tournament_entries drop constraint %I', v_pk);
    alter table public.tournament_entries add primary key (torneo_id, jugador_id, categoria);
  end if;
end $$;

-- 2. Límite de jugadores del plan: jugadores distintos de todo el torneo (todas sus categorías)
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
  v_nuevos integer;
begin
  select creador, club_id into t from public.tournaments where id = new.torneo_id;
  if not found or public.plan_club_exento(t.club_id) then return new; end if;
  v_lim := public.plan_limite('jugadores_torneo', t.creador);
  if v_lim is null then return new; end if;
  select count(*) into v_actual from (
    select jugador_id as j from public.tournament_entries where torneo_id = new.torneo_id
    union
    select companero_id from public.tournament_entries where torneo_id = new.torneo_id and companero_id is not null
  ) x;
  select count(*) into v_nuevos from (select new.jugador_id as j union select new.companero_id where new.companero_id is not null) n
   where not exists (select 1 from public.tournament_entries e where e.torneo_id = new.torneo_id and (e.jugador_id = n.j or e.companero_id = n.j));
  if v_actual + v_nuevos > v_lim then
    raise exception 'plan_limite_parejas' using errcode = 'PL002', detail = 'Este torneo ya tiene el máximo de jugadores del plan del organizador (' || v_lim || ').';
  end if;
  return new;
end;
$$;
drop trigger if exists plan_inscripciones_ins on public.tournament_entries;
create trigger plan_inscripciones_ins before insert on public.tournament_entries for each row execute function public.plan_trg_inscripciones();

-- 3. Plazas por categoría
create or replace function public.cat_trg_plazas()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  c jsonb;
  v_plazas integer;
  v_individual boolean;
  v_ocupadas integer;
  v_despues integer;
  v_parejas integer;
  v_sueltos integer;
begin
  if new.categoria = '' then return new; end if;
  -- la fila ya existe: la clave primaria se encarga (el cliente trata el duplicado como éxito)
  if exists (select 1 from public.tournament_entries where torneo_id = new.torneo_id and jugador_id = new.jugador_id and categoria = new.categoria) then return new; end if;
  select e into c from public.tournaments t, jsonb_array_elements(coalesce(t.config -> 'categorias', '[]'::jsonb)) e
   where t.id = new.torneo_id and e ->> 'id' = new.categoria limit 1;
  if c is null then
    raise exception 'categoria_inexistente' using errcode = 'PL005', detail = 'La categoría no existe en este torneo.';
  end if;
  if c ->> 'plazas' is null then return new; end if;
  v_plazas := (c ->> 'plazas')::integer;
  v_individual := (c ->> 'formato') in ('americano', 'mexicano');
  if v_individual then
    select count(*) into v_ocupadas from (
      select jugador_id as j from public.tournament_entries where torneo_id = new.torneo_id and categoria = new.categoria
      union
      select companero_id from public.tournament_entries where torneo_id = new.torneo_id and categoria = new.categoria and companero_id is not null
    ) x;
    v_despues := v_ocupadas + 1 + (new.companero_id is not null)::int;
  else
    -- parejas inscritas + los sueltos de dos en dos (igual que cuenta la app)
    select count(*) filter (where companero_id is not null), count(*) filter (where companero_id is null)
      into v_parejas, v_sueltos
      from public.tournament_entries where torneo_id = new.torneo_id and categoria = new.categoria;
    v_despues := v_parejas + (new.companero_id is not null)::int + ceil((v_sueltos + (new.companero_id is null)::int) / 2.0)::int;
  end if;
  if v_despues > v_plazas then
    raise exception 'categoria_completa' using errcode = 'PL005', detail = 'La categoría ya no tiene plazas libres.';
  end if;
  return new;
end;
$$;
drop trigger if exists cat_plazas_ins on public.tournament_entries;
create trigger cat_plazas_ins before insert on public.tournament_entries for each row execute function public.cat_trg_plazas();

-- el cliente escribe la categoría al inscribirse (privilegio por columna, como el resto de la tabla)
grant insert (categoria) on public.tournament_entries to authenticated;

revoke all on function public.cat_trg_plazas() from public, anon, authenticated;
revoke all on function public.plan_trg_inscripciones() from public, anon, authenticated;

-- 4. Tamaños de config y cuadro (varias categorías guardan más datos)
do $$
declare
  c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.tournaments'::regclass and contype = 'c'
              and (pg_get_constraintdef(oid) like '%octet_length((config)%' or pg_get_constraintdef(oid) like '%octet_length((cuadro)%')
              and conname not in ('tournaments_config_tam', 'tournaments_cuadro_tam') loop
    execute format('alter table public.tournaments drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournaments'::regclass and conname = 'tournaments_config_tam') then
    alter table public.tournaments add constraint tournaments_config_tam check (octet_length(config::text) <= 40000);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.tournaments'::regclass and conname = 'tournaments_cuadro_tam') then
    alter table public.tournaments add constraint tournaments_cuadro_tam check (octet_length(cuadro::text) <= 500000);
  end if;
end $$;
