<?php
/**
 * tests/hosting/setup-api.php — Prepara una instalación de pruebas para api-smoke.
 * ----------------------------------------------------------------------------
 * SOLO PARA PRUEBAS. No se empaqueta. Recibe por variables de entorno:
 *   EB_DOCROOT, EB_DB_HOST, EB_DB_PORT, EB_DB_NAME, EB_DB_USER, EB_DB_PASS,
 *   EB_ADMIN_EMAIL, EB_ADMIN_PASS, EB_ADMIN2_EMAIL, EB_ADMIN2_PASS
 * Aplica el esquema (sql/001 + sql/002), crea dos administradores, marca la
 * base como instalada y escribe EB_DOCROOT/config/config.php (copia temporal
 * de dist/hosting). Nunca escribe en config/config.php del repositorio.
 * No crea config/instalar.lock (no es necesario para la API).
 */
declare(strict_types=1);

define('EBENEZER_INSTALADOR', true);
$repo = dirname(__DIR__, 2);
require $repo . '/instalar-inc/bootstrap.php';
require $repo . '/instalar-inc/esquema.php';
require $repo . '/instalar-inc/administrador.php';
require $repo . '/instalar-inc/configuracion.php';

$env = static function (string $nombre): string {
    $valor = getenv($nombre);
    if (!is_string($valor) || $valor === '') {
        fwrite(STDERR, "Falta la variable de entorno {$nombre}\n");
        exit(2);
    }
    return $valor;
};

$docroot = $env('EB_DOCROOT');
$db = [
    'host' => $env('EB_DB_HOST'),
    'puerto' => (int) $env('EB_DB_PORT'),
    'nombre' => $env('EB_DB_NAME'),
    'usuario' => $env('EB_DB_USER'),
    'password' => getenv('EB_DB_PASS') !== false ? (string) getenv('EB_DB_PASS') : '',
];
$_SESSION = [];
$_SESSION['inst_db'] = $db;

try {
    $pdo = inst_db();
    $esquema = aplicar_esquema($pdo);
    $admin1 = crear_o_enlazar_admin($pdo, 'Administradora Principal', $env('EB_ADMIN_EMAIL'), $env('EB_ADMIN_PASS'));
    $admin2 = crear_o_enlazar_admin($pdo, 'Administrador Bloqueo', $env('EB_ADMIN2_EMAIL'), $env('EB_ADMIN2_PASS'));
    $instaladoEn = gmdate('Y-m-d\TH:i:s') . '+00:00';
    actualizar_config($pdo, [
        'instalado' => '1',
        'instalado_en' => $instaladoEn,
        'moneda' => 'Bs',
        'inicio_semana' => 'lunes',
        'schema_version' => '3',
        'app_version' => '3.0.0',
        'backend' => 'php',
        'zona_horaria' => 'America/Caracas',
    ]);
    $config = [
        'app' => ['version' => '3.0.0', 'zona_horaria' => 'America/Caracas', 'depurar' => false],
        'db' => [
            'host' => $db['host'],
            'puerto' => $db['puerto'],
            'nombre' => $db['nombre'],
            'usuario' => $db['usuario'],
            'password' => $db['password'],
            'charset' => 'utf8mb4',
        ],
        'sesion' => ['nombre' => 'EBENEZERSESSID', 'inactividad_seg' => 43200],
        'seguridad' => ['ip_salt' => bin2hex(random_bytes(32))],
        'instalado_en' => $instaladoEn,
    ];
    $destino = rtrim($docroot, '/\\') . '/config/config.php';
    if (!is_dir(dirname($destino))) {
        mkdir(dirname($destino), 0775, true);
    }
    $contenido = "<?php\n// config/config.php — generado por tests/hosting/setup-api.php (entorno de pruebas).\nreturn " . var_export($config, true) . ";\n";
    file_put_contents($destino, $contenido, LOCK_EX);
    echo json_encode(['ok' => true, 'tablas' => count($esquema['tablas']), 'admin1' => $admin1, 'admin2' => $admin2], JSON_UNESCAPED_UNICODE), "\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'setup-api falló: ' . get_class($e) . ': ' . $e->getMessage() . "\n");
    exit(1);
}
