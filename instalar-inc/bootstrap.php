<?php
/**
 * instalar-inc/bootstrap.php — Arranque común del instalador web.
 * ----------------------------------------------------------------------------
 * Debe incluirse solo desde instalar.php (que define EBENEZER_INSTALADOR antes).
 * Aporta: constantes, excepción propia, bloqueo por lock/config, sesión y CSRF
 * del instalador, conexión PDO desde la sesión y utilidades de validación.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
date_default_timezone_set('UTC');

const EB_VERSION = '3.0.0';
const EB_SCHEMA_VERSION = 3;
const EB_LOCK_VERSION = 1;

/** Error controlado del instalador: su mensaje es seguro para mostrar al usuario. */
class InstaladorError extends RuntimeException
{
}

/** Raíz del paquete desplegado (carpeta que contiene instalar.php). */
function inst_raiz(): string
{
    return dirname(__DIR__);
}

function inst_config_dir(): string
{
    return inst_raiz() . '/config';
}

function inst_sql_dir(): string
{
    return inst_raiz() . '/sql';
}

function inst_config_path(): string
{
    return inst_config_dir() . '/config.php';
}

function inst_lock_path(): string
{
    return inst_config_dir() . '/instalar.lock';
}

/**
 * Motivo de bloqueo del instalador: 'lock' si existe config/instalar.lock,
 * 'config' si existe config/config.php sin lock, o null si puede ejecutarse.
 */
function instalador_bloqueado(): ?string
{
    if (is_file(inst_lock_path())) {
        return 'lock';
    }
    if (is_file(inst_config_path())) {
        return 'config';
    }
    return null;
}

/** ¿La petición llegó por HTTPS? */
function inst_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    return isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443;
}

/** Escapa texto para HTML (contenido y atributos). */
function e($texto): string
{
    return htmlspecialchars((string) $texto, ENT_QUOTES, 'UTF-8');
}

/** Inicia la sesión del instalador con cookie segura (nombre propio). */
function inst_sesion_iniciar(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    session_name('EBENEZERINSTALL');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => inst_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
    if (!headers_sent()) {
        header('Cache-Control: no-store, no-cache, must-revalidate');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: DENY');
        header('Referrer-Policy: no-referrer');
    }
}

/** Token CSRF del instalador (se crea si falta). */
function inst_csrf_token(): string
{
    if (empty($_SESSION['inst_csrf']) || !is_string($_SESSION['inst_csrf'])) {
        $_SESSION['inst_csrf'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['inst_csrf'];
}

/** Exige token CSRF y, si hay Origin, mismo origen. Fallo → InstaladorError. */
function inst_csrf_exigir(): void
{
    $enviado = $_POST['csrf_token'] ?? '';
    $esperado = (isset($_SESSION['inst_csrf']) && is_string($_SESSION['inst_csrf'])) ? $_SESSION['inst_csrf'] : '';
    if (!is_string($enviado) || $enviado === '' || $esperado === '' || !hash_equals($esperado, $enviado)) {
        throw new InstaladorError('La sesión del instalador expiró o el formulario no es válido. Recarga la página e inténtalo de nuevo.');
    }
    if (!empty($_SERVER['HTTP_ORIGIN'])) {
        $esquema = inst_https() ? 'https' : 'http';
        $host = isset($_SERVER['HTTP_HOST']) ? (string) $_SERVER['HTTP_HOST'] : '';
        $esperadoOrigen = strtolower($esquema . '://' . $host);
        if (strtolower(trim((string) $_SERVER['HTTP_ORIGIN'])) !== $esperadoOrigen) {
            throw new InstaladorError('Origen de la petición no permitido. Recarga el instalador desde esta misma dirección.');
        }
    }
}

/** Redirige (303) a un paso del asistente y termina. */
function redirigir_paso(int $paso): never
{
    if (!headers_sent()) {
        header('Location: instalar.php?paso=' . $paso, true, 303);
    }
    exit;
}

/** Paso máximo completado (0 = ninguno). */
function inst_paso_actual(): int
{
    return isset($_SESSION['inst_paso']) ? (int) $_SESSION['inst_paso'] : 0;
}

/** Marca un paso como completado (nunca retrocede). */
function inst_marcar_paso(int $paso): void
{
    $_SESSION['inst_paso'] = max(inst_paso_actual(), $paso);
}

/**
 * Conexión PDO a la base configurada en el paso 2 (guardada solo en la sesión
 * del servidor: $_SESSION['inst_db']). Lanza InstaladorError si no existe.
 */
function inst_db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $db = $_SESSION['inst_db'] ?? null;
    if (!is_array($db) || empty($db['host']) || empty($db['nombre']) || empty($db['usuario']) || !isset($db['password'])) {
        throw new InstaladorError('Primero debes configurar y probar la conexión a la base de datos (paso 2).');
    }
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $db['host'], (int) $db['puerto'], $db['nombre']);
    try {
        $pdo = new PDO($dsn, $db['usuario'], $db['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => false,
            PDO::ATTR_TIMEOUT => 5,
        ]);
        $pdo->exec("SET time_zone = '+00:00'");
    } catch (PDOException $e) {
        throw new InstaladorError('No se pudo conectar con la base de datos configurada. Revisa los datos del paso 2.');
    }
    return $pdo;
}

/** UUID v4 en minúsculas (altas del instalador). */
function inst_uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4) . '-'
        . substr($hex, 16, 4) . '-' . substr($hex, 20, 12);
}

function inst_uuid_valido(string $id): bool
{
    return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $id);
}

function inst_email_valido(string $email): bool
{
    return mb_strlen($email, 'UTF-8') <= 190
        && (bool) preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u', $email);
}

/** Normaliza teléfono (quita espacios, guiones, paréntesis y puntos). */
function inst_normalizar_telefono(string $tel): string
{
    return preg_replace('/[\s\-().]+/u', '', $tel) ?? '';
}

function inst_telefono_valido(string $tel): bool
{
    return (bool) preg_match('/^\+?[0-9]{7,15}$/', inst_normalizar_telefono($tel));
}

function inst_fecha_iso_valida(string $fecha): bool
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $fecha, $m)) {
        return false;
    }
    return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
}

/**
 * Convierte una marca ISO-8601 (o 'YYYY-MM-DD HH:MM:SS') a DATETIME UTC.
 * Devuelve null si el valor no es una fecha/hora válida.
 */
function inst_fecha_utc($valor): ?string
{
    if (!is_string($valor) || trim($valor) === '') {
        return null;
    }
    $texto = trim($valor);
    try {
        $fecha = new DateTimeImmutable($texto);
    } catch (Throwable $e) {
        return null;
    }
    return $fecha->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

/** Marca de tiempo ISO-8601 UTC, p. ej. 2026-12-23T18:00:00+00:00. */
function inst_iso_utc(string $datetime): string
{
    return str_replace(' ', 'T', $datetime) . '+00:00';
}

/** Escribe un archivo de forma atómica (temporal + rename) con permisos 0640. */
function inst_escribir_atomico(string $ruta, string $contenido): void
{
    $dir = dirname($ruta);
    if (!is_dir($dir) || !is_writable($dir)) {
        throw new InstaladorError('La carpeta config/ no existe o no tiene permisos de escritura.');
    }
    $tmp = @tempnam($dir, '.cfg');
    if ($tmp === false || $tmp === '') {
        throw new InstaladorError('No se pudo crear el archivo temporal de configuración en config/.');
    }
    $escrito = @file_put_contents($tmp, $contenido, LOCK_EX);
    if ($escrito === false || $escrito !== strlen($contenido)) {
        @unlink($tmp);
        throw new InstaladorError('No se pudo escribir el archivo de configuración en config/.');
    }
    @chmod($tmp, 0640);
    if (!@rename($tmp, $ruta)) {
        @unlink($tmp);
        throw new InstaladorError('No se pudo mover el archivo temporal a su destino en config/.');
    }
    if (function_exists('opcache_invalidate')) {
        @opcache_invalidate($ruta, true);
    }
    clearstatcache(true, $ruta);
}

/** Página HTML de bloqueo (403) cuando ya hay lock o config.php. */
function inst_pagina_bloqueada(string $motivo): void
{
    http_response_code(403);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    $fecha = '';
    $version = '';
    if ($motivo === 'lock' && is_file(inst_lock_path())) {
        $datos = json_decode((string) @file_get_contents(inst_lock_path()), true);
        if (is_array($datos)) {
            $fecha = isset($datos['instalado_en']) && is_string($datos['instalado_en']) ? $datos['instalado_en'] : '';
            $version = isset($datos['app_version']) && is_string($datos['app_version']) ? $datos['app_version'] : '';
        }
    }
    echo '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
    echo '<meta name="robots" content="noindex,nofollow"><title>Instalación bloqueada | Red Ebenezer</title>';
    echo '<style>body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#f4f6fb;color:#1c2434;margin:0;padding:2rem}'
        . 'main{max-width:34rem;margin:4rem auto;background:#fff;border:1px solid #d7dce8;border-radius:12px;padding:2rem;box-shadow:0 4px 18px rgba(16,24,40,.08)}'
        . 'h1{font-size:1.35rem;margin:0 0 .75rem}p{line-height:1.55;margin:.5rem 0}code{background:#eef1f7;padding:.1rem .35rem;border-radius:4px}'
        . 'a{color:#1d4ed8}</style></head><body><main>';
    echo '<h1>Instalación bloqueada</h1>';
    if ($motivo === 'lock') {
        echo '<p>Este sistema ya fue instalado y el asistente está deshabilitado.</p>';
        if ($fecha !== '') {
            echo '<p>Instalado el <strong>' . e($fecha) . '</strong>' . ($version !== '' ? ' · versión <strong>' . e($version) . '</strong>' : '') . '.</p>';
        }
        echo '<p>Si necesitas reinstalar o recuperar el acceso de administración, el responsable del hosting debe borrar manualmente <code>config/instalar.lock</code> y <code>config/config.php</code>.</p>';
    } else {
        echo '<p>La instalación está incompleta: existe <code>config/config.php</code> pero no <code>config/instalar.lock</code>.</p>';
        echo '<p>Si fuiste tú quien inició la instalación, elimina <code>config/config.php</code> y vuelve a abrir el asistente.</p>';
    }
    echo '<p><a href="index.html">Ir a la aplicación</a></p>';
    echo '</main></body></html>';
}
