<?php
/**
 * api/lib/sesion.php — Sesión PHP, CSRF, slots de identidad y serializadores.
 * ----------------------------------------------------------------------------
 * Una sesión PHP puede guardar dos slots independientes:
 *   $_SESSION['auth']['lider'] = {perfil_id, sesion_version, expira_en, requiere_cambio}
 *   $_SESSION['auth']['admin'] = {perfil_id, sesion_version, expira_en}
 * La validez se comprueba en cada petición contra la base (perfil activo, rol,
 * credencial y sesion_version). La revocación inmediata se logra incrementando
 * perfiles.sesion_version.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/** ¿La petición actual llegó por HTTPS? */
function peticion_https(): bool
{
    if (!empty($_SERVER['HTTPS']) && strtolower((string) $_SERVER['HTTPS']) !== 'off') {
        return true;
    }
    if (isset($_SERVER['SERVER_PORT']) && (int) $_SERVER['SERVER_PORT'] === 443) {
        return true;
    }
    return false;
}

/** Inicia la sesión PHP con cookie segura (HttpOnly, SameSite=Lax, Secure en HTTPS). */
function sesion_iniciar(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }
    $c = cfg_sesion();
    if (headers_sent()) {
        return;
    }
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.use_trans_sid', '0');
    ini_set('session.cookie_httponly', '1');
    session_name($c['nombre']);
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => peticion_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_start();
}

/** Token CSRF de la sesión (se crea si no existe; nunca rota aquí). */
function csrf_token(): string
{
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

/** Rota el token CSRF (tras un login correcto). */
function csrf_rotar(): string
{
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf_token'];
}

/** Origen de la petición actual (esquema + host), p. ej. https://dominio.tld */
function origen_peticion(): string
{
    $esquema = peticion_https() ? 'https' : 'http';
    $host = isset($_SERVER['HTTP_HOST']) ? (string) $_SERVER['HTTP_HOST'] : '';
    return strtolower($esquema . '://' . $host);
}

/**
 * Si la petición trae cabecera Origin, debe coincidir con el origen actual.
 * Sin cabecera Origin (navegadores antiguos, curl) se acepta y decide el CSRF.
 */
function origen_permitido(): bool
{
    if (empty($_SERVER['HTTP_ORIGIN'])) {
        return true;
    }
    $origen = strtolower(trim((string) $_SERVER['HTTP_ORIGIN']));
    return $origen !== '' && hash_equals(origen_peticion(), $origen);
}

/**
 * Exige CSRF y Origin válidos en peticiones POST. Devuelve sin hacer nada en GET.
 * Fallo → 403 NO_AUTORIZADO.
 */
function csrf_exigir(): void
{
    $metodo = isset($_SERVER['REQUEST_METHOD']) ? strtoupper((string) $_SERVER['REQUEST_METHOD']) : 'GET';
    if ($metodo !== 'POST') {
        return;
    }
    $enviado = '';
    if (isset($_SERVER['HTTP_X_CSRF_TOKEN']) && is_string($_SERVER['HTTP_X_CSRF_TOKEN'])) {
        $enviado = $_SERVER['HTTP_X_CSRF_TOKEN'];
    } elseif (isset($_POST['csrf_token']) && is_string($_POST['csrf_token'])) {
        $enviado = $_POST['csrf_token'];
    }
    $esperado = (isset($_SESSION['csrf_token']) && is_string($_SESSION['csrf_token'])) ? $_SESSION['csrf_token'] : '';
    if ($enviado === '' || $esperado === '' || !hash_equals($esperado, $enviado)) {
        api_error('NO_AUTORIZADO', [], 403);
    }
    if (!origen_permitido()) {
        api_error('NO_AUTORIZADO', [], 403);
    }
}

/** Borra un slot (y el contenedor auth si queda vacío). */
function sesion_borrar_slot(string $tipo): void
{
    if (!isset($_SESSION['auth']) || !is_array($_SESSION['auth'])) {
        return;
    }
    unset($_SESSION['auth'][$tipo]);
    if (empty($_SESSION['auth'])) {
        unset($_SESSION['auth']);
    }
}

/**
 * Devuelve el perfil del slot $tipo ('lider'|'admin') si sigue vigente, o null.
 * Renueva la inactividad del slot cuando es válido; si no, lo borra.
 * Para 'lider' el array devuelto incluye además la clave requiere_cambio.
 */
function sesion_slot(string $tipo): ?array
{
    if (!in_array($tipo, ['lider', 'admin'], true)) {
        return null;
    }
    if (empty($_SESSION['auth'][$tipo]) || !is_array($_SESSION['auth'][$tipo])) {
        return null;
    }
    $slot = $_SESSION['auth'][$tipo];
    $ahora = time();
    if (!isset($slot['perfil_id'], $slot['sesion_version'], $slot['expira_en'])
        || (int) $slot['expira_en'] <= $ahora
    ) {
        sesion_borrar_slot($tipo);
        return null;
    }
    try {
        $pdo = db();
        $stmt = $pdo->prepare('SELECT * FROM perfiles WHERE id = ? LIMIT 1');
        $stmt->execute([(string) $slot['perfil_id']]);
        $perfil = $stmt->fetch();
        if (!$perfil) {
            sesion_borrar_slot($tipo);
            return null;
        }
        $activo = (int) $perfil['aprobado'] === 1 && $perfil['suspendido_en'] === null;
        $rolOk = $tipo === 'lider' ? true : in_array($perfil['rol'], ['admin', 'lider_red'], true);
        $versionOk = (int) $perfil['sesion_version'] === (int) $slot['sesion_version'];
        $credencialOk = true;
        $requiereCambio = false;
        if ($tipo === 'lider') {
            $cred = $pdo->prepare("SELECT requiere_cambio FROM credenciales WHERE perfil_id = ? AND tipo = 'pin' LIMIT 1");
            $cred->execute([$perfil['id']]);
            $filaCred = $cred->fetch();
            $credencialOk = (bool) $filaCred;
            $requiereCambio = $filaCred ? ((int) $filaCred['requiere_cambio'] === 1) : false;
        }
        if (!$activo || !$rolOk || !$versionOk || !$credencialOk) {
            sesion_borrar_slot($tipo);
            return null;
        }
    } catch (ApiException $e) {
        throw $e;
    } catch (Throwable $e) {
        // Error de BD: no se revela nada; el slot no se renueva.
        error_log('[ebenezer] sesion_slot: ' . $e->getCode());
        return null;
    }
    $inactividad = cfg_sesion()['inactividad_seg'];
    $_SESSION['auth'][$tipo]['expira_en'] = $ahora + $inactividad;
    if ($tipo === 'lider') {
        $_SESSION['auth'][$tipo]['requiere_cambio'] = $requiereCambio;
        $perfil['requiere_cambio'] = $requiereCambio;
    }
    return $perfil;
}

/**
 * Guarda el slot de identidad tras un login correcto (sin tocar el otro slot).
 */
function sesion_guardar(string $tipo, array $perfil, bool $requiere_cambio = false): void
{
    if (!in_array($tipo, ['lider', 'admin'], true)) {
        return;
    }
    if (!isset($_SESSION['auth']) || !is_array($_SESSION['auth'])) {
        $_SESSION['auth'] = [];
    }
    $slots = [
        'perfil_id' => (string) $perfil['id'],
        'sesion_version' => (int) $perfil['sesion_version'],
        'expira_en' => time() + cfg_sesion()['inactividad_seg'],
    ];
    if ($tipo === 'lider') {
        $slots['requiere_cambio'] = $requiere_cambio;
    }
    $_SESSION['auth'][$tipo] = $slots;
}

/**
 * Cierra el slot indicado; sin tipo cierra todos y destruye la sesión PHP.
 * Con tipo conserva el otro slot y el token CSRF.
 */
function sesion_cerrar(?string $tipo = null): void
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        return;
    }
    if ($tipo !== null) {
        sesion_borrar_slot($tipo);
        return;
    }
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        if (!headers_sent()) {
            setcookie(session_name(), '', [
                'expires' => time() - 42000,
                'path' => $p['path'] !== '' ? $p['path'] : '/',
                'domain' => $p['domain'],
                'secure' => (bool) $p['secure'],
                'httponly' => (bool) $p['httponly'],
                'samesite' => $p['samesite'] !== '' ? $p['samesite'] : 'Lax',
            ]);
        }
    }
    session_destroy();
}

/** Convierte un DATETIME de MySQL (UTC) a ISO-8601 UTC; null si está vacío. */
function iso_utc(?string $datetime): ?string
{
    if ($datetime === null || $datetime === '') {
        return null;
    }
    $texto = str_replace(' ', 'T', $datetime);
    if (preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/', $texto)) {
        return $texto . '+00:00';
    }
    return $texto;
}

/** Forma pública del perfil (nunca sesion_version, hashes ni contadores). */
function perfil_publico(array $fila): array
{
    return [
        'id' => (string) $fila['id'],
        'nombre_completo' => (string) $fila['nombre_completo'],
        'rol' => (string) $fila['rol'],
        'email' => $fila['email'] !== null ? (string) $fila['email'] : null,
        'telefono' => $fila['telefono'] !== null ? (string) $fila['telefono'] : null,
        'nombre_celula' => $fila['nombre_celula'] !== null ? (string) $fila['nombre_celula'] : null,
        'categoria_predeterminada' => $fila['categoria_predeterminada'] !== null ? (string) $fila['categoria_predeterminada'] : null,
        'red' => $fila['red'] !== null ? (string) $fila['red'] : null,
        'sector' => $fila['sector'] !== null ? (string) $fila['sector'] : null,
        'anfitrion' => $fila['anfitrion'] !== null ? (string) $fila['anfitrion'] : null,
        'aprobado' => (int) $fila['aprobado'] === 1,
        'suspendido_en' => iso_utc($fila['suspendido_en'] ?? null),
        'created_at' => iso_utc((string) $fila['created_at']),
        'updated_at' => iso_utc((string) $fila['updated_at']),
    ];
}

/** Forma pública de un reporte (nombres y tipos del contrato v3). */
function reporte_publico(array $fila): array
{
    $enteroONull = static function ($valor): ?int {
        return $valor === null ? null : (int) $valor;
    };
    $ofrenda = null;
    if ($fila['ofrenda'] !== null && $fila['ofrenda'] !== '') {
        // DECIMAL(12,2) llega como texto ("125.50"): se devuelve como número JSON.
        $ofrenda = (float) $fila['ofrenda'];
    }
    return [
        'id' => (int) $fila['id'],
        'lider_id' => (string) $fila['lider_id'],
        'fecha_reunion' => (string) $fila['fecha_reunion'],
        'categoria_celula' => (string) $fila['categoria_celula'],
        'tipo_celula' => (string) $fila['tipo_celula'],
        'ubicacion' => $fila['ubicacion'] !== null ? (string) $fila['ubicacion'] : null,
        'hombres' => (int) $fila['hombres'],
        'mujeres' => (int) $fila['mujeres'],
        'jovenes' => (int) $fila['jovenes'],
        'jovencitas' => (int) $fila['jovencitas'],
        'ninos' => (int) $fila['ninos'],
        'observaciones' => $fila['observaciones'] !== null ? (string) $fila['observaciones'] : null,
        'visitantes' => $enteroONull($fila['visitantes']),
        'miembros_nuevos' => $enteroONull($fila['miembros_nuevos']),
        'ofrenda' => $ofrenda,
        'red' => $fila['red'] !== null ? (string) $fila['red'] : null,
        'sector' => $fila['sector'] !== null ? (string) $fila['sector'] : null,
        'created_at' => iso_utc((string) $fila['created_at']),
    ];
}

/** ¿Hay una sesión de administración válida? */
function es_admin_sesion(): bool
{
    return sesion_slot('admin') !== null;
}
