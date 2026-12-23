-- ============================================================================
-- supabase/semilla_demo.sql — Semilla OPCIONAL de demostración (Red Ebenezer v3)
-- ============================================================================
-- NO la ejecuta el instalador. Úsala solo en un proyecto NUEVO de pruebas para
-- ver el panel y el motor de reportes con datos de ejemplo:
--
--   psql "$EBENEZER_DATABASE_URL" -f supabase/semilla_demo.sql
--
-- · Idempotente: puede ejecutarse varias veces sin duplicar filas.
-- · Se niega a ejecutarse si la base ya contiene perfiles que no sean los de
--   esta demostración (no toca datos reales).
-- · Los PIN de demostración son públicos y conocidos (274913 y 835179): son
--   solo para pruebas. No uses esta semilla en producción.
-- · No crea usuarios de Supabase Auth: el administrador lo crea el instalador.
-- ============================================================================

do $$
declare
    v_demo constant uuid[] := array[
        'd0000000-0000-4000-8000-000000000001'::uuid,
        'd0000000-0000-4000-8000-000000000002'::uuid,
        'd0000000-0000-4000-8000-000000000003'::uuid
    ];
begin
    if exists (select 1 from public.perfiles where not (id = any (v_demo))) then
        raise exception 'semilla_demo: la base ya contiene perfiles que no son de demostración; no se insertó nada.';
    end if;
end
$$;

-- Líderes de demostración (dos activos y uno pendiente de aprobación).
insert into public.perfiles (id, nombre_completo, rol, nombre_celula, categoria_predeterminada, aprobado, telefono, red, sector, anfitrion, created_at)
values
    ('d0000000-0000-4000-8000-000000000001', 'Ana Demostración', 'lider_celula', 'Célula Alfa', 'Adultos', true, '+584140000001', 'Red Norte', 'Sector Este', 'Familia Pérez', now() - interval '200 days'),
    ('d0000000-0000-4000-8000-000000000002', 'Luis Demostración', 'lider_celula', 'Célula Beta', 'Jóvenes', true, '+584140000002', 'Red Sur', 'Sector Oeste', 'Familia Gómez', now() - interval '180 days'),
    ('d0000000-0000-4000-8000-000000000003', 'Pedro Pendiente', 'lider_celula', null, 'Niños', false, '+584140000003', null, null, null, now() - interval '10 days')
on conflict (id) do nothing;

-- Credenciales de demostración (PIN públicos solo para pruebas; requiere_cambio = false).
insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio)
values
    ('d0000000-0000-4000-8000-000000000001', crypt('274913', gen_salt('bf', 10)), false),
    ('d0000000-0000-4000-8000-000000000002', crypt('835179', gen_salt('bf', 10)), false)
on conflict (perfil_id) do nothing;

-- Reportes de ejemplo repartidos en las últimas semanas (red/sector copiados del perfil).
insert into public.reportes_celulas
    (lider_id, fecha_reunion, categoria_celula, tipo_celula, hombres, mujeres, jovenes, jovencitas, ninos, observaciones, ubicacion, visitantes, miembros_nuevos, ofrenda, red, sector)
select v.lider_id, v.fecha_reunion, v.categoria, v.tipo, v.hombres, v.mujeres, v.jovenes, v.jovencitas, v.ninos, v.observaciones, v.ubicacion, v.visitantes, v.miembros_nuevos, v.ofrenda, p.red, p.sector
from (values
    ('d0000000-0000-4000-8000-000000000001'::uuid, current_date - 2,  'Adultos', 'Oración',      3, 4, 2, 1, 0, 'Se oró por las familias de la célula.', 'Casa de Familia Pérez, Las Adjuntas', 2, 1, 125.50),
    ('d0000000-0000-4000-8000-000000000001'::uuid, current_date - 9,  'Adultos', 'Oración',      2, 3, 1, 1, 0, 'Estudio de Salmos 23.', 'Casa de Familia Pérez, Las Adjuntas', 1, 0, 80.00),
    ('d0000000-0000-4000-8000-000000000001'::uuid, current_date - 16, 'Adultos', 'Crecimiento',  4, 5, 2, 2, 0, 'Buena participación.', 'Casa de Familia Pérez, Las Adjuntas', 0, 1, 150.25),
    ('d0000000-0000-4000-8000-000000000001'::uuid, current_date - 23, 'Adultos', 'Oración',      1, 3, 1, 0, 0, 'Reunión de oración.', 'Casa de Familia Pérez, Las Adjuntas', 0, 0, 60.00),
    ('d0000000-0000-4000-8000-000000000002'::uuid, current_date - 3,  'Jóvenes', 'Crecimiento',  0, 3, 6, 4, 0, 'Dinámica de integración.', 'Parque Central, sector oeste', 3, 2, 45.75),
    ('d0000000-0000-4000-8000-000000000002'::uuid, current_date - 10, 'Jóvenes', 'Discipulado',  1, 2, 4, 3, 0, 'Discipulado en grupos pequeños.', 'Parque Central, sector oeste', 1, 0, 30.00),
    ('d0000000-0000-4000-8000-000000000002'::uuid, current_date - 17, 'Jóvenes', 'Crecimiento',  0, 2, 5, 2, 0, null, 'Parque Central, sector oeste', 0, 1, 25.00),
    ('d0000000-0000-4000-8000-000000000002'::uuid, current_date - 24, 'Jóvenes', 'Oración',      0, 1, 3, 2, 0, 'Oración por los estudios.', 'Parque Central, sector oeste', 0, 0, 15.50)
) as v(lider_id, fecha_reunion, categoria, tipo, hombres, mujeres, jovenes, jovencitas, ninos, observaciones, ubicacion, visitantes, miembros_nuevos, ofrenda)
join public.perfiles p on p.id = v.lider_id
where not exists (
    select 1 from public.reportes_celulas r where r.lider_id = v.lider_id and r.fecha_reunion = v.fecha_reunion
);
