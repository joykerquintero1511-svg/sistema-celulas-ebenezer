<?php
/**
 * instalar.php — Asistente web de instalación de Red Ebenezer (PHP 8 + MySQL).
 * ----------------------------------------------------------------------------
 * Pasos: 1 entorno/preferencias → 2 base de datos → 3 esquema → 4 importación
 * opcional → 5 administrador → 6 PIN iniciales y finalizar.
 *
 * Bloqueo: si existe config/instalar.lock o config/config.php, responde 403 y no
 * ejecuta ningún paso. El estado del asistente vive en la sesión PHP del
 * servidor ($_SESSION['inst_paso']); no se puede saltar un paso sin completar
 * el anterior. Tras finalizar, el instalador queda bloqueado y la sesión se
 * destruye. Elimina instalar.php, instalar-inc/ y sql/ si no los necesitas.
 */
declare(strict_types=1);

define('EBENEZER_INSTALADOR', true);

require __DIR__ . '/instalar-inc/bootstrap.php';

// Precondición de seguridad: instalación ya finalizada (lock) o config.php huérfano.
$bloqueo = instalador_bloqueado();
if ($bloqueo !== null) {
    inst_pagina_bloqueada($bloqueo);
    exit;
}

inst_sesion_iniciar();

require __DIR__ . '/instalar-inc/vista.php';
require __DIR__ . '/instalar-inc/entorno.php';
require __DIR__ . '/instalar-inc/conexion.php';
require __DIR__ . '/instalar-inc/esquema.php';
require __DIR__ . '/instalar-inc/importacion.php';
require __DIR__ . '/instalar-inc/administrador.php';
require __DIR__ . '/instalar-inc/pins.php';
require __DIR__ . '/instalar-inc/configuracion.php';

$paso = isset($_GET['paso']) && is_string($_GET['paso']) ? (int) $_GET['paso'] : 1;
if ($paso < 1 || $paso > 6) {
    $paso = 1;
}
$maximoCompletado = inst_paso_actual();
if ($paso > $maximoCompletado + 1) {
    // No se puede saltar un paso: se redirige al siguiente paso permitido.
    redirigir_paso($maximoCompletado + 1);
}

try {
    switch ($paso) {
        case 1:
            paso_entorno();
            break;
        case 2:
            paso_bd();
            break;
        case 3:
            paso_esquema();
            break;
        case 4:
            paso_importacion();
            break;
        case 5:
            paso_admin();
            break;
        case 6:
            paso_finalizar();
            break;
    }
} catch (Throwable $e) {
    // Red de seguridad: sin trazas ni credenciales en la respuesta.
    error_log('[ebenezer-instalador] ' . get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: no-store');
    }
    inst_cabecera($paso, 'Error inesperado');
    inst_alertas(['Ocurrió un error inesperado en el instalador. Vuelve a intentarlo; si el problema continúa, revisa los permisos de la carpeta config/ y de la base de datos en cPanel.']);
    echo '<div class="acciones"><a class="boton boton--secundario" href="instalar.php?paso=' . e((string) $paso) . '">Volver a intentar</a></div>';
    inst_pie();
}
