<?php
/**
 * instalar-inc/conexion.php — Paso 2: datos de la base de datos y prueba PDO real.
 * ----------------------------------------------------------------------------
 * Las credenciales viajan por POST, se prueban contra el servidor y se guardan
 * solo en la sesión PHP del servidor ($_SESSION['inst_db']). Nunca se imprimen
 * en HTML, URL ni registros.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

/** Valida y normaliza los datos del formulario de conexión. */
function inst_validar_datos_bd(array $entrada): array
{
    $host = isset($entrada['host']) && is_string($entrada['host']) ? trim($entrada['host']) : '';
    $puerto = isset($entrada['puerto']) && is_scalar($entrada['puerto']) ? (int) $entrada['puerto'] : 3306;
    $nombre = isset($entrada['nombre']) && is_string($entrada['nombre']) ? trim($entrada['nombre']) : '';
    $usuario = isset($entrada['usuario']) && is_string($entrada['usuario']) ? trim($entrada['usuario']) : '';
    $password = isset($entrada['password']) && is_string($entrada['password']) ? $entrada['password'] : '';

    $errores = [];
    if ($host === '' || strlen($host) > 255 || !preg_match('/^[A-Za-z0-9._\-:\[\]]+$/', $host)) {
        $errores[] = 'El host no es válido. Normalmente es localhost (o 127.0.0.1).';
    }
    if ($puerto < 1 || $puerto > 65535) {
        $errores[] = 'El puerto debe estar entre 1 y 65535 (normalmente 3306).';
    }
    if ($nombre === '' || strlen($nombre) > 64 || !preg_match('/^[A-Za-z0-9_$]+$/', $nombre)) {
        $errores[] = 'El nombre de la base de datos solo puede tener letras, números, guion bajo y $ (máximo 64 caracteres).';
    }
    if ($usuario === '' || strlen($usuario) > 80 || preg_match('/[\x00-\x1F\x7F]/', $usuario)) {
        $errores[] = 'El usuario de la base de datos no es válido.';
    }
    if (strlen($password) > 255) {
        $errores[] = 'La contraseña de la base de datos es demasiado larga.';
    }
    if ($errores !== []) {
        throw new InstaladorError(implode(' ', $errores));
    }
    return ['host' => $host, 'puerto' => $puerto, 'nombre' => $nombre, 'usuario' => $usuario, 'password' => $password];
}

/** ¿La versión del servidor es MariaDB >= 10.4 o MySQL >= 5.7? */
function version_soportada(string $version): bool
{
    $texto = strtolower(trim($version));
    if (strpos($texto, 'mariadb') !== false) {
        if (preg_match('/(\d+\.\d+(?:\.\d+)?)/', $texto, $m)) {
            return version_compare($m[1], '10.4.0', '>=');
        }
        return false;
    }
    if (preg_match('/(\d+\.\d+(?:\.\d+)?)/', $texto, $m)) {
        // MySQL 5.7+ o cualquier versión 8+/9+ (MySQL o MariaDB sin sufijo).
        return version_compare($m[1], '5.7.0', '>=');
    }
    return false;
}

/**
 * Prueba una conexión real con PDO y SELECT VERSION().
 * Devuelve ['version' => string, 'motor' => 'MariaDB'|'MySQL', 'version_soportada' => bool].
 * Lanza InstaladorError con mensaje seguro (sin contraseña) si falla.
 */
function probar_conexion(array $datos): array
{
    $db = inst_validar_datos_bd($datos);
    $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $db['host'], $db['puerto'], $db['nombre']);
    try {
        $pdo = new PDO($dsn, $db['usuario'], $db['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_TIMEOUT => 5,
        ]);
        $version = (string) $pdo->query('SELECT VERSION()')->fetchColumn();
    } catch (PDOException $e) {
        $codigo = (isset($e->errorInfo[1]) && $e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
        $detalle = $codigo > 0 ? ' (código ' . $codigo . ')' : '';
        throw new InstaladorError('No se pudo conectar con la base de datos' . $detalle . '. Revisa el host, el puerto, el nombre de la base y el usuario/contraseña. La base debe existir y el usuario debe tener permisos sobre ella.');
    }
    $motor = stripos($version, 'mariadb') !== false ? 'MariaDB' : 'MySQL';
    return [
        'version' => $version,
        'motor' => $motor,
        'version_soportada' => version_soportada($version),
    ];
}

/** Controlador del paso 2. */
function paso_bd(): void
{
    $errores = [];
    $guardada = $_SESSION['inst_db'] ?? null;
    $valores = [
        'host' => is_array($guardada) ? (string) $guardada['host'] : 'localhost',
        'puerto' => is_array($guardada) ? (string) $guardada['puerto'] : '3306',
        'nombre' => is_array($guardada) ? (string) $guardada['nombre'] : '',
        'usuario' => is_array($guardada) ? (string) $guardada['usuario'] : '',
    ];
    $info = null;

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        foreach (['host', 'puerto', 'nombre', 'usuario'] as $campo) {
            if (isset($_POST[$campo]) && is_string($_POST[$campo])) {
                $valores[$campo] = $campo === 'puerto' ? preg_replace('/\D/', '', $_POST[$campo]) : trim($_POST[$campo]);
            }
        }
        try {
            inst_csrf_exigir();
            $datos = inst_validar_datos_bd([
                'host' => $_POST['host'] ?? '',
                'puerto' => $_POST['puerto'] ?? 3306,
                'nombre' => $_POST['nombre'] ?? '',
                'usuario' => $_POST['usuario'] ?? '',
                'password' => $_POST['password'] ?? '',
            ]);
            $info = probar_conexion($datos);
            if (!$info['version_soportada']) {
                throw new InstaladorError('El servidor de base de datos no es compatible: se requiere MySQL 5.7+ o MariaDB 10.4+ (detectado: ' . $info['version'] . ').');
            }
            $_SESSION['inst_db'] = $datos;
            inst_marcar_paso(2);
            redirigir_paso(3);
        } catch (InstaladorError $e) {
            $errores[] = $e->getMessage();
        }
    }

    inst_cabecera(2, 'Paso 2 · Base de datos MySQL/MariaDB');
    inst_alertas($errores);
    echo '<p>Usa la base de datos y el usuario que creaste en cPanel (MySQL Databases). El instalador no crea usuarios ni bases: solo se conecta con los datos que indiques.</p>';
    echo '<p><strong>Importante:</strong> vuelve a escribir la contraseña aunque ya la hayas escrito antes; por seguridad nunca se vuelve a mostrar.</p>';
    echo '<form method="post" action="instalar.php?paso=2" autocomplete="off">';
    echo '<input type="hidden" name="csrf_token" value="' . e(inst_csrf_token()) . '">';
    echo '<div class="campo"><label for="host">Host</label><input type="text" id="host" name="host" maxlength="255" value="' . e($valores['host']) . '" required><small>Normalmente <code>localhost</code>.</small></div>';
    echo '<div class="campo"><label for="puerto">Puerto</label><input type="number" id="puerto" name="puerto" min="1" max="65535" value="' . e($valores['puerto'] !== '' ? $valores['puerto'] : '3306') . '" required><small>Normalmente 3306.</small></div>';
    echo '<div class="campo"><label for="nombre">Nombre de la base de datos</label><input type="text" id="nombre" name="nombre" maxlength="64" value="' . e($valores['nombre']) . '" required><small>Tal como aparece en cPanel, p. ej. <code>usuario_ebenezer</code>.</small></div>';
    echo '<div class="campo"><label for="usuario">Usuario de la base de datos</label><input type="text" id="usuario" name="usuario" maxlength="80" value="' . e($valores['usuario']) . '" required></div>';
    echo '<div class="campo"><label for="password">Contraseña de la base de datos</label><input type="password" id="password" name="password" maxlength="255" autocomplete="new-password" value=""><small>No se guarda en el HTML ni en los registros; solo en la sesión del servidor hasta terminar.</small></div>';
    echo '<div class="acciones"><button type="submit">Probar conexión y continuar</button></div>';
    echo '</form>';
    inst_pie();
}
