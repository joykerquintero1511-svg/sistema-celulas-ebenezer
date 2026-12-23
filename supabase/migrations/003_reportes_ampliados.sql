-- ============================================================================
-- 003_reportes_ampliados.sql — Red Ebenezer · Reportes ampliados y metadatos
-- ============================================================================
-- Origen: .triada/01_planificador/DB_SCHEMA.sql (sección [003]).
-- Idempotente y aditivo: agrega columnas nuevas (null en filas existentes),
-- eleva schema_version a 3 y reemplaza con CREATE OR REPLACE las funciones
-- [002→003] por sus versiones finales con campos v3.
-- No contiene BEGIN/COMMIT: el instalador envuelve el archivo en transacción.
-- ============================================================================

-- [003] Reportes ampliados
alter table public.reportes_celulas
    add column if not exists visitantes integer,
    add column if not exists miembros_nuevos integer,
    add column if not exists ofrenda numeric(12, 2),
    add column if not exists red text,
    add column if not exists sector text;

-- [003] Metadatos de liderazgo en perfiles
alter table public.perfiles
    add column if not exists red text,
    add column if not exists sector text,
    add column if not exists anfitrion text;

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'reportes_visitantes_check' and conrelid = 'public.reportes_celulas'::regclass) then
        alter table public.reportes_celulas
            add constraint reportes_visitantes_check
            check (visitantes is null or (visitantes >= 0 and visitantes <= 100000));
    end if;

    if not exists (select 1 from pg_constraint where conname = 'reportes_miembros_nuevos_check' and conrelid = 'public.reportes_celulas'::regclass) then
        alter table public.reportes_celulas
            add constraint reportes_miembros_nuevos_check
            check (miembros_nuevos is null or (miembros_nuevos >= 0 and miembros_nuevos <= 100000));
    end if;

    if not exists (select 1 from pg_constraint where conname = 'reportes_ofrenda_check' and conrelid = 'public.reportes_celulas'::regclass) then
        alter table public.reportes_celulas
            add constraint reportes_ofrenda_check
            check (ofrenda is null or (ofrenda >= 0 and ofrenda <= 999999999.99));
    end if;

    if not exists (select 1 from pg_constraint where conname = 'reportes_red_largo_check' and conrelid = 'public.reportes_celulas'::regclass) then
        alter table public.reportes_celulas
            add constraint reportes_red_largo_check
            check (red is null or char_length(red) between 1 and 100);
    end if;

    if not exists (select 1 from pg_constraint where conname = 'reportes_sector_largo_check' and conrelid = 'public.reportes_celulas'::regclass) then
        alter table public.reportes_celulas
            add constraint reportes_sector_largo_check
            check (sector is null or char_length(sector) between 1 and 100);
    end if;

    if not exists (select 1 from pg_constraint where conname = 'perfiles_red_largo_check' and conrelid = 'public.perfiles'::regclass) then
        alter table public.perfiles
            add constraint perfiles_red_largo_check
            check (red is null or char_length(red) between 1 and 100) not valid;
    end if;

    if not exists (select 1 from pg_constraint where conname = 'perfiles_sector_largo_check' and conrelid = 'public.perfiles'::regclass) then
        alter table public.perfiles
            add constraint perfiles_sector_largo_check
            check (sector is null or char_length(sector) between 1 and 100) not valid;
    end if;

    if not exists (select 1 from pg_constraint where conname = 'perfiles_anfitrion_largo_check' and conrelid = 'public.perfiles'::regclass) then
        alter table public.perfiles
            add constraint perfiles_anfitrion_largo_check
            check (anfitrion is null or char_length(anfitrion) between 1 and 150) not valid;
    end if;
end
$$;

create index if not exists reportes_red_sector_fecha_idx
    on public.reportes_celulas (red, sector, fecha_reunion desc);

-- [003] Versión de esquema: 002 deja schema_version = 2; 003 la eleva a 3.
insert into public.app_config (clave, valor)
values ('schema_version', '3'::jsonb)
on conflict (clave) do update
    set valor = '3'::jsonb, actualizado_en = now();

-- ============================================================================
-- FUNCIONES [002→003] — versión final con campos v3
-- ============================================================================

-- Representación pública del perfil (la que devuelven las RPC al líder).
create or replace function public.app_perfil_publico(p_perfil public.perfiles)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $$
    select jsonb_build_object(
        'id', p_perfil.id,
        'nombre_completo', p_perfil.nombre_completo,
        'rol', p_perfil.rol,
        'nombre_celula', p_perfil.nombre_celula,
        'categoria_predeterminada', p_perfil.categoria_predeterminada,
        'telefono', p_perfil.telefono,
        'red', p_perfil.red,
        'sector', p_perfil.sector,
        'anfitrion', p_perfil.anfitrion,
        'aprobado', p_perfil.aprobado,
        'suspendido_en', p_perfil.suspendido_en,
        'creado_en', p_perfil.created_at
    );
$$;

-- ----------------------------------------------------------------------------
-- app_capacidades() → detección de modo (compatibilidad vs seguro)
-- Versión 003: schema_version 3 y capacidades calculadas sobre el esquema real.
-- ----------------------------------------------------------------------------
create or replace function public.app_capacidades()
returns jsonb
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
    select jsonb_build_object(
        'modo', 'seguro',
        'schema_version', coalesce(nullif(public.app_config_texto('schema_version', '2'), '')::integer, 2),
        'moneda', coalesce(nullif(public.app_config_texto('moneda', 'Bs'), ''), 'Bs'),
        'inicio_semana', coalesce(nullif(public.app_config_texto('inicio_semana', 'lunes'), ''), 'lunes'),
        'instalado', coalesce(nullif(public.app_config_texto('instalado', 'false'), '')::boolean, false),
        'reportes_ampliados', exists (
            select 1 from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'reportes_celulas' and c.column_name = 'ofrenda'
        ),
        'red_sector', exists (
            select 1 from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'reportes_celulas' and c.column_name = 'red'
        )
    );
$$;

-- ----------------------------------------------------------------------------
-- app_login_lider(p_telefono, p_pin)
-- Versión 003: el perfil devuelto incluye red, sector y anfitrion.
-- ----------------------------------------------------------------------------
create or replace function public.app_login_lider(p_telefono text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_tel      text := regexp_replace(coalesce(p_telefono, ''), '[\s\-\(\)\.]', '', 'g');
    v_perfil   public.perfiles%rowtype;
    v_cred     public.app_credenciales%rowtype;
    v_token    text;
    v_hash     text;
    v_expira   timestamptz := now() + interval '12 hours';
    v_bloqueo  timestamptz;
begin
    if v_tel = '' or v_tel !~ '^\+?[0-9]{7,15}$' or p_pin is null or p_pin = '' then
        return jsonb_build_object('ok', false, 'error', 'CREDENCIALES_INVALIDAS');
    end if;

    select p.* into v_perfil
    from public.perfiles p
    where p.telefono = v_tel;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'CREDENCIALES_INVALIDAS');
    end if;

    select c.* into v_cred
    from public.app_credenciales c
    where c.perfil_id = v_perfil.id
    for update;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'CREDENCIALES_INVALIDAS');
    end if;

    if v_cred.bloqueado_hasta is not null and v_cred.bloqueado_hasta > now() then
        return jsonb_build_object(
            'ok', false,
            'error', 'CUENTA_BLOQUEADA',
            'bloqueado_hasta', v_cred.bloqueado_hasta,
            'intentos_restantes', 0
        );
    end if;

    if v_cred.bloqueado_hasta is not null and v_cred.bloqueado_hasta <= now() then
        update public.app_credenciales
           set intentos_fallidos = 0, bloqueado_hasta = null, actualizado_en = now()
         where perfil_id = v_perfil.id;
        v_cred.intentos_fallidos := 0;
        v_cred.bloqueado_hasta := null;
    end if;

    if v_cred.pin_hash = crypt(p_pin, v_cred.pin_hash) then
        if v_perfil.aprobado is not true then
            if v_perfil.suspendido_en is not null then
                return jsonb_build_object('ok', false, 'error', 'CUENTA_SUSPENDIDA');
            end if;
            return jsonb_build_object('ok', false, 'error', 'PENDIENTE_APROBACION');
        end if;

        update public.app_credenciales
           set intentos_fallidos = 0, bloqueado_hasta = null, actualizado_en = now()
         where perfil_id = v_perfil.id;

        v_token := encode(gen_random_bytes(32), 'hex');
        v_hash  := encode(digest(v_token, 'sha256'), 'hex');

        insert into public.app_sesiones (perfil_id, token_hash, expira_en)
        values (v_perfil.id, v_hash, v_expira);

        delete from public.app_sesiones where expira_en < now() - interval '7 days';

        return jsonb_build_object(
            'ok', true,
            'token', v_token,
            'expira_en', v_expira,
            'requiere_cambio', v_cred.requiere_cambio,
            'perfil', public.app_perfil_publico(v_perfil)
        );
    end if;

    v_cred.intentos_fallidos := v_cred.intentos_fallidos + 1;

    if v_cred.intentos_fallidos >= 5 then
        v_bloqueo := now() + interval '15 minutes';
        update public.app_credenciales
           set intentos_fallidos = 0, bloqueado_hasta = v_bloqueo, actualizado_en = now()
         where perfil_id = v_perfil.id;
        return jsonb_build_object(
            'ok', false,
            'error', 'CUENTA_BLOQUEADA',
            'bloqueado_hasta', v_bloqueo,
            'intentos_restantes', 0
        );
    end if;

    update public.app_credenciales
       set intentos_fallidos = v_cred.intentos_fallidos, actualizado_en = now()
     where perfil_id = v_perfil.id;

    return jsonb_build_object(
        'ok', false,
        'error', 'CREDENCIALES_INVALIDAS',
        'intentos_restantes', 5 - v_cred.intentos_fallidos
    );
end;
$$;

-- ----------------------------------------------------------------------------
-- app_reporte_crear(...) → versión 003 con visitantes, miembros_nuevos, ofrenda
-- y copia de red/sector desde el perfil (instantánea; no se aceptan del cliente).
-- ----------------------------------------------------------------------------
create or replace function public.app_reporte_crear(
    p_token text,
    p_fecha_reunion date,
    p_categoria text,
    p_tipo text,
    p_ubicacion text,
    p_hombres integer default 0,
    p_mujeres integer default 0,
    p_jovenes integer default 0,
    p_jovencitas integer default 0,
    p_ninos integer default 0,
    p_observaciones text default null,
    p_visitantes integer default null,
    p_miembros_nuevos integer default null,
    p_ofrenda numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_perfil_id uuid;
    v_perfil    public.perfiles%rowtype;
    v_hoy       date := (now() at time zone 'America/Caracas')::date;
    v_ubicacion text := btrim(coalesce(p_ubicacion, ''));
    v_obs       text := nullif(btrim(coalesce(p_observaciones, '')), '');
    v_campos    jsonb := '{}'::jsonb;
    v_total     integer;
    v_id        bigint;
begin
    v_perfil_id := public.app_sesion_perfil(p_token);

    if v_perfil_id is null then
        return jsonb_build_object('ok', false, 'error', 'SESION_INVALIDA');
    end if;

    select p.* into v_perfil from public.perfiles p where p.id = v_perfil_id;

    if not found or v_perfil.aprobado is not true or v_perfil.suspendido_en is not null then
        return jsonb_build_object('ok', false, 'error', 'CUENTA_NO_ACTIVA');
    end if;

    if p_fecha_reunion is null then
        v_campos := v_campos || jsonb_build_object('fecha_reunion', 'La fecha es obligatoria.');
    elsif p_fecha_reunion > v_hoy then
        v_campos := v_campos || jsonb_build_object('fecha_reunion', 'La fecha no puede ser futura.');
    elsif p_fecha_reunion < date '2020-01-01' then
        v_campos := v_campos || jsonb_build_object('fecha_reunion', 'La fecha no puede ser anterior al 01/01/2020.');
    end if;

    if p_categoria is null or p_categoria not in ('Adultos', 'Jóvenes', 'Niños') then
        v_campos := v_campos || jsonb_build_object('categoria_celula', 'Categoría no válida.');
    end if;

    if p_tipo is null or p_tipo not in ('Oración', 'Crecimiento', 'Discipulado') then
        v_campos := v_campos || jsonb_build_object('tipo_celula', 'Tipo de célula no válido.');
    end if;

    if v_ubicacion = '' then
        v_campos := v_campos || jsonb_build_object('ubicacion', 'La ubicación es obligatoria.');
    elsif char_length(v_ubicacion) > 200 then
        v_campos := v_campos || jsonb_build_object('ubicacion', 'La ubicación no puede superar 200 caracteres.');
    end if;

    if v_obs is not null and char_length(v_obs) > 1000 then
        v_campos := v_campos || jsonb_build_object('observaciones', 'Las observaciones no pueden superar 1000 caracteres.');
    end if;

    if coalesce(p_hombres, 0) < 0 or coalesce(p_hombres, 0) > 10000 then
        v_campos := v_campos || jsonb_build_object('hombres', 'Debe estar entre 0 y 10000.');
    end if;
    if coalesce(p_mujeres, 0) < 0 or coalesce(p_mujeres, 0) > 10000 then
        v_campos := v_campos || jsonb_build_object('mujeres', 'Debe estar entre 0 y 10000.');
    end if;
    if coalesce(p_jovenes, 0) < 0 or coalesce(p_jovenes, 0) > 10000 then
        v_campos := v_campos || jsonb_build_object('jovenes', 'Debe estar entre 0 y 10000.');
    end if;
    if coalesce(p_jovencitas, 0) < 0 or coalesce(p_jovencitas, 0) > 10000 then
        v_campos := v_campos || jsonb_build_object('jovencitas', 'Debe estar entre 0 y 10000.');
    end if;
    if coalesce(p_ninos, 0) < 0 or coalesce(p_ninos, 0) > 10000 then
        v_campos := v_campos || jsonb_build_object('ninos', 'Debe estar entre 0 y 10000.');
    end if;

    v_total := coalesce(p_hombres, 0) + coalesce(p_mujeres, 0) + coalesce(p_jovenes, 0)
             + coalesce(p_jovencitas, 0) + coalesce(p_ninos, 0);

    if v_total < 1 then
        v_campos := v_campos || jsonb_build_object('asistencia', 'Debe registrar al menos 1 asistente.');
    end if;

    if p_visitantes is not null and (p_visitantes < 0 or p_visitantes > 100000) then
        v_campos := v_campos || jsonb_build_object('visitantes', 'Debe estar entre 0 y 100000.');
    end if;
    if p_miembros_nuevos is not null and (p_miembros_nuevos < 0 or p_miembros_nuevos > 100000) then
        v_campos := v_campos || jsonb_build_object('miembros_nuevos', 'Debe estar entre 0 y 100000.');
    end if;
    if p_ofrenda is not null and (p_ofrenda < 0 or p_ofrenda > 999999999.99) then
        v_campos := v_campos || jsonb_build_object('ofrenda', 'Debe estar entre 0 y 999.999.999,99.');
    end if;

    if v_campos <> '{}'::jsonb then
        return jsonb_build_object('ok', false, 'error', 'VALIDACION', 'campos', v_campos);
    end if;

    -- Serializa inserciones concurrentes del mismo líder y fecha.
    perform pg_advisory_xact_lock(hashtextextended(v_perfil.id::text || '|' || p_fecha_reunion::text, 0));

    if exists (
        select 1 from public.reportes_celulas r
        where r.lider_id = v_perfil.id and r.fecha_reunion = p_fecha_reunion
    ) then
        return jsonb_build_object('ok', false, 'error', 'REPORTE_DUPLICADO');
    end if;

    insert into public.reportes_celulas (
        lider_id, fecha_reunion, categoria_celula, tipo_celula, ubicacion,
        hombres, mujeres, jovenes, jovencitas, ninos, observaciones,
        visitantes, miembros_nuevos, ofrenda, red, sector
    ) values (
        v_perfil.id, p_fecha_reunion, p_categoria, p_tipo, v_ubicacion,
        coalesce(p_hombres, 0), coalesce(p_mujeres, 0), coalesce(p_jovenes, 0),
        coalesce(p_jovencitas, 0), coalesce(p_ninos, 0), v_obs,
        p_visitantes, p_miembros_nuevos, round(p_ofrenda, 2), v_perfil.red, v_perfil.sector
    )
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_reportes_mis(p_token, p_limite, p_busqueda) → versión 003 con claves v3.
-- ----------------------------------------------------------------------------
create or replace function public.app_reportes_mis(
    p_token text,
    p_limite integer default 20,
    p_busqueda text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_perfil_id uuid;
    v_limite    integer := least(greatest(coalesce(p_limite, 20), 1), 100);
    v_q         text := nullif(btrim(coalesce(p_busqueda, '')), '');
    v_reportes  jsonb;
begin
    v_perfil_id := public.app_sesion_perfil(p_token);

    if v_perfil_id is null or not public.app_perfil_activo(v_perfil_id) then
        return jsonb_build_object('ok', false, 'error', 'SESION_INVALIDA');
    end if;

    select coalesce(jsonb_agg(x.obj order by x.fecha_reunion desc, x.created_at desc), '[]'::jsonb)
      into v_reportes
    from (
        select r.fecha_reunion, r.created_at,
               jsonb_build_object(
                   'id', r.id,
                   'fecha_reunion', r.fecha_reunion,
                   'categoria_celula', r.categoria_celula,
                   'tipo_celula', r.tipo_celula,
                   'ubicacion', r.ubicacion,
                   'hombres', r.hombres,
                   'mujeres', r.mujeres,
                   'jovenes', r.jovenes,
                   'jovencitas', r.jovencitas,
                   'ninos', r.ninos,
                   'observaciones', r.observaciones,
                   'visitantes', r.visitantes,
                   'miembros_nuevos', r.miembros_nuevos,
                   'ofrenda', r.ofrenda,
                   'red', r.red,
                   'sector', r.sector,
                   'created_at', r.created_at
               ) as obj
        from public.reportes_celulas r
        where r.lider_id = v_perfil_id
          and (
              v_q is null
              or strpos(lower(coalesce(r.ubicacion, '')), lower(v_q)) > 0
              or strpos(lower(coalesce(r.observaciones, '')), lower(v_q)) > 0
              or strpos(lower(coalesce(r.categoria_celula, '')), lower(v_q)) > 0
              or strpos(lower(coalesce(r.tipo_celula, '')), lower(v_q)) > 0
              or strpos(to_char(r.fecha_reunion, 'DD/MM/YYYY'), v_q) > 0
              or strpos(r.fecha_reunion::text, v_q) > 0
          )
        order by r.fecha_reunion desc, r.created_at desc
        limit v_limite
    ) x;

    return jsonb_build_object('ok', true, 'reportes', v_reportes);
end;
$$;

-- ============================================================================
-- GRANTS DE LA MIGRACIÓN 003
-- ============================================================================

-- Metadatos administrables nuevos en perfiles.
grant update (red, sector, anfitrion)
    on table public.perfiles to authenticated;

-- Las funciones reemplazadas conservan firma y tipo de retorno; se reafirman
-- sus privilegios para que la migración sea idempotente ante derivas.
revoke all on function public.app_perfil_publico(public.perfiles) from public, anon, authenticated;

revoke all on function public.app_capacidades() from public;
grant execute on function public.app_capacidades() to anon, authenticated;

revoke all on function public.app_login_lider(text, text) from public;
grant execute on function public.app_login_lider(text, text) to anon, authenticated;

revoke all on function public.app_reporte_crear(text, date, text, text, text, integer, integer, integer, integer, integer, text, integer, integer, numeric) from public;
grant execute on function public.app_reporte_crear(text, date, text, text, text, integer, integer, integer, integer, integer, text, integer, integer, numeric) to anon, authenticated;

revoke all on function public.app_reportes_mis(text, integer, text) from public;
grant execute on function public.app_reportes_mis(text, integer, text) to anon, authenticated;
