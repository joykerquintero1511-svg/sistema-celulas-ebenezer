-- ============================================================================
-- MYSQL_SCHEMA.sql · Red Ebenezer · Handoff de planificación de la migración
-- a hosting cPanel (PHP 8 + MySQL/MariaDB)
-- ----------------------------------------------------------------------------
-- Este archivo define el esquema OBJETIVO completo. El instalador web
-- (instalar.php) aplica los archivos equivalentes del paquete:
--     sql/001_esquema.sql  -> tablas, constraints, índices y FKs (este archivo)
--     sql/002_datos_iniciales.sql -> filas base de `config`
-- Por eso TODO el DDL es idempotente (CREATE TABLE IF NOT EXISTS) y no contiene
-- DROP, ALTER ni triggers. La lógica de negocio vive en PHP (api/lib/*.php).
--
-- Compatibilidad: MySQL 5.7+ / MariaDB 10.4+, InnoDB, utf8mb4.
--   - No se usa JSON, CHECK con subconsultas ni funciones de ventana.
--   - Los CHECK se declaran para MariaDB (MySQL 5.7 los acepta y los ignora);
--     la API valida siempre en PHP antes de escribir.
--   - Fechas/horas: DATETIME en UTC (la conexión PDO fija SET time_zone='+00:00').
--     La API las serializa como ISO-8601 UTC y calcula "hoy" en America/Caracas.
--   - Dinero: DECIMAL(12,2). La API convierte a centavos enteros (sin float).
--   - perfiles.id es CHAR(36) con el UUID de Supabase (se preserva al importar).
--   - reportes_celulas.id es BIGINT AUTO_INCREMENT (no se preserva al importar).
--
-- Ejecución: el instalador divide el archivo por sentencias terminadas en ';'
-- al final de línea. No usar DELIMITER, procedimientos ni triggers aquí.
-- ============================================================================

SET NAMES utf8mb4;

-- ----------------------------------------------------------------------------
-- 1. perfiles — líderes y administración
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS perfiles (
    id                       CHAR(36)      NOT NULL,
    nombre_completo          VARCHAR(120)  NOT NULL,
    rol                      ENUM('admin','lider_red','lider_celula') NOT NULL DEFAULT 'lider_celula',
    email                    VARCHAR(190)  NULL,
    telefono                 VARCHAR(20)   NULL,
    nombre_celula            VARCHAR(120)  NULL,
    categoria_predeterminada ENUM('Adultos','Jóvenes','Niños') NULL,
    red                      VARCHAR(100)  NULL,
    sector                   VARCHAR(100)  NULL,
    anfitrion                VARCHAR(150)  NULL,
    aprobado                 TINYINT(1)    NOT NULL DEFAULT 0,
    suspendido_en            DATETIME      NULL,
    sesion_version           INT UNSIGNED  NOT NULL DEFAULT 1,
    created_at               DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at               DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_perfiles_email (email),
    UNIQUE KEY uq_perfiles_telefono (telefono),
    KEY idx_perfiles_rol_estado (rol, aprobado, suspendido_en),
    KEY idx_perfiles_nombre (nombre_completo),
    -- Invariante de estado: un perfil aprobado no puede estar suspendido.
    -- (No se limita la longitud mínima del nombre para no rechazar datos heredados.)
    CONSTRAINT chk_perfiles_estado CHECK (aprobado IN (0, 1) AND NOT (aprobado = 1 AND suspendido_en IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. credenciales — hash de PIN (líder) y de contraseña (administración)
--    PK compuesta (perfil_id, tipo): un mismo perfil (p. ej. lider_red) puede
--    tener contraseña para el panel y PIN para reportar. Ver D-01 del Blueprint.
--    hash = password_hash() (bcrypt por defecto; la columna admite argon2).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS credenciales (
    perfil_id        CHAR(36)      NOT NULL,
    tipo             ENUM('pin','password') NOT NULL,
    hash             VARCHAR(255)  NOT NULL,
    requiere_cambio  TINYINT(1)    NOT NULL DEFAULT 0,
    intentos_fallidos SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    bloqueado_hasta  DATETIME      NULL,
    actualizado_en   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (perfil_id, tipo),
    KEY idx_credenciales_tipo (tipo),
    CONSTRAINT fk_credenciales_perfil FOREIGN KEY (perfil_id) REFERENCES perfiles (id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. reportes_celulas — reportes de célula (append-only desde la API)
--    - ubicacion es NULL en BD para poder importar reportes heredados, pero la
--      API la exige (1..200) al crear.
--    - visitantes/miembros_nuevos/ofrenda NULL = "no informado".
--    - red/sector = instantánea de perfiles.red/sector al crear el reporte.
--    - El índice único (lider_id, fecha_reunion) garantiza "un reporte por líder
--      y fecha" también ante peticiones concurrentes (error 1062 -> REPORTE_DUPLICADO).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reportes_celulas (
    id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    lider_id         CHAR(36)        NOT NULL,
    fecha_reunion    DATE            NOT NULL,
    categoria_celula ENUM('Adultos','Jóvenes','Niños') NOT NULL,
    tipo_celula      ENUM('Oración','Crecimiento','Discipulado') NOT NULL,
    ubicacion        VARCHAR(200)    NULL,
    hombres          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    mujeres          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    jovenes          SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    jovencitas       SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    ninos            SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    observaciones    VARCHAR(1000)   NULL,
    visitantes       INT UNSIGNED    NULL,
    miembros_nuevos  INT UNSIGNED    NULL,
    ofrenda          DECIMAL(12,2)   NULL,
    red              VARCHAR(100)    NULL,
    sector           VARCHAR(100)    NULL,
    created_at       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_reportes_lider_fecha (lider_id, fecha_reunion),
    KEY idx_reportes_fecha (fecha_reunion),
    KEY idx_reportes_red_sector_fecha (red, sector, fecha_reunion),
    CONSTRAINT fk_reportes_lider FOREIGN KEY (lider_id) REFERENCES perfiles (id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_reportes_conteos CHECK (
        hombres <= 10000 AND mujeres <= 10000 AND jovenes <= 10000
        AND jovencitas <= 10000 AND ninos <= 10000
    ),
    CONSTRAINT chk_reportes_ampliados CHECK (
        (visitantes IS NULL OR visitantes <= 100000)
        AND (miembros_nuevos IS NULL OR miembros_nuevos <= 100000)
        AND (ofrenda IS NULL OR ofrenda <= 999999999.99)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 4. config — pares clave/valor de configuración de la aplicación
--    Valores como texto plano (no JSON) para PHP:
--      schema_version = '3'
--      app_version    = '3.0.0'
--      backend        = 'php'
--      instalado      = '0' | '1'
--      instalado_en   = ISO-8601 UTC (lo fija el instalador)
--      moneda         = 'Bs' (1..5 caracteres; lo lee capacidades)
--      inicio_semana  = 'lunes' | 'domingo'
--      zona_horaria   = 'America/Caracas'
--    Las filas base las inserta 002_datos_iniciales.sql con INSERT IGNORE.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config (
    clave          VARCHAR(64)  NOT NULL,
    valor          VARCHAR(255) NOT NULL,
    actualizado_en DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (clave)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. migraciones — control de los archivos SQL aplicados por el instalador
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS migraciones (
    nombre      VARCHAR(100) NOT NULL,
    checksum    CHAR(64)     NOT NULL,
    aplicada_en DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. intentos_registro — rate limit del registro público (30 / 10 min por IP)
--    Se guarda SHA-256(ip + '|' + ip_salt); nunca la IP en claro.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS intentos_registro (
    id        BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    ip_hash   CHAR(64)        NOT NULL,
    creado_en DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_intentos_registro_ip_fecha (ip_hash, creado_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. auditoria — acciones administrativas y de instalación relevantes
--    detalle = JSON textual SIN contraseñas, PIN, hashes, tokens ni datos
--    personales completos (solo ids y nombres de campo).
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auditoria (
    id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_id   CHAR(36)        NULL,
    actor_rol  VARCHAR(20)     NULL,
    accion     VARCHAR(64)     NOT NULL,
    entidad    VARCHAR(32)     NULL,
    entidad_id VARCHAR(64)     NULL,
    detalle    VARCHAR(1000)   NULL,
    ip_hash    CHAR(64)        NULL,
    creado_en  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_auditoria_actor (actor_id, creado_en),
    KEY idx_auditoria_accion (accion, creado_en),
    CONSTRAINT fk_auditoria_actor FOREIGN KEY (actor_id) REFERENCES perfiles (id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- DATOS INICIALES (contenido exacto de sql/002_datos_iniciales.sql)
-- INSERT IGNORE: re-ejecutar no pisa valores ya configurados por el admin.
-- ============================================================================
INSERT IGNORE INTO config (clave, valor) VALUES
    ('schema_version', '3'),
    ('app_version',    '3.0.0'),
    ('backend',        'php'),
    ('instalado',      '0'),
    ('moneda',         'Bs'),
    ('inicio_semana',  'lunes'),
    ('zona_horaria',   'America/Caracas');
