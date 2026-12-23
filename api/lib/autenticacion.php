<?php
/**
 * api/lib/autenticacion.php — Capacidades, login, sesión, logout, registro y cambio de PIN.
 * ----------------------------------------------------------------------------
 * Reglas de rate limit (5 fallos / 15 min por credencial), bloqueo por estado del
 * perfil y revocación por sesion_version. Los contadores se actualizan dentro de
 * la transacción y el resultado se evalúa DESPUÉS del commit, para que un error
 * de negocio no revierta el contador de intentos.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/** Hash dummy para igualar tiempos cuando el perfil/credencial no existe. */
const EB_HASH_DUMMY = '$2y$10$e5g5KjpQr3R36MtioYZ05OwSwM9PkVPU524t8znDOSUFJvdXOY9Ve';
const EB_MAX_INTENTOS = 5;
const EB_BLOQUEO_SEG = 900;
const EB_REGISTRO_MAX = 30;
const EB_REGISTRO_VENTANA_SEG = 600;
const EB_REGISTRO_LIMPIEZA_SEG = 86400;

/** Hash de la IP del cliente (REMOTE_ADDR, nunca X-Forwarded-For) con la sal de config. */
function ip_hash(): string
{
    $ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
    return hash('sha256', $ip . '|' . cfg_seguridad()['ip_salt']);
}

/** Cuenta y registra un intento de registro; corta con 429 si supera 30 en 10 min. */
function registrar_intento_registro(): void
{
    $pdo = db();
    $hash = ip_hash();
    $ahora = time();
    $ins = $pdo->prepare('INSERT INTO intentos_registro (ip_hash, creado_en) VALUES (?, ?)');
    $ins->execute([$hash, gmdate('Y-m-d H:i:s', $ahora)]);
    $desde = gmdate('Y-m-d H:i:s', $ahora - EB_REGISTRO_VENTANA_SEG);
    $cnt = $pdo->prepare('SELECT COUNT(*) FROM intentos_registro WHERE ip_hash = ? AND creado_en >= ?');
    $cnt->execute([$hash, $desde]);
    $total = (int) $cnt->fetchColumn();
    // Limpieza oportunista de filas antiguas (sin cron en el hosting).
    $limpieza = $pdo->prepare('DELETE FROM intentos_registro WHERE creado_en < ?');
    $limpieza->execute([gmdate('Y-m-d H:i:s', $ahora - EB_REGISTRO_LIMPIEZA_SEG)]);
    if ($total > EB_REGISTRO_MAX) {
        api_error('DEMASIADAS_SOLICITUDES', [], 429);
    }
}

/** Intentos que le quedan a la IP en la ventana actual (0..30). */
function restantes_registro(): int
{
    $pdo = db();
    $desde = gmdate('Y-m-d H:i:s', time() - EB_REGISTRO_VENTANA_SEG);
    $cnt = $pdo->prepare('SELECT COUNT(*) FROM intentos_registro WHERE ip_hash = ? AND creado_en >= ?');
    $cnt->execute([ip_hash(), $desde]);
    return max(0, EB_REGISTRO_MAX - (int) $cnt->fetchColumn());
}

/** GET capacidades: detecta modo, expone configuración pública y el token CSRF. */
function accion_capacidades(): array
{
    $pdo = db();
    $filas = $pdo->query("SELECT clave, valor FROM config WHERE clave IN ('moneda', 'inicio_semana', 'zona_horaria')")->fetchAll();
    $valores = [];
    foreach ($filas as $fila) {
        $valores[$fila['clave']] = $fila['valor'];
    }
    $moneda = isset($valores['moneda']) && $valores['moneda'] !== '' ? $valores['moneda'] : 'Bs';
    $inicio = (isset($valores['inicio_semana']) && $valores['inicio_semana'] === 'domingo') ? 'domingo' : 'lunes';
    $zona = isset($valores['zona_horaria']) && $valores['zona_horaria'] !== '' ? $valores['zona_horaria'] : 'America/Caracas';
    return [
        'ok' => true,
        'modo' => 'seguro',
        'schema_version' => 3,
        'moneda' => $moneda,
        'inicio_semana' => $inicio,
        'instalado' => true,
        'reportes_ampliados' => true,
        'red_sector' => true,
        'zona_horaria' => $zona,
        'csrf_token' => csrf_token(),
    ];
}

/**
 * Aplica la política de intentos sobre una credencial bloqueada por FOR UPDATE.
 * Devuelve el estado tras un intento fallido:
 *   ['estado' => 'invalido', 'intentos_restantes' => n] | ['estado' => 'bloqueado', 'bloqueado_hasta' => ISO]
 */
function credencial_registrar_fallo(PDO $pdo, array $cred, string $ahora): array
{
    $intentos = (int) $cred['intentos_fallidos'] + 1;
    if ($intentos >= EB_MAX_INTENTOS) {
        $hasta = gmdate('Y-m-d H:i:s', strtotime($ahora . ' UTC') + EB_BLOQUEO_SEG);
        $upd = $pdo->prepare('UPDATE credenciales SET intentos_fallidos = 0, bloqueado_hasta = ?, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?');
        $upd->execute([$hasta, $ahora, $cred['perfil_id'], $cred['tipo']]);
        return ['estado' => 'bloqueado', 'bloqueado_hasta' => iso_utc($hasta)];
    }
    $upd = $pdo->prepare('UPDATE credenciales SET intentos_fallidos = ?, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?');
    $upd->execute([$intentos, $ahora, $cred['perfil_id'], $cred['tipo']]);
    return ['estado' => 'invalido', 'intentos_restantes' => EB_MAX_INTENTOS - $intentos];
}

/** ¿La credencial tiene un bloqueo vigente? Devuelve el ISO de desbloqueo o null. */
function credencial_bloqueada(array $cred, string $ahora): ?string
{
    if ($cred['bloqueado_hasta'] !== null && $cred['bloqueado_hasta'] > $ahora) {
        return iso_utc($cred['bloqueado_hasta']);
    }
    return null;
}

/** Emite el error de resultado de intento fallido (después del commit). */
function credencial_lanzar_fallo(array $resultado, string $codigoInvalido): never
{
    if ($resultado['estado'] === 'bloqueado') {
        api_error('CUENTA_BLOQUEADA', ['bloqueado_hasta' => $resultado['bloqueado_hasta'], 'intentos_restantes' => 0]);
    }
    api_error($codigoInvalido, ['intentos_restantes' => $resultado['intentos_restantes']]);
}

/** POST login_lider {telefono, pin} */
function accion_login_lider(): array
{
    csrf_exigir();
    $d = leer_json();
    $telefono = normalizar_telefono(is_scalar($d['telefono'] ?? null) ? (string) $d['telefono'] : '');
    $pin = is_scalar($d['pin'] ?? null) ? (string) $d['pin'] : '';
    $campos = [];
    if (!telefono_valido($telefono)) {
        $campos['telefono'] = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).';
    }
    if (!preg_match('/^[0-9]{4,8}$/', $pin)) {
        $campos['pin'] = 'El PIN debe tener entre 4 y 8 dígitos.';
    }
    if ($campos !== []) {
        api_error('VALIDACION', ['campos' => $campos]);
    }

    $resultado = db_transaccion(function (PDO $pdo) use ($telefono, $pin): array {
        $ahora = db_ahora();
        $stmt = $pdo->prepare('SELECT * FROM perfiles WHERE telefono = ? LIMIT 1');
        $stmt->execute([$telefono]);
        $perfil = $stmt->fetch();
        if (!$perfil) {
            password_verify($pin, EB_HASH_DUMMY);
            return ['estado' => 'invalido', 'intentos_restantes' => EB_MAX_INTENTOS - 1];
        }
        $cred = $pdo->prepare("SELECT * FROM credenciales WHERE perfil_id = ? AND tipo = 'pin' LIMIT 1 FOR UPDATE");
        $cred->execute([$perfil['id']]);
        $credencial = $cred->fetch();
        if (!$credencial) {
            password_verify($pin, EB_HASH_DUMMY);
            return ['estado' => 'invalido', 'intentos_restantes' => EB_MAX_INTENTOS - 1];
        }
        $bloqueo = credencial_bloqueada($credencial, $ahora);
        if ($bloqueo !== null) {
            return ['estado' => 'bloqueado', 'bloqueado_hasta' => $bloqueo];
        }
        if ($credencial['bloqueado_hasta'] !== null) {
            // Bloqueo vencido: se reinicia el contador antes de verificar.
            $pdo->prepare('UPDATE credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?')
                ->execute([$ahora, $perfil['id'], 'pin']);
            $credencial['intentos_fallidos'] = 0;
            $credencial['bloqueado_hasta'] = null;
        }
        if (!password_verify($pin, $credencial['hash'])) {
            return credencial_registrar_fallo($pdo, $credencial, $ahora);
        }
        // PIN correcto: se reinicia el contador aunque el perfil no esté activo.
        $pdo->prepare('UPDATE credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?')
            ->execute([$ahora, $perfil['id'], 'pin']);
        if ((int) $perfil['aprobado'] !== 1) {
            return ['estado' => $perfil['suspendido_en'] !== null ? 'suspendido' : 'pendiente'];
        }
        return ['estado' => 'ok', 'perfil' => $perfil, 'requiere_cambio' => (int) $credencial['requiere_cambio'] === 1];
    });

    if ($resultado['estado'] === 'invalido' || $resultado['estado'] === 'bloqueado') {
        credencial_lanzar_fallo($resultado, 'CREDENCIALES_INVALIDAS');
    }
    if ($resultado['estado'] === 'pendiente') {
        api_error('PENDIENTE_APROBACION');
    }
    if ($resultado['estado'] === 'suspendido') {
        api_error('CUENTA_SUSPENDIDA');
    }

    $perfil = $resultado['perfil'];
    $requiereCambio = (bool) $resultado['requiere_cambio'];
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    sesion_guardar('lider', $perfil, $requiereCambio);
    $csrf = csrf_rotar();
    $expira = time() + cfg_sesion()['inactividad_seg'];
    return [
        'ok' => true,
        'perfil' => perfil_publico($perfil),
        'requiere_cambio' => $requiereCambio,
        'expira_en' => iso_utc(gmdate('Y-m-d H:i:s', $expira)),
        'csrf_token' => $csrf,
    ];
}

/** POST login_admin {email, password} */
function accion_login_admin(): array
{
    csrf_exigir();
    $d = leer_json();
    $email = is_scalar($d['email'] ?? null) ? strtolower(trim((string) $d['email'])) : '';
    $password = is_scalar($d['password'] ?? null) ? (string) $d['password'] : '';
    $campos = [];
    if (!preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $email) || mb_strlen($email, 'UTF-8') > 190) {
        $campos['admin-email'] = 'Ingresa un correo electrónico válido.';
    }
    if ($password === '') {
        $campos['admin-password'] = 'Ingresa tu contraseña.';
    } elseif (mb_strlen($password, 'UTF-8') > 200) {
        $campos['admin-password'] = 'La contraseña no puede superar los 200 caracteres.';
    }
    if ($campos !== []) {
        api_error('VALIDACION', ['campos' => $campos]);
    }

    $resultado = db_transaccion(function (PDO $pdo) use ($email, $password): array {
        $ahora = db_ahora();
        $stmt = $pdo->prepare('SELECT * FROM perfiles WHERE email = ? LIMIT 1');
        $stmt->execute([$email]);
        $perfil = $stmt->fetch();
        if (!$perfil) {
            password_verify($password, EB_HASH_DUMMY);
            return ['estado' => 'invalido', 'intentos_restantes' => EB_MAX_INTENTOS - 1];
        }
        $cred = $pdo->prepare("SELECT * FROM credenciales WHERE perfil_id = ? AND tipo = 'password' LIMIT 1 FOR UPDATE");
        $cred->execute([$perfil['id']]);
        $credencial = $cred->fetch();
        if (!$credencial) {
            password_verify($password, EB_HASH_DUMMY);
            return ['estado' => 'invalido', 'intentos_restantes' => EB_MAX_INTENTOS - 1];
        }
        $bloqueo = credencial_bloqueada($credencial, $ahora);
        if ($bloqueo !== null) {
            return ['estado' => 'bloqueado', 'bloqueado_hasta' => $bloqueo];
        }
        if ($credencial['bloqueado_hasta'] !== null) {
            $pdo->prepare('UPDATE credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?')
                ->execute([$ahora, $perfil['id'], 'password']);
            $credencial['intentos_fallidos'] = 0;
            $credencial['bloqueado_hasta'] = null;
        }
        if (!password_verify($password, $credencial['hash'])) {
            return credencial_registrar_fallo($pdo, $credencial, $ahora);
        }
        $pdo->prepare('UPDATE credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?')
            ->execute([$ahora, $perfil['id'], 'password']);
        $esAdmin = in_array($perfil['rol'], ['admin', 'lider_red'], true);
        $activo = (int) $perfil['aprobado'] === 1 && $perfil['suspendido_en'] === null;
        if (!$esAdmin || !$activo) {
            return ['estado' => 'sin_perfil_admin'];
        }
        return ['estado' => 'ok', 'perfil' => $perfil];
    });

    if ($resultado['estado'] === 'invalido' || $resultado['estado'] === 'bloqueado') {
        credencial_lanzar_fallo($resultado, 'AUTH_INVALIDA');
    }
    if ($resultado['estado'] === 'sin_perfil_admin') {
        api_error('SIN_PERFIL_ADMIN');
    }

    $perfil = $resultado['perfil'];
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    sesion_guardar('admin', $perfil);
    $csrf = csrf_rotar();
    $expira = time() + cfg_sesion()['inactividad_seg'];
    return [
        'ok' => true,
        'perfil' => perfil_publico($perfil),
        'expira_en' => iso_utc(gmdate('Y-m-d H:i:s', $expira)),
        'csrf_token' => $csrf,
    ];
}

/** GET sesion[?tipo=lider|admin] — renueva la inactividad si el slot es válido. */
function accion_sesion(): array
{
    $tipo = isset($_GET['tipo']) ? $_GET['tipo'] : null;
    if ($tipo !== null && !in_array($tipo, ['lider', 'admin'], true)) {
        api_error('VALIDACION', ['campos' => ['tipo' => 'Tipo de sesión no válido.']]);
    }
    $orden = $tipo !== null ? [$tipo] : ['admin', 'lider'];
    foreach ($orden as $candidato) {
        $perfil = sesion_slot($candidato);
        if (!$perfil) {
            continue;
        }
        $slot = $_SESSION['auth'][$candidato];
        return [
            'ok' => true,
            'tipo' => $candidato,
            'perfil' => perfil_publico($perfil),
            'requiere_cambio' => $candidato === 'lider' ? (bool) ($slot['requiere_cambio'] ?? false) : false,
            'expira_en' => iso_utc(gmdate('Y-m-d H:i:s', (int) $slot['expira_en'])),
            'csrf_token' => csrf_token(),
        ];
    }
    return [
        'ok' => false,
        'error' => 'SESION_INVALIDA',
        'mensaje' => mensaje_catalogo('SESION_INVALIDA'),
        'csrf_token' => csrf_token(),
    ];
}

/** POST logout {tipo?} — idempotente; sin tipo destruye la sesión. */
function accion_logout(): array
{
    csrf_exigir();
    $d = leer_json();
    $tipo = $d['tipo'] ?? null;
    if ($tipo !== null && !in_array($tipo, ['lider', 'admin'], true)) {
        api_error('VALIDACION', ['campos' => ['tipo' => 'Tipo de sesión no válido.']]);
    }
    if ($tipo === null) {
        sesion_cerrar(null);
        return ['ok' => true];
    }
    sesion_cerrar($tipo);
    $respuesta = ['ok' => true];
    // La sesión PHP sigue viva tras cerrar un solo slot: se devuelve el token vigente.
    if (session_status() === PHP_SESSION_ACTIVE) {
        $respuesta['csrf_token'] = csrf_token();
    }
    return $respuesta;
}

/** POST registro {nombre_completo, telefono, categoria_predeterminada} */
function accion_registro(): array
{
    csrf_exigir();
    registrar_intento_registro();
    $d = leer_json();
    $nombre = is_scalar($d['nombre_completo'] ?? null) ? trim((string) $d['nombre_completo']) : '';
    $telefono = normalizar_telefono(is_scalar($d['telefono'] ?? null) ? (string) $d['telefono'] : '');
    $categoria = is_scalar($d['categoria_predeterminada'] ?? null) ? (string) $d['categoria_predeterminada'] : '';
    $categorias = ['Adultos', 'Jóvenes', 'Niños'];
    $campos = [];
    $largoNombre = mb_strlen($nombre, 'UTF-8');
    if ($largoNombre < 3 || $largoNombre > 120) {
        $campos['nombre_completo'] = 'Debe tener entre 3 y 120 caracteres.';
    }
    if (!telefono_valido($telefono)) {
        $campos['telefono'] = 'Debe ser un teléfono de 7 a 15 dígitos.';
    }
    if (!in_array($categoria, $categorias, true)) {
        $campos['categoria_predeterminada'] = 'Categoría no válida.';
    }
    if ($campos !== []) {
        api_error('VALIDACION', ['campos' => $campos]);
    }

    try {
        $resultado = db_transaccion(function (PDO $pdo) use ($nombre, $telefono, $categoria): array {
            $stmt = $pdo->prepare('SELECT id FROM perfiles WHERE telefono = ? LIMIT 1 FOR UPDATE');
            $stmt->execute([$telefono]);
            if ($stmt->fetch()) {
                return ['registrado' => true];
            }
            $id = uuid_v4();
            $ahora = db_ahora();
            $ins = $pdo->prepare(
                'INSERT INTO perfiles (id, nombre_completo, rol, email, telefono, nombre_celula, categoria_predeterminada,
                    red, sector, anfitrion, aprobado, suspendido_en, sesion_version, created_at, updated_at)
                 VALUES (?, ?, ?, NULL, ?, NULL, ?, NULL, NULL, NULL, 0, NULL, 1, ?, ?)'
            );
            $ins->execute([$id, $nombre, 'lider_celula', $telefono, $categoria, $ahora, $ahora]);
            return ['registrado' => false, 'id' => $id];
        });
    } catch (PDOException $e) {
        if (db_es_duplicado($e)) {
            api_error('TELEFONO_REGISTRADO');
        }
        throw $e;
    }
    if ($resultado['registrado']) {
        api_error('TELEFONO_REGISTRADO');
    }
    return ['ok' => true, 'id' => $resultado['id']];
}

/** POST cambiar_pin {pin_actual, pin_nuevo} */
function accion_cambiar_pin(): array
{
    csrf_exigir();
    $perfil = sesion_slot('lider');
    if (!$perfil) {
        api_error('SESION_INVALIDA');
    }
    $d = leer_json();
    $actual = is_scalar($d['pin_actual'] ?? null) ? (string) $d['pin_actual'] : '';
    $nuevo = is_scalar($d['pin_nuevo'] ?? null) ? (string) $d['pin_nuevo'] : '';

    // El PIN nuevo se valida antes de verificar el actual: no cuenta como intento.
    if (!pin_valido($nuevo)) {
        api_error('PIN_INVALIDO', ['mensaje' => mensaje_catalogo('PIN_INVALIDO')], 200, mensaje_catalogo('PIN_INVALIDO'));
    }
    if ($nuevo === $actual) {
        api_error('PIN_INVALIDO', ['mensaje' => 'El PIN nuevo debe ser distinto del actual.'], 200, 'El PIN nuevo debe ser distinto del actual.');
    }

    $resultado = db_transaccion(function (PDO $pdo) use ($perfil, $actual, $nuevo): array {
        $ahora = db_ahora();
        $stmt = $pdo->prepare("SELECT * FROM credenciales WHERE perfil_id = ? AND tipo = 'pin' LIMIT 1 FOR UPDATE");
        $stmt->execute([$perfil['id']]);
        $credencial = $stmt->fetch();
        if (!$credencial) {
            return ['estado' => 'sin_pin'];
        }
        $bloqueo = credencial_bloqueada($credencial, $ahora);
        if ($bloqueo !== null) {
            return ['estado' => 'bloqueado', 'bloqueado_hasta' => $bloqueo];
        }
        if ($credencial['bloqueado_hasta'] !== null) {
            $pdo->prepare('UPDATE credenciales SET intentos_fallidos = 0, bloqueado_hasta = NULL, actualizado_en = ? WHERE perfil_id = ? AND tipo = ?')
                ->execute([$ahora, $perfil['id'], 'pin']);
            $credencial['intentos_fallidos'] = 0;
            $credencial['bloqueado_hasta'] = null;
        }
        if (!password_verify($actual, $credencial['hash'])) {
            return credencial_registrar_fallo($pdo, $credencial, $ahora);
        }
        $hash = password_hash($nuevo, PASSWORD_DEFAULT);
        $pdo->prepare("UPDATE credenciales SET hash = ?, requiere_cambio = 0, intentos_fallidos = 0, bloqueado_hasta = NULL, actualizado_en = ? WHERE perfil_id = ? AND tipo = 'pin'")
            ->execute([$hash, $ahora, $perfil['id']]);
        $pdo->prepare('UPDATE perfiles SET sesion_version = sesion_version + 1, updated_at = ? WHERE id = ?')
            ->execute([$ahora, $perfil['id']]);
        $ver = $pdo->prepare('SELECT sesion_version FROM perfiles WHERE id = ?');
        $ver->execute([$perfil['id']]);
        return ['estado' => 'ok', 'sesion_version' => (int) $ver->fetchColumn()];
    });

    if ($resultado['estado'] === 'sin_pin') {
        api_error('PIN_NO_CONFIGURADO');
    }
    if ($resultado['estado'] === 'invalido' || $resultado['estado'] === 'bloqueado') {
        credencial_lanzar_fallo($resultado, 'CREDENCIALES_INVALIDAS');
    }
    // El slot actual pasa a la nueva versión: las demás sesiones quedan revocadas.
    if (isset($_SESSION['auth']['lider']) && is_array($_SESSION['auth']['lider'])) {
        $_SESSION['auth']['lider']['sesion_version'] = (int) $resultado['sesion_version'];
        $_SESSION['auth']['lider']['requiere_cambio'] = false;
        $_SESSION['auth']['lider']['expira_en'] = time() + cfg_sesion()['inactividad_seg'];
    }
    return ['ok' => true];
}
