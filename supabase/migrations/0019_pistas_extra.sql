-- ============================================================================
-- Palazo · 0019 · Precio por pista en las reservas (v0.30.0)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0018.
--
--  1. clubes.pistas_extra (0-50): pistas reservables de pago por encima de las 4 incluidas en Club y Club Pro
--     (+5 €/mes o +50 €/año cada una). Solo la fija un administrador.
--  2. club_pistas_reservables_max(club): null = sin límite (prueba gratis en curso); 4 + pistas_extra con Club o Club Pro
--     vigente; 0 sin plan. club_pistas_reservables(club): las que admiten reservas (las activas, por orden, hasta el máximo).
--  3. Se redefinen (0018): disponibilidad, reservar, club_reservas_config_ver y club_guardar_reservas. Las reservas ya
--     hechas se conservan siempre.
--  4. Administración: admin_pistas_extra_club (nueva), admin_clubes (dos columnas más: pistas_extra y pistas_max) e
--     informe_datos (0015 más clubes_planes y totales.clubes_ingresos_mes).
--
-- Si vuelves a ejecutar 0018 DESPUÉS de esta migración, las cuatro funciones de reservas pierden el límite; si repites
-- 0015, informe_datos pierde los datos de 0019: en ambos casos ejecuta 0019 otra vez.
-- Si vuelves a ejecutar 0014 DESPUÉS de esta migración, admin_clubes no se puede redefinir con menos columnas y 0014
-- falla («cannot change return type»). Antes ejecuta:
--     drop function public.admin_clubes(text, text, integer, integer);
-- y después de 0014, otra vez 0015 (si la repetiste) y 0019.
--
-- Errores propios (message = código): pistas_limite (PL044) · reserva_pista_no_admite (PL045)
-- ============================================================================

-- ============================================================================
-- 1. Columna
-- ============================================================================

alter table public.clubes add column if not exists pistas_extra integer not null default 0;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clubes_pistas_extra_check') then
    alter table public.clubes add constraint clubes_pistas_extra_check check (pistas_extra >= 0 and pistas_extra <= 50);
  end if;
end;
$$;
revoke update (pistas_extra), insert (pistas_extra) on public.clubes from anon, authenticated;

-- ============================================================================
-- 2. Funciones internas
-- ============================================================================

-- Las 4 pistas incluidas son PISTAS_INCLUIDAS de src/lib/planes.ts.
create or replace function public.club_pistas_reservables_max(p_club uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case
      when public.club_plan_vigente(c.id) is null then 0
      when c.club_plan_origen = 'prueba' then null
      else 4 + c.pistas_extra
    end
  from public.clubes c where c.id = p_club;
$$;
revoke all on function public.club_pistas_reservables_max(uuid) from public, anon, authenticated;

create or replace function public.club_pistas_reservables(p_club uuid)
returns setof uuid language sql stable security definer set search_path = public as $$
  select p.id from public.club_pistas p where p.club_id = p_club and p.activa
   order by p.orden, p.nombre, p.id
   limit public.club_pistas_reservables_max(p_club);
$$;
revoke all on function public.club_pistas_reservables(uuid) from public, anon, authenticated;

-- Cuota mensual estimada de un club con plan de pago en curso: plan + pistas extra (29/49 y 5 €; anual 290/490 y 50 € entre 12).
-- Se considera anual si la última activación de pago desde el panel fue de 12 meses o más.
create or replace function public.club_ingreso_mes(p_club uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((
    select round(case when coalesce((select (a.detalle ->> 'dias')::int >= 360 from public.admin_acciones a
                                      where a.accion = 'plan_club' and a.detalle ->> 'club' = c.id::text and a.detalle ->> 'origen' = 'pago'
                                      order by a.id desc limit 1), false)
                      then (case c.club_plan when 'club_pro' then 490 else 290 end + 50 * c.pistas_extra) / 12.0
                      else (case c.club_plan when 'club_pro' then 49 else 29 end + 5 * c.pistas_extra)::numeric end, 2)
    from public.clubes c
    where c.id = p_club and c.club_plan is not null and c.club_plan_origen = 'pago' and (c.club_plan_hasta is null or c.club_plan_hasta > now())), 0);
$$;
revoke all on function public.club_ingreso_mes(uuid) from public, anon, authenticated;

-- ============================================================================
-- 3. Reservas (0018 redefinidas, mismas firmas)
-- ============================================================================

create or replace function public.disponibilidad(p_club uuid, p_fecha date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  k public.club_reservas_config;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_abre timestamptz;
  v_cierra timestamptz;
  v_dia integer;
  v_pistas jsonb;
begin
  if auth.uid() is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if not public.reservas_activas(p_club) then raise exception 'reservas_no_activas' using errcode = 'PL030'; end if;
  select * into k from public.club_reservas_config where club_id = p_club;
  if p_fecha is null or p_fecha < v_hoy or p_fecha > v_hoy + k.antelacion_dias then
    return jsonb_build_object('fecha', p_fecha, 'abierto', false, 'motivo', 'antelacion', 'pistas', '[]'::jsonb);
  end if;
  select a.abre, a.cierra into v_abre, v_cierra from public.reservas_apertura(k.horario, p_fecha) a;
  if v_abre is null then
    return jsonb_build_object('fecha', p_fecha, 'abierto', false, 'motivo', 'cerrado', 'pistas', '[]'::jsonb);
  end if;
  v_dia := extract(isodow from p_fecha)::int;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'cubierta', p.cubierta, 'huecos', coalesce((
      select jsonb_agg(jsonb_build_object('inicio', g.ini, 'hora', to_char(g.ini at time zone 'Europe/Madrid', 'HH24:MI'), 'precios', coalesce((
               select jsonb_object_agg(d::text, public.reservas_precio(k.tarifas, v_dia, to_char(g.ini at time zone 'Europe/Madrid', 'HH24:MI'), d))
                 from unnest(k.duraciones) d
                where g.ini + make_interval(mins => d) <= v_cierra
                  and public.reservas_precio(k.tarifas, v_dia, to_char(g.ini at time zone 'Europe/Madrid', 'HH24:MI'), d) is not null
                  and not exists (select 1 from public.reservas r where r.pista_id = p.id and r.estado <> 'cancelada'
                                     and r.inicio < g.ini + make_interval(mins => d) and r.fin > g.ini)), '{}'::jsonb)) order by g.ini)
        from generate_series(v_abre, v_cierra - interval '1 minute', make_interval(mins => k.paso_min)) as g(ini)
       where g.ini > now()), '[]'::jsonb)) order by p.orden, p.nombre), '[]'::jsonb)
    into v_pistas
    from public.club_pistas p where p.id in (select public.club_pistas_reservables(p_club));
  return jsonb_build_object('fecha', p_fecha, 'abierto', true, 'pistas', v_pistas);
end;
$$;

create or replace function public.reservar(p_pista uuid, p_inicio timestamptz, p_duracion integer, p_forma_pago text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := auth.uid();
  p public.club_pistas;
  k public.club_reservas_config;
  c public.clubes;
  v_fecha date;
  v_abre timestamptz;
  v_cierra timestamptz;
  v_fin timestamptz;
  v_precio numeric;
  v_id uuid;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  select * into p from public.club_pistas where id = p_pista and activa;
  if not found then raise exception 'reserva_no_existe' using errcode = 'PL040'; end if;
  if not public.reservas_activas(p.club_id) then raise exception 'reservas_no_activas' using errcode = 'PL030'; end if;
  if p.id not in (select public.club_pistas_reservables(p.club_id)) then
    raise exception 'reserva_pista_no_admite' using errcode = 'PL045', detail = 'Esta pista no admite reservas nuevas ahora mismo.';
  end if;
  select * into k from public.club_reservas_config where club_id = p.club_id;
  select * into c from public.clubes where id = p.club_id;
  if p_duracion is null or not (p_duracion = any (k.duraciones)) then raise exception 'reserva_duracion' using errcode = 'PL034'; end if;
  if p_inicio is null or p_inicio <= now() then raise exception 'reserva_pasada' using errcode = 'PL033'; end if;
  v_fecha := (p_inicio at time zone 'Europe/Madrid')::date;
  if v_fecha > (now() at time zone 'Europe/Madrid')::date + k.antelacion_dias then raise exception 'reserva_antelacion' using errcode = 'PL032'; end if;
  select a.abre, a.cierra into v_abre, v_cierra from public.reservas_apertura(k.horario, v_fecha) a;
  v_fin := p_inicio + make_interval(mins => p_duracion);
  if v_abre is null or p_inicio < v_abre or v_fin > v_cierra
     or mod(extract(epoch from (p_inicio - v_abre))::numeric, k.paso_min * 60) <> 0 then
    raise exception 'reserva_fuera_horario' using errcode = 'PL031';
  end if;
  if not coalesce(case p_forma_pago when 'club' then k.pago_club when 'bizum' then k.pago_bizum is not null
                    when 'transferencia' then k.pago_iban is not null when 'enlace' then k.pago_enlace is not null end, false) then
    raise exception 'reserva_forma_pago' using errcode = 'PL037';
  end if;
  v_precio := public.reservas_precio(k.tarifas, extract(isodow from v_fecha)::int, to_char(p_inicio at time zone 'Europe/Madrid', 'HH24:MI'), p_duracion);
  if v_precio is null then raise exception 'reserva_sin_tarifa' using errcode = 'PL039'; end if;
  -- serializa las reservas de un mismo jugador en el club para que el máximo no se salte con peticiones a la vez
  perform pg_advisory_xact_lock(hashtextextended('reservas:' || v_yo || ':' || p.club_id, 0));
  if (select count(*) from public.reservas where jugador = v_yo and club_id = p.club_id and tipo = 'reserva' and estado <> 'cancelada' and inicio > now()) >= k.max_futuras then
    raise exception 'reserva_maximo' using errcode = 'PL035';
  end if;
  begin
    insert into public.reservas (club_id, pista_id, jugador, inicio, fin, precio, forma_pago, codigo, creada_por)
    values (p.club_id, p.id, v_yo, p_inicio, v_fin, v_precio, p_forma_pago, public.reservas_codigo(), v_yo)
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'reserva_solapada' using errcode = 'PL036';
  end;
  if c.creado_por is distinct from v_yo then
    perform public.push_encolar(c.creado_por, 'reservas', 'Reserva nueva en ' || c.nombre,
      p.nombre || ' · ' || to_char(p_inicio at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), '#/clubes/' || c.id || '/reservas', 'reserva-' || v_id);
  end if;
  return public.reservas_json(v_id);
end;
$$;

create or replace function public.club_reservas_config_ver(p_club uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.reservas_exigir_gestor(p_club);
  return jsonb_build_object(
    'config', (select to_jsonb(k) - 'club_id' - 'actualizado' from public.club_reservas_config k where k.club_id = p_club),
    'pistas', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'cubierta', p.cubierta, 'activa', p.activa) order by p.orden, p.nombre)
                          from public.club_pistas p where p.club_id = p_club), '[]'::jsonb),
    'plan_vigente', public.club_plan_vigente(p_club),
    'pistas_max', public.club_pistas_reservables_max(p_club),
    'pistas_extra', (select c.pistas_extra from public.clubes c where c.id = p_club),
    'en_prueba', (select public.club_plan_vigente(p_club) is not null and c.club_plan_origen = 'prueba' from public.clubes c where c.id = p_club));
end;
$$;

create or replace function public.club_guardar_reservas(p_club uuid, p_config jsonb, p_pistas jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  j jsonb;
  n bigint;
  v_ids uuid[] := '{}';
  v_id uuid;
  v_antes_activo boolean;
  v_antes integer;
  v_despues integer;
  v_max integer;
begin
  perform public.reservas_exigir_gestor(p_club);
  if p_config is null or jsonb_typeof(p_config) <> 'object' or p_pistas is null or jsonb_typeof(p_pistas) <> 'array'
     or jsonb_array_length(p_pistas) > 60 then
    raise exception 'reservas_config_invalida' using errcode = 'PL041';
  end if;
  -- Para activar (publicar datos de cobro y recibir reservas) el club tiene que estar verificado.
  if p_config ->> 'activo' = 'true' and not exists (select 1 from public.clubes where id = p_club and verificado) then
    raise exception 'club_sin_verificar' using errcode = 'PL043';
  end if;
  -- Cómo estaba antes, para el límite de pistas reservables (se comprueba al final).
  select coalesce((select activo from public.club_reservas_config where club_id = p_club), false) into v_antes_activo;
  select count(*) into v_antes from public.club_pistas where club_id = p_club and activa;
  begin
    for j, n in select x, o from jsonb_array_elements(p_pistas) with ordinality as q(x, o) loop
      v_id := nullif(j ->> 'id', '')::uuid;
      if v_id is not null then
        update public.club_pistas set nombre = btrim(j ->> 'nombre'), cubierta = coalesce((j ->> 'cubierta')::boolean, false),
               activa = coalesce((j ->> 'activa')::boolean, true), orden = n
         where id = v_id and club_id = p_club;
        if not found then raise exception 'reservas_config_invalida' using errcode = 'PL041'; end if;
      else
        insert into public.club_pistas (club_id, nombre, cubierta, activa, orden)
        values (p_club, btrim(j ->> 'nombre'), coalesce((j ->> 'cubierta')::boolean, false), coalesce((j ->> 'activa')::boolean, true), n)
        returning id into v_id;
      end if;
      v_ids := v_ids || v_id;
    end loop;
    delete from public.club_pistas p where p.club_id = p_club and not (p.id = any (v_ids))
       and not exists (select 1 from public.reservas r where r.pista_id = p.id);
    update public.club_pistas set activa = false where club_id = p_club and not (id = any (v_ids));
    if coalesce((p_config ->> 'activo')::boolean, false)
       and not exists (select 1 from public.club_pistas where club_id = p_club and activa) then
      raise exception 'reservas_config_invalida' using errcode = 'PL041';
    end if;
    -- Solo se rechaza al activar las reservas o al añadir pistas activas: quien ya está por encima (p. ej. acabó la prueba)
    -- puede seguir guardando, reordenando y desactivando pistas.
    if coalesce((p_config ->> 'activo')::boolean, false) then
      select count(*) into v_despues from public.club_pistas where club_id = p_club and activa;
      v_max := public.club_pistas_reservables_max(p_club);
      if v_max is not null and v_despues > v_max and (not v_antes_activo or v_despues > v_antes) then
        raise exception 'pistas_limite' using errcode = 'PL044', detail = case when v_max = 0
          then 'Para activar las reservas, el club necesita un plan Club o Club Pro en vigor (o su prueba gratis).'
          else format('Tu plan permite %s pistas reservables y quieres activar %s. Desactiva alguna o contrata pistas extra.', v_max, v_despues) end;
      end if;
    end if;
    insert into public.club_reservas_config (club_id, activo, horario, duraciones, paso_min, antelacion_dias, horas_cancelacion, max_futuras,
                                             tarifas, pago_club, pago_bizum, pago_iban, pago_titular, pago_enlace, instrucciones, actualizado)
    values (p_club, coalesce((p_config ->> 'activo')::boolean, false), coalesce(p_config -> 'horario', '{}'::jsonb),
            coalesce((select array_agg(distinct x::int order by x::int) from jsonb_array_elements_text(p_config -> 'duraciones') x), '{}'),
            (p_config ->> 'paso_min')::int, (p_config ->> 'antelacion_dias')::int, (p_config ->> 'horas_cancelacion')::int, (p_config ->> 'max_futuras')::int,
            coalesce(p_config -> 'tarifas', '[]'::jsonb), coalesce((p_config ->> 'pago_club')::boolean, false),
            nullif(replace(p_config ->> 'pago_bizum', ' ', ''), ''), nullif(upper(replace(p_config ->> 'pago_iban', ' ', '')), ''),
            nullif(btrim(p_config ->> 'pago_titular'), ''), nullif(btrim(p_config ->> 'pago_enlace'), ''), nullif(btrim(p_config ->> 'instrucciones'), ''), now())
    on conflict (club_id) do update set
      activo = excluded.activo, horario = excluded.horario, duraciones = excluded.duraciones, paso_min = excluded.paso_min,
      antelacion_dias = excluded.antelacion_dias, horas_cancelacion = excluded.horas_cancelacion, max_futuras = excluded.max_futuras,
      tarifas = excluded.tarifas, pago_club = excluded.pago_club, pago_bizum = excluded.pago_bizum, pago_iban = excluded.pago_iban,
      pago_titular = excluded.pago_titular, pago_enlace = excluded.pago_enlace, instrucciones = excluded.instrucciones, actualizado = now();
  exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'reservas_config_invalida' using errcode = 'PL041';
  end;
end;
$$;

-- ============================================================================
-- 4. Administración
-- ============================================================================

-- Fija las pistas extra contratadas de un club.
create or replace function public.admin_pistas_extra_club(p_club uuid, p_extra integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c public.clubes;
begin
  perform public.admin_exigir();
  if p_extra is null or p_extra < 0 or p_extra > 50 then raise exception 'pistas_extra_invalidas' using errcode = '22023'; end if;
  select * into c from public.clubes where id = p_club for update;
  if not found then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
  update public.clubes set pistas_extra = p_extra where id = p_club;
  insert into public.admin_acciones (admin_id, usuario, accion, detalle)
    values (auth.uid(), c.creado_por, 'pistas_extra_club', jsonb_build_object('club', p_club, 'nombre', c.nombre, 'antes', c.pistas_extra, 'ahora', p_extra));
  return jsonb_build_object('pistas_extra', p_extra, 'pistas_max', public.club_pistas_reservables_max(p_club));
end;
$$;
revoke all on function public.admin_pistas_extra_club(uuid, integer) from public, anon;
grant execute on function public.admin_pistas_extra_club(uuid, integer) to authenticated;

drop function if exists public.admin_clubes(text, text, integer, integer);
create or replace function public.admin_clubes(p_filtro text default 'todos', p_busqueda text default '', p_limite integer default 50, p_offset integer default 0)
returns table (
  id uuid, nombre text, municipio text, verificado boolean, gestor uuid, gestor_correo text, gestor_nombre text,
  club_plan text, plan_origen text, plan_desde timestamptz, plan_hasta timestamptz, dias_restantes integer,
  vigente boolean, prueba_usada boolean, total bigint, pistas_extra integer, pistas_max integer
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
    select c.id as cid, c.nombre as cnombre, c.municipio as cmuni, c.verificado as cver, c.creado_por as gest,
           u.email::text as gcorreo, trim(concat_ws(' ', p.nombre, p.apellidos)) as gnombre,
           c.club_plan as cplan, c.club_plan_origen as corigen, c.club_plan_desde as cdesde, c.club_plan_hasta as chasta,
           (c.club_plan is not null and (c.club_plan_hasta is null or c.club_plan_hasta > now())) as activo,
           (c.club_prueba_usada_en is not null) as cprueba, c.creado as ccreado, c.pistas_extra as cextra
    from public.clubes c
    left join auth.users u on u.id = c.creado_por
    left join public.profiles p on p.id = c.creado_por
  ), filtrada as (
    select b.*, count(*) over () as total
    from base b
    where (v_q = '' or position(v_q in lower(b.cnombre)) > 0 or position(v_q in lower(coalesce(b.gcorreo, ''))) > 0 or position(v_q in lower(coalesce(b.cmuni, ''))) > 0)
      and case p_filtro
        when 'todos' then true
        when 'con_plan' then b.activo
        when 'sin_plan' then not b.activo
        when 'prueba' then b.activo and b.corigen = 'prueba'
        when 'pago' then b.activo and b.corigen = 'pago'
        when 'regalo' then b.activo and b.corigen = 'regalo'
        when 'caducan_7_dias' then b.activo and b.chasta is not null and b.chasta <= now() + interval '7 days'
      end
    order by b.activo desc, b.chasta nulls last, b.cnombre, b.cid
    limit v_lim offset v_off
  )
  select f.cid, f.cnombre, f.cmuni, f.cver, f.gest, f.gcorreo, f.gnombre,
         f.cplan, f.corigen, f.cdesde, f.chasta,
         case when f.activo and f.chasta is not null then ceil(extract(epoch from (f.chasta - now())) / 86400)::integer else 0 end,
         (f.activo and (f.cver or f.corigen = 'prueba')), f.cprueba, f.total,
         f.cextra, public.club_pistas_reservables_max(f.cid)
  from filtrada f
  order by f.activo desc, f.chasta nulls last, f.cnombre, f.cid;
end;
$g$;
revoke all on function public.admin_clubes(text, text, integer, integer) from public, anon;
grant execute on function public.admin_clubes(text, text, integer, integer) to authenticated;

-- Informe semanal: lo de 0015 más los ingresos de clubes.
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
        'clubes_ingresos_mes', (select coalesce(sum(public.club_ingreso_mes(c.id)), 0) from public.clubes c),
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
    -- 0019: clubes con plan en curso, con sus pistas extra y la cuota mensual estimada (0 si no es de pago)
    'clubes_planes', coalesce((
      select jsonb_agg(jsonb_build_object('nombre', c.nombre, 'plan', c.club_plan, 'origen', c.club_plan_origen,
                                          'pistas_extra', c.pistas_extra, 'ingresos_mes', public.club_ingreso_mes(c.id)) order by public.club_ingreso_mes(c.id) desc, c.nombre)
      from public.clubes c
      where c.club_plan is not null and (c.club_plan_hasta is null or c.club_plan_hasta > now())), '[]'::jsonb),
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
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.informe_datos(integer) to service_role;
  end if;
end;
$$;
