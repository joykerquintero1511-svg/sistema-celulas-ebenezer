<?php
/**
 * api/lib/config.php — Carga de config/config.php y accesos con notación de puntos.
 * ----------------------------------------------------------------------------
 * config/config.php lo genera instalar.php (nunca se versiona) y devuelve un
 * array con las secciones app, db, sesion y seguridad.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/**
 * Devuelve la configuración completa (cacheada por petición) o null.
 * Un archivo ausente, ilegible o que no devuelva un array se considera inválido.
 */
function config_bruta(): ?array
{
    static $cargada = false;
    static $config = null;
    if ($cargada) {
        return $config;
    }
    $cargada = true;
    $ruta = dirname(__DIR__, 2) . '/config/config.php';
    if (!is_file($ruta) || !is_readable($ruta)) {
        $config = null;
        return null;
    }
    $datos = include $ruta;
    $config = is_array($datos) ? $datos : null;
    return $config;
}

/** ¿Existe config/config.php y devuelve un array válido? */
function config_cargada(): bool
{
    return config_bruta() !== null;
}

/**
 * Lee un valor de configuración con notación 'db.host', 'sesion.nombre', etc.
 * Si no hay configuración válida → 503 CONFIG_INCOMPLETA.
 */
function cfg(string $ruta, $defecto = null)
{
    $config = config_bruta();
    if ($config === null) {
        api_error('CONFIG_INCOMPLETA', [], 503);
    }
    $actual = $config;
    foreach (explode('.', $ruta) as $parte) {
        if (!is_array($actual) || !array_key_exists($parte, $actual)) {
            return $defecto;
        }
        $actual = $actual[$parte];
    }
    return $actual;
}

/** Sección db validada (host, puerto, nombre, usuario, password, charset). */
function cfg_db(): array
{
    $db = cfg('db', null);
    if (!is_array($db)
        || empty($db['host']) || !is_string($db['host'])
        || empty($db['nombre']) || !is_string($db['nombre'])
        || !isset($db['usuario']) || !is_string($db['usuario'])
        || !array_key_exists('password', $db) || !is_string($db['password'])
    ) {
        api_error('CONFIG_INCOMPLETA', [], 503);
    }
    return [
        'host' => $db['host'],
        'puerto' => isset($db['puerto']) ? (int) $db['puerto'] : 3306,
        'nombre' => $db['nombre'],
        'usuario' => $db['usuario'],
        'password' => $db['password'],
        'charset' => (isset($db['charset']) && is_string($db['charset']) && $db['charset'] !== '') ? $db['charset'] : 'utf8mb4',
    ];
}

/** Sección sesion con valores por defecto seguros. */
function cfg_sesion(): array
{
    $sesion = cfg('sesion', []);
    if (!is_array($sesion)) {
        $sesion = [];
    }
    return [
        'nombre' => (isset($sesion['nombre']) && is_string($sesion['nombre']) && $sesion['nombre'] !== '') ? $sesion['nombre'] : 'EBENEZERSESSID',
        'inactividad_seg' => (isset($sesion['inactividad_seg']) && (int) $sesion['inactividad_seg'] > 0) ? (int) $sesion['inactividad_seg'] : 43200,
    ];
}

/** Sección seguridad (sal para hash de IP). */
function cfg_seguridad(): array
{
    $seguridad = cfg('seguridad', []);
    if (!is_array($seguridad)) {
        $seguridad = [];
    }
    return [
        'ip_salt' => (isset($seguridad['ip_salt']) && is_string($seguridad['ip_salt'])) ? $seguridad['ip_salt'] : '',
    ];
}
