<?php
/**
 * api/index.php — Front controller JSON de Red Ebenezer (modo PHP + MySQL).
 * ----------------------------------------------------------------------------
 * Uso: api/index.php?accion=<accion>  (GET lecturas | POST JSON mutaciones)
 * Este archivo es el único de api/ alcanzable por HTTP: api/lib/ está denegado
 * por .htaccess y además cada biblioteca tiene guardia PHP.
 * No debe existir ninguna salida antes del JSON (sin BOM, sin espacios).
 */
declare(strict_types=1);

define('EBENEZER_API', true);

error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');
date_default_timezone_set('UTC');
if (!headers_sent()) {
    header_remove('X-Powered-By');
}

$requestId = bin2hex(random_bytes(8));

/** Convierte warnings/notices en excepciones para no mezclar HTML en el JSON. */
set_error_handler(static function (int $severidad, string $mensaje, string $archivo, int $linea): bool {
    if (!(error_reporting() & $severidad)) {
        return false;
    }
    throw new ErrorException($mensaje, 0, $severidad, $archivo, $linea);
});

/** Red de seguridad: registra el detalle y responde 500 genérico sin trazas. */
set_exception_handler(static function (Throwable $e) use ($requestId): void {
    error_log('[ebenezer][' . $requestId . '] ' . get_class($e) . ': ' . $e->getMessage()
        . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        header('X-Content-Type-Options: nosniff');
    }
    echo json_encode(
        ['ok' => false, 'error' => 'ERROR_DESCONOCIDO', 'mensaje' => 'Ocurrió un error inesperado. Intenta de nuevo.'],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );
});

require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/config.php';
require __DIR__ . '/lib/db.php';
require __DIR__ . '/lib/validacion.php';
require __DIR__ . '/lib/sesion.php';
require __DIR__ . '/lib/auditoria.php';
require __DIR__ . '/lib/autenticacion.php';
require __DIR__ . '/lib/perfiles.php';
require __DIR__ . '/lib/reportes.php';

/** Tabla de rutas: acción → [método, handler]. */
$rutas = [
    'capacidades' => ['GET', 'accion_capacidades'],
    'login_lider' => ['POST', 'accion_login_lider'],
    'login_admin' => ['POST', 'accion_login_admin'],
    'sesion' => ['GET', 'accion_sesion'],
    'logout' => ['POST', 'accion_logout'],
    'registro' => ['POST', 'accion_registro'],
    'reporte_crear' => ['POST', 'accion_reporte_crear'],
    'mis_reportes' => ['GET', 'accion_mis_reportes'],
    'cambiar_pin' => ['POST', 'accion_cambiar_pin'],
    'perfiles' => ['GET', 'accion_perfiles'],
    'perfil_actualizar' => ['POST', 'accion_perfil_actualizar'],
    'admin_aprobar' => ['POST', 'accion_admin_aprobar'],
    'admin_suspender' => ['POST', 'accion_admin_suspender'],
    'admin_restablecer_pin' => ['POST', 'accion_admin_restablecer_pin'],
    'reportes' => ['GET', 'accion_reportes'],
];

try {
    if (!config_cargada()) {
        api_error('CONFIG_INCOMPLETA', [], 503);
    }
    // La aplicación solo responde cuando el instalador marcó config.instalado='1'.
    $stmtInstalado = db()->prepare("SELECT valor FROM config WHERE clave = 'instalado' LIMIT 1");
    $stmtInstalado->execute();
    if ((string) $stmtInstalado->fetchColumn() !== '1') {
        api_error('CONFIG_INCOMPLETA', [], 503);
    }

    sesion_iniciar();

    $accion = isset($_GET['accion']) && is_string($_GET['accion']) ? $_GET['accion'] : '';
    if ($accion === '' || !isset($rutas[$accion])) {
        api_error('NO_ENCONTRADO', [], 404, 'Recurso no encontrado.');
    }
    [$metodo, $handler] = $rutas[$accion];
    exigir_metodo($metodo);

    $resultado = $handler();
    if (!is_array($resultado)) {
        throw new RuntimeException('El handler ' . $accion . ' no devolvió un array.');
    }
    responder($resultado);
} catch (ApiException $e) {
    responder_error($e);
} catch (Throwable $e) {
    error_log('[ebenezer][' . $requestId . '] ' . get_class($e) . ': ' . $e->getMessage()
        . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
    responder(['ok' => false, 'error' => 'ERROR_DESCONOCIDO', 'mensaje' => mensaje_catalogo('ERROR_DESCONOCIDO')], 500);
}
