<?php
/**
 * instalar-inc/entorno.php — Paso 1: comprobación del entorno y preferencias.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

/**
 * Comprueba requisitos del hosting. Devuelve una lista de [requisito, ok, detalle].
 * El aviso de HTTPS es informativo (ok = true) y no bloquea la instalación.
 */
function comprobar_entorno(): array
{
    $checks = [];
    $checks[] = ['PHP 8.1 o superior', version_compare(PHP_VERSION, '8.1.0', '>='), 'Detectado: PHP ' . PHP_VERSION];

    foreach (['pdo_mysql', 'mbstring', 'openssl', 'json', 'session'] as $extension) {
        $checks[] = ['Extensión ' . $extension, extension_loaded($extension), extension_loaded($extension) ? 'Disponible' : 'No disponible'];
    }

    $configDir = inst_config_dir();
    $escribible = is_dir($configDir) && is_writable($configDir);
    $checks[] = ['Carpeta config/ escribible', $escribible, $escribible ? 'Sí' : 'Crea la carpeta config/ o da permisos de escritura (p. ej. 755/775)'];
    $checks[] = ['config/config.php ausente', !is_file(inst_config_path()), is_file(inst_config_path()) ? 'Ya existe: borra config/config.php para reinstalar' : 'Correcto'];
    $checks[] = ['config/instalar.lock ausente', !is_file(inst_lock_path()), is_file(inst_lock_path()) ? 'Ya existe: la instalación está bloqueada' : 'Correcto'];

    $archivos = [
        'sql/001_esquema.sql' => inst_sql_dir() . '/001_esquema.sql',
        'sql/002_datos_iniciales.sql' => inst_sql_dir() . '/002_datos_iniciales.sql',
        'api/index.php' => inst_raiz() . '/api/index.php',
        'instalar-inc/ (carpeta)' => inst_raiz() . '/instalar-inc',
    ];
    foreach ($archivos as $etiqueta => $ruta) {
        $legible = is_dir($ruta) ? is_readable($ruta) : (is_file($ruta) && is_readable($ruta));
        $checks[] = ['Archivo legible: ' . $etiqueta, $legible, $legible ? 'Correcto' : 'No existe o no se puede leer'];
    }

    $https = inst_https();
    $checks[] = ['HTTPS', true, $https ? 'Conexión segura detectada' : 'No detectado: se recomienda activar HTTPS antes de usar el sistema'];
    return $checks;
}

/** ¿Todos los requisitos bloqueantes están bien? (la fila de HTTPS es informativa). */
function inst_entorno_ok(array $checks): bool
{
    foreach ($checks as $check) {
        if (($check[0] ?? '') === 'HTTPS') {
            continue;
        }
        if (empty($check[1])) {
            return false;
        }
    }
    return true;
}

/** Valida y guarda moneda e inicio de semana en la sesión del instalador. */
function guardar_preferencias(): void
{
    $moneda = isset($_POST['moneda']) && is_string($_POST['moneda']) ? trim($_POST['moneda']) : 'Bs';
    if ($moneda === '') {
        $moneda = 'Bs';
    }
    $inicio = isset($_POST['inicio_semana']) && is_string($_POST['inicio_semana']) ? $_POST['inicio_semana'] : 'lunes';
    $errores = [];
    $largo = mb_strlen($moneda, 'UTF-8');
    if ($largo < 1 || $largo > 5) {
        $errores[] = 'La moneda debe tener entre 1 y 5 caracteres (por ejemplo: Bs, USD, $).';
    }
    if (!in_array($inicio, ['lunes', 'domingo'], true)) {
        $errores[] = 'El inicio de semana debe ser lunes o domingo.';
    }
    if ($errores !== []) {
        throw new InstaladorError(implode(' ', $errores));
    }
    $_SESSION['inst_prefs'] = ['moneda' => $moneda, 'inicio_semana' => $inicio];
}

/** Controlador del paso 1. */
function paso_entorno(): void
{
    $errores = [];
    $checks = comprobar_entorno();
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            inst_csrf_exigir();
            if (!inst_entorno_ok($checks)) {
                throw new InstaladorError('El entorno no cumple los requisitos mínimos. Corrige los puntos marcados en rojo y recarga la página.');
            }
            guardar_preferencias();
            inst_marcar_paso(1);
            redirigir_paso(2);
        } catch (InstaladorError $e) {
            $errores[] = $e->getMessage();
        }
        $checks = comprobar_entorno();
    }

    $prefs = $_SESSION['inst_prefs'] ?? ['moneda' => 'Bs', 'inicio_semana' => 'lunes'];
    $moneda = isset($_POST['moneda']) && is_string($_POST['moneda']) && $_POST['moneda'] !== '' ? $_POST['moneda'] : (string) ($prefs['moneda'] ?? 'Bs');
    $inicio = isset($_POST['inicio_semana']) && is_string($_POST['inicio_semana']) ? $_POST['inicio_semana'] : (string) ($prefs['inicio_semana'] ?? 'lunes');

    inst_cabecera(1, 'Paso 1 · Entorno y preferencias');
    inst_alertas($errores);
    echo '<p>Requisitos del hosting (PHP 8.1+, base de datos MySQL/MariaDB y permisos de escritura en <code>config/</code>):</p>';
    inst_lista_checks($checks);
    $entornoOk = inst_entorno_ok($checks);
    if (!$entornoOk) {
        echo '<div class="alerta alerta--error" role="alert">Corrige los requisitos marcados en rojo antes de continuar.</div>';
    }
    echo '<form method="post" action="instalar.php?paso=1" autocomplete="off">';
    echo '<input type="hidden" name="csrf_token" value="' . e(inst_csrf_token()) . '">';
    echo '<h3>Preferencias de la aplicación</h3>';
    echo '<div class="campo"><label for="moneda">Símbolo de moneda (1 a 5 caracteres)</label>';
    echo '<input type="text" id="moneda" name="moneda" maxlength="5" value="' . e($moneda) . '" required>';
    echo '<small>Se usa para mostrar la ofrenda en los informes. Podrás cambiarla en la tabla <code>config</code>.</small></div>';
    echo '<div class="campo"><label for="inicio_semana">Inicio de semana</label><select id="inicio_semana" name="inicio_semana">';
    echo '<option value="lunes"' . ($inicio === 'lunes' ? ' selected' : '') . '>Lunes</option>';
    echo '<option value="domingo"' . ($inicio === 'domingo' ? ' selected' : '') . '>Domingo</option>';
    echo '</select></div>';
    echo '<div class="acciones"><button type="submit"' . ($entornoOk ? '' : ' disabled') . '>Continuar a la base de datos</button></div>';
    echo '</form>';
    inst_pie();
}
