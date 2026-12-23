-- ============================================================================
-- 002_seguridad_sesiones.sql — Red Ebenezer · Seguridad, sesiones y RPC (v2)
-- ============================================================================
-- Origen: .triada/01_planificador/DB_SCHEMA.sql (secciones [002]).
-- Idempotente y aditivo. Al aplicarse, el acceso anónimo (anon) a las tablas
-- queda revocado: publica el frontend v3 en la misma ventana.
-- Las funciones marcadas [002→003] se crean aquí en su versión 002 (sin campos
-- v3); 003_reportes_ampliados.sql las reemplaza con CREATE OR REPLACE.
-- No contiene BEGIN/COMMIT: el instalador envuelve el archivo en transacción.
-- ============================================================================

-- Vínculo con Supabase Auth (solo administración) y marca de suspensión.
alter table public.perfiles
    add column if not exists auth_user_id uuid,
    add column if not exists suspendido_en timestamptz;

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'perfiles_auth_user_id_fkey' and conrelid = 'public.perfiles'::regclass) then
        alter table public.perfiles
            add constraint perfiles_auth_user_id_fkey
            foreign key (auth_user_id) references auth.users (id) on delete set null;
    end if;
end
$$;

create unique index if not exists perfiles_auth_user_id_uidx
    on public.perfiles (auth_user_id)
    where auth_user_id is not null;

-- Credencial de líder (PIN bcrypt) + control de intentos.
create table if not exists public.app_credenciales (
    perfil_id         uuid primary key references public.perfiles (id) on delete cascade,
    pin_hash          text not null,
    requiere_cambio   boolean not null default true,
    intentos_fallidos integer not null default 0 check (intentos_fallidos >= 0),
    bloqueado_hasta   timestamptz,
    creado_en         timestamptz not null default now(),
    actualizado_en    timestamptz not null default now()
);

-- Sesiones de líder: solo se guarda el hash SHA-256 del token.
create table if not exists public.app_sesiones (
    id             uuid primary key default gen_random_uuid(),
    perfil_id      uuid not null references public.perfiles (id) on delete cascade,
    token_hash     text not null,
    creada_en      timestamptz not null default now(),
    expira_en      timestamptz not null,
    ultimo_uso_en  timestamptz,
    revocada_en    timestamptz,
    user_agent     text
);

create unique index if not exists app_sesiones_token_hash_uidx
    on public.app_sesiones (token_hash);

create index if not exists app_sesiones_perfil_idx
    on public.app_sesiones (perfil_id, expira_en desc);

create index if not exists app_sesiones_expira_idx
    on public.app_sesiones (expira_en);

-- Configuración de aplicación (lectura pública solo a través de app_capacidades()).
create table if not exists public.app_config (
    clave          text primary key,
    valor          jsonb not null,
    actualizado_en timestamptz not null default now()
);

insert into public.app_config (clave, valor) values
    ('moneda',         '"Bs"'::jsonb),
    ('inicio_semana',  '"lunes"'::jsonb),
    ('schema_version', '2'::jsonb),
    ('instalado',      'false'::jsonb),
    ('app_version',    '"3.0.0"'::jsonb)
on conflict (clave) do nothing;

-- ---------------------------------------------------------------------------
-- FUNCIONES INTERNAS (sin EXECUTE para anon/authenticated; solo las usan las
-- funciones SECURITY DEFINER y el propietario de la base)
-- ---------------------------------------------------------------------------

-- Valida formato y trivialidad del PIN: 4 a 8 dígitos, ni repetido ni secuencial.
create or replace function public.app_pin_valido(p_pin text)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog, pg_temp
as $$
declare
    i         integer;
    v_asc     boolean := true;
    v_desc    boolean := true;
    v_igual   boolean := true;
    v_actual  integer;
    v_previo  integer;
begin
    if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then
        return false;
    end if;

    for i in 2 .. char_length(p_pin) loop
        v_actual := ascii(substr(p_pin, i, 1));
        v_previo := ascii(substr(p_pin, i - 1, 1));
        if v_actual <> v_previo + 1 then v_asc := false; end if;
        if v_actual <> v_previo - 1 then v_desc := false; end if;
        if v_actual <> v_previo then v_igual := false; end if;
    end loop;

    return not (v_igual or v_asc or v_desc);
end;
$$;

-- Lee un valor de app_config como texto.
create or replace function public.app_config_texto(p_clave text, p_defecto text)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select coalesce(
        (select nullif(valor #>> '{}', '') from public.app_config where clave = p_clave),
        p_defecto
    );
$$;

-- Devuelve el perfil_id si el token de sesión es válido (no revocado, no expirado).
create or replace function public.app_sesion_perfil(p_token text)
returns uuid
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
    select s.perfil_id
    from public.app_sesiones s
    where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
      and s.revocada_en is null
      and s.expira_en > now()
    limit 1;
$$;

-- Perfil activo = aprobado y no suspendido.
create or replace function public.app_perfil_activo(p_perfil_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.perfiles p
        where p.id = p_perfil_id
          and p.aprobado is true
          and p.suspendido_en is null
    );
$$;

-- ¿El usuario autenticado de Supabase es administración activa?
-- admin y lider_red tienen acceso al panel administrativo y a reportes.
create or replace function public.app_es_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
    select exists (
        select 1
        from public.perfiles p
        where p.auth_user_id = (select auth.uid())
          and p.rol in ('admin', 'lider_red')
          and p.aprobado is true
          and p.suspendido_en is null
    );
$$;

-- Representación pública del perfil (la que devuelven las RPC al líder).
-- [002→003] Versión 002: no incluye red, sector ni anfitrion.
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
        'aprobado', p_perfil.aprobado,
        'suspendido_en', p_perfil.suspendido_en,
        'creado_en', p_perfil.created_at
    );
$$;

-- ============================================================================
-- RPC PÚBLICAS (consumidas por el frontend mediante PostgREST)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- app_capacidades() → detección de modo (compatibilidad vs seguro)
-- [002→003] Versión 002: schema_version 2, reportes_ampliados = false, red_sector = false.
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
        'reportes_ampliados', false,
        'red_sector', false
    );
$$;

-- ----------------------------------------------------------------------------
-- app_login_lider(p_telefono, p_pin)
-- Rate limit: 5 intentos fallidos / 15 min por perfil (bloqueo temporal).
-- [002→003] En 002 el perfil devuelto no incluye red/sector/anfitrion
-- (app_perfil_publico versión 002).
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

    -- Ventana de bloqueo vigente.
    if v_cred.bloqueado_hasta is not null and v_cred.bloqueado_hasta > now() then
        return jsonb_build_object(
            'ok', false,
            'error', 'CUENTA_BLOQUEADA',
            'bloqueado_hasta', v_cred.bloqueado_hasta,
            'intentos_restantes', 0
        );
    end if;

    -- Bloqueo expirado: se reinicia el contador.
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

        -- Limpieza oportunista de sesiones vencidas hace más de 7 días.
        delete from public.app_sesiones where expira_en < now() - interval '7 days';

        return jsonb_build_object(
            'ok', true,
            'token', v_token,
            'expira_en', v_expira,
            'requiere_cambio', v_cred.requiere_cambio,
            'perfil', public.app_perfil_publico(v_perfil)
        );
    end if;

    -- PIN incorrecto: contar intento y bloquear al quinto.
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
-- app_sesion_lider(p_token) → valida la sesión y devuelve el perfil vigente.
-- ----------------------------------------------------------------------------
create or replace function public.app_sesion_lider(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_perfil_id uuid;
    v_expira    timestamptz;
    v_perfil    public.perfiles%rowtype;
    v_cambio    boolean;
begin
    update public.app_sesiones s
       set ultimo_uso_en = now()
     where s.token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
       and s.revocada_en is null
       and s.expira_en > now()
    returning s.perfil_id, s.expira_en into v_perfil_id, v_expira;

    if v_perfil_id is null then
        return jsonb_build_object('ok', false, 'error', 'SESION_INVALIDA');
    end if;

    if not public.app_perfil_activo(v_perfil_id) then
        return jsonb_build_object('ok', false, 'error', 'SESION_INVALIDA');
    end if;

    select p.* into v_perfil from public.perfiles p where p.id = v_perfil_id;
    select c.requiere_cambio into v_cambio from public.app_credenciales c where c.perfil_id = v_perfil_id;

    return jsonb_build_object(
        'ok', true,
        'expira_en', v_expira,
        'requiere_cambio', coalesce(v_cambio, false),
        'perfil', public.app_perfil_publico(v_perfil)
    );
end;
$$;

-- ----------------------------------------------------------------------------
-- app_cerrar_sesion(p_token) → revoca el token (idempotente).
-- ----------------------------------------------------------------------------
create or replace function public.app_cerrar_sesion(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
    update public.app_sesiones
       set revocada_en = now()
     where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
       and revocada_en is null;

    return jsonb_build_object('ok', true);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_cambiar_pin(p_token, p_pin_actual, p_pin_nuevo)
-- Valida PIN actual con el mismo rate limit, guarda el nuevo y revoca las
-- demás sesiones del perfil (la sesión actual se conserva).
-- ----------------------------------------------------------------------------
create or replace function public.app_cambiar_pin(p_token text, p_pin_actual text, p_pin_nuevo text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_perfil_id uuid;
    v_hash      text := encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
    v_cred      public.app_credenciales%rowtype;
    v_bloqueo   timestamptz;
begin
    v_perfil_id := public.app_sesion_perfil(p_token);

    if v_perfil_id is null or not public.app_perfil_activo(v_perfil_id) then
        return jsonb_build_object('ok', false, 'error', 'SESION_INVALIDA');
    end if;

    select c.* into v_cred
    from public.app_credenciales c
    where c.perfil_id = v_perfil_id
    for update;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'PIN_NO_CONFIGURADO');
    end if;

    if v_cred.bloqueado_hasta is not null and v_cred.bloqueado_hasta > now() then
        return jsonb_build_object(
            'ok', false, 'error', 'CUENTA_BLOQUEADA',
            'bloqueado_hasta', v_cred.bloqueado_hasta, 'intentos_restantes', 0
        );
    end if;

    if v_cred.bloqueado_hasta is not null and v_cred.bloqueado_hasta <= now() then
        update public.app_credenciales
           set intentos_fallidos = 0, bloqueado_hasta = null, actualizado_en = now()
         where perfil_id = v_perfil_id;
        v_cred.intentos_fallidos := 0;
        v_cred.bloqueado_hasta := null;
    end if;

    if v_cred.pin_hash <> crypt(coalesce(p_pin_actual, ''), v_cred.pin_hash) then
        v_cred.intentos_fallidos := v_cred.intentos_fallidos + 1;

        if v_cred.intentos_fallidos >= 5 then
            v_bloqueo := now() + interval '15 minutes';
            update public.app_credenciales
               set intentos_fallidos = 0, bloqueado_hasta = v_bloqueo, actualizado_en = now()
             where perfil_id = v_perfil_id;
            return jsonb_build_object(
                'ok', false, 'error', 'CUENTA_BLOQUEADA',
                'bloqueado_hasta', v_bloqueo, 'intentos_restantes', 0
            );
        end if;

        update public.app_credenciales
           set intentos_fallidos = v_cred.intentos_fallidos, actualizado_en = now()
         where perfil_id = v_perfil_id;

        return jsonb_build_object(
            'ok', false, 'error', 'CREDENCIALES_INVALIDAS',
            'intentos_restantes', 5 - v_cred.intentos_fallidos
        );
    end if;

    if not public.app_pin_valido(p_pin_nuevo) then
        return jsonb_build_object(
            'ok', false, 'error', 'PIN_INVALIDO',
            'mensaje', 'El PIN debe tener entre 4 y 8 dígitos y no puede ser repetido ni secuencial.'
        );
    end if;

    if p_pin_nuevo = coalesce(p_pin_actual, '') then
        return jsonb_build_object(
            'ok', false, 'error', 'PIN_INVALIDO',
            'mensaje', 'El PIN nuevo debe ser distinto del actual.'
        );
    end if;

    update public.app_credenciales
       set pin_hash = crypt(p_pin_nuevo, gen_salt('bf', 10)),
           requiere_cambio = false,
           intentos_fallidos = 0,
           bloqueado_hasta = null,
           actualizado_en = now()
     where perfil_id = v_perfil_id;

    update public.app_sesiones
       set revocada_en = now()
     where perfil_id = v_perfil_id
       and revocada_en is null
       and token_hash <> v_hash;

    return jsonb_build_object('ok', true);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_registro_lider(p_nombre, p_telefono, p_categoria)
-- Solicitud pública de registro. Crea perfil pendiente (aprobado = false).
-- Rate limit global simple: máximo 30 solicitudes cada 10 minutos.
-- ----------------------------------------------------------------------------
create or replace function public.app_registro_lider(p_nombre text, p_telefono text, p_categoria text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_nombre text := btrim(coalesce(p_nombre, ''));
    v_tel    text := regexp_replace(coalesce(p_telefono, ''), '[\s\-\(\)\.]', '', 'g');
    v_id     uuid;
begin
    if char_length(v_nombre) < 3 or char_length(v_nombre) > 120 then
        return jsonb_build_object('ok', false, 'error', 'VALIDACION',
            'campos', jsonb_build_object('nombre_completo', 'Debe tener entre 3 y 120 caracteres.'));
    end if;

    if v_tel !~ '^\+?[0-9]{7,15}$' then
        return jsonb_build_object('ok', false, 'error', 'VALIDACION',
            'campos', jsonb_build_object('telefono', 'Debe ser un teléfono de 7 a 15 dígitos.'));
    end if;

    if p_categoria is null or p_categoria not in ('Adultos', 'Jóvenes', 'Niños') then
        return jsonb_build_object('ok', false, 'error', 'VALIDACION',
            'campos', jsonb_build_object('categoria_predeterminada', 'Categoría no válida.'));
    end if;

    if (select count(*) from public.perfiles where created_at > now() - interval '10 minutes') >= 30 then
        return jsonb_build_object('ok', false, 'error', 'DEMASIADAS_SOLICITUDES');
    end if;

    if exists (select 1 from public.perfiles where telefono = v_tel) then
        return jsonb_build_object('ok', false, 'error', 'TELEFONO_REGISTRADO');
    end if;

    begin
        insert into public.perfiles (nombre_completo, telefono, rol, nombre_celula, categoria_predeterminada, aprobado)
        values (v_nombre, v_tel, 'lider_celula', null, p_categoria, false)
        returning id into v_id;
    exception when unique_violation then
        return jsonb_build_object('ok', false, 'error', 'TELEFONO_REGISTRADO');
    end;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_reporte_crear(...) → crea un reporte del líder autenticado por token.
-- Reglas: sesión válida y perfil activo; fecha no futura (America/Caracas),
-- no anterior a 2020-01-01; categoría/tipo válidos; asistentes 0..10000 por
-- segmento y total >= 1; ubicación obligatoria (1..200); observaciones <= 1000;
-- duplicado (mismo líder + misma fecha) rechazado con advisory lock.
-- [002→003] Versión 002: no existen visitantes/miembros_nuevos/ofrenda/red/sector;
-- si cualquiera de los tres primeros llega no nulo → CAMPO_NO_DISPONIBLE.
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
    -- [002] Sin migración 003 los campos ampliados no existen.
    if p_visitantes is not null or p_miembros_nuevos is not null or p_ofrenda is not null then
        return jsonb_build_object('ok', false, 'error', 'CAMPO_NO_DISPONIBLE');
    end if;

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
        hombres, mujeres, jovenes, jovencitas, ninos, observaciones
    ) values (
        v_perfil.id, p_fecha_reunion, p_categoria, p_tipo, v_ubicacion,
        coalesce(p_hombres, 0), coalesce(p_mujeres, 0), coalesce(p_jovenes, 0),
        coalesce(p_jovencitas, 0), coalesce(p_ninos, 0), v_obs
    )
    returning id into v_id;

    return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_reportes_mis(p_token, p_limite, p_busqueda) → historial del líder.
-- p_limite se acota a 1..100 (por defecto 20). Búsqueda literal (sin comodines).
-- [002→003] Versión 002: el JSON no incluye visitantes/miembros_nuevos/ofrenda/red/sector.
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

-- ----------------------------------------------------------------------------
-- app_admin_aprobar_lider(p_perfil_id, p_pin)
-- Administración: asigna/reasigna PIN y activa (o reactiva) al líder.
-- No aplica a perfiles con rol 'admin' (esos usan Supabase Auth).
-- ----------------------------------------------------------------------------
create or replace function public.app_admin_aprobar_lider(p_perfil_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_rol       text;
begin
    if not public.app_es_admin() then
        return jsonb_build_object('ok', false, 'error', 'NO_AUTORIZADO');
    end if;

    if not public.app_pin_valido(p_pin) then
        return jsonb_build_object('ok', false, 'error', 'PIN_INVALIDO',
            'mensaje', 'El PIN debe tener entre 4 y 8 dígitos y no puede ser repetido ni secuencial.');
    end if;

    select p.rol into v_rol
    from public.perfiles p
    where p.id = p_perfil_id;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'NO_ENCONTRADO');
    end if;

    if v_rol = 'admin' then
        return jsonb_build_object('ok', false, 'error', 'NO_PERMITIDO',
            'mensaje', 'Las cuentas de administración se gestionan con Supabase Auth, no con PIN.');
    end if;

    if exists (select 1 from public.perfiles p where p.id = p_perfil_id and p.auth_user_id = (select auth.uid())) then
        return jsonb_build_object('ok', false, 'error', 'NO_PERMITIDO');
    end if;

    insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio, intentos_fallidos, bloqueado_hasta)
    values (p_perfil_id, crypt(p_pin, gen_salt('bf', 10)), true, 0, null)
    on conflict (perfil_id) do update
       set pin_hash = excluded.pin_hash,
           requiere_cambio = true,
           intentos_fallidos = 0,
           bloqueado_hasta = null,
           actualizado_en = now();

    update public.perfiles
       set aprobado = true
     where id = p_perfil_id;

    return jsonb_build_object('ok', true);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_admin_suspender_lider(p_perfil_id)
-- Suspende (aprobado = false). El trigger de perfiles fija suspendido_en y
-- revoca las sesiones activas del perfil.
-- ----------------------------------------------------------------------------
create or replace function public.app_admin_suspender_lider(p_perfil_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_rol text;
begin
    if not public.app_es_admin() then
        return jsonb_build_object('ok', false, 'error', 'NO_AUTORIZADO');
    end if;

    select p.rol into v_rol from public.perfiles p where p.id = p_perfil_id;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'NO_ENCONTRADO');
    end if;

    if v_rol = 'admin' then
        return jsonb_build_object('ok', false, 'error', 'NO_PERMITIDO');
    end if;

    if exists (select 1 from public.perfiles p where p.id = p_perfil_id and p.auth_user_id = (select auth.uid())) then
        return jsonb_build_object('ok', false, 'error', 'NO_PERMITIDO');
    end if;

    update public.perfiles
       set aprobado = false
     where id = p_perfil_id;

    return jsonb_build_object('ok', true);
end;
$$;

-- ----------------------------------------------------------------------------
-- app_admin_restablecer_pin(p_perfil_id, p_pin_nuevo)
-- Administración: restablece el PIN de un líder y revoca sus sesiones.
-- ----------------------------------------------------------------------------
create or replace function public.app_admin_restablecer_pin(p_perfil_id uuid, p_pin_nuevo text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
    v_rol text;
begin
    if not public.app_es_admin() then
        return jsonb_build_object('ok', false, 'error', 'NO_AUTORIZADO');
    end if;

    if not public.app_pin_valido(p_pin_nuevo) then
        return jsonb_build_object('ok', false, 'error', 'PIN_INVALIDO',
            'mensaje', 'El PIN debe tener entre 4 y 8 dígitos y no puede ser repetido ni secuencial.');
    end if;

    select p.rol into v_rol from public.perfiles p where p.id = p_perfil_id;

    if not found then
        return jsonb_build_object('ok', false, 'error', 'NO_ENCONTRADO');
    end if;

    if v_rol = 'admin' then
        return jsonb_build_object('ok', false, 'error', 'NO_PERMITIDO',
            'mensaje', 'Las cuentas de administración se gestionan con Supabase Auth, no con PIN.');
    end if;

    insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio, intentos_fallidos, bloqueado_hasta)
    values (p_perfil_id, crypt(p_pin_nuevo, gen_salt('bf', 10)), true, 0, null)
    on conflict (perfil_id) do update
       set pin_hash = excluded.pin_hash,
           requiere_cambio = true,
           intentos_fallidos = 0,
           bloqueado_hasta = null,
           actualizado_en = now();

    update public.app_sesiones
       set revocada_en = now()
     where perfil_id = p_perfil_id
       and revocada_en is null;

    return jsonb_build_object('ok', true);
end;
$$;

-- ============================================================================
-- TRIGGERS DE INTEGRIDAD DE PERFILES
-- ============================================================================

-- Antes de actualizar: mantiene suspendido_en y protege al último administrador.
create or replace function public.app_perfiles_antes_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if new.aprobado is distinct from old.aprobado then
        if new.aprobado then
            new.suspendido_en := null;
        elsif old.aprobado then
            new.suspendido_en := now();
        end if;
    end if;

    if old.rol in ('admin', 'lider_red')
       and old.aprobado is true
       and old.suspendido_en is null
       and (new.rol not in ('admin', 'lider_red') or new.aprobado is not true)
       and not exists (
           select 1 from public.perfiles p
           where p.id <> old.id
             and p.rol in ('admin', 'lider_red')
             and p.aprobado is true
             and p.suspendido_en is null
       ) then
        raise exception using
            errcode = 'EB001',
            message = 'ULTIMO_ADMIN',
            detail = 'No se puede desactivar o degradar al último administrador activo.';
    end if;

    return new;
end;
$$;

-- Después de actualizar: revoca sesiones al suspender un perfil.
create or replace function public.app_perfiles_despues_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
    if old.aprobado is true and new.aprobado is not true then
        update public.app_sesiones
           set revocada_en = now()
         where perfil_id = new.id
           and revocada_en is null;
    end if;
    return null;
end;
$$;

drop trigger if exists perfiles_antes_update on public.perfiles;
create trigger perfiles_antes_update
    before update on public.perfiles
    for each row execute function public.app_perfiles_antes_update();

drop trigger if exists perfiles_despues_update on public.perfiles;
create trigger perfiles_despues_update
    after update on public.perfiles
    for each row execute function public.app_perfiles_despues_update();

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================

alter table public.perfiles          enable row level security;
alter table public.reportes_celulas  enable row level security;
alter table public.app_credenciales  enable row level security;
alter table public.app_sesiones      enable row level security;
alter table public.app_config        enable row level security;
alter table public.app_migraciones   enable row level security;

-- Perfiles: administración activa ve y edita todos; cada admin autenticado ve su
-- propia fila (para resolver su perfil al iniciar sesión).
drop policy if exists perfiles_select_admin on public.perfiles;
create policy perfiles_select_admin
    on public.perfiles for select
    to authenticated
    using (public.app_es_admin());

drop policy if exists perfiles_select_self on public.perfiles;
create policy perfiles_select_self
    on public.perfiles for select
    to authenticated
    using (auth_user_id = (select auth.uid()));

drop policy if exists perfiles_update_admin on public.perfiles;
create policy perfiles_update_admin
    on public.perfiles for update
    to authenticated
    using (public.app_es_admin())
    with check (public.app_es_admin());

-- Reportes: solo lectura para administración autenticada. Los líderes escriben
-- y leen exclusivamente a través de las RPC SECURITY DEFINER.
drop policy if exists reportes_select_admin on public.reportes_celulas;
create policy reportes_select_admin
    on public.reportes_celulas for select
    to authenticated
    using (public.app_es_admin());

-- app_credenciales, app_sesiones, app_config y app_migraciones: RLS activo sin
-- políticas y sin privilegios de tabla para anon/authenticated. Solo las RPC.

-- ============================================================================
-- GRANTS
-- ============================================================================

grant usage on schema public to anon, authenticated;

-- Tablas: se parte de cero privilegios para anon/authenticated y se concede lo mínimo.
revoke all on table public.perfiles from anon, authenticated;
grant select on table public.perfiles to authenticated;
-- [002] Columnas editables por administración (solo metadatos). En 002 no
-- existen red, sector ni anfitrion (los agrega y concede 003). id, auth_user_id,
-- created_at, aprobado y suspendido_en no son editables directamente: el estado
-- se cambia únicamente con app_admin_aprobar_lider / app_admin_suspender_lider.
grant update (nombre_completo, telefono, nombre_celula, categoria_predeterminada, rol)
    on table public.perfiles to authenticated;

revoke all on table public.reportes_celulas from anon, authenticated;
grant select on table public.reportes_celulas to authenticated;

revoke all on table public.app_credenciales from anon, authenticated;
revoke all on table public.app_sesiones from anon, authenticated;
revoke all on table public.app_config from anon, authenticated;
revoke all on table public.app_migraciones from anon, authenticated;

-- Funciones internas: sin EXECUTE para clientes.
revoke all on function public.app_pin_valido(text) from public, anon, authenticated;
revoke all on function public.app_config_texto(text, text) from public, anon, authenticated;
revoke all on function public.app_sesion_perfil(text) from public, anon, authenticated;
revoke all on function public.app_perfil_activo(uuid) from public, anon, authenticated;
revoke all on function public.app_perfil_publico(public.perfiles) from public, anon, authenticated;

-- Funciones invocables por clientes anónimos (el token de sesión es la credencial).
revoke all on function public.app_capacidades() from public;
grant execute on function public.app_capacidades() to anon, authenticated;

revoke all on function public.app_login_lider(text, text) from public;
grant execute on function public.app_login_lider(text, text) to anon, authenticated;

revoke all on function public.app_sesion_lider(text) from public;
grant execute on function public.app_sesion_lider(text) to anon, authenticated;

revoke all on function public.app_cerrar_sesion(text) from public;
grant execute on function public.app_cerrar_sesion(text) to anon, authenticated;

revoke all on function public.app_cambiar_pin(text, text, text) from public;
grant execute on function public.app_cambiar_pin(text, text, text) to anon, authenticated;

revoke all on function public.app_registro_lider(text, text, text) from public;
grant execute on function public.app_registro_lider(text, text, text) to anon, authenticated;

revoke all on function public.app_reporte_crear(text, date, text, text, text, integer, integer, integer, integer, integer, text, integer, integer, numeric) from public;
grant execute on function public.app_reporte_crear(text, date, text, text, text, integer, integer, integer, integer, integer, text, integer, integer, numeric) to anon, authenticated;

revoke all on function public.app_reportes_mis(text, integer, text) from public;
grant execute on function public.app_reportes_mis(text, integer, text) to anon, authenticated;

-- Funciones de administración: requieren sesión de Supabase Auth.
revoke all on function public.app_es_admin() from public;
grant execute on function public.app_es_admin() to authenticated;

revoke all on function public.app_admin_aprobar_lider(uuid, text) from public;
grant execute on function public.app_admin_aprobar_lider(uuid, text) to authenticated;

revoke all on function public.app_admin_suspender_lider(uuid) from public;
grant execute on function public.app_admin_suspender_lider(uuid) to authenticated;

revoke all on function public.app_admin_restablecer_pin(uuid, text) from public;
grant execute on function public.app_admin_restablecer_pin(uuid, text) to authenticated;

-- Nota: los triggers (app_perfiles_antes_update / app_perfiles_despues_update)
-- son funciones de trigger; PostgreSQL no exige EXECUTE al cliente para
-- dispararlos. Se revoca igualmente el acceso directo.
revoke all on function public.app_perfiles_antes_update() from public, anon, authenticated;
revoke all on function public.app_perfiles_despues_update() from public, anon, authenticated;
