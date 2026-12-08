-- Palazo · migración 0003: confirmación del resultado por la pareja rival (anti-trampas de nivel).
-- Ejecutar DESPUÉS de 0001 y 0002. Idempotente: se puede ejecutar varias veces.
--
-- Flujo:
--   * Partido COMPETITIVO con ganador -> se registra 'pendiente' y NO cambia el nivel de nadie.
--   * Cualquiera de la pareja RIVAL de quien registró puede:
--       confirmar_partido(id)        -> 'confirmado' y se aplican nivel/fiabilidad de los 4 (con el nivel de ese momento)
--       disputar_partido(id, motivo) -> 'disputado' (motivo opcional, máx. 140); el nivel no cambia
--   * Quien registró puede corregir_partido(...) (pendiente/disputado -> pendiente, version_resultado + 1) o anular_partido(id).
--   * Si nadie de la pareja rival responde en 72 h, el partido se confirma solo (confirmar_vencidos()): así un rival
--     inactivo no bloquea a jugadores honestos. Esa confirmación automática deja confirmado_por = null.
--   * Partido AMISTOSO (o sin ganador): nace 'confirmado' (no cambia nivel, no hay nada que confirmar).
-- Todo el cambio de estado/nivel pasa por funciones security definer; nadie edita estado ni niveles directamente.

-- ============================================================================
-- 1. Columnas
-- ============================================================================

-- Los partidos existentes quedan 'confirmado' (el default rellena las filas previas). Los nuevos los fija registrar_partido().
alter table public.matches add column if not exists estado text not null default 'confirmado';
alter table public.matches add column if not exists confirmado_por uuid references public.profiles (id) on delete set null;
alter table public.matches add column if not exists confirmado_en timestamptz;
alter table public.matches add column if not exists disputa_motivo text;
alter table public.matches add column if not exists disputado_por uuid references public.profiles (id) on delete set null;
alter table public.matches add column if not exists version_resultado integer not null default 1;
-- Desde cuándo espera confirmación (se reinicia al corregir); de aquí sale el plazo de 72 h.
alter table public.matches add column if not exists pendiente_desde timestamptz not null default now();

-- Backfill explícito (por si la columna ya existía con otro default): lo anterior a esta migración no tiene cola de confirmación.
update public.matches set estado = 'confirmado' where estado is null;

alter table public.matches drop constraint if exists matches_estado_check;
alter table public.matches add constraint matches_estado_check check (estado in ('pendiente', 'confirmado', 'disputado', 'anulado'));
alter table public.matches drop constraint if exists matches_disputa_motivo_check;
alter table public.matches add constraint matches_disputa_motivo_check check (disputa_motivo is null or char_length(disputa_motivo) <= 140);

create index if not exists matches_pendientes_idx on public.matches (pendiente_desde) where estado = 'pendiente';

-- ============================================================================
-- 2. Auxiliares internas (sin acceso desde la API)
-- ============================================================================

-- ¿u es de la pareja rival de quien registró el partido?
create or replace function public.es_rival_de_registrador(m public.matches, u uuid)
returns boolean
language sql
immutable
as $$
  select coalesce(
    (m.registrado_por in (m.a1, m.a2) and u in (m.b1, m.b2))
    or (m.registrado_por in (m.b1, m.b2) and u in (m.a1, m.a2)),
    false);
$$;

-- Aplica nivel/fiabilidad/historial de los 4 jugadores con el nivel ACTUAL de cada uno (misma fórmula que la app)
-- y guarda cambio_nivel en el partido. Se llama una sola vez, en la transición a 'confirmado'.
create or replace function public.aplicar_niveles_partido(p_partido uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matches;
  v_ids uuid[];
  v_n_a numeric; v_n_b numeric; v_esp_a numeric; v_res_a numeric;
  v_nuevo numeric;
  v_perfil record;
  v_partidos integer; v_rivales integer;
  v_cambio jsonb := '{}'::jsonb;
  v_nuevos jsonb := '{}'::jsonb;
begin
  select * into m from public.matches where id = p_partido;
  if not found or m.ganador is null or m.tipo <> 'competitivo' or m.estado <> 'confirmado' then return; end if;
  v_ids := array[m.a1, m.a2, m.b1, m.b2];
  -- Con una cuenta borrada no se pueden calcular los niveles de los 4: se confirma sin cambio de nivel.
  if m.a1 is null or m.a2 is null or m.b1 is null or m.b2 is null then return; end if;

  -- Bloquea los perfiles en orden estable (evita interbloqueos entre confirmaciones simultáneas).
  perform 1 from public.profiles where id = any (v_ids) order by id for update;

  select (sum(nivel) filter (where id in (m.a1, m.a2))) / 2, (sum(nivel) filter (where id in (m.b1, m.b2)))/ 2
    into v_n_a, v_n_b from public.profiles where id = any (v_ids);
  v_esp_a := 1 / (1 + exp(-1.2 * (v_n_a - v_n_b)));
  v_res_a := case when m.ganador = 'A' then 1 else 0 end;
  for v_perfil in select id, nivel, fiabilidad from public.profiles where id = any (v_ids) loop
    if v_perfil.id in (m.a1, m.a2) then
      v_nuevo := round(least(7, greatest(1, v_perfil.nivel + public.factor_k(v_perfil.fiabilidad) * (v_res_a - v_esp_a))), 2);
    else
      v_nuevo := round(least(7, greatest(1, v_perfil.nivel + public.factor_k(v_perfil.fiabilidad) * ((1 - v_res_a) - (1 - v_esp_a)))), 2);
    end if;
    v_cambio := v_cambio || jsonb_build_object(v_perfil.id::text, round(v_nuevo - v_perfil.nivel, 2));
    v_nuevos := v_nuevos || jsonb_build_object(v_perfil.id::text, v_nuevo);
  end loop;

  update public.matches set cambio_nivel = v_cambio where id = m.id;

  for v_perfil in select id from public.profiles where id = any (v_ids) loop
    -- Solo cuentan los competitivos CONFIRMADOS (este ya lo está).
    select count(*) into v_partidos
      from public.matches x
      where x.tipo = 'competitivo' and x.ganador is not null and x.estado = 'confirmado' and x.eliminado_en is null
        and v_perfil.id in (x.a1, x.a2, x.b1, x.b2);
    select count(distinct r) into v_rivales
      from (
        select unnest(case when v_perfil.id in (x.a1, x.a2) then array[x.b1, x.b2] else array[x.a1, x.a2] end) as r
        from public.matches x
        where x.tipo = 'competitivo' and x.ganador is not null and x.estado = 'confirmado' and x.eliminado_en is null
          and v_perfil.id in (x.a1, x.a2, x.b1, x.b2)
      ) rivales;
    update public.profiles
      set nivel = (v_nuevos ->> v_perfil.id::text)::numeric,
          partidos_competitivos = v_partidos,
          fiabilidad = public.fiabilidad_desde(v_partidos, v_rivales),
          historial_nivel = historial_nivel || jsonb_build_array(
            jsonb_build_object('fecha', now(), 'nivel', (v_nuevos ->> v_perfil.id::text)::numeric))
      where id = v_perfil.id;
  end loop;
end;
$$;

-- Transición pendiente/disputado -> confirmado (+ niveles). p_por = null cuando es la confirmación automática por plazo.
create or replace function public.confirmar_interno(p_partido uuid, p_por uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  m public.matches;
begin
  update public.matches
    set estado = 'confirmado', confirmado_por = p_por, confirmado_en = now()
    where id = p_partido and estado in ('pendiente', 'disputado')
    returning * into m;
  if found then
    perform public.aplicar_niveles_partido(p_partido);
  end if;
  select * into m from public.matches where id = p_partido;
  return m;
end;
$$;

-- ============================================================================
-- 3. registrar_partido: competitivo -> pendiente (sin tocar niveles); amistoso -> confirmado
-- ============================================================================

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
  v_estado text;
  v_resultado public.matches;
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

  -- Reintento: si ya existe, se devuelve tal cual (sin duplicar ni tocar niveles).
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

  -- Solo el competitivo con ganador necesita confirmación; los niveles se calculan al confirmar.
  v_estado := case when v_tipo = 'competitivo' and p_ganador is not null then 'pendiente' else 'confirmado' end;

  insert into public.matches (
    id, fecha, a1, a2, b1, b2, sets, ganador, tipo, club, pista, competicion_id, duracion_min,
    cambio_nivel, golpes, registrado_por, estado, pendiente_desde
  ) values (
    p_id, p_fecha, p_a1, p_a2, p_b1, p_b2, p_sets, p_ganador, v_tipo,
    left(p_club, 120), left(p_pista, 60), left(p_competicion_id, 80), p_duracion_min,
    '{}'::jsonb, p_golpes, v_yo, v_estado, now()
  ) returning * into v_resultado;

  return v_resultado;
end;
$$;

-- ============================================================================
-- 4. Confirmar, disputar, corregir, anular, confirmar vencidos
-- ============================================================================

-- La pareja rival de quien registró confirma el resultado. Idempotente: si ya está confirmado no hace nada.
create or replace function public.confirmar_partido(p_partido uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  m public.matches;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into m from public.matches where id = p_partido and eliminado_en is null for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if not public.es_rival_de_registrador(m, v_yo) then
    raise exception 'no_es_rival' using errcode = '42501';
  end if;
  if m.estado = 'confirmado' then return m; end if;
  if m.estado not in ('pendiente', 'disputado') then
    raise exception 'estado_invalido' using errcode = '22023';
  end if;
  return public.confirmar_interno(p_partido, v_yo);
end;
$$;

-- La pareja rival dice «no es correcto». Sin cambio de nivel. Idempotente si ya está en disputa.
create or replace function public.disputar_partido(p_partido uuid, p_motivo text default null)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  m public.matches;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if v_motivo is not null and char_length(v_motivo) > 140 then
    raise exception 'motivo_largo' using errcode = '22023';
  end if;
  select * into m from public.matches where id = p_partido and eliminado_en is null for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if not public.es_rival_de_registrador(m, v_yo) then
    raise exception 'no_es_rival' using errcode = '42501';
  end if;
  if m.estado = 'disputado' then return m; end if;
  if m.estado <> 'pendiente' then
    raise exception 'estado_invalido' using errcode = '22023';
  end if;
  update public.matches
    set estado = 'disputado', disputa_motivo = v_motivo, disputado_por = v_yo
    where id = p_partido
    returning * into m;
  return m;
end;
$$;

-- Quien registró corrige el resultado (pendiente o disputado): vuelve a pendiente, con nueva confirmación y plazo de 72 h.
create or replace function public.corregir_partido(p_partido uuid, p_sets jsonb, p_ganador text)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  m public.matches;
  v_set jsonb;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_ganador is null or p_ganador not in ('A', 'B') then
    raise exception 'ganador_invalido' using errcode = '22023';
  end if;
  if p_sets is null or jsonb_typeof(p_sets) <> 'array' or jsonb_array_length(p_sets) not between 1 and 5 then
    raise exception 'sets_invalidos' using errcode = '22023';
  end if;
  for v_set in select * from jsonb_array_elements(p_sets) loop
    if jsonb_typeof(v_set) <> 'array' or jsonb_array_length(v_set) <> 2
       or jsonb_typeof(v_set -> 0) <> 'number' or jsonb_typeof(v_set -> 1) <> 'number'
       or (v_set ->> 0)::numeric not between 0 and 99 or (v_set ->> 1)::numeric not between 0 and 99 then
      raise exception 'sets_invalidos' using errcode = '22023';
    end if;
  end loop;
  select * into m from public.matches where id = p_partido and eliminado_en is null for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if m.registrado_por is distinct from v_yo then
    raise exception 'no_registrador' using errcode = '42501';
  end if;
  if m.estado not in ('pendiente', 'disputado') then
    raise exception 'estado_invalido' using errcode = '22023';
  end if;
  update public.matches
    set sets = p_sets, ganador = p_ganador, estado = 'pendiente',
        version_resultado = version_resultado + 1, pendiente_desde = now(),
        disputa_motivo = null, disputado_por = null, confirmado_por = null, confirmado_en = null,
        golpes = null  -- el registro punto a punto ya no corresponde al resultado corregido
    where id = p_partido
    returning * into m;
  return m;
end;
$$;

-- Quien registró anula el partido mientras no esté confirmado. Idempotente.
create or replace function public.anular_partido(p_partido uuid)
returns public.matches
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  m public.matches;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into m from public.matches where id = p_partido and eliminado_en is null for update;
  if not found then raise exception 'partido_inexistente' using errcode = 'P0002'; end if;
  if m.registrado_por is distinct from v_yo then
    raise exception 'no_registrador' using errcode = '42501';
  end if;
  if m.estado = 'anulado' then return m; end if;
  if m.estado = 'confirmado' then
    raise exception 'estado_invalido' using errcode = '22023';
  end if;
  update public.matches set estado = 'anulado' where id = p_partido returning * into m;
  return m;
end;
$$;

-- Confirma los partidos pendientes con más de 72 h en los que participa quien llama (la app la llama al iniciar sesión
-- y al refrescar). Se procesan del más antiguo al más reciente, cada uno con el nivel actual de ese momento. Devuelve cuántos.
-- Opcional, para confirmarlos aunque nadie abra la app (pg_cron: Database -> Extensions -> pg_cron):
--   select cron.schedule('palazo-confirmar-vencidos', '*/30 * * * *', $cron$
--     select public.confirmar_interno(id, null) from public.matches
--     where estado = 'pendiente' and eliminado_en is null and pendiente_desde < now() - interval '72 hours'
--     order by pendiente_desde, creado;
--   $cron$);
create or replace function public.confirmar_vencidos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_id uuid;
  v_n integer := 0;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  for v_id in
    select id from public.matches
    where estado = 'pendiente' and eliminado_en is null
      and pendiente_desde < now() - interval '72 hours'
      and v_yo in (a1, a2, b1, b2)
    order by pendiente_desde, creado
  loop
    -- Se vuelve a leer con bloqueo por si otra confirmación se adelantó.
    perform 1 from public.matches where id = v_id and estado = 'pendiente' for update;
    if found then
      perform public.confirmar_interno(v_id, null);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;

-- ============================================================================
-- 5. Privilegios: nada de estado/niveles directos; solo las funciones, y solo para usuarios con sesión
-- ============================================================================

-- matches sigue siendo de solo lectura (más ocultar con eliminado_en): las columnas nuevas no se pueden escribir.
revoke insert, update, delete on public.matches from authenticated;
grant select on public.matches to authenticated;
grant update (eliminado_en) on public.matches to authenticated;

revoke all on function public.es_rival_de_registrador(public.matches, uuid) from public, anon, authenticated;
revoke all on function public.aplicar_niveles_partido(uuid) from public, anon, authenticated;
revoke all on function public.confirmar_interno(uuid, uuid) from public, anon, authenticated;
revoke all on function public.registrar_partido(uuid, timestamptz, uuid, uuid, uuid, uuid, jsonb, text, text, text, text, jsonb, integer, text) from public, anon;
revoke all on function public.confirmar_partido(uuid) from public, anon;
revoke all on function public.disputar_partido(uuid, text) from public, anon;
revoke all on function public.corregir_partido(uuid, jsonb, text) from public, anon;
revoke all on function public.anular_partido(uuid) from public, anon;
revoke all on function public.confirmar_vencidos() from public, anon;
grant execute on function public.registrar_partido(uuid, timestamptz, uuid, uuid, uuid, uuid, jsonb, text, text, text, text, jsonb, integer, text) to authenticated;
grant execute on function public.confirmar_partido(uuid) to authenticated;
grant execute on function public.disputar_partido(uuid, text) to authenticated;
grant execute on function public.corregir_partido(uuid, jsonb, text) to authenticated;
grant execute on function public.anular_partido(uuid) to authenticated;
grant execute on function public.confirmar_vencidos() to authenticated;
