-- Palazo · migración 0002: nuevos formatos de torneo.
--   'abierto'      (todos contra todos + cuadro final, sin categorías por nivel)
--   'grupos'       (grupos + cuadro final, por categorías de nivel)
--   'consolacion'  (eliminatoria con cuadro de consolación)
--
-- Solo se amplía la lista de formatos permitidos. Todo lo demás (grupos, cuadro final, consolación, reglas de partido,
-- pistas y horario, categoría) se guarda en las columnas jsonb que ya existen:
--   tournaments.config  -> { configAbierto, opciones, configSocial, ... }
--   tournaments.cuadro  -> { parejas, sueltos, partidos, grupos, cuadroFinal, semillasFinal, consolacion }
-- (los límites de tamaño de 0001 siguen valiendo) y no hace falta tocar tournament_rounds (solo lo usan los formatos sociales).
-- Es idempotente: se puede ejecutar varias veces. Las políticas RLS no cambian: solo el organizador modifica el torneo.

do $$
declare
  c record;
begin
  -- Quita cualquier restricción check que limite la columna formato (su nombre automático es tournaments_formato_check).
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.tournaments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%formato%'
  loop
    execute format('alter table public.tournaments drop constraint %I', c.conname);
  end loop;

  alter table public.tournaments
    add constraint tournaments_formato_check
    check (formato in ('eliminatoria', 'liguilla', 'americano', 'mexicano', 'rey', 'abierto', 'grupos', 'consolacion'));
end;
$$;
