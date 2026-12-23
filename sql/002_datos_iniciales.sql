-- ============================================================================
-- 002_datos_iniciales.sql · Red Ebenezer · Migración a hosting (PHP 8 + MySQL)
-- ----------------------------------------------------------------------------
-- Filas base de `config`. Se ejecuta después de 001_esquema.sql.
-- INSERT IGNORE: re-ejecutar no pisa valores ya configurados por el admin.
-- El instalador (instalar.php) parte este archivo por sentencias terminadas
-- en ';' a fin de línea.
-- ============================================================================

INSERT IGNORE INTO config (clave, valor) VALUES
    ('schema_version', '3'),
    ('app_version',    '3.0.0'),
    ('backend',        'php'),
    ('instalado',      '0'),
    ('moneda',         'Bs'),
    ('inicio_semana',  'lunes'),
    ('zona_horaria',   'America/Caracas');
