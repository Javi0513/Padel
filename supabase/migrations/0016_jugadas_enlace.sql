-- ============================================================================
-- Palazo · 0016 · Jugadas por enlace (v0.26.0)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0015 (necesita 0015: coach_jugadas y coach_es_coach_de).
--
--  1. coach_jugadas.enlace: dirección del vídeo que el alumno ha subido donde quiera (YouTube oculto, Google Drive, iCloud, Dropbox,
--     Instagram...). Debe empezar por https://, tener ≤ 500 caracteres y no llevar espacios.
--  2. coach_jugadas.ruta pasa a ser opcional y tamano también (una jugada por enlace no tiene archivo). Un check obliga a que
--     haya exactamente UNO de los dos, ruta (vídeo antiguo en Storage) o enlace, así las filas de 0015 siguen siendo válidas.
--  3. Insert: la política coach_jugadas_insert se redefine para que las jugadas NUEVAS solo puedan crearse con enlace (ruta nula).
--     Sigue igual lo demás: solo el alumno con relación activa con ese coach crea, solo el alumno borra, alumno y coach leen.
--  4. Storage: la app ya NO sube vídeos a Supabase. El bucket privado `jugadas-coach` NO se borra (las jugadas antiguas con `ruta`
--     siguen viéndose con enlace firmado y se pueden quitar), pero se elimina su política de subida (jugadas_coach_subir): nadie
--     puede añadir archivos nuevos. Leer y borrar quedan como estaban.
--
--  No se redefine ninguna función de 0004-0015, así que se conserva todo lo anterior.
--
--  Si vuelves a ejecutar 0015 DESPUÉS de esta migración, esa migración recrea la política de insert con ruta y la de subida a Storage:
--  ejecuta 0016 otra vez. (Las columnas y los checks de aquí no se deshacen.)
--
-- Errores: los de 0015 (sin_permiso 42501, no_autenticado 28000...). Un enlace no válido lo rechaza el check (23514).
-- ============================================================================

-- ============================================================================
-- 1. Columna enlace y columnas opcionales
-- ============================================================================

alter table public.coach_jugadas add column if not exists enlace text;
alter table public.coach_jugadas alter column ruta drop not null;
alter table public.coach_jugadas alter column tamano drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coach_jugadas_enlace_check') then
    alter table public.coach_jugadas add constraint coach_jugadas_enlace_check
      check (enlace is null or (enlace like 'https://%' and char_length(enlace) <= 500 and enlace !~ '\s'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'coach_jugadas_ruta_o_enlace_check') then
    alter table public.coach_jugadas add constraint coach_jugadas_ruta_o_enlace_check
      check ((ruta is null) <> (enlace is null));
  end if;
end;
$$;

-- ============================================================================
-- 2. Insert solo con enlace
-- ============================================================================

drop policy if exists coach_jugadas_insert on public.coach_jugadas;
create policy coach_jugadas_insert on public.coach_jugadas for insert to authenticated
  with check (alumno = auth.uid() and public.coach_es_coach_de(coach, auth.uid()) and enlace is not null and ruta is null);

-- ============================================================================
-- 3. Storage: ya no se suben vídeos (el bucket y la lectura/borrado se conservan)
-- ============================================================================

do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'Este proyecto no tiene Storage: no hay política de subida que quitar.';
    return;
  end if;
  drop policy if exists "jugadas_coach_subir" on storage.objects;
end;
$$;
