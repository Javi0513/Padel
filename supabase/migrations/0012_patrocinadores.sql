-- Palazo · 0012: patrocinadores en el directo (v0.21.0)
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de 0008, 0009 y 0010. Es idempotente (se puede repetir).
--
-- Qué hace:
--   1. Bucket de Storage público `patrocinadores` (≤ 150 KB por archivo; webp, png o jpeg) y políticas de storage.objects:
--      lectura pública; subir, cambiar y borrar solo dentro de tu carpeta `<user_id>/`.
--   2. Función patrocinadores_validos(jsonb): lista de hasta 8 logos { id, url, nombre? }; la url debe ser https y apuntar al
--      bucket `patrocinadores` (no se aceptan imágenes de otros sitios ni data URLs).
--   3. clubes.patrocinadores (jsonb, por defecto []) con ese check. Solo la cambia su gestor (clubes.creado_por, aunque el club
--      esté verificado) con la función club_fijar_patrocinadores(), que exige Pro o club verificado con plan Club/Club Pro.
--   4. Torneos: los logos van en tournaments.config -> 'patrocinadores' (ausente = hereda los del club). Mismo check de formato y
--      un trigger que exige Pro o torneo de un club verificado con plan (error plan_patrocinadores, PL006).
-- Los logos viajan al espectador por el mismo canal que el marcador (nada de esto toca el directo).

-- ============================================================================
-- 1. Validación de la lista de logos
-- ============================================================================

create or replace function public.patrocinadores_validos(p jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  e jsonb;
begin
  if p is null then return true; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 8 then return false; end if;
  for e in select x from jsonb_array_elements(p) as x loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if jsonb_typeof(e -> 'url') is distinct from 'string' then return false; end if;
    if char_length(e ->> 'url') > 500
       or (e ->> 'url') !~ '^https://[^ ]+$'
       or position('/storage/v1/object/public/patrocinadores/' in (e ->> 'url')) = 0 then
      return false;
    end if;
    if (e -> 'nombre') is not null and (jsonb_typeof(e -> 'nombre') <> 'string' or char_length(e ->> 'nombre') > 40) then return false; end if;
    if (e -> 'id') is not null and (jsonb_typeof(e -> 'id') <> 'string' or char_length(e ->> 'id') > 40) then return false; end if;
  end loop;
  return true;
end;
$$;

-- ============================================================================
-- 2. Columna en clubes y check en la config de los torneos
-- ============================================================================

alter table public.clubes add column if not exists patrocinadores jsonb not null default '[]'::jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clubes_patrocinadores_ok') then
    alter table public.clubes add constraint clubes_patrocinadores_ok check (public.patrocinadores_validos(patrocinadores));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tournaments_patrocinadores_ok') then
    alter table public.tournaments add constraint tournaments_patrocinadores_ok check (public.patrocinadores_validos(config -> 'patrocinadores'));
  end if;
end;
$$;
-- Solo se escribe con club_fijar_patrocinadores (como club_plan)
revoke update (patrocinadores) on public.clubes from anon, authenticated;

-- ============================================================================
-- 3. Funciones y trigger
-- ============================================================================

-- El gestor del club (quien lo creó) fija sus patrocinadores. Hace falta Pro o un club verificado con plan Club/Club Pro.
create or replace function public.club_fijar_patrocinadores(p_club uuid, p_lista jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  c public.clubes;
  v_lista jsonb := coalesce(p_lista, '[]'::jsonb);
  e jsonb;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into c from public.clubes where id = p_club for update;
  if not found then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
  if c.creado_por is distinct from v_yo then raise exception 'club_no_editable' using errcode = '42501'; end if;
  if not (public.es_pro(v_yo) or (c.verificado and c.club_plan is not null)) then
    raise exception 'plan_patrocinadores' using errcode = 'PL006', detail = 'Los patrocinadores son de Pro y de los clubes con plan Club o Club Pro.';
  end if;
  if not public.patrocinadores_validos(v_lista) then raise exception 'patrocinadores_invalidos' using errcode = '22023'; end if;
  -- los logos del club deben estar en la carpeta de su gestor
  for e in select x from jsonb_array_elements(v_lista) as x loop
    if position('/storage/v1/object/public/patrocinadores/' || v_yo::text || '/' in (e ->> 'url')) = 0 then
      raise exception 'patrocinadores_invalidos' using errcode = '22023';
    end if;
  end loop;
  update public.clubes set patrocinadores = v_lista, actualizado = now() where id = p_club;
end;
$$;
revoke all on function public.club_fijar_patrocinadores(uuid, jsonb) from public, anon;
grant execute on function public.club_fijar_patrocinadores(uuid, jsonb) to authenticated;

-- Torneos: poner logos propios exige Pro (del organizador) o club verificado con plan.
create or replace function public.plan_trg_patrocinadores_torneo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if jsonb_typeof(new.config -> 'patrocinadores') = 'array' and jsonb_array_length(new.config -> 'patrocinadores') > 0
     and (tg_op = 'INSERT' or (new.config -> 'patrocinadores') is distinct from (old.config -> 'patrocinadores'))
     and not (public.es_pro(new.creador) or public.plan_club_exento(new.club_id)) then
    raise exception 'plan_patrocinadores' using errcode = 'PL006', detail = 'Los patrocinadores son de Pro y de los clubes con plan Club o Club Pro.';
  end if;
  return new;
end;
$$;
drop trigger if exists plan_patro_torneos_ins on public.tournaments;
create trigger plan_patro_torneos_ins before insert on public.tournaments for each row execute function public.plan_trg_patrocinadores_torneo();
drop trigger if exists plan_patro_torneos_upd on public.tournaments;
create trigger plan_patro_torneos_upd before update of config on public.tournaments for each row execute function public.plan_trg_patrocinadores_torneo();

-- ============================================================================
-- 4. Storage: bucket público y políticas (solo si este proyecto tiene Storage)
-- ============================================================================

do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'Este proyecto no tiene Storage: se omite el bucket de patrocinadores.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('patrocinadores', 'patrocinadores', true, 153600, array['image/webp', 'image/png', 'image/jpeg'])
  on conflict (id) do update
    set public = true, file_size_limit = 153600, allowed_mime_types = array['image/webp', 'image/png', 'image/jpeg'];

  drop policy if exists "patrocinadores_leer" on storage.objects;
  create policy "patrocinadores_leer" on storage.objects for select to anon, authenticated
    using (bucket_id = 'patrocinadores');

  drop policy if exists "patrocinadores_subir" on storage.objects;
  create policy "patrocinadores_subir" on storage.objects for insert to authenticated
    with check (bucket_id = 'patrocinadores' and (storage.foldername(name))[1] = auth.uid()::text);

  drop policy if exists "patrocinadores_cambiar" on storage.objects;
  create policy "patrocinadores_cambiar" on storage.objects for update to authenticated
    using (bucket_id = 'patrocinadores' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'patrocinadores' and (storage.foldername(name))[1] = auth.uid()::text);

  drop policy if exists "patrocinadores_borrar" on storage.objects;
  create policy "patrocinadores_borrar" on storage.objects for delete to authenticated
    using (bucket_id = 'patrocinadores' and (storage.foldername(name))[1] = auth.uid()::text);
end;
$$;
