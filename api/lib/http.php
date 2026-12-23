<?php
/**
 * api/lib/http.php — Primitivas HTTP/JSON, catálogo de errores y excepciones.
 * ----------------------------------------------------------------------------
 * No depende de config.php ni de la base de datos: puede cargarse primero.
 * Todas las respuestas se emiten con json_encode (sin HTML, sin trazas).
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/**
 * Excepción controlada de la API: viaja como {ok:false, error, mensaje, ...extra}.
 */
class ApiException extends Exception
{
    public string $codigo;
    public array $extra;
    public int $http;
    public ?string $mensaje;

    public function __construct(string $codigo, array $extra = [], int $http = 200, ?string $mensaje = null)
    {
        parent::__construct($codigo);
        $this->codigo = $codigo;
        $this->extra = $extra;
        $this->http = $http;
        $this->mensaje = $mensaje;
    }
}

/**
 * Catálogo literal de mensajes (copia de js/errores.js → MENSAJES).
 * Un código desconocido cae en ERROR_DESCONOCIDO.
 */
function mensaje_catalogo(string $codigo): string
{
    static $mensajes = [
        'CREDENCIALES_INVALIDAS' => 'Teléfono o PIN incorrectos.',
        'CUENTA_BLOQUEADA' => 'Demasiados intentos. Intenta de nuevo en unos minutos.',
        'PENDIENTE_APROBACION' => 'Tu solicitud aún está pendiente de aprobación por la administración.',
        'CUENTA_SUSPENDIDA' => 'Tu cuenta está suspendida. Contacta a la administración.',
        'CUENTA_NO_ACTIVA' => 'Tu cuenta no está activa.',
        'PIN_NO_CONFIGURADO' => 'Tu PIN aún no ha sido asignado. Contacta a la administración.',
        'PIN_INVALIDO' => 'El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.',
        'SESION_INVALIDA' => 'Tu sesión expiró. Inicia sesión nuevamente.',
        'NO_AUTORIZADO' => 'No tienes autorización para esta acción.',
        'NO_PERMITIDO' => 'Esta acción no está permitida.',
        'NO_ENCONTRADO' => 'El perfil ya no existe.',
        'VALIDACION' => 'Revisa los campos marcados.',
        'TELEFONO_REGISTRADO' => 'Este número de teléfono ya tiene una solicitud o cuenta registrada.',
        'REPORTE_DUPLICADO' => 'Ya enviaste un reporte para esa fecha.',
        'CAMPO_NO_DISPONIBLE' => 'Los campos ampliados no están disponibles en el esquema actual.',
        'DEMASIADAS_SOLICITUDES' => 'Demasiadas solicitudes en poco tiempo. Intenta más tarde.',
        'ULTIMO_ADMIN' => 'No se puede desactivar al último administrador activo.',
        'SIN_PERFIL_ADMIN' => 'Esta cuenta no tiene acceso al panel administrativo.',
        'AUTH_INVALIDA' => 'Correo electrónico o contraseña incorrectos.',
        'CONFIG_INCOMPLETA' => 'La aplicación no está configurada. Ejecuta la instalación.',
        'RPC_NO_DISPONIBLE' => 'Operación no disponible en el modo actual.',
        'ERROR_RED' => 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.',
        'ERROR_DESCONOCIDO' => 'Ocurrió un error inesperado. Intenta de nuevo.',
    ];
    if (isset($mensajes[$codigo])) {
        return $mensajes[$codigo];
    }
    return $mensajes['ERROR_DESCONOCIDO'];
}

/**
 * Lanza una ApiException. El manejador central la convierte en respuesta JSON.
 */
function api_error(string $codigo, array $extra = [], int $http = 200, ?string $mensaje = null): never
{
    throw new ApiException($codigo, $extra, $http, $mensaje);
}

/**
 * Emite una respuesta JSON y termina la petición.
 */
function responder(array $datos, int $http = 200): never
{
    http_response_code($http);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/**
 * Convierte una ApiException en respuesta {ok:false, error, mensaje, ...extra}.
 */
function responder_error(ApiException $e): never
{
    $datos = [
        'ok' => false,
        'error' => $e->codigo,
        'mensaje' => ($e->mensaje !== null && $e->mensaje !== '') ? $e->mensaje : mensaje_catalogo($e->codigo),
    ];
    foreach ($e->extra as $clave => $valor) {
        // Un mapa de campos vacío debe serializarse como objeto JSON ({}), no como lista ([]).
        if ($clave === 'campos' && is_array($valor) && $valor === []) {
            $valor = new stdClass();
        }
        $datos[$clave] = $valor;
    }
    responder($datos, $e->http);
}

/**
 * Lee el cuerpo JSON de la petición.
 * Exige Content-Type application/json, tamaño <= 64 KB y un objeto JSON.
 * Devuelve un array asociativo (objeto vacío → []).
 */
function leer_json(): array
{
    $tipo = isset($_SERVER['CONTENT_TYPE']) ? (string) $_SERVER['CONTENT_TYPE'] : '';
    if (stripos($tipo, 'application/json') !== 0) {
        api_error('VALIDACION', [], 400, 'Solicitud inválida.');
    }
    $maximo = 65536;
    $largo = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
    if ($largo > $maximo) {
        api_error('VALIDACION', [], 400, 'Solicitud inválida.');
    }
    $crudo = file_get_contents('php://input', false, null, 0, $maximo + 1);
    if (!is_string($crudo) || strlen($crudo) > $maximo) {
        api_error('VALIDACION', [], 400, 'Solicitud inválida.');
    }
    $crudo = trim($crudo);
    if ($crudo === '') {
        api_error('VALIDACION', [], 400, 'Solicitud inválida.');
    }
    // Primero como objeto (stdClass): rechaza listas, escalares y JSON roto.
    $objeto = json_decode($crudo, false, 32);
    if (json_last_error() !== JSON_ERROR_NONE || !is_object($objeto)) {
        api_error('VALIDACION', [], 400, 'Solicitud inválida.');
    }
    $datos = json_decode($crudo, true, 32);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($datos)) {
        api_error('VALIDACION', [], 400, 'Solicitud inválida.');
    }
    return $datos;
}

/**
 * Exige un método HTTP concreto (GET/POST). Si no coincide → 405 NO_PERMITIDO.
 */
function exigir_metodo(string $metodo): void
{
    $actual = isset($_SERVER['REQUEST_METHOD']) ? strtoupper((string) $_SERVER['REQUEST_METHOD']) : 'GET';
    if ($actual !== strtoupper($metodo)) {
        api_error('NO_PERMITIDO', [], 405);
    }
}
