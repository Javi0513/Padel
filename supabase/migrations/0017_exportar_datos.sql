-- ============================================================================
-- Palazo · 0017 · Descargar mis datos (v0.28.0, portabilidad RGPD)
--
-- Idempotente y aditiva: se puede ejecutar varias veces. Funciona con cualquier subconjunto de 0001-0016: cada sección se
-- calcula solo si su tabla existe (to_regclass) y, si falla por una columna que no está, esa sección sale vacía en vez de romper.
--
--  1. exportar_mis_datos(): devuelve UN jsonb con todo lo que pertenece a auth.uid() o en lo que participa. Solo la ejecutan
--     usuarios con sesión (grant a authenticated; revoke de public y anon). Solo lee: no modifica nada.
--  2. Privacidad: de otros usuarios solo sale su nombre visible (profiles.nombre), nunca correo, apellidos, ubicación, plan ni
--     identificadores. Los uuid de otros jugadores que aparecen dentro de cuadros de torneo se sustituyen por su nombre.
--     Tampoco salen tokens push (push_suscripciones), códigos de invitación, sesiones de directo, ni nada del panel admin
--     (admins, admin_acciones, admin_config).
--  3. Secciones: cuenta, perfil, plan, historial_nivel, dispositivos, avisos, partidos, confirmaciones_disputas, partidos_abiertos,
--     invitaciones_partido, torneos, torneos_rondas, torneos_de_mis_clubes, mensajes_chat (solo los que has escrito),
--     conversaciones_directas, amigos, solicitudes_amistad, bloqueados, penas, invitaciones_penas, retos, logros, clubes_propuestos,
--     clubes_seguidos, directos_emitidos y, si eres coach o alumno, coach_ficha, coach_clubes, coach_alumnos, mis_coaches,
--     coach_grupos, coach_clases, coach_asistencia, coach_notas, coach_ejercicios, coach_jugadas y coach_comentarios.
--  4. Además: exportado_en (timestamptz) y version_esquema (entero, 1).
--
-- Errores: no_autenticado (28000) si se llama sin sesión.
-- ============================================================================

-- Nombre visible de un jugador (o «Jugador eliminado»). Interna: solo la usa la exportación.
create or replace function public.exportar_nombre(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case when p_id is null then null
              else coalesce((select p.nombre from public.profiles p where p.id = p_id), 'Jugador eliminado') end;
$$;

-- Sustituye los uuid de jugadores dentro de un jsonb por su nombre visible (el propio usuario sale como «tú»).
create or replace function public.exportar_sin_ids(j jsonb, p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t text := j::text;
  r record;
  n text;
begin
  if j is null then return null; end if;
  for r in
    select distinct m[1] as id
    from regexp_matches(t, '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'g') as m
  loop
    if r.id = p_uid::text then
      n := 'tú';
    else
      select p.nombre into n from public.profiles p where p.id::text = r.id;
      if n is null then continue; end if; -- no es un jugador (id de torneo, partido...): se deja como está
    end if;
    -- escapar para JSON (comillas, barras) y quitar las comillas externas
    t := replace(t, r.id, substr(to_jsonb(n)::text, 2, length(to_jsonb(n)::text) - 2));
  end loop;
  return t::jsonb;
end;
$$;

-- Ejecuta la consulta de una sección y devuelve un array jsonb. La consulta recibe el usuario en $1 y devuelve UNA columna jsonb.
-- Si la tabla no existe o falta una columna (migración sin aplicar) devuelve [].
create or replace function public.exportar_seccion(p_tabla text, p_sql text, p_uid uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
begin
  if to_regclass(p_tabla) is null then return '[]'::jsonb; end if;
  execute 'select coalesce(jsonb_agg(d), ''[]''::jsonb) from (' || p_sql || ') x(d)' into r using p_uid;
  return r;
exception
  when undefined_column or undefined_table or undefined_function then
    return '[]'::jsonb;
end;
$$;

revoke all on function public.exportar_nombre(uuid) from public, anon, authenticated;
revoke all on function public.exportar_sin_ids(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.exportar_seccion(text, text, uuid) from public, anon, authenticated;

-- ============================================================================
-- exportar_mis_datos()
-- ============================================================================

create or replace function public.exportar_mis_datos()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid := auth.uid();
  campos_plan text[] := array['plan', 'pro_desde', 'pro_hasta', 'plan_origen', 'plan_periodo', 'prueba_usada_en',
                              'prueba_club_usada_en', 'coach_plan_desde', 'coach_plan_hasta', 'coach_plan_origen', 'prueba_coach_usada_en'];
  r jsonb := '{}'::jsonb;
  perfil jsonb;
begin
  if u is null then
    raise exception 'no_autenticado' using errcode = '28000';
  end if;

  -- Cuenta (tu propio correo, nunca el de otros)
  r := r || jsonb_build_object('exportado_en', now(), 'version_esquema', 1, 'usuario_id', u);
  r := r || jsonb_build_object('cuenta', public.exportar_seccion('auth.users',
    $q$select jsonb_build_object('email', a.email, 'creada', a.created_at) from auth.users a where a.id = $1$q$, u) -> 0);

  -- Perfil, plan e historial de nivel
  perfil := (public.exportar_seccion('public.profiles', $q$select to_jsonb(p) from public.profiles p where p.id = $1$q$, u)) -> 0;
  perfil := coalesce(perfil, '{}'::jsonb);
  r := r || jsonb_build_object(
    'perfil', perfil - campos_plan - 'historial_nivel',
    'plan', (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(perfil) e(k, v) where k = any (campos_plan)),
    'historial_nivel', coalesce(perfil -> 'historial_nivel', '[]'::jsonb));

  r := r || jsonb_build_object(
    'dispositivos', public.exportar_seccion('public.dispositivos',
      $q$select to_jsonb(d) - 'usuario' - 'dispositivo_id' from public.dispositivos d where d.usuario = $1 order by d.creado$q$, u),
    'avisos', coalesce(public.exportar_seccion('public.push_preferencias',
      $q$select to_jsonb(a) - 'usuario' from public.push_preferencias a where a.usuario = $1$q$, u) -> 0, '{}'::jsonb));

  -- Partidos y resultados en los que juegas (con quién y contra quién: solo nombre visible)
  r := r || jsonb_build_object(
    'partidos', public.exportar_seccion('public.matches', $q$
      select (to_jsonb(m) - array['a1','a2','b1','b2','registrado_por','confirmado_por','disputado_por','disputa_motivo','mvp','votos_mvp',
                                  'cambio_nivel','golpes','estado','confirmado_en','version_resultado','pendiente_desde'])
             || jsonb_build_object(
                  'pareja_a', jsonb_build_array(public.exportar_nombre(m.a1), public.exportar_nombre(m.a2)),
                  'pareja_b', jsonb_build_array(public.exportar_nombre(m.b1), public.exportar_nombre(m.b2)),
                  'tu_lado', case when $1 in (m.a1, m.a2) then 'A' else 'B' end,
                  'estado_confirmacion', to_jsonb(m) -> 'estado',
                  'tu_cambio_nivel', to_jsonb(m) -> 'cambio_nivel' -> ($1::text),
                  'eres_mvp', m.mvp = $1,
                  'registrado_por_ti', m.registrado_por = $1)
      from public.matches m
      where $1 in (m.a1, m.a2, m.b1, m.b2)
      order by m.fecha$q$, u),
    'confirmaciones_disputas', public.exportar_seccion('public.matches', $q$
      select jsonb_build_object(
               'partido_id', m.id, 'fecha', m.fecha,
               'estado', to_jsonb(m) -> 'estado',
               'confirmado_en', to_jsonb(m) -> 'confirmado_en',
               'disputa_motivo', to_jsonb(m) -> 'disputa_motivo',
               'version_resultado', to_jsonb(m) -> 'version_resultado',
               'registrado_por_ti', m.registrado_por = $1,
               'confirmado_por_ti', (to_jsonb(m) ->> 'confirmado_por') = $1::text,
               'disputado_por_ti', (to_jsonb(m) ->> 'disputado_por') = $1::text)
      from public.matches m
      where $1 in (m.a1, m.a2, m.b1, m.b2)
        and (m.registrado_por = $1
             or (to_jsonb(m) ->> 'confirmado_por') = $1::text
             or (to_jsonb(m) ->> 'disputado_por') = $1::text
             or coalesce(to_jsonb(m) ->> 'estado', 'confirmado') <> 'confirmado')
      order by m.fecha$q$, u));

  -- Partidos abiertos que creas o en los que estás apuntado
  r := r || jsonb_build_object(
    'partidos_abiertos', public.exportar_seccion('public.open_matches', $q$
      select (to_jsonb(o) - 'creador')
             || jsonb_build_object(
                  'eres_creador', o.creador = $1,
                  'creador', public.exportar_nombre(o.creador),
                  'tu_estado', (select p.estado from public.open_match_players p where p.partido_id = o.id and p.jugador_id = $1),
                  'jugadores', coalesce((select jsonb_agg(jsonb_build_object('nombre', public.exportar_nombre(p.jugador_id), 'estado', p.estado) order by p.creado)
                                         from public.open_match_players p where p.partido_id = o.id), '[]'::jsonb))
      from public.open_matches o
      where o.creador = $1 or exists (select 1 from public.open_match_players p where p.partido_id = o.id and p.jugador_id = $1)
      order by o.fecha$q$, u),
    'invitaciones_partido', public.exportar_seccion('public.invitaciones_partido', $q$
      select (to_jsonb(i) - 'de' - 'para')
             || jsonb_build_object('de', public.exportar_nombre(i.de), 'para', public.exportar_nombre(i.para), 'enviada_por_ti', i.de = $1)
      from public.invitaciones_partido i where i.de = $1 or i.para = $1 order by i.creado_en$q$, u));

  -- Torneos y ligas en los que estás inscrito (o que organizas), con sus rondas
  r := r || jsonb_build_object(
    'torneos', public.exportar_seccion('public.tournaments', $q$
      select public.exportar_sin_ids(
               (to_jsonb(t) - 'creador')
               || jsonb_build_object(
                    'eres_organizador', t.creador = $1,
                    'organizador', public.exportar_nombre(t.creador),
                    'tu_inscripcion', (select to_jsonb(e) - 'torneo_id' - 'jugador_id' - 'companero_id'
                                              || jsonb_build_object('companero', public.exportar_nombre(e.companero_id))
                                       from public.tournament_entries e where e.torneo_id = t.id and e.jugador_id = $1),
                    'inscritos', coalesce((select jsonb_agg(public.exportar_nombre(e.jugador_id) order by e.creado)
                                           from public.tournament_entries e where e.torneo_id = t.id), '[]'::jsonb)),
               $1)
      from public.tournaments t
      where t.creador = $1
         or exists (select 1 from public.tournament_entries e where e.torneo_id = t.id and (e.jugador_id = $1 or e.companero_id = $1))
      order by t.fecha$q$, u),
    'torneos_rondas', public.exportar_seccion('public.tournament_rounds', $q$
      select public.exportar_sin_ids(to_jsonb(g), $1)
      from public.tournament_rounds g
      join public.tournaments t on t.id = g.torneo_id
      where t.creador = $1
         or exists (select 1 from public.tournament_entries e where e.torneo_id = t.id and (e.jugador_id = $1 or e.companero_id = $1))
      order by g.torneo_id, g.numero$q$, u));

  -- Chat: solo los mensajes que has escrito; de las conversaciones directas, solo con quién
  r := r || jsonb_build_object(
    'mensajes_chat', public.exportar_seccion('public.chat_mensajes',
      $q$select to_jsonb(c) - 'autor' from public.chat_mensajes c where c.autor = $1 order by c.creado_en$q$, u),
    'conversaciones_directas', public.exportar_seccion('public.conversaciones', $q$
      select jsonb_build_object('id', c.id, 'con', public.exportar_nombre(case when c.usuario_a = $1 then c.usuario_b else c.usuario_a end), 'creada', c.creado_en)
      from public.conversaciones c where $1 in (c.usuario_a, c.usuario_b) order by c.creado_en$q$, u));

  -- Amigos, solicitudes y bloqueos
  r := r || jsonb_build_object(
    'amigos', public.exportar_seccion('public.amistades', $q$
      select jsonb_build_object('amigo', public.exportar_nombre(case when a.usuario_a = $1 then a.usuario_b else a.usuario_a end), 'desde', a.creado_en)
      from public.amistades a where $1 in (a.usuario_a, a.usuario_b) order by a.creado_en$q$, u),
    'solicitudes_amistad', public.exportar_seccion('public.solicitudes_amistad', $q$
      select jsonb_build_object('direccion', case when s.de = $1 then 'enviada' else 'recibida' end,
                                'persona', public.exportar_nombre(case when s.de = $1 then s.para else s.de end), 'fecha', s.creado_en)
      from public.solicitudes_amistad s where $1 in (s.de, s.para) order by s.creado_en$q$, u),
    'bloqueados', public.exportar_seccion('public.bloqueos', $q$
      select jsonb_build_object('persona', public.exportar_nombre(b.bloqueado), 'desde', b.creado_en)
      from public.bloqueos b where b.bloqueador = $1 order by b.creado_en$q$, u));

  -- Peñas, retos y logros
  r := r || jsonb_build_object(
    'penas', public.exportar_seccion('public.pena_miembros', $q$
      select (to_jsonb(p) - 'creador')
             || jsonb_build_object('tu_rol', m.rol, 'miembro_desde', m.creado_en, 'creada_por_ti', p.creador = $1,
                                   'miembros', coalesce((select jsonb_agg(public.exportar_nombre(x.usuario) order by x.creado_en)
                                                         from public.pena_miembros x where x.pena_id = p.id), '[]'::jsonb))
      from public.pena_miembros m join public.penas p on p.id = m.pena_id
      where m.usuario = $1 order by m.creado_en$q$, u),
    'invitaciones_penas', public.exportar_seccion('public.pena_invitaciones', $q$
      select jsonb_build_object('pena', (select p.nombre from public.penas p where p.id = i.pena_id),
                                'direccion', case when i.de = $1 then 'enviada' else 'recibida' end,
                                'persona', public.exportar_nombre(case when i.de = $1 then i.para else i.de end),
                                'estado', i.estado, 'fecha', i.creado_en)
      from public.pena_invitaciones i where i.de = $1 or i.para = $1 order by i.creado_en$q$, u),
    'retos', public.exportar_seccion('public.retos', $q$
      select (to_jsonb(t) - 'retador' - 'retado' - 'pena_id' - 'revancha_de' - 'partido_id' - 'match_id')
             || jsonb_build_object(
                  'retador', public.exportar_nombre(t.retador), 'retado', public.exportar_nombre(t.retado),
                  'pena', (select p.nombre from public.penas p where p.id = t.pena_id),
                  'plazas', coalesce((select jsonb_agg(jsonb_build_object('jugador', public.exportar_nombre(z.usuario), 'lado', z.lado,
                                                                           'principal', z.principal, 'estado', z.estado))
                                      from public.reto_plazas z where z.reto_id = t.id), '[]'::jsonb))
      from public.retos t
      where t.retador = $1 or t.retado = $1
         or exists (select 1 from public.reto_plazas z where z.reto_id = t.id and z.usuario = $1)
      order by t.creado_en$q$, u),
    'logros', public.exportar_seccion('public.logros_usuario',
      $q$select to_jsonb(l) - 'usuario' from public.logros_usuario l where l.usuario = $1 order by l.desbloqueado_en$q$, u));

  -- Clubes: los que has propuesto o creado (con sus patrocinadores: rutas de logos), los que sigues y los torneos de tus clubes
  r := r || jsonb_build_object(
    'clubes_propuestos', public.exportar_seccion('public.clubes',
      $q$select to_jsonb(c) - 'creado_por' - 'nombre_norm' from public.clubes c where c.creado_por = $1 order by c.creado$q$, u),
    'clubes_seguidos', public.exportar_seccion('public.clubes_seguidos', $q$
      select jsonb_build_object('club', (select c.nombre from public.clubes c where c.id = s.club_id), 'desde', s.creado)
      from public.clubes_seguidos s where s.usuario = $1 order by s.creado$q$, u),
    'torneos_de_mis_clubes', public.exportar_seccion('public.tournaments', $q$
      select jsonb_build_object('nombre', t.nombre, 'formato', t.formato, 'fecha', t.fecha, 'estado', t.estado,
                                'club', (select c.nombre from public.clubes c where c.id = (to_jsonb(t) ->> 'club_id')::uuid),
                                'patrocinadores', coalesce(t.config -> 'patrocinadores', '[]'::jsonb))
      from public.tournaments t
      where t.creador <> $1
        and (to_jsonb(t) ->> 'club_id')::uuid in (select c.id from public.clubes c where c.creado_por = $1)
      order by t.fecha$q$, u),
    'directos_emitidos', public.exportar_seccion('public.directos_cf', $q$
      select jsonb_build_object('estado', d.estado, 'club', (select c.nombre from public.clubes c where c.id = d.club_id),
                                'pistas', d.pistas, 'empezado_en', d.empezado_en, 'terminado_en', d.terminado_en)
      from public.directos_cf d where d.emisor_id = $1 order by d.empezado_en$q$, u));

  -- Coach y alumno
  r := r || jsonb_build_object(
    'coach_ficha', coalesce(public.exportar_seccion('public.coaches',
      $q$select to_jsonb(c) - 'usuario' from public.coaches c where c.usuario = $1$q$, u) -> 0, 'null'::jsonb),
    'coach_clubes', public.exportar_seccion('public.coaches_club', $q$
      select jsonb_build_object('club', (select c.nombre from public.clubes c where c.id = k.club), 'declarado', k.declarado, 'desde', k.creado)
      from public.coaches_club k where k.coach = $1$q$, u),
    'coach_alumnos', public.exportar_seccion('public.coach_alumnos', $q$
      select jsonb_build_object('alumno', public.exportar_nombre(a.alumno), 'estado', a.estado, 'origen', a.origen, 'creado', a.creado, 'desde', a.desde)
      from public.coach_alumnos a where a.coach = $1 order by a.creado$q$, u),
    'mis_coaches', public.exportar_seccion('public.coach_alumnos', $q$
      select jsonb_build_object('coach', public.exportar_nombre(a.coach), 'estado', a.estado, 'origen', a.origen, 'creado', a.creado, 'desde', a.desde)
      from public.coach_alumnos a where a.alumno = $1 order by a.creado$q$, u),
    'coach_grupos', public.exportar_seccion('public.coach_grupos', $q$
      select jsonb_build_object('nombre', g.nombre, 'descripcion', g.descripcion, 'creado', g.creado,
                                'eres_coach', g.coach = $1,
                                'miembros', case when g.coach = $1
                                                 then coalesce((select jsonb_agg(public.exportar_nombre(m.alumno)) from public.coach_grupo_miembros m where m.grupo = g.id), '[]'::jsonb)
                                                 else '[]'::jsonb end)
      from public.coach_grupos g
      where g.coach = $1 or exists (select 1 from public.coach_grupo_miembros m where m.grupo = g.id and m.alumno = $1)
      order by g.creado$q$, u));

  r := r || jsonb_build_object(
    'coach_clases', public.exportar_seccion('public.coach_clases', $q$
      select (to_jsonb(c) - 'coach' - 'alumno' - 'grupo' - 'club' - 'serie')
             || jsonb_build_object('coach', public.exportar_nombre(c.coach), 'alumno', public.exportar_nombre(c.alumno),
                                   'grupo', (select g.nombre from public.coach_grupos g where g.id = c.grupo),
                                   'club', (select k.nombre from public.clubes k where k.id = c.club))
      from public.coach_clases c
      where c.coach = $1 or c.alumno = $1
         or exists (select 1 from public.coach_clase_asistentes a where a.clase = c.id and a.alumno = $1)
      order by c.inicio$q$, u),
    'coach_asistencia', public.exportar_seccion('public.coach_clase_asistentes', $q$
      select jsonb_build_object('clase', (select coalesce(nullif(c.titulo, ''), c.tipo) from public.coach_clases c where c.id = a.clase),
                                'inicio', (select c.inicio from public.coach_clases c where c.id = a.clase),
                                'alumno', public.exportar_nombre(a.alumno), 'confirmacion', a.confirmacion, 'asistencia', a.asistencia)
      from public.coach_clase_asistentes a
      where a.alumno = $1 or a.clase in (select c.id from public.coach_clases c where c.coach = $1)$q$, u),
    'coach_notas', public.exportar_seccion('public.coach_notas', $q$
      select (to_jsonb(n) - 'coach' - 'alumno')
             || jsonb_build_object('coach', public.exportar_nombre(n.coach), 'alumno', public.exportar_nombre(n.alumno), 'escrita_por_ti', n.coach = $1)
      from public.coach_notas n
      where n.coach = $1 or (n.alumno = $1 and n.visibilidad = 'alumno')
      order by n.creado$q$, u),
    'coach_ejercicios', public.exportar_seccion('public.coach_ejercicios', $q$
      select (to_jsonb(e) - 'coach' - 'alumno')
             || jsonb_build_object('coach', public.exportar_nombre(e.coach), 'alumno', public.exportar_nombre(e.alumno))
      from public.coach_ejercicios e where e.coach = $1 or e.alumno = $1 order by e.creado$q$, u),
    'coach_jugadas', public.exportar_seccion('public.coach_jugadas', $q$
      select (to_jsonb(j) - 'coach' - 'alumno')
             || jsonb_build_object('coach', public.exportar_nombre(j.coach), 'alumno', public.exportar_nombre(j.alumno))
      from public.coach_jugadas j where j.coach = $1 or j.alumno = $1 order by j.creado$q$, u),
    'coach_comentarios', public.exportar_seccion('public.coach_comentarios_jugada', $q$
      select (to_jsonb(c) - 'autor')
             || jsonb_build_object('autor', public.exportar_nombre(c.autor), 'escrito_por_ti', c.autor = $1)
      from public.coach_comentarios_jugada c
      join public.coach_jugadas j on j.id = c.jugada
      where j.coach = $1 or j.alumno = $1 or c.autor = $1
      order by c.creado$q$, u));

  return r;
end;
$$;

revoke all on function public.exportar_mis_datos() from public, anon;
grant execute on function public.exportar_mis_datos() to authenticated;
