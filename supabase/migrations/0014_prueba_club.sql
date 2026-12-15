-- ============================================================================
-- Palazo · 0014 · Prueba gratis de 14 días para clubes (v0.23.0)
--
-- Idempotente y aditiva: se puede ejecutar varias veces, después de 0001-0013 (0012 y 0013 pueden faltar: lo que dependa de
-- ellas se omite o se crea sin romper nada).
--
--  1. clubes.club_plan_desde / club_plan_hasta / club_plan_origen ('prueba' | 'pago' | 'regalo') / club_prueba_usada_en, y
--     profiles.prueba_club_usada_en (una prueba de club por usuario, sea cual sea el plan de club). Nadie las escribe desde
--     la app: solo las funciones de abajo o el SQL Editor.
--     Un club con `club_plan` puesto a mano (como hasta ahora) sigue valiendo: sin `club_plan_hasta` no caduca y se
--     considera de pago.
--  2. club_plan_vigente(club): el plan de club que vale AHORA. Devuelve club_plan si no ha caducado
--     (club_plan_hasta nula o futura) y, o bien el club está verificado, o bien el plan es una prueba. Si no, null.
--     Decisión: la prueba funciona aunque el club NO esté verificado; los planes de pago y regalo siguen exigiendo verificado.
--  3. Funciones de 0009-0012 REDEFINIDAS para usar club_plan_vigente (misma firma que antes):
--       plan_club_exento(uuid)                   (0009; la usan los triggers de 0009, 0010 y 0012, que no hace falta tocar)
--       directo_cf_club_de(uuid)                 (0011; elegibilidad del directo Club Pro)
--       club_fijar_patrocinadores(uuid, jsonb)   (0012)
--     Si vuelves a ejecutar 0009, 0011 o 0012 DESPUÉS de esta migración, esas tres funciones vuelven a su versión antigua
--     (sin caducidad): en ese caso ejecuta 0014 otra vez. Lo mismo con 0013 (redefine admin_resumen e informe_datos, que
--     aquí se amplían). 0010 no redefine ninguna de ellas y se puede repetir sin problema.
--  4. empezar_prueba_club(club, plan): solo el creador del club; una vez por club y una vez por usuario; 14 días.
--  5. Administración (0013): admin_resumen (con clubes), admin_clubes, admin_plan_club, admin_quitar_plan_club e informe_datos
--     (con clubes en prueba y clubes que caducan en 7 días).
--
-- Errores propios (message = código):
--   prueba_club_ya_usada (PL012: este usuario ya usó su prueba de club) · club_prueba_usada (PL013: este club ya la usó)
--   club_con_plan (PL014: el club ya tiene un plan en vigor) · plan_club_invalido (22023) · club_no_editable (42501)
-- ============================================================================

-- ============================================================================
-- 1. Columnas
-- ============================================================================

alter table public.clubes add column if not exists club_plan_desde timestamptz;
alter table public.clubes add column if not exists club_plan_hasta timestamptz;
alter table public.clubes add column if not exists club_plan_origen text;
alter table public.clubes add column if not exists club_prueba_usada_en timestamptz;
alter table public.profiles add column if not exists prueba_club_usada_en timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'clubes_club_plan_origen_check') then
    alter table public.clubes add constraint clubes_club_plan_origen_check
      check (club_plan_origen is null or club_plan_origen in ('prueba', 'pago', 'regalo'));
  end if;
end;
$$;

revoke update (club_plan_desde, club_plan_hasta, club_plan_origen, club_prueba_usada_en) on public.clubes from anon, authenticated;
revoke update (prueba_club_usada_en) on public.profiles from anon, authenticated;

-- Los clubes que ya tenían plan puesto a mano se tratan como de pago, sin caducidad.
update public.clubes set club_plan_origen = 'pago', club_plan_desde = coalesce(club_plan_desde, now())
  where club_plan is not null and club_plan_origen is null;

-- Quien ponga club_plan por SQL como hasta ahora no tiene que rellenar nada más: origen 'pago', desde ahora, sin fecha de fin.
-- Si se quita el plan (null), se limpia el resto (se conserva club_prueba_usada_en).
create or replace function public.clubes_trg_plan()
returns trigger
language plpgsql
as $$
begin
  if new.club_plan is null then
    new.club_plan_desde := null; new.club_plan_hasta := null; new.club_plan_origen := null;
  else
    if new.club_plan_origen is null then new.club_plan_origen := 'pago'; end if;
    if new.club_plan_desde is null then new.club_plan_desde := now(); end if;
  end if;
  return new;
end;
$$;
drop trigger if exists clubes_plan on public.clubes;
create trigger clubes_plan before insert or update of club_plan, club_plan_origen, club_plan_desde on public.clubes
  for each row execute function public.clubes_trg_plan();

-- ============================================================================
-- 2. Plan vigente
-- ============================================================================

create or replace function public.club_plan_vigente(p_club uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select c.club_plan
  from public.clubes c
  where c.id = p_club
    and c.club_plan is not null
    and (c.club_plan_hasta is null or c.club_plan_hasta > now())
    and (c.verificado or c.club_plan_origen = 'prueba');
$$;
revoke all on function public.club_plan_vigente(uuid) from public, anon, authenticated;

-- ============================================================================
-- 3. Funciones redefinidas (mismas firmas)
-- ============================================================================

-- 0009: ¿el club tiene un plan en vigor? Entonces sus torneos no tienen límite de torneos ni de jugadores.
create or replace function public.plan_club_exento(p_club uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.club_plan_vigente(p_club) is not null;
$$;
revoke all on function public.plan_club_exento(uuid) from public, anon, authenticated;

-- 0011: Club Pro del que es gestor (creador) el usuario, con plan vigente. null si no tiene ninguno.
create or replace function public.directo_cf_club_de(p_uid uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.id from public.clubes c
  where c.creado_por = p_uid and public.club_plan_vigente(c.id) = 'club_pro'
  order by c.creado
  limit 1;
$$;
revoke execute on function public.directo_cf_club_de(uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.directo_cf_club_de(uuid) to service_role;
  end if;
end;
$$;

-- 0012: el gestor del club fija sus patrocinadores. Hace falta Pro o un club con plan Club/Club Pro en vigor.
-- (solo se crea si 0012 está aplicada: necesita la columna clubes.patrocinadores)
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'clubes' and column_name = 'patrocinadores') then
    raise notice 'Sin 0012: se omite club_fijar_patrocinadores.';
    return;
  end if;
  execute $f$
    create or replace function public.club_fijar_patrocinadores(p_club uuid, p_lista jsonb)
    returns void
    language plpgsql
    security definer
    set search_path = public
    as $b$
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
      if not (public.es_pro(v_yo) or public.club_plan_vigente(p_club) is not null) then
        raise exception 'plan_patrocinadores' using errcode = 'PL006', detail = 'Los patrocinadores son de Pro y de los clubes con plan Club o Club Pro.';
      end if;
      if not public.patrocinadores_validos(v_lista) then raise exception 'patrocinadores_invalidos' using errcode = '22023'; end if;
      for e in select x from jsonb_array_elements(v_lista) as x loop
        if position('/storage/v1/object/public/patrocinadores/' || v_yo::text || '/' in (e ->> 'url')) = 0 then
          raise exception 'patrocinadores_invalidos' using errcode = '22023';
        end if;
      end loop;
      update public.clubes set patrocinadores = v_lista, actualizado = now() where id = p_club;
    end;
    $b$
  $f$;
  revoke all on function public.club_fijar_patrocinadores(uuid, jsonb) from public, anon;
  grant execute on function public.club_fijar_patrocinadores(uuid, jsonb) to authenticated;
end;
$$;

-- ============================================================================
-- 4. Empezar la prueba de un club
-- ============================================================================

-- Solo el creador del club. Una vez por club y una vez por usuario (cualquier plan de club). 14 días. Devuelve la fecha de fin.
create or replace function public.empezar_prueba_club(p_club uuid, p_plan text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_yo uuid := auth.uid();
  v_hasta timestamptz;
  c public.clubes;
  p public.profiles;
begin
  if v_yo is null then raise exception 'no_autenticado' using errcode = '28000'; end if;
  if p_plan is null or p_plan not in ('club', 'club_pro') then raise exception 'plan_club_invalido' using errcode = '22023'; end if;
  select * into p from public.profiles where id = v_yo for update;
  if not found then raise exception 'perfil_inexistente' using errcode = 'P0002'; end if;
  select * into c from public.clubes where id = p_club for update;
  if not found then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
  if c.creado_por is distinct from v_yo then raise exception 'club_no_editable' using errcode = '42501'; end if;
  if p.prueba_club_usada_en is not null then raise exception 'prueba_club_ya_usada' using errcode = 'PL012'; end if;
  if c.club_prueba_usada_en is not null then raise exception 'club_prueba_usada' using errcode = 'PL013'; end if;
  if c.club_plan is not null and (c.club_plan_hasta is null or c.club_plan_hasta > now()) then
    raise exception 'club_con_plan' using errcode = 'PL014';
  end if;
  v_hasta := now() + interval '14 days';
  update public.clubes
    set club_plan = p_plan, club_plan_origen = 'prueba', club_plan_desde = now(), club_plan_hasta = v_hasta, club_prueba_usada_en = now()
    where id = p_club;
  update public.profiles set prueba_club_usada_en = now() where id = v_yo;
  return v_hasta;
end;
$$;
revoke all on function public.empezar_prueba_club(uuid, text) from public, anon;
grant execute on function public.empezar_prueba_club(uuid, text) to authenticated;

-- ============================================================================
-- 5. Administración (requiere 0013)
-- ============================================================================

do $$
begin
  if to_regprocedure('public.admin_exigir()') is null then
    raise notice 'Sin 0013: se omiten las funciones de administración de clubes. Ejecuta 0013 y vuelve a ejecutar 0014.';
    return;
  end if;

  -- Resumen del panel: lo de siempre más los clubes.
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
    return r || rc;
  end;
  $f$;

  -- Lista de clubes con plan o sin él. p_filtro: todos | con_plan | prueba | pago | regalo | caducan_7_dias | sin_plan
  -- `vigente` = el plan vale ahora (no ha caducado y, si no es prueba, el club está verificado).
  create or replace function public.admin_clubes(p_filtro text default 'todos', p_busqueda text default '', p_limite integer default 50, p_offset integer default 0)
  returns table (
    id uuid, nombre text, municipio text, verificado boolean, gestor uuid, gestor_correo text, gestor_nombre text,
    club_plan text, plan_origen text, plan_desde timestamptz, plan_hasta timestamptz, dias_restantes integer,
    vigente boolean, prueba_usada boolean, total bigint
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
             (c.club_prueba_usada_en is not null) as cprueba, c.creado as ccreado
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
           (f.activo and (f.cver or f.corigen = 'prueba')), f.cprueba, f.total
    from filtrada f
    order by f.activo desc, f.chasta nulls last, f.cnombre, f.cid;
  end;
  $g$;

  -- Da o alarga un plan de club (prueba, pago o regalo) p_dias días. Si ya tenía un plan activo, se suman los días y, si es el
  -- mismo origen o de pago, se conserva; si no, manda el nuevo. No verifica el club: los planes de pago y regalo solo valen
  -- cuando el club está verificado (la respuesta lo indica).
  create or replace function public.admin_plan_club(p_club uuid, p_plan text, p_dias integer, p_origen text)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $h$
  declare
    v_admin uuid := auth.uid();
    c public.clubes;
    v_activo boolean;
    v_hasta timestamptz;
    v_desde timestamptz;
  begin
    perform public.admin_exigir();
    if p_plan is null or p_plan not in ('club', 'club_pro') then raise exception 'plan_club_invalido' using errcode = '22023'; end if;
    if p_origen is null or p_origen not in ('prueba', 'pago', 'regalo') then raise exception 'origen_invalido' using errcode = '22023'; end if;
    if p_dias is null or p_dias < 1 or p_dias > 36500 then raise exception 'dias_invalidos' using errcode = '22023'; end if;
    select * into c from public.clubes where id = p_club for update;
    if not found then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
    v_activo := c.club_plan is not null and (c.club_plan_hasta is null or c.club_plan_hasta > now());
    v_hasta := greatest(case when v_activo then coalesce(c.club_plan_hasta, now()) else now() end, now()) + make_interval(days => p_dias);
    v_desde := case when v_activo then coalesce(c.club_plan_desde, now()) else now() end;
    update public.clubes
      set club_plan = p_plan, club_plan_origen = p_origen, club_plan_desde = v_desde, club_plan_hasta = v_hasta,
          club_prueba_usada_en = case when p_origen = 'prueba' then coalesce(c.club_prueba_usada_en, now()) else c.club_prueba_usada_en end
      where id = p_club;
    insert into public.admin_acciones (admin_id, usuario, accion, detalle)
      values (v_admin, c.creado_por, 'plan_club',
              jsonb_build_object('club', p_club, 'nombre', c.nombre, 'plan', p_plan, 'origen', p_origen, 'dias', p_dias, 'hasta', v_hasta, 'verificado', c.verificado));
    return jsonb_build_object('club_plan', p_plan, 'plan_origen', p_origen, 'plan_desde', v_desde, 'plan_hasta', v_hasta, 'verificado', c.verificado);
  end;
  $h$;

  -- Quita el plan del club ahora mismo (vuelve al plan gratuito). Se conserva club_prueba_usada_en.
  create or replace function public.admin_quitar_plan_club(p_club uuid)
  returns jsonb
  language plpgsql
  security definer
  set search_path = public
  as $i$
  declare
    v_admin uuid := auth.uid();
    c public.clubes;
  begin
    perform public.admin_exigir();
    select * into c from public.clubes where id = p_club for update;
    if not found then raise exception 'club_no_existe' using errcode = 'P0002'; end if;
    update public.clubes set club_plan = null where id = p_club;
    insert into public.admin_acciones (admin_id, usuario, accion, detalle)
      values (v_admin, c.creado_por, 'quitar_plan_club',
              jsonb_build_object('club', p_club, 'nombre', c.nombre, 'plan_antes', c.club_plan, 'origen_antes', c.club_plan_origen, 'hasta_antes', c.club_plan_hasta));
    return jsonb_build_object('club_plan', null);
  end;
  $i$;

  revoke all on function public.admin_resumen() from public, anon;
  revoke all on function public.admin_clubes(text, text, integer, integer) from public, anon;
  revoke all on function public.admin_plan_club(uuid, text, integer, text) from public, anon;
  revoke all on function public.admin_quitar_plan_club(uuid) from public, anon;
  grant execute on function public.admin_resumen() to authenticated;
  grant execute on function public.admin_clubes(text, text, integer, integer) to authenticated;
  grant execute on function public.admin_plan_club(uuid, text, integer, text) to authenticated;
  grant execute on function public.admin_quitar_plan_club(uuid) to authenticated;

  -- Informe semanal: lo de siempre más 'clubes_prueba' (pruebas de club en curso) y 'clubes_caducan' (planes de club que caducan en 7 días).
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
          'clubes_caducan_7_dias', (select count(*) from public.clubes c where c.club_plan is not null and c.club_plan_hasta > now() and c.club_plan_hasta <= now() + interval '7 days'))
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
